"""Étudiants et présences vus par l'établissement : inscription d'une liste, suivi des appels."""
from datetime import timedelta

from django.conf import settings
from django.db.models import Q
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import serializers
from rest_framework.response import Response

from control.errors import Problem

from .base import TenantView, audit, get
from .models import AtomicGroup, Student, StudentEnrollment
from .perms import rows
from .timetable import filters, occurrences, uuid_of
from .users import call_window


class StudentRow(serializers.Serializer):
    registration_number = serializers.CharField(max_length=80)
    last_name = serializers.CharField(max_length=120)
    first_name = serializers.CharField(max_length=120)
    email = serializers.EmailField(max_length=254, required=False, allow_blank=True, allow_null=True)


class StudentImport(TenantView):
    """Inscrit une liste dans un groupe. Tout ou rien : la moindre ligne fausse est signalée et rien n'est écrit."""

    def post(self, request):
        self.access.require("academics.manage")
        group = get(AtomicGroup, uuid_of(request.data.get("group")), "Groupe")
        try:
            start = parse_date(str(request.data.get("valid_from", "")))
        except ValueError:
            start = None
        if start is None:
            raise Problem(422, "invalid", "Date d'inscription attendue : AAAA-MM-JJ.")
        data = request.data.get("rows")
        if not isinstance(data, list) or not data:
            raise Problem(422, "invalid", "Aucun étudiant à inscrire.")
        if len(data) > settings.IMPORT_MAX_ROWS:
            raise Problem(422, "too_many", f"Plus de {settings.IMPORT_MAX_ROWS} lignes.")
        s = StudentRow(data=data, many=True)
        s.is_valid()
        labels = {"registration_number": "matricule", "last_name": "nom", "first_name": "prénom", "email": "courriel"}
        errors: dict[int, list[str]] = {}
        for i, e in enumerate(s.errors):
            if e:
                errors[i] = [f"{labels.get(k, k)} : {v[0]}" for k, v in e.items()] if isinstance(e, dict) and "non_field_errors" not in e else ["ligne illisible"]
        given = [d if isinstance(d, dict) else {} for d in data]
        numbers = [str(d.get("registration_number") or "").strip() for d in given]
        known = {x.registration_number: x for x in Student.objects.filter(registration_number__in=numbers)}
        # un étudiant suit un seul groupe élémentaire à la fois : sinon il serait attendu dans deux séances
        active = {e.student_id: e.atomic_group.code for e in StudentEnrollment.objects.select_related("atomic_group").filter(student__in=known.values()).filter(Q(valid_to__isnull=True) | Q(valid_to__gte=start))}
        seen: set[str] = set()
        for i, n in enumerate(numbers):
            if n and n.lower() in seen:
                errors.setdefault(i, []).append("matricule en double dans la liste")
            seen.add(n.lower())
            if n in known and known[n].id in active:
                errors.setdefault(i, []).append(f"déjà inscrit dans {active[known[n].id]}")
        if errors:
            raise Problem(422, "rows", f"{len(errors)} ligne(s) à corriger : rien n'a été enregistré.",
                          {"rows": [{"row": i + 1, "registration_number": numbers[i], "errors": errors[i]} for i in sorted(errors)]})
        created = [Student(registration_number=d["registration_number"], last_name=d["last_name"], first_name=d["first_name"], email=d.get("email") or None, status="active")
                   for d in s.validated_data if d["registration_number"] not in known]
        Student.objects.bulk_create(created)
        everyone = [*created, *known.values()]
        StudentEnrollment.objects.bulk_create([StudentEnrollment(student=x, atomic_group=group, valid_from=start) for x in everyone])
        audit(request, "enroll", "atomic-groups", group.id, created=len(created), enrolled=len(everyone))
        return Response({"created": len(created), "enrolled": len(everyone)}, status=201)


# mêmes règles que la feuille d'appel (operations.Attendance.roster)
EXPECTED = """
SELECT o.id, count(DISTINCT e.student_id) AS n FROM course_occurrences o
JOIN occurrence_groups g ON g.occurrence_id = o.id JOIN teaching_group_members gm USING (teaching_group_id)
JOIN student_enrollments e ON e.atomic_group_id = gm.atomic_group_id AND e.valid_from <= (o.starts_at AT TIME ZONE 'UTC')::date AND (e.valid_to IS NULL OR e.valid_to >= (o.starts_at AT TIME ZONE 'UTC')::date)
JOIN students s ON s.id = e.student_id AND s.status = 'active'
WHERE o.id = ANY(%(ids)s) GROUP BY o.id"""
MARKED = """
SELECT occurrence_id AS id, count(*) FILTER (WHERE status = 'present') AS present, count(*) FILTER (WHERE status = 'absent') AS absent
FROM attendance_records WHERE occurrence_id = ANY(%(ids)s) GROUP BY occurrence_id"""
ABSENCES = """
SELECT s.id, s.registration_number, s.last_name, s.first_name, count(*) AS sessions, count(*) FILTER (WHERE r.status = 'absent') AS absent,
  coalesce(sum(extract(epoch FROM o.ends_at - o.starts_at) / 60) FILTER (WHERE r.status = 'absent'), 0)::int AS missed_minutes
FROM attendance_records r JOIN students s ON s.id = r.student_id JOIN course_occurrences o ON o.id = r.occurrence_id
WHERE r.occurrence_id = ANY(%(ids)s) GROUP BY s.id HAVING count(*) FILTER (WHERE r.status = 'absent') > 0
ORDER BY absent DESC, s.last_name, s.first_name LIMIT 200"""


class AttendanceOverview(TenantView):
    """Séances publiées d'une période et état de leur appel."""

    def get(self, request):
        nodes = self.access.nodes("operations.manage")
        self.access.require_any("operations.manage")
        where, p = filters(request)
        if "a" not in p or "b" not in p:
            raise Problem(422, "invalid", "Indiquez une période : from et to.")
        where.append("v.state = 'published'")
        if nodes is not None:
            where.append("EXISTS (SELECT 1 FROM planning_campaigns k WHERE k.id = v.campaign_id AND k.owner_node_id = ANY(%(nodes)s))")
            p["nodes"] = list(nodes)
        out = occurrences(where, p)
        ids = {"ids": [o["id"] for o in out]}
        expected = {r["id"]: r["n"] for r in rows(EXPECTED, ids)}
        marked = {r["id"]: r for r in rows(MARKED, ids)}
        now, (opens, closes) = timezone.now(), call_window()
        for o in out:
            m = marked.get(o["id"], {"present": 0, "absent": 0})
            n = expected.get(o["id"], 0)
            o.update(expected=n, present=m["present"], absent=m["absent"])
            o["attendance"] = ("cancelled" if o["status"] == "cancelled" else "done" if n and m["present"] + m["absent"] >= n else "empty" if not n
                               else "upcoming" if now < o["starts_at"] - timedelta(minutes=opens) else "open" if now <= o["ends_at"] + timedelta(minutes=closes) else "missing")
        return Response({"sessions": out, "absences": rows(ABSENCES, ids)})
