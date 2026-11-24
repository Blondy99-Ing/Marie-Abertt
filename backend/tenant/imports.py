"""Import Excel en deux temps : lecture et rapport, puis application. Modèles : enseignants et salles."""
import hashlib
import zipfile

import openpyxl
from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.response import Response

from control.errors import Problem
from control.tenancy import current

from .base import TenantView, audit, get, locked
from .models import Floor, ImportJob, ImportJobRow, Room, RoomType, Teacher

MODELS = {
    "teachers": {"matricule": True, "nom": True, "prenom": True, "titre": False, "grade": False, "email": False, "telephone": False},
    "rooms": {"code": True, "nom": False, "batiment": True, "etage": True, "type": True, "capacite": True},
}


def clean(v) -> str:
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).strip()


def read(f) -> tuple[list[str], list[list[str]]]:
    try:
        wb = openpyxl.load_workbook(f, read_only=True, data_only=True)
        ws = wb.worksheets[0]
        it = ws.iter_rows(values_only=True)
        head = [clean(x).lower() for x in next(it, [])]
        out = []
        for r in it:
            vals = [clean(x)[:500] for x in r[:len(head)]]
            if any(vals):
                out.append(vals)
            if len(out) > settings.IMPORT_MAX_ROWS:
                raise Problem(422, "too_many", f"Plus de {settings.IMPORT_MAX_ROWS} lignes.")
        return head, out
    except Problem:
        raise
    except (zipfile.BadZipFile, KeyError, ValueError, OSError, openpyxl.utils.exceptions.InvalidFileException):
        raise Problem(422, "file", "Fichier Excel illisible.")


def validate(kind: str, raw: dict, seen: set) -> list[str]:
    err = [f"{k} : obligatoire" for k, need in MODELS[kind].items() if need and not raw.get(k)]
    key = raw.get("matricule" if kind == "teachers" else "code", "").lower()
    if kind == "rooms":
        key = (raw.get("batiment", "").lower(), raw.get("etage", ""), key)
    if key in seen:
        err.append("doublon dans le fichier")
    seen.add(key)
    if err:
        return err
    if kind == "teachers":
        if Teacher.objects.filter(employee_code=raw["matricule"]).exists():
            err.append("matricule déjà présent")
        if raw.get("email") and "@" not in raw["email"]:
            err.append("email : incorrect")
    else:
        if not raw["capacite"].isdigit() or int(raw["capacite"]) < 1:
            err.append("capacite : entier positif attendu")
        if not RoomType.objects.filter(code=raw["type"]).exists():
            err.append(f"type inconnu : {raw['type']}")
        f = floor(raw)
        if f is None:
            err.append("bâtiment ou étage inconnu")
        elif Room.objects.filter(floor=f, code__iexact=raw["code"]).exists():
            err.append("salle déjà présente")
    return err


def floor(raw):
    try:
        n = int(raw["etage"])
    except ValueError:
        return None
    return Floor.objects.filter(building__code__iexact=raw["batiment"], floor_number=n).first()


def view(j: ImportJob) -> dict:
    rs = ImportJobRow.objects.filter(job=j).order_by("row_no")
    return {"id": j.id, "type": j.import_type, "state": j.state, "mode": j.mode, "valid": rs.filter(state__in=["valid", "applied"]).count(), "rejected": rs.filter(state="rejected").count(),
            "rows": [{"row": r.row_no, "state": r.state, "raw": r.raw, "errors": r.errors} for r in rs[:500]]}


class Imports(TenantView):
    def post(self, request):
        self.access.require("imports.manage")
        kind, mode, f = request.data.get("type"), request.data.get("mode", "atomic"), request.FILES.get("file")
        if kind not in MODELS or mode not in ("atomic", "partial") or f is None:
            raise Problem(422, "invalid", "Type (teachers ou rooms), mode (atomic ou partial) et fichier attendus.")
        if f.size > settings.IMPORT_MAX_BYTES:
            raise Problem(422, "too_big", "Fichier trop volumineux.")
        digest = hashlib.sha256(f.read()).hexdigest()
        f.seek(0)
        if ImportJob.objects.filter(import_type=kind, file_hash=digest, state="applied").exists():
            raise Problem(409, "duplicate", "Ce fichier a déjà été appliqué.")
        head, data = read(f)
        missing = [k for k, need in MODELS[kind].items() if need and k not in head]
        if missing:
            raise Problem(422, "columns", f"Colonnes manquantes : {', '.join(missing)}.", {"expected": list(MODELS[kind])})
        j = ImportJob.objects.create(import_type=kind, template_version="1", file_key=f"{current().slug}/{digest}", file_hash=digest, mode=mode, state="validated", requested_by=request.user.id)
        seen: set = set()
        out = []
        for i, vals in enumerate(data, 2):
            raw = {k: v for k, v in zip(head, vals) if k in MODELS[kind]}
            err = validate(kind, raw, seen)
            out.append(ImportJobRow(job=j, row_no=i, state="rejected" if err else "valid", raw=raw, errors=err))
        ImportJobRow.objects.bulk_create(out)
        audit(request, "upload", "imports", j.id, rows=len(out))
        return Response(view(j), status=201)


class ImportDetail(TenantView):
    def get(self, request, pk):
        self.access.require("imports.manage")
        return Response(view(get(ImportJob, pk, "Import")))


class ImportApply(TenantView):
    def post(self, request, pk):
        self.access.require("imports.manage")
        j = locked(ImportJob, pk, "Import")
        if j.state != "validated":
            raise Problem(409, "state", "Import déjà traité.")
        rows = list(ImportJobRow.objects.filter(job=j).order_by("row_no"))
        if j.mode == "atomic" and any(r.state == "rejected" for r in rows):
            raise Problem(422, "rejected", "Des lignes sont rejetées : corrigez le fichier ou choisissez le mode partiel.")
        seen: set = set()
        for r in rows:
            if r.state != "valid":
                continue
            # la situation a pu changer depuis la prévisualisation
            err = validate(j.import_type, r.raw, seen)
            if not err:
                try:
                    with transaction.atomic(using=current().alias):
                        create(j.import_type, r.raw)
                except IntegrityError:
                    err = ["valeur refusée par la base"]
            if err and j.mode == "atomic":
                raise Problem(409, "stale", f"Ligne {r.row_no} : {err[0]}. Rien n'a été appliqué.")
            r.state, r.errors = ("rejected", err) if err else ("applied", [])
            r.save()
        j.state, j.applied_at = "applied", timezone.now()
        j.save()
        audit(request, "apply", "imports", j.id)
        return Response(view(j))


def create(kind: str, raw: dict) -> None:
    if kind == "teachers":
        Teacher.objects.create(employee_code=raw["matricule"], last_name=raw["nom"], first_name=raw["prenom"], title=raw.get("titre") or None, grade=raw.get("grade") or None, email=raw.get("email") or None, phone=raw.get("telephone") or None)
    else:
        Room.objects.create(floor=floor(raw), code=raw["code"], name=raw.get("nom") or None, room_type=RoomType.objects.get(code=raw["type"]), capacity=int(raw["capacite"]))
