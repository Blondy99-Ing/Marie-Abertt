"""Ce que l'enseignant suit au fil des cours : ses heures et son cahier de texte."""
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response

from control.errors import Problem

from .base import TenantView, audit, get
from .models import CourseOccurrence, LessonLog, OccurrenceResource, SessionIdentity
from .operations import own_teacher
from .perms import rows
from .timetable import Timetable

HOURS = """
WITH mine AS (
  SELECT s.demand_id, s.execution_status, o.status, o.starts_at, o.ends_at, extract(epoch FROM o.ends_at - o.starts_at) / 60 AS mn
  FROM course_occurrences o JOIN timetable_versions v ON v.id = o.version_id AND v.state = 'published' JOIN session_identities s ON s.id = o.session_id
  WHERE EXISTS (SELECT 1 FROM occurrence_resources r JOIN schedulable_resources x ON x.id = r.resource_id WHERE r.occurrence_id = o.id AND x.teacher_id = %(t)s)
), sums AS (
  SELECT demand_id,
    coalesce(sum(mn) FILTER (WHERE status = 'planned' AND execution_status <> 'not_delivered' AND ends_at <= %(now)s), 0)::int AS done,
    coalesce(sum(mn) FILTER (WHERE status = 'planned' AND execution_status = 'delivered'), 0)::int AS confirmed,
    coalesce(sum(mn) FILTER (WHERE status = 'planned' AND execution_status <> 'not_delivered' AND ends_at > %(now)s), 0)::int AS coming,
    coalesce(sum(mn) FILTER (WHERE status = 'cancelled' OR execution_status = 'not_delivered'), 0)::int AS lost
  FROM mine GROUP BY demand_id
), assigned AS (
  SELECT demand_id, sum(assigned_minutes)::int AS minutes FROM teaching_assignments WHERE teacher_id = %(t)s AND status = 'confirmed' GROUP BY demand_id
)
SELECT d.id AS demand, c.code, c.name AS course, m.code AS modality, p.id AS period, p.name AS period_name, p.starts_on, p.ends_on,
  (SELECT string_agg(DISTINCT a.code, ', ') FROM teaching_demand_groups g JOIN teaching_group_members gm USING (teaching_group_id) JOIN atomic_groups a ON a.id = gm.atomic_group_id WHERE g.demand_id = d.id) AS groups,
  asg.minutes AS assigned, coalesce(s.done, 0) AS done, coalesce(s.confirmed, 0) AS confirmed, coalesce(s.coming, 0) AS coming, coalesce(s.lost, 0) AS lost,
  -- heures faites avant EduPlan : à l'enseignant qui porte tout le volume, sinon on ne sait pas à qui
  CASE WHEN asg.minutes >= d.required_minutes THEN d.delivered_before_minutes ELSE 0 END AS before
FROM teaching_demands d JOIN courses c ON c.id = d.course_id JOIN teaching_modalities m ON m.id = d.modality_id JOIN planning_periods p ON p.id = d.planning_period_id
LEFT JOIN sums s ON s.demand_id = d.id LEFT JOIN assigned asg ON asg.demand_id = d.id
WHERE s.demand_id IS NOT NULL OR asg.demand_id IS NOT NULL ORDER BY p.starts_on DESC, c.name, m.code"""


class MyHours(TenantView):
    """Par matière et par période, en minutes : volume confié, fait, programmé, et ce qui reste à programmer. Aucune rémunération."""

    def get(self, request):
        self.access.require_any("timetable.self")
        t = own_teacher(request.user.id)
        if t is None:
            raise Problem(403, "no_teacher", "Aucune fiche d'enseignant n'est liée à ce compte.")
        periods: dict = {}
        for r in rows(HOURS, {"t": t.id, "now": timezone.now()}):
            p = periods.setdefault(r["period"], {"id": r["period"], "name": r["period_name"], "from": r["starts_on"], "to": r["ends_on"], "courses": []})
            done = r["done"] + r["before"]
            # une séance confiée sans affectation (remplacement) : son volume est ce qui est au planning
            total = r["assigned"] if r["assigned"] is not None else done + r["coming"]
            p["courses"].append({"demand": r["demand"], "code": r["code"], "course": r["course"], "modality": r["modality"], "groups": r["groups"] or "", "total": total, "done": done,
                                 "confirmed": r["confirmed"] + r["before"], "coming": r["coming"], "lost": r["lost"], "unplanned": max(0, total - done - r["coming"])})
        return Response(list(periods.values()))


class LogIn(serializers.Serializer):
    content = serializers.CharField(max_length=4000)
    homework = serializers.CharField(max_length=2000, required=False, allow_blank=True, allow_null=True)


def page(x: LessonLog | None) -> dict | None:
    return x and {"content": x.content, "homework": x.homework or "", "at": x.written_at}


class SessionLog(TenantView):
    """Page du cahier de texte d'une séance, écrite par son enseignant ou la scolarité, une fois le cours commencé."""

    def session(self, request, pk) -> tuple[SessionIdentity, CourseOccurrence]:
        s = get(SessionIdentity, pk, "Séance")
        o = CourseOccurrence.objects.filter(session=s, version__state="published", status="planned").first()
        t = own_teacher(request.user.id)
        if o is not None and t and OccurrenceResource.objects.filter(occurrence=o, resource__teacher=t).exists():
            self.access.require_any("attendance.self")
        else:
            self.access.require("operations.manage", s.campaign.owner_node_id)
        if o is None:
            raise Problem(409, "state", "Séance non publiée ou annulée.")
        return s, o

    def out(self, s, o) -> dict:
        last = rows("""SELECT l.content, l.homework, y.starts_at FROM lesson_logs l JOIN session_identities x ON x.id = l.session_id JOIN course_occurrences y ON y.session_id = x.id JOIN timetable_versions v ON v.id = y.version_id AND v.state = 'published'
            WHERE x.demand_id = %(d)s AND y.starts_at < %(a)s ORDER BY y.starts_at DESC LIMIT 1""", {"d": s.demand_id, "a": o.starts_at})
        return {"open": o.starts_at <= timezone.now() and s.execution_status != "not_delivered", "log": page(LessonLog.objects.filter(session=s).first()), "previous": last[0] if last else None}

    def get(self, request, pk):
        return Response(self.out(*self.session(request, pk)))

    def put(self, request, pk):
        s, o = self.session(request, pk)
        if o.starts_at > timezone.now():
            raise Problem(409, "future", "Le cahier de texte se remplit une fois le cours commencé.")
        if s.execution_status == "not_delivered":
            raise Problem(409, "state", "Cette séance est constatée non assurée.")
        d = LogIn(data=request.data)
        d.is_valid(raise_exception=True)
        LessonLog.objects.update_or_create(session=s, defaults={"content": d.validated_data["content"], "homework": (d.validated_data.get("homework") or "").strip() or None, "written_by": request.user.id, "written_at": timezone.now()})
        audit(request, "log", "sessions", s.id)
        return Response(self.out(s, o))


class LessonLogs(Timetable):
    """Cahier de texte d'une période : les séances commencées que l'on peut voir, et leur page si elle est remplie."""

    def get(self, request):
        now = timezone.now()
        found = [o for o in self.rows(request) if o["starts_at"] <= now and o["status"] == "planned"]
        logs = {x.session_id: x for x in LessonLog.objects.filter(session__in=[o["session_id"] for o in found])}
        return Response([{**o, "log": page(logs.get(o["session_id"]))} for o in found])
