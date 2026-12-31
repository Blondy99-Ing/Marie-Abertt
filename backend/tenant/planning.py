"""Campagnes, diagnostic, calcul, versions, approbation, publication."""
import json
from dataclasses import asdict
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import connections
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import serializers
from rest_framework.response import Response

from control.errors import Problem
from control.tenancy import current
from eduplan_solver import pipeline
from eduplan_solver.diagnose import diagnose
from eduplan_solver.solver import PROFILES

from . import notify
from .base import TenantView, audit, get, locked, on_commit
from .models import ApprovalStep, ChangeRequest, CourseOccurrence, OccurrenceResource, PlanningCampaign, PlanningCampaignGroup, PlanningConflict, PlanningRun, PlanningScope, Role, SchedulableResource, TimetableVersion
from .perms import rows
from .timetable import filters, occurrences, uuid_of


def today():
    return timezone.now().astimezone(ZoneInfo(current().timezone)).date()


def effective_date(c: PlanningCampaign):
    """Premier jour planifiable ; refuse une date déjà atteinte, car le passé ne se publie pas (RG-20, RG-25)."""
    eff = max(c.period.starts_on, c.effective_from or c.period.starts_on)
    if eff <= today():
        raise Problem(422, "effective_date", "La période a commencé : choisissez une date d'effet future pour cette campagne.", {"today": today().isoformat(), "period": [c.period.starts_on.isoformat(), c.period.ends_on.isoformat()]})
    return eff


def cursor():
    return connections[current().alias].cursor()


def read(campaign: PlanningCampaign, base=None, fresh: bool = False):
    try:
        with cursor() as cur:
            return pipeline.read_instance(cur, campaign.id, base=base, fresh=fresh)
    except ValueError as exc:
        raise Problem(422, "input", str(exc))
    except TypeError:
        raise Problem(422, "calendar", "Aucun calendrier applicable à la racine.")


class Freeze(TenantView):
    """Résout le ciblage en groupes élémentaires et le fige."""

    def get(self, request, pk):
        c = get(PlanningCampaign, pk, "Campagne")
        self.access.require("planning.read", c.owner_node_id)
        return Response({"groups": list(PlanningCampaignGroup.objects.filter(campaign=c).values_list("atomic_group_id", flat=True))})

    def post(self, request, pk):
        c = locked(PlanningCampaign, pk, "Campagne")
        self.access.require("planning.manage", c.owner_node_id)
        if c.status not in ("draft", "review"):
            raise Problem(409, "state", "Campagne en cours de calcul ou close.")
        sel = """SELECT a.id FROM planning_scopes s JOIN cohorts k ON (s.cohort_id = k.id OR s.program_id = (SELECT program_id FROM program_versions WHERE id = k.program_version_id)
              OR k.owner_node_id IN (WITH RECURSIVE t AS (SELECT s.node_id AS id UNION SELECT n.id FROM organization_nodes n JOIN t ON n.parent_id = t.id) SELECT id FROM t))
            JOIN atomic_groups a ON a.cohort_id = k.id WHERE s.campaign_id = %(c)s AND s.scope_mode = %(m)s
            UNION SELECT gm.atomic_group_id FROM planning_scopes s JOIN teaching_group_members gm ON gm.teaching_group_id = s.teaching_group_id WHERE s.campaign_id = %(c)s AND s.scope_mode = %(m)s"""
        inc = {r["id"] for r in rows(sel, {"c": c.id, "m": "include"})}
        exc = {r["id"] for r in rows(sel, {"c": c.id, "m": "exclude"})}
        got = inc - exc
        if not got:
            raise Problem(422, "empty", "Aucun groupe dans ce périmètre." if PlanningScope.objects.filter(campaign=c).exists() else "Définissez d'abord le périmètre.")
        PlanningCampaignGroup.objects.filter(campaign=c).delete()
        PlanningCampaignGroup.objects.bulk_create([PlanningCampaignGroup(campaign=c, atomic_group_id=g) for g in got])
        audit(request, "freeze", "campaigns", c.id, groups=len(got))
        return Response({"groups": len(got)})


class DiagnosticView(TenantView):
    def get(self, request, pk):
        c = get(PlanningCampaign, pk, "Campagne")
        self.access.require("planning.read", c.owner_node_id)
        inst = read(c)
        found = [asdict(d) for d in diagnose(inst)]
        return Response({"demands": len(inst.demands), "groups": len(inst.groups), "weeks": inst.calendar.weeks, "effective_from": inst.meta["effective"], "started": inst.meta["effective"] <= today().isoformat(), "blocking": sum(f["severity"] == "error" for f in found), "findings": found,
                         "labels": {d.id: {"label": d.label, "minutes": d.minutes} for d in inst.demands.values()}})


class RunIn(serializers.Serializer):
    idempotency_key = serializers.CharField(max_length=100)
    time_limit = serializers.IntegerField(min_value=5, max_value=settings.RUN_MAX_SECONDS, default=120)
    profiles = serializers.ListField(child=serializers.ChoiceField(list(PROFILES)), min_length=1, max_length=3, default=list(PROFILES))
    # partir d'une version (ses séances verrouillées restent, le reste bouge le moins possible) ; par défaut la publiée
    base_version = serializers.UUIDField(required=False, allow_null=True)
    fresh = serializers.BooleanField(default=False)


def run_view(r: PlanningRun) -> dict:
    return {"id": r.id, "campaign": r.campaign_id, "status": r.status, "started_at": r.started_at, "finished_at": r.finished_at, "diagnostic": r.diagnostic,
            "versions": list(TimetableVersion.objects.filter(run=r).order_by("version_no").values("id", "version_no", "label", "state", "objective_value", "coverage"))}


class Runs(TenantView):
    def get(self, request, pk):
        c = get(PlanningCampaign, pk, "Campagne")
        self.access.require("planning.read", c.owner_node_id)
        return Response([run_view(r) for r in PlanningRun.objects.filter(campaign=c).order_by("-created_at")[:50]])

    def post(self, request, pk):
        from .tasks import solve_run
        c = locked(PlanningCampaign, pk, "Campagne")
        self.access.require("planning.manage", c.owner_node_id)
        s = RunIn(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        old = PlanningRun.objects.filter(campaign=c, idempotency_key=d["idempotency_key"]).first()
        if old:
            return Response(run_view(old))
        if c.status == "closed":
            raise Problem(409, "state", "Campagne close.")
        if PlanningRun.objects.filter(campaign=c, status__in=["queued", "running"]).exists():
            raise Problem(409, "running", "Un calcul est déjà en cours pour cette campagne.")
        effective_date(c)
        if d.get("base_version") and not TimetableVersion.objects.filter(id=d["base_version"], campaign=c).exists():
            raise Problem(422, "base_version", "Cette version n'appartient pas à la campagne.")
        inst = read(c, d.get("base_version"), d["fresh"])
        if not inst.demands:
            raise Problem(422, "empty", "Aucun besoin à planifier dans ce périmètre.")
        with cursor() as cur:
            run = pipeline.create_run(cur, inst, c.id, d["time_limit"], request.user.id, d["idempotency_key"])
        PlanningCampaign.objects.filter(id=c.id).update(status="running")
        audit(request, "run", "campaigns", c.id, run=str(run))
        tenant, args = str(current().id), (d["profiles"], d["time_limit"])
        on_commit(lambda: solve_run.delay(tenant, str(run), *args))
        return Response(run_view(PlanningRun.objects.get(id=run)), status=202)


class RunDetail(TenantView):
    def get(self, request, pk):
        r = get(PlanningRun, pk, "Calcul")
        self.access.require("planning.read", r.campaign.owner_node_id)
        return Response(run_view(r))


# ── versions ─────────────────────────────────────────────────────
def version_for(view, pk, perm, lock=False) -> TimetableVersion:
    v = (locked if lock else get)(TimetableVersion, pk, "Version")
    view.access.require(perm, v.campaign.owner_node_id)
    return v


def need_draft(v: TimetableVersion) -> None:
    if v.state != "draft":
        raise Problem(409, "state", "Seul un brouillon se modifie.", {"state": v.state})


def recheck(version_id) -> list[dict]:
    """Recalcule les conflits d'une version. Une dérogation déjà accordée est conservée."""
    p = {"v": version_id}
    with cursor() as cur:
        cur.execute("DELETE FROM planning_conflicts WHERE version_id = %(v)s AND resolved_at IS NULL", p)
        # le rôle applicatif n'a pas le droit de créer des tables temporaires : une seule requête
        cur.execute("""
          WITH w AS MATERIALIZED (SELECT * FROM version_resources(%(v)s)),
          f AS (
          SELECT DISTINCT a.occurrence_id, NULL::uuid AS demand_id, 'resource_overlap' AS code, jsonb_build_object('resource', a.resource_id, 'with', b.session_id) AS details, 'error' AS severity
            FROM w a JOIN w b ON a.resource_id = b.resource_id AND a.occurrence_id <> b.occurrence_id AND a.occupied_range && b.occupied_range
          UNION ALL SELECT DISTINCT a.occurrence_id, NULL::uuid, 'official_overlap', jsonb_build_object('resource', a.resource_id, 'with', r.session_id), 'error'
            FROM w a JOIN active_resource_reservations r ON r.resource_id = a.resource_id AND r.status = 'active' AND r.occupied_range && a.occupied_range JOIN session_identities s ON s.id = r.session_id
            WHERE s.campaign_id <> (SELECT campaign_id FROM timetable_versions WHERE id = %(v)s)
          UNION ALL SELECT DISTINCT a.occurrence_id, NULL::uuid, 'resource_blocked', jsonb_build_object('resource', a.resource_id, 'block', k.id, 'reason', k.reason),
            -- déjà publiée telle quelle : à traiter, mais sans bloquer un changement sans rapport
            CASE WHEN EXISTS (SELECT 1 FROM active_resource_reservations z WHERE z.session_id = a.session_id AND z.resource_id = a.resource_id AND z.occupied_range = a.occupied_range AND z.status = 'active') THEN 'warning' ELSE 'error' END
            FROM w a JOIN resource_blocks k ON k.resource_id = a.resource_id AND k.state <> 'cancelled' AND k.occupied_range && a.occupied_range
          UNION ALL SELECT o.id, NULL::uuid, 'room_capacity', jsonb_build_object('room', m.code, 'capacity', m.capacity, 'size', z.n), 'error'
            FROM course_occurrences o JOIN occurrence_resources r ON r.occurrence_id = o.id JOIN schedulable_resources x ON x.id = r.resource_id JOIN rooms m ON m.id = x.room_id
            CROSS JOIN LATERAL (SELECT sum(q.size_estimate) n FROM (SELECT DISTINCT a.id, a.size_estimate FROM occurrence_groups g JOIN teaching_group_members gm USING (teaching_group_id) JOIN atomic_groups a ON a.id = gm.atomic_group_id WHERE g.occurrence_id = o.id) q) z
            WHERE o.version_id = %(v)s AND o.status = 'planned' AND m.capacity < z.n
          UNION ALL SELECT NULL::uuid, d.id, 'demand_unplaced', jsonb_build_object('required', d.required_minutes - d.delivered_before_minutes, 'placed', COALESCE(z.n, 0)), 'error'
            FROM timetable_versions v JOIN planning_campaigns c ON c.id = v.campaign_id JOIN teaching_demands d ON d.planning_period_id = c.period_id AND d.status = 'ready'
            LEFT JOIN LATERAL (SELECT sum(extract(epoch FROM o.ends_at - o.starts_at) / 60)::int n FROM course_occurrences o JOIN session_identities s ON s.id = o.session_id WHERE o.version_id = v.id AND o.status = 'planned' AND s.demand_id = d.id) z ON true
            WHERE v.id = %(v)s AND COALESCE(z.n, 0) < d.required_minutes - d.delivered_before_minutes
              AND NOT EXISTS (SELECT 1 FROM teaching_demand_groups g JOIN teaching_group_members gm USING (teaching_group_id) WHERE g.demand_id = d.id AND gm.atomic_group_id NOT IN (SELECT atomic_group_id FROM planning_campaign_groups WHERE campaign_id = c.id)))
          INSERT INTO planning_conflicts(version_id, occurrence_id, demand_id, constraint_code, severity, source, details)
          SELECT %(v)s, f.occurrence_id, f.demand_id, f.code, f.severity, 'validation', f.details FROM f
          WHERE NOT EXISTS (SELECT 1 FROM planning_conflicts x WHERE x.version_id = %(v)s AND x.resolved_at IS NOT NULL AND x.constraint_code = f.code AND x.occurrence_id IS NOT DISTINCT FROM f.occurrence_id AND x.demand_id IS NOT DISTINCT FROM f.demand_id AND x.details = f.details)
            -- dérogation déjà accordée pour le même manque dans une version publiée de la campagne
            AND NOT (f.code = 'demand_unplaced' AND EXISTS (SELECT 1 FROM planning_conflicts x JOIN timetable_versions y ON y.id = x.version_id WHERE y.state IN ('published', 'superseded') AND y.campaign_id = (SELECT campaign_id FROM timetable_versions WHERE id = %(v)s)
              AND x.resolved_at IS NOT NULL AND x.constraint_code = f.code AND x.demand_id = f.demand_id AND x.details = f.details))""", p)
    return conflicts(version_id)


def conflicts(version_id) -> list[dict]:
    out = rows("""
      SELECT p.id, p.severity, p.source, p.occurrence_id, p.demand_id, p.constraint_code, p.details, p.resolved_at, o.starts_at,
        c.name || ' (' || m.code || ')' AS subject, coalesce(nullif(concat_ws(' ', t.title, t.last_name), ''), q.code, a.code) AS resource
      FROM planning_conflicts p LEFT JOIN course_occurrences o ON o.id = p.occurrence_id LEFT JOIN session_identities s ON s.id = o.session_id
      LEFT JOIN teaching_demands d ON d.id = coalesce(p.demand_id, s.demand_id) LEFT JOIN courses c ON c.id = d.course_id LEFT JOIN teaching_modalities m ON m.id = d.modality_id
      LEFT JOIN schedulable_resources x ON x.id::text = p.details ->> 'resource' LEFT JOIN teachers t ON t.id = x.teacher_id LEFT JOIN rooms q ON q.id = x.room_id LEFT JOIN atomic_groups a ON a.id = x.atomic_group_id
      WHERE p.version_id = %(v)s ORDER BY p.severity, p.constraint_code, o.starts_at, p.id LIMIT 1000""", {"v": version_id})
    for r in out:
        r["details"] = json.loads(r["details"]) if isinstance(r["details"], str) else r["details"]
    return out


class VersionDetail(TenantView):
    def get(self, request, pk):
        v = version_for(self, pk, "planning.read")
        return Response({"id": v.id, "campaign": v.campaign_id, "version_no": v.version_no, "label": v.label, "state": v.state, "run": v.run_id, "based_on": v.based_on_version_id, "objective": v.objective_value, "coverage": v.coverage, "published_at": v.published_at,
                         "open_conflicts": PlanningConflict.objects.filter(version=v, resolved_at=None, severity="error").count(), "occurrences": CourseOccurrence.objects.filter(version=v).count(),
                         "steps": list(ApprovalStep.objects.filter(version=v).order_by("step_order").values("id", "step_order", "role__code", "decision", "decided_by", "decided_at", "comment"))})


class VersionOccurrences(TenantView):
    def get(self, request, pk):
        v = version_for(self, pk, "planning.read")
        where, p = filters(request)
        return Response(occurrences([*where, "o.version_id = %(v)s"], {**p, "v": v.id}))


class VersionConflicts(TenantView):
    def get(self, request, pk):
        return Response(conflicts(version_for(self, pk, "planning.read").id))

    def post(self, request, pk):
        v = version_for(self, pk, "planning.manage", lock=True)
        need_draft(v)
        return Response(recheck(v.id))


class ConflictWaive(TenantView):
    """Dérogation motivée, pour un volume incomplet seulement. Une collision ne se déroge pas : la base la refuserait."""

    def post(self, request, pk):
        c = locked(PlanningConflict, pk, "Conflit")
        self.access.require("planning.approve", c.version.campaign.owner_node_id)
        reason = str(request.data.get("reason", "")).strip()
        if c.constraint_id != "demand_unplaced":
            raise Problem(422, "not_waivable", "Ce conflit doit être corrigé.")
        if not reason:
            raise Problem(422, "reason", "Motif obligatoire.")
        c.resolved_at = timezone.now()
        c.save()
        audit(request, "waive", "conflicts", c.id, reason=reason[:500])
        return Response({"id": c.id, "resolved_at": c.resolved_at})


class VersionAction(TenantView):
    """fork, submit, reopen, publish."""

    def post(self, request, pk, action):
        fn = {"fork": self.fork, "submit": self.submit, "reopen": self.reopen, "publish": self.publish}.get(action)
        if fn is None:
            raise Problem(404, "not_found", "Action inconnue.")
        return fn(request, pk)

    def fork(self, request, pk):
        v = version_for(self, pk, "planning.manage")
        if v.state != "published":
            raise Problem(409, "state", "Une version de travail part de la version publiée.")
        with cursor() as cur:
            cur.execute("SELECT fork_version(%s, %s)", (v.id, request.user.id))
            new = cur.fetchone()[0]
        audit(request, "fork", "versions", new, source=str(v.id))
        return Response({"id": new}, status=201)

    def submit(self, request, pk):
        v = version_for(self, pk, "planning.manage", lock=True)
        need_draft(v)
        bad = [c for c in recheck(v.id) if c["resolved_at"] is None and c["severity"] == "error"]
        if bad:
            raise Problem(422, "conflicts", f"{len(bad)} conflit(s) bloquant(s).", {"conflicts": bad[:50]})
        ApprovalStep.objects.filter(version=v).delete()
        create_steps("version", version=v)
        v.state = "submitted"
        v.save()
        your_turn(v, request.user.id)
        audit(request, "submit", "versions", v.id)
        return Response({"id": v.id, "state": v.state})

    def reopen(self, request, pk):
        v = version_for(self, pk, "planning.manage", lock=True)
        v.state = "draft"
        v.save()
        audit(request, "reopen", "versions", v.id)
        return Response({"id": v.id, "state": v.state})

    def publish(self, request, pk):
        v = version_for(self, pk, "planning.publish")
        previous = TimetableVersion.objects.filter(campaign_id=v.campaign_id, state="published").values_list("id", flat=True).first()
        with cursor() as cur:
            cur.execute("SELECT kept_count, released_count, added_count FROM publish_version(%s, %s)", (v.id, request.user.id))
            k, r, a = cur.fetchone()
            # l'appel suit la séance : sans cela, il resterait sur l'ancienne version et paraîtrait non fait
            cur.execute("""UPDATE attendance_records r SET occurrence_id = n.id FROM course_occurrences o JOIN course_occurrences n ON n.session_id = o.session_id AND n.version_id = %(v)s
                WHERE r.occurrence_id = o.id AND o.version_id <> %(v)s AND NOT EXISTS (SELECT 1 FROM attendance_records x WHERE x.occurrence_id = n.id AND x.student_id = r.student_id)""", {"v": v.id})
        PlanningCampaign.objects.filter(id=v.campaign_id).update(status="review")
        # les demandes que cette version préparait sont satisfaites
        asked = list(ChangeRequest.objects.filter(draft_version=v, status="approved"))
        ChangeRequest.objects.filter(id__in=[c.id for c in asked]).update(status="applied", result_version=v, updated_at=timezone.now())
        told = notify.published(v.id, previous, request.user.id)
        for c in asked:
            if c.requested_by not in told:  # le détail du changement l'a déjà prévenu
                notify.send([c.requested_by], "change.applied", c.id, "Votre demande est appliquée", f"{subject_of(c)} : l'emploi du temps publié en tient compte.", "changes", request.user.id)
        audit(request, "publish", "versions", v.id, kept=k, released=r, added=a)
        return Response({"id": v.id, "state": "published", "kept": k, "released": r, "added": a})


def create_steps(kind: str, **target) -> None:
    for i, code in enumerate(settings.APPROVAL_ROLES[kind], 1):
        ApprovalStep.objects.create(step_order=i, role=Role.objects.get(code=code), **target)


def subject_of(c: ChangeRequest) -> str:
    """« Algèbre du mar. 5 janv. à 10:15 », d'après la séance gardée au dépôt."""
    at = parse_datetime(c.snapshot.get("starts_at") or "")
    return c.snapshot.get("course", "Votre cours") + (f" du {notify.when(at)}" if at else "")


def your_turn(target, actor) -> None:
    """Prévient ceux qui doivent décider maintenant ; une fois tout approuvé, ceux qui prennent la suite."""
    is_version = isinstance(target, TimetableVersion)
    node = target.campaign.owner_node_id if is_version else request_node(target)
    what = f"{target.campaign.name}, version {target.version_no}" if is_version else f"{subject_of(target)}, demandé par {target.snapshot.get('by', 'un membre')}"
    screen = "approvals" if is_version else "changes"
    s = ApprovalStep.objects.filter(**{"version" if is_version else "change_request": target}).exclude(decision="approved").order_by("step_order").first()
    if s:
        notify.send(notify.holders(node, "planning.approve", s.role_id), "approval.waiting", target.id, "Emploi du temps à valider" if is_version else "Demande de changement à valider", what, screen, actor)
    else:
        notify.send(notify.holders(node, "planning.publish" if is_version else "planning.manage"), "approval.done", target.id, "Emploi du temps à publier" if is_version else "Demande approuvée à intégrer", what, screen, actor)


class OccurrenceDetail(TenantView):
    """Déplacer, changer de salle, annuler ou verrouiller un placement d'un brouillon."""

    def patch(self, request, pk):
        o = get(CourseOccurrence, pk, "Placement")
        v = version_for(self, o.version_id, "planning.manage", lock=True)
        need_draft(v)
        d = request.data
        if o.is_locked and d.get("is_locked") is not False and set(d) - {"is_locked"}:
            raise Problem(409, "locked", "Placement verrouillé.")
        change(o, d)
        audit(request, "update", "occurrences", o.id, fields=sorted(d))
        return Response({"occurrence": occurrences(["o.id = %(o)s"], {"o": o.id})[0], "conflicts": [c for c in recheck(v.id) if c["resolved_at"] is None]})


def moment(value):
    t = parse_datetime(str(value)) if value else None
    if t is None or t.tzinfo is None:
        raise Problem(422, "invalid", "Date et heure attendues avec fuseau, par ex. 2026-11-16T08:00:00+01:00.")
    return t


def resource(kind: str, value) -> SchedulableResource:
    r = SchedulableResource.objects.filter(**{"kind": kind, kind: uuid_of(value)}).first()
    if r is None:
        raise Problem(422, "invalid", "Ressource inconnue.")
    return r


def change(o: CourseOccurrence, d: dict) -> None:
    unknown = set(d) - {"starts_at", "ends_at", "room", "teacher", "status", "is_locked"}
    if unknown:
        raise Problem(422, "invalid", f"Champ inconnu : {', '.join(sorted(unknown))}.")
    if "starts_at" in d:
        start = moment(d["starts_at"])
        o.ends_at = moment(d["ends_at"]) if d.get("ends_at") else start + (o.ends_at - o.starts_at)
        o.starts_at, o.series = start, None  # la séance sort de sa série
    elif "ends_at" in d:
        o.ends_at, o.series = moment(d["ends_at"]), None
    if "status" in d:
        if d["status"] not in ("planned", "cancelled"):
            raise Problem(422, "invalid", "État attendu : planned ou cancelled.")
        o.status = d["status"]
    if "is_locked" in d:
        o.is_locked = bool(d["is_locked"])
    o.save()
    for key, role in (("room", "room"), ("teacher", "lead")):
        if key in d:
            r = resource(key, d[key])
            OccurrenceResource.objects.filter(occurrence=o, role=role).delete()
            OccurrenceResource.objects.create(occurrence=o, resource=r, role=role)
            if o.series_id:
                o.series = None
                o.save()


class ApprovalQueue(TenantView):
    """Étapes en attente que l'utilisateur peut décider maintenant."""

    def get(self, request):
        out = []
        for s in ApprovalStep.objects.filter(decision="pending").select_related("role", "version__campaign", "change_request").order_by("created_at")[:500]:
            if self.access.has_role(s.role_id, node_of(s)) and not earlier_pending(s) and live(s):
                out.append({"id": s.id, "step_order": s.step_order, "role": s.role.code, "version": s.version_id, "change_request": s.change_request_id})
        return Response(out)


def node_of(s: ApprovalStep):
    if s.version_id:
        return s.version.campaign.owner_node_id
    return request_node(s.change_request)


def request_node(c: ChangeRequest):
    """Nœud responsable : la campagne de la séance, sinon celle de la version officielle de la période du besoin."""
    if c.session_id:
        return c.session.campaign.owner_node_id
    k = PlanningCampaign.objects.filter(period_id=c.demand.planning_period_id).order_by("created_at").first()
    if k is None:
        raise Problem(422, "campaign", "Aucune campagne pour ce besoin.")
    return k.owner_node_id


def earlier_pending(s: ApprovalStep) -> bool:
    return ApprovalStep.objects.filter(version=s.version, change_request=s.change_request, step_order__lt=s.step_order).exclude(decision="approved").exists()


def live(s: ApprovalStep) -> bool:
    return (s.version_id and s.version.state == "submitted") or (s.change_request_id and s.change_request.status == "submitted")


class Decide(TenantView):
    def post(self, request, pk):
        s = locked(ApprovalStep, pk, "Étape")
        self.access.require("planning.approve", node_of(s))
        if not self.access.has_role(s.role_id, node_of(s)):
            raise Problem(403, "role", "Cette étape revient à un autre rôle.")
        if s.decision != "pending" or not live(s):
            raise Problem(409, "state", "Cette étape n'est plus à décider.")
        if earlier_pending(s):
            raise Problem(409, "order", "L'étape précédente n'est pas décidée.")
        dec, comment = request.data.get("decision"), str(request.data.get("comment", "")).strip()
        if dec not in ("approved", "rejected"):
            raise Problem(422, "invalid", "Décision attendue : approved ou rejected.")
        if dec == "rejected" and not comment:
            raise Problem(422, "reason", "Un refus doit être motivé.")
        s.decision, s.decided_by, s.decided_at, s.comment = dec, request.user.id, timezone.now(), comment or None
        s.save()
        target = locked(TimetableVersion, s.version_id) if s.version_id else locked(ChangeRequest, s.change_request_id)
        field = "state" if s.version_id else "status"
        if dec == "rejected":
            setattr(target, field, "rejected")
        elif not ApprovalStep.objects.filter(version=s.version, change_request=s.change_request).exclude(decision="approved").exists():
            setattr(target, field, "approved")
        target.save()
        if dec == "approved":
            your_turn(target, request.user.id)
        if s.version_id and dec == "rejected":
            notify.send([target.created_by], "version.rejected", target.id, "Emploi du temps refusé", f"{target.campaign.name}, version {target.version_no} : {comment}", "approvals", request.user.id)
        elif not s.version_id and target.status in ("approved", "rejected"):
            yes = dec == "approved"
            notify.send([target.requested_by], f"change.{target.status}", target.id, "Demande acceptée" if yes else "Demande refusée",
                        f"{subject_of(target)} : " + ("le changement sera effectif à la prochaine publication." if yes else comment), "changes", request.user.id)
        audit(request, "decide", "approval-steps", s.id, decision=dec)
        return Response({"id": s.id, "decision": dec, "target_state": getattr(target, field)})
