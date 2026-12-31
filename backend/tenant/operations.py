"""Absences, disponibilités, appels et constats."""
from itertools import pairwise
from datetime import timedelta

from django.db import models
from django.db.backends.postgresql.psycopg_any import DateTimeTZRange
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response

from control.errors import Problem

from . import notify
from .base import TenantView, audit, get, locked
from .models import AttendanceRecord, CalendarPolicy, CalendarTimeSlot, CourseOccurrence, OccurrenceGroup, OccurrenceResource, ResourceBlock, SessionIdentity, StudentEnrollment, TimetableVersion, Teacher, TeacherAvailability, TeacherPreference, TeachingGroupMember
from .planning import moment, resource
from .timetable import occurrences
from .users import call_window


def impacted(b: ResourceBlock) -> list[dict]:
    """Séances officielles touchées."""
    return occurrences(["v.state = 'published'", "o.status = 'planned'", "tstzrange(o.starts_at, o.ends_at) && %(r)s::tstzrange",
                        "EXISTS (SELECT 1 FROM version_resources(v.id) w WHERE w.occurrence_id = o.id AND w.resource_id = %(x)s)"], {"r": str_range(b), "x": b.resource_id})


def str_range(b):
    return f"[{b.occupied_range.lower.isoformat()},{b.occupied_range.upper.isoformat()})"


def view(b: ResourceBlock) -> dict:
    return {"id": b.id, "resource": b.resource_id, "kind": b.block_kind, "from": b.occupied_range.lower, "to": b.occupied_range.upper, "reason": b.reason, "state": b.state}


def span(b: ResourceBlock) -> str:
    """Journées entières (de minuit à minuit) sans heure ; sinon « du … à … au … à … »."""
    a, z = b.occupied_range.lower, b.occupied_range.upper
    if notify.midnight(a) and notify.midnight(z):
        first, last = notify.day(a), notify.day(z - timedelta(hours=1))
        text = f"Le {first}" if first == last else f"Du {first} au {last}"
        return text.removesuffix(".") + "."  # « déc. » porte déjà son point
    return f"Du {notify.when(a)} au {notify.when(z)}."


def tell(request, b: ResourceBlock, hit: list[dict], title: str, yours: str, more: str = "") -> None:
    """Prévient l'enseignant concerné et ceux qui gèrent les séances touchées, à défaut l'établissement. Le motif reste sur la fiche."""
    t, body = b.resource.teacher, f"{span(b)} {more}".strip()
    nodes = {v.campaign.owner_node_id for v in TimetableVersion.objects.select_related("campaign").filter(id__in={o["version_id"] for o in hit})} or {None}
    staff = {u for n in nodes for u in notify.holders(n, "operations.manage")} - {t.global_user_id}
    kind, at = f"absence.{b.state}", b.occupied_range.lower.isoformat()
    notify.send(staff, kind, b.id, f"{title} : " + " ".join(x for x in (t.title, t.last_name, t.first_name) if x), body, "absences", request.user.id, date=at)
    notify.send([t.global_user_id], kind, b.id, yours, body, "absences", request.user.id, date=at)


def own_teacher(user_id):
    return Teacher.objects.filter(global_user_id=user_id).first()


class Blocks(TenantView):
    def get(self, request):
        qs = ResourceBlock.objects.exclude(state="cancelled").order_by("-created_at")
        if not self.access.has("operations.manage") and self.access.nodes("operations.manage") is False:
            self.access.require_any("availability.self")
            t = own_teacher(request.user.id)
            qs = qs.filter(resource__teacher=t) if t else qs.none()
        return Response([view(b) for b in qs[:500]])

    def post(self, request):
        d = request.data
        kinds = [k for k in ("teacher", "room") if d.get(k)]
        if len(kinds) != 1:
            raise Problem(422, "invalid", "Indiquez un enseignant ou une salle.")
        r = resource(kinds[0], d[kinds[0]])
        if self.access.nodes("operations.manage") is False:
            self.access.require_any("availability.self")
            t = own_teacher(request.user.id)
            if kinds[0] != "teacher" or t is None or r.teacher_id != t.id:
                raise Problem(403, "forbidden", "Vous ne pouvez déclarer que vos propres absences.")
        a, b = moment(d.get("from")), moment(d.get("to"))
        reason = str(d.get("reason", "")).strip()
        if b <= a or not reason:
            raise Problem(422, "invalid", "Intervalle et motif obligatoires.")
        kind = d.get("kind", "absence" if kinds[0] == "teacher" else "maintenance")
        x = ResourceBlock.objects.create(resource=r, block_kind=kind, occupied_range=DateTimeTZRange(a, b, "[)"), reason=reason[:500], created_by=request.user.id)
        audit(request, "declare", "resource-blocks", x.id)
        hit = impacted(x)
        if r.teacher_id:
            n = len(hit)
            todo = f"{n} séance{'s' if n > 1 else ''} à traiter." if n else "Aucune séance publiée touchée."
            tell(request, x, hit, "Absence déclarée", "Une absence est déclarée pour vous", todo)
        return Response({**view(x), "impacted": hit}, status=201)


class BlockAction(TenantView):
    """impacted, activate, cancel."""

    def mine(self, request, b) -> bool:
        t = own_teacher(request.user.id)
        return bool(t and b.resource.teacher_id == t.id and self.access.nodes("availability.self") is not False)

    def get(self, request, pk, action):
        b = get(ResourceBlock, pk, "Indisponibilité")
        if action != "impacted":
            raise Problem(404, "not_found", "Action inconnue.")
        if not self.mine(request, b):
            self.access.require_any("operations.manage")
        return Response(impacted(b))

    def post(self, request, pk, action):
        b = locked(ResourceBlock, pk, "Indisponibilité")
        if action == "activate":
            self.access.require_any("operations.manage")
            todo = impacted(b)
            if todo:
                raise Problem(409, "impacted", f"{len(todo)} séance(s) publiée(s) à traiter d'abord.", {"sessions": [str(o["session_id"]) for o in todo[:50]]})
            b.state = "active"
        elif action == "cancel":
            if not (b.state == "declared" and self.mine(request, b)):
                self.access.require_any("operations.manage")
            b.state = "cancelled"
        else:
            raise Problem(404, "not_found", "Action inconnue.")
        b.save()
        if b.resource.teacher_id and action == "activate":
            notify.send([b.resource.teacher.global_user_id], "absence.active", b.id, "Absence prise en compte", f"{span(b)} Vos séances ont été traitées.", "absences", request.user.id)
        elif b.resource.teacher_id:
            tell(request, b, impacted(b), "Absence annulée", "Votre absence est annulée")
        audit(request, action, "resource-blocks", b.id)
        return Response(view(b))


class WindowIn(serializers.Serializer):
    weekday = serializers.IntegerField(min_value=1, max_value=7)
    start = serializers.TimeField()
    end = serializers.TimeField()
    weight = serializers.IntegerField(min_value=-10, max_value=10, default=1)

    def validate(self, d):
        if d["end"] <= d["start"]:
            raise serializers.ValidationError("La fin doit suivre le début.")
        return d


class AvailabilityIn(serializers.Serializer):
    valid_from = serializers.DateField()
    available = WindowIn(many=True, max_length=100)
    preferences = WindowIn(many=True, max_length=100, default=list)
    note = serializers.CharField(max_length=500, required=False, allow_blank=True, allow_null=True)

    def validate_available(self, ws):
        for a, b in pairwise(sorted(ws, key=lambda w: (w["weekday"], w["start"]))):
            if a["weekday"] == b["weekday"] and b["start"] < a["end"]:
                raise serializers.ValidationError("Plages qui se chevauchent.")
        return ws


class MyAvailability(TenantView):
    """L'enseignant remplace ses disponibilités hebdomadaires et ses préférences."""

    def teacher(self, request):
        self.access.require_any("availability.self")
        t = own_teacher(request.user.id)
        if t is None:
            raise Problem(403, "no_teacher", "Aucune fiche d'enseignant n'est liée à ce compte.")
        return t

    def get(self, request):
        t = self.teacher(request)
        policies = CalendarPolicy.objects.values_list("id", flat=True)
        slots = CalendarTimeSlot.objects.filter(policy_id__in=policies, slot_kind="teaching").order_by("weekday", "start_time")
        return Response({"note": t.availability_note or "", "available": [{"weekday": a.weekday, "start": a.time_start, "end": a.time_end, "valid_from": a.valid_from, "valid_to": a.valid_to} for a in TeacherAvailability.objects.filter(teacher=t, effect="available").order_by("weekday", "time_start")],
                         "preferences": [{"weekday": p.weekday, "start": p.time_start, "end": p.time_end, "weight": p.weight} for p in TeacherPreference.objects.filter(teacher=t).order_by("weekday", "time_start")],
                         "slots": [{"id": s.id, "weekday": s.weekday, "start": s.start_time, "end": s.end_time, "label": s.label} for s in slots]})

    def put(self, request):
        t = self.teacher(request)
        s = AvailabilityIn(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        TeacherAvailability.objects.filter(teacher=t).delete()
        TeacherPreference.objects.filter(teacher=t).delete()
        TeacherAvailability.objects.bulk_create([TeacherAvailability(teacher=t, weekday=w["weekday"], time_start=w["start"], time_end=w["end"], effect="available", valid_from=d["valid_from"]) for w in d["available"]])
        TeacherPreference.objects.bulk_create([TeacherPreference(teacher=t, weekday=w["weekday"], time_start=w["start"], time_end=w["end"], weight=w["weight"]) for w in d["preferences"]])
        if "note" in d:
            t.availability_note = (d["note"] or "").strip() or None
            t.save()
        audit(request, "availability", "teachers", t.id)
        return self.get(request)


class MyProfile(TenantView):
    """Profil professionnel du compte enseignant connecté."""

    def get(self, request):
        self.access.require_any("availability.self")
        t = own_teacher(request.user.id)
        if t is None:
            raise Problem(403, "no_teacher", "Aucune fiche d'enseignant n'est liée à ce compte.")
        return Response({"id": t.id, "employee_code": t.employee_code, "title": t.title, "first_name": t.first_name,
                         "last_name": t.last_name, "grade": t.grade, "email": t.email, "phone": t.phone, "status": t.status})


def duration(minutes: int) -> str:
    """« 15 minutes », « 2 heures », « 7 jours »."""
    for size, label in ((1440, "jour"), (60, "heure")):
        if minutes and minutes % size == 0:
            n = minutes // size
            return f"{n} {label}{'s' if n > 1 else ''}"
    return f"{minutes} minute{'s' if minutes > 1 else ''}"


class AttendanceIn(serializers.Serializer):
    student = serializers.UUIDField()
    status = serializers.ChoiceField(("present", "absent"))
    note = serializers.CharField(max_length=250, allow_blank=True, allow_null=True, required=False)


class Attendance(TenantView):
    """Appel d'une occurrence publiée, limité à son enseignant ou au coordonnateur."""

    def occurrence(self, request, pk):
        o = CourseOccurrence.objects.select_related("version").filter(pk=pk, version__state="published", status="planned").first()
        if o is None:
            raise Problem(404, "not_found", "Séance publiée inconnue.")
        t = own_teacher(request.user.id)
        mine = bool(t and OccurrenceResource.objects.filter(occurrence=o, resource__teacher=t).exists())
        if mine:
            self.access.require_any("attendance.self")
        else:
            self.access.require("operations.manage", o.version.campaign.owner_node_id)
        return o

    def reason_if_late(self, o, reason) -> str | None:
        """Refuse un appel hors délai, sauf correction motivée d'un coordonnateur une fois le cours passé."""
        now, (opens, closes) = timezone.now(), call_window()
        if o.starts_at - timedelta(minutes=opens) <= now <= o.ends_at + timedelta(minutes=closes):
            return None
        if now < o.starts_at or not self.access.has("operations.manage", o.version.campaign.owner_node_id):
            raise Problem(409, "attendance_window", f"L'appel est ouvert {duration(opens)} avant le cours et jusqu'à {duration(closes)} après sa fin. Ensuite, demandez une correction à la scolarité.")
        reason = reason.strip() if isinstance(reason, str) else ""
        if not 3 <= len(reason) <= 250:
            raise Problem(422, "reason", "Indiquez le motif de la correction (3 à 250 caractères).")
        return reason

    @staticmethod
    def roster(o):
        groups = OccurrenceGroup.objects.filter(occurrence=o).values_list("teaching_group_id", flat=True)
        atomic = TeachingGroupMember.objects.filter(teaching_group_id__in=groups).values_list("atomic_group_id", flat=True)
        day = o.starts_at.date()
        return StudentEnrollment.objects.select_related("student", "atomic_group").filter(
            atomic_group_id__in=atomic, student__status="active", valid_from__lte=day
        ).filter(models.Q(valid_to__isnull=True) | models.Q(valid_to__gte=day)).order_by("student_id", "atomic_group__code").distinct("student_id")

    def get(self, request, pk):
        o = self.occurrence(request, pk)
        saved = {r.student_id: r for r in AttendanceRecord.objects.filter(occurrence=o)}
        students = []
        # ordre alphabétique, comme une liste d'appel
        for e in sorted(self.roster(o), key=lambda e: (e.student.last_name.casefold(), e.student.first_name.casefold())):
            r = saved.get(e.student_id)
            students.append({"id": e.student_id, "registration_number": e.student.registration_number,
                             "first_name": e.student.first_name, "last_name": e.student.last_name,
                             "group": e.atomic_group.code, "status": r.status if r else None, "note": (r.note or "") if r else ""})
        return Response({"occurrence": o.id, "starts_at": o.starts_at, "ends_at": o.ends_at, "students": students,
                         "closed": bool(students) and all(x["status"] for x in students)})

    def put(self, request, pk):
        """Corps : la liste des statuts, ou {students, reason} pour une correction après le délai."""
        o = self.occurrence(request, pk)
        late = isinstance(request.data, dict)
        reason = self.reason_if_late(o, request.data.get("reason") if late else None)
        serializer = AttendanceIn(data=request.data.get("students") if late else request.data, many=True)
        serializer.is_valid(raise_exception=True)
        roster = {e.student_id for e in self.roster(o)}
        given = serializer.validated_data
        ids = [x["student"] for x in given]
        if len(ids) != len(set(ids)) or set(ids) != roster:
            raise Problem(422, "roster", "L'appel doit contenir exactement les étudiants inscrits à cette séance.")
        for row in given:
            AttendanceRecord.objects.update_or_create(occurrence=o, student_id=row["student"], defaults={
                "status": row["status"], "note": row.get("note") or None, "marked_by": request.user.id, "marked_at": timezone.now()
            })
        audit(request, "attendance", "occurrences", o.id, present=sum(x["status"] == "present" for x in given), total=len(given), **({"correction": reason} if reason else {}))
        return self.get(request, pk)


class Execution(TenantView):
    """Constat de réalisation, une fois la séance commencée."""

    def post(self, request, pk):
        s = locked(SessionIdentity, pk, "Séance")
        t = own_teacher(request.user.id)
        o = CourseOccurrence.objects.filter(session=s, version__state="published", status="planned").first()
        if o is None:
            raise Problem(409, "state", "Séance non publiée ou annulée.")
        mine = t and OccurrenceResource.objects.filter(occurrence=o, resource__teacher=t).exists()
        if not mine:
            self.access.require("operations.manage", s.campaign.owner_node_id)
        st = request.data.get("status")
        if st not in ("delivered", "not_delivered"):
            raise Problem(422, "invalid", "Constat attendu : delivered ou not_delivered.")
        if o.starts_at > timezone.now():
            raise Problem(422, "future", "La séance n'a pas commencé.")
        s.execution_status, s.execution_recorded_by, s.execution_recorded_at = st, request.user.id, timezone.now()
        s.save()
        audit(request, "execution", "sessions", s.id, status=st)
        return Response({"session": s.id, "status": st})
