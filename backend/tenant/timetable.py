"""Lecture du planning officiel."""
import csv
import io
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.http import HttpResponse
from django.utils.dateparse import parse_date
from rest_framework.response import Response

from control.errors import Problem
from control.tenancy import current

from .base import TenantView
from .perms import rows

SELECT = """
SELECT o.id, o.session_id, o.version_id, o.starts_at, o.ends_at, o.status, o.is_locked, s.demand_id, s.origin, s.execution_status, c.code AS course_code, c.name AS course, m.code AS modality,
  (SELECT jsonb_agg(jsonb_build_object('id', t.id, 'name', concat_ws(' ', t.title, t.last_name, t.first_name), 'role', r.role) ORDER BY r.role DESC) FROM occurrence_resources r JOIN schedulable_resources x ON x.id = r.resource_id JOIN teachers t ON t.id = x.teacher_id WHERE r.occurrence_id = o.id) AS teachers,
  (SELECT jsonb_agg(jsonb_build_object('id', q.id, 'code', q.code)) FROM occurrence_resources r JOIN schedulable_resources x ON x.id = r.resource_id JOIN rooms q ON q.id = x.room_id WHERE r.occurrence_id = o.id) AS rooms,
  (SELECT jsonb_agg(DISTINCT jsonb_build_object('id', a.id, 'code', a.code)) FROM occurrence_groups g JOIN teaching_group_members gm USING (teaching_group_id) JOIN atomic_groups a ON a.id = gm.atomic_group_id WHERE g.occurrence_id = o.id) AS groups
FROM course_occurrences o JOIN timetable_versions v ON v.id = o.version_id JOIN session_identities s ON s.id = o.session_id JOIN teaching_demands d ON d.id = s.demand_id JOIN courses c ON c.id = d.course_id JOIN teaching_modalities m ON m.id = d.modality_id
"""
GROUP = "EXISTS (SELECT 1 FROM occurrence_groups g JOIN teaching_group_members gm USING (teaching_group_id) WHERE g.occurrence_id = o.id AND gm.atomic_group_id = ANY(%(groups)s))"
TEACHER = "EXISTS (SELECT 1 FROM occurrence_resources r JOIN schedulable_resources x ON x.id = r.resource_id WHERE r.occurrence_id = o.id AND x.teacher_id = %(teacher)s)"
ROOM = "EXISTS (SELECT 1 FROM occurrence_resources r JOIN schedulable_resources x ON x.id = r.resource_id WHERE r.occurrence_id = o.id AND x.room_id = %(room)s)"


def occurrences(where: list[str], p: dict, limit: int = 2000) -> list[dict]:
    import json
    out = rows(SELECT + " WHERE " + " AND ".join(where) + " ORDER BY o.starts_at, c.code, o.id LIMIT %(limit)s", {**p, "limit": limit + 1})
    if len(out) > limit:
        raise Problem(422, "too_many", "Trop de séances : réduisez la période ou filtrez.")
    for r in out:
        for k in ("teachers", "rooms", "groups"):
            r[k] = json.loads(r[k]) if isinstance(r[k], str) else r[k] or []
    return out


def uuid_of(v):
    from uuid import UUID
    try:
        return UUID(str(v))
    except ValueError:
        raise Problem(422, "invalid", "Identifiant incorrect.")


def filters(request) -> tuple[list[str], dict]:
    q, where, p = request.query_params, [], {}
    for key, cond in (("teacher", TEACHER), ("room", ROOM)):
        if q.get(key):
            where.append(cond)
            p[key] = uuid_of(q[key])
    if q.get("group"):
        where.append(GROUP)
        p["groups"] = [uuid_of(q["group"])]
    tz = ZoneInfo(current().timezone)
    for key, cond in (("from", "o.starts_at >= %(a)s"), ("to", "o.starts_at < %(b)s")):
        if q.get(key):
            try:
                d = parse_date(q[key])
            except ValueError:
                d = None
            if d is None:
                raise Problem(422, "invalid", "Date attendue : AAAA-MM-JJ.")
            t = datetime(d.year, d.month, d.day, tzinfo=tz)
            p["a" if key == "from" else "b"] = t if key == "from" else t + timedelta(days=1)
            where.append(cond)
    return where, p


class Timetable(TenantView):
    def rows(self, request):
        where, p = filters(request)
        where.append("v.state = 'published'")
        nodes = self.access.nodes("timetable.read")
        if nodes is not False:
            if nodes is not None:
                where.append("EXISTS (SELECT 1 FROM planning_campaigns k WHERE k.id = v.campaign_id AND k.owner_node_id = ANY(%(nodes)s))")
                p["nodes"] = list(nodes)
        else:
            # enseignant ou apprenant : uniquement ses séances, quels que soient les filtres demandés
            self.access.require_any("timetable.self")
            where.append("""(EXISTS (SELECT 1 FROM occurrence_resources r JOIN schedulable_resources x ON x.id = r.resource_id JOIN teachers t ON t.id = x.teacher_id WHERE r.occurrence_id = o.id AND t.global_user_id = %(me)s)
              OR EXISTS (SELECT 1 FROM occurrence_groups g JOIN teaching_group_members gm USING (teaching_group_id) JOIN student_group_access s2 ON s2.atomic_group_id = gm.atomic_group_id
                 WHERE g.occurrence_id = o.id AND s2.global_user_id = %(me)s AND s2.valid_from <= current_date AND (s2.valid_to IS NULL OR s2.valid_to >= current_date)))""")
            p["me"] = request.user.id
        return occurrences(where, p)

    def get(self, request):
        return Response(self.rows(request))


def safe(v) -> str:
    """Neutralise l'injection de formule à l'ouverture dans un tableur."""
    s = str(v)
    return "'" + s if s[:1] in ("=", "+", "-", "@", chr(9), chr(13)) else s


class TimetableCsv(Timetable):
    def get(self, request):
        tz, buf = ZoneInfo(current().timezone), io.StringIO()
        w = csv.writer(buf, delimiter=";")
        w.writerow(["Date", "Début", "Fin", "Matière", "Type", "Enseignants", "Salle", "Groupes", "État"])
        for r in self.rows(request):
            a, b = r["starts_at"].astimezone(tz), r["ends_at"].astimezone(tz)
            w.writerow([safe(x) for x in (a.strftime("%d/%m/%Y"), a.strftime("%H:%M"), b.strftime("%H:%M"), r["course"], r["modality"], ", ".join(t["name"] for t in r["teachers"]), ", ".join(q["code"] for q in r["rooms"]), ", ".join(g["code"] for g in r["groups"]), "Annulée" if r["status"] == "cancelled" else "Prévue")])
        resp = HttpResponse(chr(0xFEFF) + buf.getvalue(), content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = 'attachment; filename="emploi-du-temps.csv"'
        return resp
