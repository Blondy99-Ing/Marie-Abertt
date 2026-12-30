"""Référentiels : une description par ressource, un seul comportement (périmètre, journal, transaction)."""
from __future__ import annotations

from dataclasses import dataclass, field

from django.core.exceptions import ValidationError
from django.db.models import ForeignKey, Q
from django.urls import path
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response

from control.errors import Problem

from . import models as M
from .base import TenantView, audit, get, locked


@dataclass
class Link:
    """Liste imbriquée portée par une table de liaison."""
    model: type
    parent: str
    fields: list[str]


@dataclass
class Res:
    url: str
    model: type
    read: str
    write: str | None
    scope: str | None = None  # chemin ORM jusqu'au nœud responsable ; None = référentiel commun à tout le client
    links: dict[str, Link] = field(default_factory=dict)
    readonly: tuple = ()
    ops: str = "crud"


def L(model, parent, *fields):
    return Link(model, parent, list(fields))


ACA = ("academics.read", "academics.manage")
RES = ("resources.read", "resources.manage")
ORG = ("organization.read", "organization.manage")
CAL = ("organization.read", "calendar.manage")
PLA = ("planning.read", "planning.manage")
VER = "program_version__program__owner_node_id"
UNIT = "curriculum_semester__" + VER

RESOURCES = [
    Res("node-types", M.OrganizationNodeType, *ORG), Res("nodes", M.OrganizationNode, *ORG, scope="id", readonly=("is_root", "archived_at"), ops="cru"), Res("type-rules", M.OrganizationTypeRule, *ORG),
    Res("roles", M.Role, "organization.read", "users.manage", readonly=("is_system",), links={"permissions": L(M.RolePermission, "role", "permission")}), Res("permissions", M.Permission, "organization.read", None, ops="r"),
    Res("audit-events", M.TenantAuditEvent, "audit.read", None, ops="r"),
    Res("academic-years", M.AcademicYear, *ACA), Res("academic-terms", M.AcademicTerm, *ACA), Res("levels", M.AcademicLevel, *ACA), Res("modalities", M.TeachingModality, *ACA), Res("courses", M.Course, *ACA),
    Res("programs", M.Program, *ACA, scope="owner_node_id"), Res("program-versions", M.ProgramVersion, *ACA, scope="program__owner_node_id", readonly=("status", "published_at")),
    Res("semesters", M.CurriculumSemester, *ACA, scope=VER), Res("units", M.CurriculumUnit, *ACA, scope=UNIT), Res("curriculum-courses", M.CurriculumCourse, *ACA, scope="unit__" + UNIT),
    Res("requirements", M.CourseRequirement, *ACA, scope="curriculum_course__unit__" + UNIT, links={"room_types": L(M.RequirementRoomType, "course_requirement", "room_type"), "equipment": L(M.RequirementEquipment, "course_requirement", "equipment", "min_quantity")}),
    Res("cohorts", M.Cohort, *ACA, scope="owner_node_id"), Res("offerings", M.CurriculumTermOffering, *ACA, scope="cohort__owner_node_id", readonly=("program_version_id", "level_id", "academic_year_id")),
    Res("atomic-groups", M.AtomicGroup, *ACA, scope="cohort__owner_node_id"), Res("teaching-groups", M.TeachingGroup, *ACA, links={"members": L(M.TeachingGroupMember, "teaching_group", "atomic_group")}),
    Res("student-access", M.StudentGroupAccess, "users.manage", "users.manage"), Res("students", M.Student, "academics.read", "academics.manage"), Res("student-enrollments", M.StudentEnrollment, "academics.read", "academics.manage"),
    Res("demands", M.TeachingDemand, *ACA, readonly=("status",), links={"coverages": L(M.DemandCoverage, "demand", "offering", "course_requirement"), "groups": L(M.TeachingDemandGroup, "demand", "teaching_group"), "room_types": L(M.DemandRoomType, "demand", "room_type")}),
    Res("assignments", M.TeachingAssignment, "academics.read", "assignments.manage", readonly=("assigned_by",)),
    Res("teachers", M.Teacher, *RES), Res("availability", M.TeacherAvailability, *RES), Res("preferences", M.TeacherPreference, *RES), Res("workloads", M.TeacherWorkloadPolicy, *RES), Res("affiliations", M.TeacherAffiliation, *RES, scope="node_id"),
    Res("sites", M.Site, *RES), Res("buildings", M.Building, *RES), Res("floors", M.Floor, *RES), Res("room-types", M.RoomType, *RES), Res("equipment-types", M.EquipmentType, *RES),
    Res("rooms", M.Room, *RES, links={"equipment": L(M.RoomEquipment, "room", "equipment", "quantity"), "priorities": L(M.RoomNodePriority, "room", "node", "priority")}), Res("travel-zones", M.TravelZone, *RES), Res("travel-times", M.TravelTime, *RES),
    Res("schedulable-resources", M.SchedulableResource, "resources.read", None, ops="r"),
    Res("calendars", M.CalendarPolicy, *CAL, links={"programs": L(M.CalendarPolicyProgram, "policy", "program")}),
    Res("calendar-slots", M.CalendarTimeSlot, *CAL, links={"modalities": L(M.CalendarTimeSlotModality, "slot", "modality")}), Res("calendar-exceptions", M.CalendarException, *CAL),
    Res("periods", M.PlanningPeriod, *PLA), Res("phases", M.PlanningPhase, *PLA),
    Res("campaigns", M.PlanningCampaign, *PLA, scope="owner_node_id", readonly=("status", "created_by")), Res("campaign-scopes", M.PlanningScope, *PLA, scope="campaign__owner_node_id"),
    Res("constraints", M.ConstraintDefinition, "planning.read", None, ops="r"), Res("campaign-constraints", M.CampaignConstraintSettings, *PLA, scope="campaign__owner_node_id"),
    Res("versions", M.TimetableVersion, "planning.read", None, scope="campaign__owner_node_id", ops="r"),
]


# Référentiels désignés par leur libellé à l'écran : avec deux homonymes (« pc » et « PC »), un cours peut exiger
# l'exemplaire qu'aucune salle ne possède.
UNIQUE_NAMES = {M.EquipmentType: "label", M.RoomType: "label", M.AcademicLevel: "label", M.TeachingModality: "name"}


def check_unique(res: Res, data: dict, obj=None) -> None:
    name = UNIQUE_NAMES.get(res.model)
    for f in ("code", name) if name else ():
        value = data.get(f)
        # une valeur inchangée reste acceptée : un doublon ancien doit pouvoir être modifié pour être corrigé
        if value is None or (obj and value.lower() == getattr(obj, f).lower()):
            continue
        if res.model.objects.filter(**{f + "__iexact": value}).exclude(pk=obj.pk if obj else None).exists():
            raise Problem(409, "duplicate", f"« {value} » existe déjà.")


def serializer_for(res: Res):
    meta = type("Meta", (), {"model": res.model, "fields": "__all__", "read_only_fields": ["id", "created_at", "updated_at", *[f.removesuffix("_id") if f.endswith("_id") and any(x.name == f.removesuffix("_id") for x in res.model._meta.fields) else f for f in res.readonly]]})
    return type(res.model.__name__ + "Serializer", (serializers.ModelSerializer,), {"Meta": meta})


def link_data(link: Link, pks: list) -> dict:
    out: dict = {pk: [] for pk in pks}
    att = [link.model._meta.get_field(f).attname for f in link.fields]
    for row in link.model.objects.filter(**{link.parent + "__in": pks}).values_list(link.parent + "_id", *att):
        out[row[0]].append(row[1] if len(att) == 1 else dict(zip(link.fields, row[1:])))
    return out


def write_links(res: Res, obj, data: dict) -> None:
    for key, link in res.links.items():
        if key not in data:
            continue
        val = data[key]
        if not isinstance(val, list) or len(val) > 500:
            raise Problem(422, "invalid", f"« {key} » doit être une liste.")
        new = []
        for v in val:
            v = v if isinstance(v, dict) else {link.fields[0]: v}
            if not set(v) <= set(link.fields) or link.fields[0] not in v:
                raise Problem(422, "invalid", f"« {key} » : champs attendus {', '.join(link.fields)}.")
            kw = {}
            for f, x in v.items():
                fld = link.model._meta.get_field(f)
                try:
                    kw[fld.attname] = (fld.target_field if isinstance(fld, ForeignKey) else fld).to_python(x)
                except ValidationError:
                    raise Problem(422, "invalid", f"« {key} » : valeur incorrecte pour {f}.")
            new.append(link.model(**{link.parent + "_id": obj.pk}, **kw))
        link.model.objects.filter(**{link.parent: obj}).delete()
        link.model.objects.bulk_create(new)


class Collection(TenantView):
    res: Res

    def queryset(self, perm):
        nodes = self.access.nodes(perm)
        if nodes is False:
            raise Problem(403, "forbidden", "Droit insuffisant.")
        qs = self.res.model.objects.all()
        # un référentiel commun se lit avec le droit sur n'importe quel sous-arbre, mais ne se modifie qu'avec le droit global
        if nodes is not None and self.res.scope:
            qs = qs.filter(**{self.res.scope + "__in": nodes})
        return qs

    def check_write(self, obj) -> None:
        nodes = self.access.nodes(self.res.write)
        if nodes is None:
            return
        if nodes is False or not self.res.scope or not self.res.model.objects.filter(pk=obj.pk, **{self.res.scope + "__in": nodes}).exists():
            raise Problem(403, "forbidden", "Droit insuffisant sur ce périmètre.")

    def represent(self, objs) -> list[dict]:
        out = [dict(d) for d in self.serializer(objs, many=True).data]
        for key, link in self.res.links.items():
            got = link_data(link, [o.pk for o in objs])
            for o, d in zip(objs, out):
                d[key] = got[o.pk]
        return out


def allow(res: Res, op: str) -> None:
    if op not in res.ops or (op != "r" and not res.write):
        raise Problem(405, "method", "Opération non disponible sur cette ressource.")


def stamp(res: Res, request) -> dict:
    names = {f.name for f in res.model._meta.fields}
    return {k: request.user.id for k in ("created_by", "assigned_by") if k in names}


class ListCreate(Collection):
    def get(self, request):
        allow(self.res, "r")
        qs = self.queryset(self.res.read)
        fields = {f.name: f for f in self.res.model._meta.concrete_fields}
        for k, v in request.query_params.items():
            if k in ("limit", "offset", "q"):
                continue
            if k not in fields:
                raise Problem(422, "invalid", f"Filtre inconnu : {k}.")
            if fields[k].get_internal_type() == "BooleanField" and v.lower() in ("true", "false"):
                v = v.lower() == "true"  # ?is_root=true, comme les clients HTTP l'écrivent
            try:
                qs = qs.filter(**{k: None if v == "null" else v})
            except (ValidationError, ValueError):
                raise Problem(422, "invalid", f"Filtre incorrect : {k}.")
        if q := request.query_params.get("q"):
            cond = Q()
            for k in ("code", "name", "label", "last_name", "first_name", "title"):
                if k in fields:
                    cond |= Q(**{k + "__icontains": q})
            qs = qs.filter(cond)
        try:
            limit, offset = min(int(request.query_params.get("limit", 100)), 500), int(request.query_params.get("offset", 0))
        except ValueError:
            raise Problem(422, "invalid", "Pagination incorrecte.")
        if limit < 1 or offset < 0:
            raise Problem(422, "invalid", "Pagination incorrecte.")
        # années, semestres, périodes : dans l'ordre du calendrier
        order = "starts_on" if {"starts_on", "ends_on"} <= set(fields) else next((k for k in ("occurred_at", "sort_order", "code", "last_name", "name", "starts_on", "version_no", "weekday") if k in fields), "pk")
        return Response({"count": qs.count(), "results": self.represent(list(qs.order_by(order if order != "occurred_at" else "-occurred_at", "pk")[offset:offset + limit]))})

    def post(self, request):
        allow(self.res, "c")
        self.access.require_any(self.res.write)
        s = self.serializer(data=request.data)
        s.is_valid(raise_exception=True)
        extra = stamp(self.res, request)
        if self.res.model is M.CurriculumTermOffering:
            # niveau, maquette et année viennent de la promotion ; la base vérifie la cohérence avec le semestre et la période
            c = M.Cohort.objects.filter(id=s.validated_data["cohort_id"]).first()
            if c is None:
                raise Problem(422, "invalid", "Promotion inconnue.")
            extra |= {"program_version_id": c.program_version_id, "level_id": c.level_id, "academic_year_id": c.academic_year_id}
        if self.res.model is M.OrganizationNode:
            if s.validated_data.get("parent") is None:
                raise Problem(422, "invalid", "Un nœud doit avoir un parent ; la racine existe déjà.")
            check_type(s.validated_data["parent"], s.validated_data["node_type"])
        check_unique(self.res, s.validated_data)
        obj = s.save(**extra)
        write_links(self.res, obj, request.data)
        self.check_write(obj)
        audit(request, "create", self.res.url, obj.pk if hasattr(obj, "id") else None)
        if self.res.model is M.OrganizationNode:
            M.OrganizationNodeEvent.objects.create(node=obj, actor_user_id=request.user.id, event_type="create", payload={"name": obj.name, "parent": str(obj.parent_id)})
        return Response(self.represent([obj])[0], status=201)


class Detail(Collection):
    def one(self, pk, perm):
        try:
            o = self.queryset(perm).filter(pk=pk).first()
        except (ValidationError, ValueError):
            o = None
        if o is None:
            raise Problem(404, "not_found", "Élément inconnu.")
        return o

    def get(self, request, pk):
        allow(self.res, "r")
        return Response(self.represent([self.one(pk, self.res.read)])[0])

    def patch(self, request, pk):
        allow(self.res, "u")
        obj = self.one(pk, self.res.write)
        if not self.res.scope:
            self.access.require(self.res.write)
        if self.res.model is M.OrganizationNode:
            obj = locked(M.OrganizationNode, pk)
            check_row_version(obj, request)
            if "parent" in request.data:
                raise Problem(422, "invalid", "Utilisez /move pour déplacer un nœud.")
        if self.res.model is M.Role and obj.is_system:
            raise Problem(422, "system_role", "Un rôle prédéfini ne se modifie pas.")
        s = self.serializer(obj, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        check_unique(self.res, s.validated_data, self.one(pk, self.res.write))
        extra = {"row_version": obj.row_version + 1} if self.res.model is M.OrganizationNode else {}
        obj = s.save(**extra)
        write_links(self.res, obj, request.data)
        self.check_write(obj)
        audit(request, "update", self.res.url, obj.pk if hasattr(obj, "id") else None, fields=sorted(request.data))
        return Response(self.represent([obj])[0])

    def delete(self, request, pk):
        allow(self.res, "d")
        obj = self.one(pk, self.res.write)
        if not self.res.scope:
            self.access.require(self.res.write)
        if self.res.model is M.Role and obj.is_system:
            raise Problem(422, "system_role", "Un rôle prédéfini ne se supprime pas.")
        for link in self.res.links.values():
            link.model.objects.filter(**{link.parent: obj}).delete()
        if self.res.model is M.Teacher or self.res.model is M.Room or self.res.model is M.AtomicGroup:
            # l'identité réservable suit, sauf si elle a servi : la base refuse alors
            key = {M.Teacher: "teacher", M.Room: "room", M.AtomicGroup: "atomic_group"}[self.res.model]
            M.SchedulableResource.objects.filter(**{key: obj}).delete()
        obj.delete()
        audit(request, "delete", self.res.url, pk if len(str(pk)) == 36 else None)
        return Response(status=204)


def check_row_version(node, request) -> None:
    if str(request.data.get("row_version", "")) != str(node.row_version):
        raise Problem(409, "stale", "Cet élément a été modifié entre-temps. Rechargez-le.", {"row_version": node.row_version})


def check_type(parent, node_type) -> None:
    """Arbre libre par défaut ; seule une interdiction explicite bloque une relation.

    Une liste blanche rendait toute nouvelle forme d'université dépendante du code ou d'une
    matrice exhaustive. Les règles servent désormais de garde-fous ciblés, jamais de modèle imposé.
    """
    if parent.archived_at:
        raise Problem(422, "archived", "Le parent est archivé.")
    if M.OrganizationTypeRule.objects.filter(parent_type_id=parent.node_type_id, child_type=node_type, allowed=False).exists():
        raise Problem(422, "type_rule", "Ce type n'est pas permis sous ce parent.")


class NodeMove(TenantView):
    def post(self, request, pk):
        node = locked(M.OrganizationNode, pk, "Nœud")
        target = get(M.OrganizationNode, request.data.get("parent"), "Parent")
        self.access.require("organization.manage", node.id)
        self.access.require("organization.manage", target.id)
        if node.is_root:
            raise Problem(422, "root", "La racine ne se déplace pas.")
        check_row_version(node, request)
        check_type(target, node.node_type)
        old = node.parent_id
        node.parent, node.row_version = target, node.row_version + 1
        node.save()
        M.OrganizationNodeEvent.objects.create(node=node, actor_user_id=request.user.id, event_type="move", payload={"from": str(old), "to": str(target.id)})
        audit(request, "move", "nodes", node.id)
        return Response({"id": node.id, "parent": target.id, "row_version": node.row_version})


class NodeArchive(TenantView):
    def post(self, request, pk):
        node = locked(M.OrganizationNode, pk, "Nœud")
        self.access.require("organization.manage", node.id)
        if node.is_root:
            raise Problem(422, "root", "La racine ne s'archive pas.")
        check_row_version(node, request)
        if M.OrganizationNode.objects.filter(parent=node, archived_at=None).exists():
            raise Problem(422, "children", "Archivez d'abord les sous-entités.")
        node.archived_at, node.row_version = timezone.now(), node.row_version + 1
        node.save()
        M.OrganizationNodeEvent.objects.create(node=node, actor_user_id=request.user.id, event_type="archive", payload={})
        audit(request, "archive", "nodes", node.id)
        return Response({"id": node.id, "row_version": node.row_version})


class ProgramPublish(TenantView):
    def post(self, request, pk):
        v = locked(M.ProgramVersion, pk, "Maquette")
        self.access.require("academics.manage", v.program.owner_node_id)
        if v.status != "draft":
            raise Problem(409, "state", "Cette maquette n'est pas un brouillon.")
        units = M.CurriculumUnit.objects.filter(curriculum_semester__program_version=v)
        if not units.exists():
            raise Problem(422, "incomplete", "La maquette ne contient aucune unité.")
        empty = M.CurriculumCourse.objects.filter(unit__in=units).exclude(id__in=M.CourseRequirement.objects.values("curriculum_course_id"))
        if empty.exists():
            raise Problem(422, "incomplete", "Des matières n'ont aucun volume.", {"curriculum_courses": [str(x) for x in empty.values_list("id", flat=True)[:50]]})
        v.status, v.published_at = "published", timezone.now()
        v.save()
        audit(request, "publish", "program-versions", v.id)
        return Response({"id": v.id, "status": v.status})


class DemandReady(TenantView):
    def post(self, request, pk):
        d = locked(M.TeachingDemand, pk, "Besoin")
        self.access.require("academics.manage")
        d.status = "ready"
        d.save()
        audit(request, "ready", "demands", d.id)
        return Response({"id": d.id, "status": d.status})


urlpatterns = []
for _r in RESOURCES:
    _s = serializer_for(_r)
    _n = _r.model.__name__
    _l = type(_n + "List", (ListCreate,), {"res": _r, "serializer": _s, "serializer_class": _s})
    _d = type(_n + "Detail", (Detail,), {"res": _r, "serializer": _s, "serializer_class": _s})
    urlpatterns += [path(_r.url, _l.as_view()), path(_r.url + "/<str:pk>", _d.as_view())]
