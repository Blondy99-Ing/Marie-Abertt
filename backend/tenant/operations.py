"""Absences, changements après publication, constats."""
from itertools import pairwise
from datetime import timedelta

from django.db import models
from django.db.backends.postgresql.psycopg_any import DateTimeTZRange
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response

from control.errors import Problem

from .base import TenantView, audit, get, locked
from .models import ApprovalStep, AttendanceRecord, CalendarPolicy, CalendarTimeSlot, ChangeRequest, CourseOccurrence, OccurrenceGroup, OccurrenceResource, PlanningCampaign, ResourceBlock, SchedulableResource, SessionIdentity, StudentEnrollment, Teacher, TeacherAvailability, TeacherPreference, TeachingDemand, TeachingDemandGroup, TeachingGroupMember, TimetableVersion
from .planning import change, create_steps, cursor, moment, recheck, request_node, resource
from .timetable import occurrences, uuid_of


def impacted(b: ResourceBlock) -> list[dict]:
    """Séances officielles touchées."""
    return occurrences(["v.state = 'published'", "o.status = 'planned'", "tstzrange(o.starts_at, o.ends_at) && %(r)s::tstzrange",
                        "EXISTS (SELECT 1 FROM version_resources(v.id) w WHERE w.occurrence_id = o.id AND w.resource_id = %(x)s)"], {"r": str_range(b), "x": b.resource_id})


def str_range(b):
    return f"[{b.occupied_range.lower.isoformat()},{b.occupied_range.upper.isoformat()})"


def view(b: ResourceBlock) -> dict:
    return {"id": b.id, "resource": b.resource_id, "kind": b.block_kind, "from": b.occupied_range.lower, "to": b.occupied_range.upper, "reason": b.reason, "state": b.state}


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
        return Response({**view(x), "impacted": impacted(x)}, status=201)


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
        audit(request, action, "resource-blocks", b.id)
        return Response(view(b))


def change_view(c: ChangeRequest) -> dict:
    return {"id": c.id, "kind": c.request_kind, "session": c.session_id, "demand": c.demand_id, "reason": c.reason, "proposed": c.proposed_changes, "status": c.status, "requested_by": c.requested_by, "result_version": c.result_version_id,
            "steps": list(ApprovalStep.objects.filter(change_request=c).order_by("step_order").values("id", "step_order", "role__code", "decision", "comment"))}


class Changes(TenantView):
    def get(self, request):
        qs = ChangeRequest.objects.order_by("-created_at")
        if self.access.nodes("operations.manage") is False and self.access.nodes("planning.approve") is False:
            self.access.require_any("changes.request")
            qs = qs.filter(requested_by=request.user.id)
        return Response([change_view(c) for c in qs[:200]])

    def post(self, request):
        self.access.require_any("changes.request")
        d = request.data
        kind, reason = d.get("kind"), str(d.get("reason", "")).strip()
        if kind not in ("move", "cancel", "replace", "makeup", "add") or not reason:
            raise Problem(422, "invalid", "Nature et motif obligatoires.")
        prop = d.get("proposed", {})
        if not isinstance(prop, dict):
            raise Problem(422, "invalid", "« proposed » doit être un objet.")
        kw: dict = {}
        if kind in ("makeup", "add"):
            kw["demand"] = get(TeachingDemand, uuid_of(d.get("demand")), "Besoin")
            if d.get("session"):
                kw["session"] = get(SessionIdentity, uuid_of(d["session"]), "Séance")
        else:
            kw["session"] = get(SessionIdentity, uuid_of(d.get("session")), "Séance")
        if self.access.nodes("operations.manage") is False:
            # un enseignant ne demande que pour ses propres séances ou besoins
            t = own_teacher(request.user.id)
            mine = t and (OccurrenceResource.objects.filter(occurrence__session=kw.get("session"), resource__teacher=t).exists() if kw.get("session") else
                          cursor_exists("SELECT 1 FROM teaching_assignments WHERE demand_id = %s AND teacher_id = %s AND status = 'confirmed'", (kw["demand"].id, t.id)))
            if not mine:
                raise Problem(403, "forbidden", "Vous ne pouvez demander un changement que pour vos séances.")
        check_proposal(kind, prop)
        c = ChangeRequest.objects.create(request_kind=kind, reason=reason[:2000], proposed_changes=prop, requested_by=request.user.id, status="submitted", submitted_at=timezone.now(), **kw)
        create_steps("change", change_request=c)
        audit(request, "request", "change-requests", c.id, nature=kind)
        return Response(change_view(c), status=201)


def cursor_exists(sql, params) -> bool:
    with cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchone() is not None


FIELDS = {"move": ({"starts_at"}, {"ends_at", "room"}), "cancel": (set(), set()), "replace": (set(), {"teacher", "room"}), "makeup": ({"starts_at", "ends_at", "room", "teacher"}, set()), "add": ({"starts_at", "ends_at", "room", "teacher"}, set())}


def check_proposal(kind: str, p: dict) -> None:
    need, may = FIELDS[kind]
    if not need <= set(p) or not set(p) <= need | may or (kind == "replace" and not p):
        raise Problem(422, "invalid", f"Proposition attendue : {', '.join(sorted(need | may)) or 'aucune'}.")
    for k in ("starts_at", "ends_at"):
        if k in p:
            moment(p[k])
    for k in ("room", "teacher"):
        if k in p:
            resource(k, p[k])


class ChangeAction(TenantView):
    """draft : applique la demande approuvée dans une version de travail. apply : la clôt une fois cette version publiée."""

    def post(self, request, pk, action):
        c = locked(ChangeRequest, pk, "Demande")
        self.access.require("planning.manage", request_node(c))
        if c.status != "approved":
            raise Problem(409, "state", "Demande non approuvée.")
        if action == "draft":
            return self.draft(request, c)
        if action == "apply":
            v = get(TimetableVersion, uuid_of(request.data.get("version")), "Version")
            if v.state not in ("published", "superseded"):
                raise Problem(409, "state", "Publiez d'abord la version.")
            if c.session_id and v.campaign_id != c.session.campaign_id:
                raise Problem(422, "invalid", "Version d'une autre campagne.")
            c.status, c.result_version = "applied", v
            c.save()
            audit(request, "apply", "change-requests", c.id)
            return Response(change_view(c))
        raise Problem(404, "not_found", "Action inconnue.")

    def draft(self, request, c):
        camp = c.session.campaign if c.session_id else PlanningCampaign.objects.filter(period_id=c.demand.planning_period_id).order_by("created_at").first()
        pub = TimetableVersion.objects.filter(campaign=camp, state="published").first()
        if pub is None:
            raise Problem(409, "state", "Aucune version publiée à modifier.")
        with cursor() as cur:
            cur.execute("SELECT fork_version(%s, %s)", (pub.id, request.user.id))
            new = cur.fetchone()[0]
        p = c.proposed_changes
        if c.request_kind in ("makeup", "add"):
            s = SessionIdentity.objects.create(campaign=camp, demand=c.demand, origin="makeup" if c.request_kind == "makeup" else "manual", replaces_session=c.session if c.session_id else None)
            o = CourseOccurrence.objects.create(version_id=new, session=s, starts_at=moment(p["starts_at"]), ends_at=moment(p["ends_at"]))
            OccurrenceGroup.objects.bulk_create([OccurrenceGroup(occurrence=o, teaching_group_id=g) for g in TeachingDemandGroup.objects.filter(demand=c.demand).values_list("teaching_group_id", flat=True)])
            OccurrenceResource.objects.create(occurrence=o, resource=resource("teacher", p["teacher"]), role="lead")
            OccurrenceResource.objects.create(occurrence=o, resource=resource("room", p["room"]), role="room")
        else:
            o = CourseOccurrence.objects.filter(version_id=new, session=c.session).first()
            if o is None:
                raise Problem(409, "state", "Cette séance n'est plus dans la version publiée.")
            change(o, {"status": "cancelled"} if c.request_kind == "cancel" else dict(p))
        TimetableVersion.objects.filter(id=new).update(label=f"Demande {c.request_kind}")
        audit(request, "draft", "change-requests", c.id, version=str(new))
        return Response({"version": new, "conflicts": [x for x in recheck(new) if x["resolved_at"] is None]}, status=201)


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
        return Response({"available": [{"weekday": a.weekday, "start": a.time_start, "end": a.time_end, "valid_from": a.valid_from, "valid_to": a.valid_to} for a in TeacherAvailability.objects.filter(teacher=t, effect="available").order_by("weekday", "time_start")],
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
        now = timezone.now()
        if o.starts_at - timedelta(minutes=15) <= now <= o.ends_at + timedelta(hours=2):
            return None
        if now < o.starts_at or not self.access.has("operations.manage", o.version.campaign.owner_node_id):
            raise Problem(409, "attendance_window", "L'appel est ouvert 15 minutes avant le cours et jusqu'à 2 heures après sa fin. Ensuite, demandez une correction à la scolarité.")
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
