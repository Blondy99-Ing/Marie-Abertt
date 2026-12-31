"""Import Excel en deux temps : lecture et rapport, puis application. Modèles : enseignants et salles."""
import hashlib
import io
import re
import zipfile

import openpyxl
from django.conf import settings
from django.db import DataError, IntegrityError, transaction
from django.http import HttpResponse
from django.utils import timezone
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
from rest_framework import serializers
from rest_framework.response import Response

from control.errors import Problem
from control.tenancy import current

from .base import TenantView, audit, get, locked
from .models import Building, Floor, ImportJob, ImportJobRow, Room, RoomType, Site, Teacher, TeacherAvailability, TeacherWorkloadPolicy, TenantSettings
from .text import norm

MODELS = {
    "teachers": {"matricule": True, "nom": True, "prenom": True, "titre": False, "grade": False, "email": False, "telephone": False},
    "rooms": {"code": True, "nom": False, "batiment": True, "etage": True, "type": True, "capacite": True},
}
# en-têtes tolérés en plus du nom de la colonne ; accents, casse et ponctuation sont déjà ignorés
ALIASES = {
    "teachers": {"n matricule": "matricule", "numero matricule": "matricule", "code": "matricule", "noms": "nom", "nom de famille": "nom", "prenoms": "prenom", "civilite": "titre", "e mail": "email", "mail": "email", "courriel": "email", "adresse email": "email", "tel": "telephone", "numero de telephone": "telephone"},
    "rooms": {"salle": "code", "code salle": "code", "code de la salle": "code", "numero": "code", "nom de la salle": "nom", "bat": "batiment", "niveau": "etage", "type de salle": "type", "places": "capacite", "nombre de places": "capacite"},
}
HELP = {
    "teachers": [("matricule", "Matricule", "Identifiant unique de l'enseignant dans l'établissement", "ENS-001"), ("nom", "Nom", "", "Mbarga"), ("prenom", "Prénom", "", "Paul"), ("titre", "Titre", "M., Mme, Dr, Pr…", "Dr"),
                 ("grade", "Grade", "", "Chargé de cours"), ("email", "Email", "Sert à l'inviter dans l'application mobile", "paul.mbarga@exemple.cm"), ("telephone", "Téléphone", "", "699 00 00 00")],
    "rooms": [("code", "Code", "Nom court de la salle, unique à son étage", "A101"), ("nom", "Nom", "Nom complet, s'il existe", "Salle Mandela"), ("batiment", "Bâtiment", "Code ou nom du bâtiment", "A"), ("etage", "Étage", "0 ou RDC pour le rez-de-chaussée, puis 1, 2, 3…", "1"),
              ("type", "Type", "Un des types de salle de l'établissement (liste ci-dessous)", ""), ("capacite", "Capacité", "Nombre de places assises", "60")],
}
TITLE = {"teachers": "Enseignants", "rooms": "Salles"}
FIELDS = {
    "teachers": {"matricule": (Teacher, "employee_code"), "nom": (Teacher, "last_name"), "prenom": (Teacher, "first_name"), "titre": (Teacher, "title"), "grade": (Teacher, "grade"), "email": (Teacher, "email"), "telephone": (Teacher, "phone")},
    "rooms": {"code": (Room, "code"), "nom": (Room, "name"), "batiment": (Building, "code")},
}


def clean(v) -> str:
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).strip()


def read(f, kind: str) -> tuple[list[str], list[tuple[int, list[str]]]]:
    """En-têtes reconnus, puis (numéro de ligne dans Excel, valeurs). Les lignes vides sont passées."""
    try:
        wb = openpyxl.load_workbook(f, read_only=True, data_only=True)
        it = wb.worksheets[0].iter_rows(values_only=True)
        head = [ALIASES[kind].get(norm(clean(x)), norm(clean(x))) for x in next(it, [])]
        out = []
        for no, r in enumerate(it, 2):
            vals = [clean(x)[:500] for x in r[:len(head)]]
            if any(vals):
                out.append((no, vals))
            if len(out) > settings.IMPORT_MAX_ROWS:
                raise Problem(422, "too_many", f"Plus de {settings.IMPORT_MAX_ROWS} lignes.")
        return head, out
    except Problem:
        raise
    except (zipfile.BadZipFile, KeyError, ValueError, OSError, openpyxl.utils.exceptions.InvalidFileException):
        raise Problem(422, "file", "Fichier illisible : enregistrez-le au format Excel (.xlsx).")


def floor_number(v: str) -> int | None:
    n = norm(v)
    if n in ("rdc", "rez de chaussee", "rez"):
        return 0
    if n in ("sous sol", "ss"):
        return -1
    m = re.fullmatch(r"(?:etage |niveau |r ?)?(\d{1,2})(?:er|e|eme|nd)?(?: etage)?", n)
    if not m:
        return None
    return -int(m[1]) if re.search(r"-\s*\d", v) else int(m[1])


class Known:
    """Ce que la base contient déjà, lu une fois pour tout le fichier."""

    def __init__(self, kind: str, create_places=False, site=None):
        self.create_places = create_places
        self.creates: list[str] = []
        if kind == "teachers":
            self.codes = {c.lower() for c in Teacher.objects.exclude(employee_code=None).values_list("employee_code", flat=True)}
            return
        self.site = site
        self.types = {norm(k): t for t in RoomType.objects.all() for k in (t.label, t.code)}
        self.buildings = {norm(k): b for b in Building.objects.order_by("-code") for k in (b.name, b.code)}
        self.floors = {(f.building_id, f.floor_number): f for f in Floor.objects.all()}
        self.rooms = {(r.floor_id, r.code.lower()) for r in Room.objects.all()}

    def floor(self, raw):
        """Étage existant, ou None."""
        b = self.buildings.get(norm(raw["batiment"]))
        return self.floors.get((b.id, floor_number(raw["etage"]))) if b else None

    def ensure_floor(self, raw):
        f = self.floor(raw)
        if f:
            return f
        b = self.buildings.get(norm(raw["batiment"]))
        if b is None:
            self.site = self.site or Site.objects.order_by("code").first() or Site.objects.create(code="SITE1", name="Site principal", timezone=TenantSettings.objects.get().timezone)
            b = Building.objects.create(site=self.site, code=raw["batiment"], name=raw["batiment"] if len(raw["batiment"]) > 3 else f"Bâtiment {raw['batiment']}")
            self.buildings[norm(b.code)] = self.buildings[norm(b.name)] = b
        n = floor_number(raw["etage"])
        f = Floor.objects.create(building=b, floor_number=n, label="Rez-de-chaussée" if n == 0 else f"Sous-sol {-n}" if n < 0 else f"Étage {n}")
        self.floors[(b.id, n)] = f
        return f


def validate(kind: str, raw: dict, seen: set, known: Known) -> list[str]:
    err = [f"{k} : obligatoire" for k, need in MODELS[kind].items() if need and not raw.get(k)]
    for k, (model, f) in FIELDS[kind].items():
        size = model._meta.get_field(f).max_length
        if len(raw.get(k, "")) > size:
            err.append(f"{k} : {size} caractères au plus")
    key = raw.get("matricule" if kind == "teachers" else "code", "").lower()
    if kind == "rooms":
        key = (norm(raw.get("batiment", "")), floor_number(raw.get("etage", "")), key)
    if key in seen:
        err.append("doublon dans le fichier")
    seen.add(key)
    # toutes les erreurs d'une ligne d'un coup : une case vide n'empêche pas de vérifier les autres
    if kind == "teachers":
        if raw.get("matricule", "").lower() in known.codes:
            err.append("matricule déjà présent")
        if raw.get("email") and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", raw["email"]):
            err.append("email : incorrect")
        return err
    if raw.get("capacite") and (not re.fullmatch(r"[0-9]{1,6}", raw["capacite"]) or int(raw["capacite"]) < 1):
        err.append("capacite : entier positif attendu")
    if raw.get("type") and norm(raw["type"]) not in known.types:
        err.append(f"type inconnu : {raw['type']}")
    if not raw.get("etage") or not raw.get("batiment"):
        return err
    n = floor_number(raw["etage"])
    f = known.floor(raw)
    if n is None:
        err.append(f"étage incorrect : {raw['etage']}")
    elif f is not None:
        if (f.id, raw.get("code", "").lower()) in known.rooms:
            err.append("salle déjà présente")
    elif not known.create_places:
        err.append("bâtiment ou étage inconnu")
    elif not err:
        for place in ([f"bâtiment {raw['batiment']}"] if norm(raw["batiment"]) not in known.buildings else []) + [f"bâtiment {raw['batiment']}, " + ("rez-de-chaussée" if n == 0 else f"étage {n}")]:
            if place not in known.creates:
                known.creates.append(place)
    return err


def view(j: ImportJob) -> dict:
    rs = ImportJobRow.objects.filter(job=j)
    rejected = list(rs.filter(state="rejected").order_by("row_no")[:500])
    others = list(rs.exclude(state="rejected").order_by("row_no")[:500 - len(rejected)])
    # les lignes à corriger passent avant les autres quand tout ne tient pas dans la réponse
    return {"id": j.id, "type": j.import_type, "state": j.state, "mode": j.mode, "valid": rs.filter(state__in=["valid", "applied"]).count(), "rejected": rs.filter(state="rejected").count(),
            "rows": [{"row": r.row_no, "state": r.state, "raw": r.raw, "errors": r.errors} for r in sorted(rejected + others, key=lambda r: r.row_no)]}


class PlacesIn(serializers.Serializer):
    """Salles : créer les bâtiments et étages absents, sur ce site (par défaut le premier)."""
    create_places = serializers.BooleanField(default=False)
    site = serializers.PrimaryKeyRelatedField(queryset=Site.objects.all(), allow_null=True, default=None)


class SlotIn(serializers.Serializer):
    weekday = serializers.IntegerField(min_value=1, max_value=7)
    start = serializers.TimeField()
    end = serializers.TimeField()

    def validate(self, d):
        if d["end"] <= d["start"]:
            raise serializers.ValidationError("La fin doit suivre le début.")
        return d


class TeachersIn(serializers.Serializer):
    """Enseignants : charge et disponibilités données à toutes les lignes du fichier."""
    max_weekly_minutes = serializers.IntegerField(min_value=1, max_value=10080, allow_null=True, default=None)
    max_daily_minutes = serializers.IntegerField(min_value=1, max_value=1440, allow_null=True, default=None)
    availability = SlotIn(many=True, default=list, max_length=50)
    valid_from = serializers.DateField(allow_null=True, default=None)

    def validate(self, d):
        w, day = d["max_weekly_minutes"], d["max_daily_minutes"]
        if (w is None) != (day is None) or (w and day > w):
            raise serializers.ValidationError("Charge : donnez un maximum par semaine et un maximum par jour, qui ne le dépasse pas.")
        if (w or d["availability"]) and d["valid_from"] is None:
            raise serializers.ValidationError("Date de début attendue.")
        return d


def options(cls, data) -> dict:
    s = cls(data={k: data[k] for k in cls().fields if data.get(k) not in (None, "")})
    s.is_valid(raise_exception=True)
    return s.validated_data


class Imports(TenantView):
    def post(self, request):
        self.access.require("imports.manage")
        kind, mode, f = request.data.get("type"), request.data.get("mode", "atomic"), request.FILES.get("file")
        if kind not in MODELS or mode not in ("atomic", "partial") or f is None:
            raise Problem(422, "invalid", "Type (teachers ou rooms), mode (atomic ou partial) et fichier attendus.")
        if f.size > settings.IMPORT_MAX_BYTES:
            raise Problem(422, "too_big", "Fichier trop volumineux.")
        opts = options(PlacesIn, request.data) if kind == "rooms" else {}
        if opts.get("create_places"):
            self.access.require("resources.manage")
        digest = hashlib.sha256(f.read()).hexdigest()
        f.seek(0)
        # un fichier appliqué en partie se représente : ses lignes refusées ont pu être réglées dans l'établissement
        if ImportJob.objects.filter(import_type=kind, file_hash=digest, state="applied").exclude(id__in=ImportJobRow.objects.filter(state="rejected").values("job_id")).exists():
            raise Problem(409, "duplicate", "Ce fichier a déjà été importé en entier.")
        head, data = read(f, kind)
        missing = [k for k, need in MODELS[kind].items() if need and k not in head]
        if missing:
            raise Problem(422, "columns", f"Colonnes manquantes : {', '.join(missing)}. La première ligne doit porter les titres des colonnes.", {"expected": list(MODELS[kind])})
        if not data:
            raise Problem(422, "empty", "Ce fichier ne contient aucune ligne sous les titres.")
        j = ImportJob.objects.create(import_type=kind, template_version="1", file_key=f"{current().slug}/{digest}", file_hash=digest, mode=mode, state="validated", requested_by=request.user.id)
        seen: set = set()
        known = Known(kind, **opts)
        out = []
        for no, vals in data:
            raw = {k: v for k, v in zip(head, vals) if k in MODELS[kind]}
            err = validate(kind, raw, seen, known)
            out.append(ImportJobRow(job=j, row_no=no, state="rejected" if err else "valid", raw=raw, errors=err))
        ImportJobRow.objects.bulk_create(out)
        audit(request, "upload", "imports", j.id, rows=len(out))
        return Response(view(j) | {"creates": known.creates}, status=201)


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
        if request.data.get("mode") in ("atomic", "partial"):
            j.mode = request.data["mode"]
        opts = options(PlacesIn if j.import_type == "rooms" else TeachersIn, request.data)
        if opts.get("create_places"):
            self.access.require("resources.manage")
        rows = list(ImportJobRow.objects.filter(job=j).order_by("row_no"))
        if j.mode == "atomic" and any(r.state == "rejected" for r in rows):
            raise Problem(422, "rejected", "Des lignes sont rejetées : corrigez le fichier ou choisissez le mode partiel.")
        seen: set = set()
        known = Known(j.import_type, **(opts if j.import_type == "rooms" else {}))
        for r in rows:
            if r.state != "valid":
                continue
            # la situation a pu changer depuis la prévisualisation
            err = validate(j.import_type, r.raw, seen, known)
            if not err:
                try:
                    with transaction.atomic(using=current().alias):
                        create(j.import_type, r.raw, known, opts)
                except (IntegrityError, DataError):
                    err = ["valeur refusée par la base"]
                    known = Known(j.import_type, **(opts if j.import_type == "rooms" else {}))
            if err and j.mode == "atomic":
                raise Problem(409, "stale", f"Ligne {r.row_no} : {err[0]}. Rien n'a été appliqué.")
            r.state, r.errors = ("rejected", err) if err else ("applied", [])
            r.save()
        j.state, j.applied_at = "applied", timezone.now()
        j.save()
        audit(request, "apply", "imports", j.id)
        return Response(view(j))


def create(kind: str, raw: dict, known: Known, opts: dict) -> None:
    if kind == "rooms":
        Room.objects.create(floor=known.ensure_floor(raw), code=raw["code"], name=raw.get("nom") or None, room_type=known.types[norm(raw["type"])], capacity=int(raw["capacite"]))
        return
    t = Teacher.objects.create(employee_code=raw["matricule"], last_name=raw["nom"], first_name=raw["prenom"], title=raw.get("titre") or None, grade=raw.get("grade") or None, email=raw.get("email") or None, phone=raw.get("telephone") or None)
    if opts["max_weekly_minutes"]:
        TeacherWorkloadPolicy.objects.create(teacher=t, max_weekly_minutes=opts["max_weekly_minutes"], max_daily_minutes=opts["max_daily_minutes"], valid_from=opts["valid_from"])
    TeacherAvailability.objects.bulk_create([TeacherAvailability(teacher=t, weekday=s["weekday"], time_start=s["start"], time_end=s["end"], effect="available", valid_from=opts["valid_from"]) for s in opts["availability"]])


class ImportTemplate(TenantView):
    """Classeur vierge : titres des colonnes, mode d'emploi, et les listes propres à l'établissement."""

    def get(self, request, kind):
        self.access.require("imports.manage")
        if kind not in MODELS:
            raise Problem(404, "not_found", "Modèle inconnu.")
        wb = openpyxl.Workbook()
        ws, doc = wb.active, wb.create_sheet("Mode d'emploi")
        ws.title = TITLE[kind]
        bold, fill = Font(bold=True, color="FFFFFF"), PatternFill("solid", fgColor="1D4ED8")
        ws.append([label + (" *" if MODELS[kind][k] else "") for k, label, _, _ in HELP[kind]])
        ws.freeze_panes = "A2"
        doc.append(["Colonne", "Obligatoire", "Explication", "Exemple"])
        for k, label, text, sample in HELP[kind]:
            doc.append([label, "oui" if MODELS[kind][k] else "non", text, sample])
        for sheet in (ws, doc):
            for c in sheet[1]:
                c.font, c.fill = bold, fill
        for i, w in enumerate((18, 14, 60, 28), 1):
            doc.column_dimensions[get_column_letter(i)].width = w
        for i in range(1, len(HELP[kind]) + 1):
            ws.column_dimensions[get_column_letter(i)].width = 22
        if kind == "rooms":
            types = list(RoomType.objects.order_by("label").values_list("label", flat=True))
            doc.append([])
            doc.append(["Types de salle de l'établissement"])
            doc.cell(doc.max_row, 1).font = Font(bold=True)
            first = doc.max_row + 1
            for t in types:
                doc.append([t])
            if types:
                dv = DataValidation(type="list", formula1=f"'Mode d''emploi'!$A${first}:$A${doc.max_row}", allow_blank=True, showErrorMessage=False)
                ws.add_data_validation(dv)
                dv.add(f"E2:E{settings.IMPORT_MAX_ROWS}")
            doc.append([])
            doc.append(["Bâtiments déjà créés"])
            doc.cell(doc.max_row, 1).font = Font(bold=True)
            for code, name in Building.objects.order_by("code").values_list("code", "name"):
                doc.append([code, "", name])
        buf = io.BytesIO()
        wb.save(buf)
        r = HttpResponse(buf.getvalue(), content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        r["Content-Disposition"] = f'attachment; filename="modele-{TITLE[kind].lower()}.xlsx"'
        return r
