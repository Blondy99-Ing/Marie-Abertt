"""Chiffres de l'accueil : quatre au plus par profil, chacun avec la liste à traiter.

Trois vues, ouvertes selon les droits et non selon le nom du rôle : `direction`, `planning`, `unit`.
Tout porte sur une période de planification ; une personne limitée à une unité ne voit que ce qui la concerne."""
import json

from django.utils import timezone
from rest_framework.response import Response

from control.errors import Problem
from control.tenancy import current
from eduplan_solver.pipeline import teaching_weeks

from .base import TenantView
from .models import PlanningPeriod
from .perms import rows
from .planning import cursor
from .timetable import uuid_of

KINDS = {"move": "Déplacer", "cancel": "Annuler", "replace": "Changer de salle", "makeup": "Rattraper", "add": "Ajouter"}
LIMIT = 100  # lignes montrées ; le nombre affiché reste exact

# besoins suivis par une promotion des unités autorisées (toutes si %(nodes)s est nul)
MINE = """(%(nodes)s::uuid[] IS NULL OR EXISTS (SELECT 1 FROM teaching_demand_groups tg JOIN teaching_group_members gm USING (teaching_group_id)
  JOIN atomic_groups ag ON ag.id = gm.atomic_group_id JOIN cohorts co ON co.id = ag.cohort_id WHERE tg.demand_id = d.id AND co.owner_node_id = ANY(%(nodes)s::uuid[])))"""
# planning officiel : même périmètre que l'écran « Suivi des cours »
CAMPAIGN = "(%(nodes)s::uuid[] IS NULL OR k.owner_node_id = ANY(%(nodes)s::uuid[]))"
OFFICIAL = """official AS (
  SELECT o.id, o.session_id, o.starts_at, o.ends_at, o.status, s.execution_status AS done, s.origin, d.id AS demand_id, c.name AS course, m.code AS modality,
    extract(epoch FROM o.ends_at - o.starts_at) / 60 AS mn
  FROM course_occurrences o JOIN timetable_versions v ON v.id = o.version_id AND v.state = 'published' JOIN planning_campaigns k ON k.id = v.campaign_id
  JOIN session_identities s ON s.id = o.session_id JOIN teaching_demands d ON d.id = s.demand_id JOIN courses c ON c.id = d.course_id JOIN teaching_modalities m ON m.id = d.modality_id
  WHERE k.period_id = %(period)s AND {scope})"""
GROUPS = "(SELECT string_agg(g.code, ', ' ORDER BY g.code) FROM teaching_demand_groups x JOIN teaching_groups g ON g.id = x.teaching_group_id WHERE x.demand_id = {d})"
# un cours perdu : annulé ou non fait, sans séance de rattrapage, et dont le volume n'est pas atteint autrement
LOST = """lost AS (
  SELECT f.* FROM official f JOIN teaching_demands d ON d.id = f.demand_id
  WHERE (f.status = 'cancelled' OR f.done = 'not_delivered')
    AND NOT EXISTS (SELECT 1 FROM session_identities x JOIN course_occurrences y ON y.session_id = x.id JOIN timetable_versions w ON w.id = y.version_id AND w.state = 'published' WHERE x.replaces_session_id = f.session_id)
    AND d.required_minutes - d.delivered_before_minutes > COALESCE((SELECT sum(z.mn) FROM official z WHERE z.demand_id = f.demand_id AND z.status = 'planned' AND z.done <> 'not_delivered'), 0))"""


def hours(minutes) -> str:
    h, m = divmod(round(minutes or 0), 60)
    return f"{h} h {m:02d}" if m else f"{h} h"


def percent(a, b) -> int | None:
    return min(100, round(100 * float(a or 0) / float(b))) if b else None


def listing(found: list[dict], title, detail, date=None) -> dict:
    return {"value": len(found), "items": [{"title": title(r), "detail": detail(r), "date": date(r).isoformat() if date else None} for r in found[:LIMIT]]}


def course(r) -> str:
    return f"{r['course']} ({r['modality']})"


def lost(p: dict, scope: str) -> dict:
    found = rows(f"WITH {OFFICIAL.format(scope=scope)}, {LOST} SELECT f.*, {GROUPS.format(d='f.demand_id')} AS groups FROM lost f ORDER BY f.starts_at", p)
    return listing(found, course, lambda r: f"{hours(r['mn'])} · {r['groups'] or 'sans groupe'} · {'annulé' if r['status'] == 'cancelled' else 'non fait'}", lambda r: r["starts_at"])


def direction(p: dict) -> dict:
    base = f"WITH {OFFICIAL.format(scope=CAMPAIGN)}"
    t = rows(f"""{base} SELECT count(*) AS sessions,
        COALESCE(sum(mn) FILTER (WHERE ends_at <= %(now)s AND origin <> 'makeup'), 0) AS planned,
        COALESCE(sum(mn) FILTER (WHERE ends_at <= %(now)s AND status = 'planned' AND done = 'delivered'), 0) AS done FROM official""", p)[0]
    unmarked = rows(f"""{base} SELECT f.*, {GROUPS.format(d='f.demand_id')} AS groups FROM official f
        WHERE ends_at <= %(now)s AND status = 'planned' AND done = 'planned' ORDER BY starts_at""", p)
    seen = rows(f"{base} SELECT count(*) AS n, count(*) FILTER (WHERE r.status = 'present') AS present FROM attendance_records r JOIN official f ON f.id = r.occurrence_id", p)[0]
    ready = rows("""SELECT k.id, k.name, v.version_no, v.label, v.state FROM timetable_versions v JOIN planning_campaigns k ON k.id = v.campaign_id
        WHERE v.state = 'approved' AND (%(publish)s::uuid[] IS NULL OR k.owner_node_id = ANY(%(publish)s::uuid[])) ORDER BY v.created_at""", p)
    cohorts = rows(f"""{base} SELECT co.label, sum(f.mn) FILTER (WHERE f.origin <> 'makeup') AS planned, COALESCE(sum(f.mn) FILTER (WHERE f.status = 'planned' AND f.done = 'delivered'), 0) AS done
        FROM official f JOIN LATERAL (SELECT DISTINCT ag.cohort_id FROM teaching_demand_groups x JOIN teaching_group_members gm USING (teaching_group_id) JOIN atomic_groups ag ON ag.id = gm.atomic_group_id WHERE x.demand_id = f.demand_id) q ON true
        JOIN cohorts co ON co.id = q.cohort_id GROUP BY co.id, co.label ORDER BY co.label LIMIT 50""", p)
    return {
        "published": t["sessions"] > 0,
        "done": {"value": percent(t["done"], t["planned"]), "done": float(t["done"]), "planned": float(t["planned"]), "unmarked": len(unmarked),
                 "items": listing(unmarked, course, lambda r: f"{hours(r['mn'])} · {r['groups'] or 'sans groupe'}", lambda r: r["starts_at"])["items"]},
        "lost": lost(p, CAMPAIGN),
        "attendance": {"value": percent(seen["present"], seen["n"]), "present": seen["present"], "marked": seen["n"]},
        "to_publish": listing(ready, lambda r: r["name"], lambda r: f"version {r['version_no']}{' · ' + r['label'] if r['label'] else ''}"),
        "cohorts": [{"label": r["label"], "done": float(r["done"]), "planned": float(r["planned"] or 0), "value": percent(r["done"], r["planned"])} for r in cohorts],
    }


def planning(p: dict) -> dict:
    # la meilleure version de chaque campagne : officielle, sinon la plus avancée, sinon la plus récente
    found = rows(f"""WITH best AS (
          SELECT DISTINCT ON (v.campaign_id) v.id FROM timetable_versions v JOIN planning_campaigns k ON k.id = v.campaign_id
          WHERE k.period_id = %(period)s AND v.state NOT IN ('rejected', 'superseded')
          ORDER BY v.campaign_id, array_position(ARRAY['published', 'approved', 'submitted', 'draft'], v.state::text), v.version_no DESC)
        SELECT d.id, d.status, c.name AS course, m.code AS modality, d.required_minutes - d.delivered_before_minutes AS need,
          COALESCE((SELECT sum(a.assigned_minutes) FROM teaching_assignments a WHERE a.demand_id = d.id AND a.status = 'confirmed' AND a.role = 'lead'), 0) AS taught,
          EXISTS (SELECT 1 FROM teaching_assignments a WHERE a.demand_id = d.id AND a.status = 'proposed') AS proposed,
          COALESCE((SELECT sum(extract(epoch FROM o.ends_at - o.starts_at) / 60) FROM course_occurrences o JOIN session_identities s ON s.id = o.session_id
            WHERE s.demand_id = d.id AND o.status = 'planned' AND o.version_id IN (SELECT id FROM best)), 0) AS placed,
          EXISTS (SELECT 1 FROM teaching_demand_groups tg JOIN teaching_group_members gm USING (teaching_group_id) JOIN planning_campaign_groups pg ON pg.atomic_group_id = gm.atomic_group_id
            JOIN planning_campaigns k ON k.id = pg.campaign_id WHERE tg.demand_id = d.id AND k.period_id = %(period)s) AS covered,
          {GROUPS.format(d='d.id')} AS groups
        FROM teaching_demands d JOIN courses c ON c.id = d.course_id JOIN teaching_modalities m ON m.id = d.modality_id
        WHERE d.planning_period_id = %(period)s AND d.status <> 'completed' AND {MINE} ORDER BY c.name, m.code, groups""", p)
    waiting = [r for r in found if r["status"] != "ready" or r["taught"] < r["need"]]
    short = [r for r in found if r["placed"] < r["need"]]

    def why(r):
        return "besoin pas encore prêt" if r["status"] != "ready" else "affectation à confirmer" if r["proposed"] else f"{hours(r['need'] - r['taught'])} sans enseignant" if r["taught"] else "aucun enseignant"

    # toutes périodes : une demande en attente ne doit pas disparaître parce qu'on regarde un autre semestre
    asked = rows(f"""SELECT q.request_kind AS kind, q.status, q.snapshot, q.created_at, w.version_no AS no, COALESCE(w.based_on_version_id = u.id, false) AS live FROM change_requests q LEFT JOIN session_identities s ON s.id = q.session_id
        LEFT JOIN teaching_demands d ON d.id = q.demand_id
        JOIN LATERAL (SELECT x.* FROM planning_campaigns x WHERE x.id = s.campaign_id OR (s.id IS NULL AND x.period_id = d.planning_period_id) ORDER BY x.created_at LIMIT 1) k ON true
        LEFT JOIN timetable_versions w ON w.id = q.draft_version_id LEFT JOIN timetable_versions u ON u.campaign_id = k.id AND u.state = 'published'
        WHERE q.status IN ('submitted', 'approved') AND {CAMPAIGN} ORDER BY q.status, q.created_at""", p)
    for r in asked:
        r["snapshot"] = json.loads(r["snapshot"]) if isinstance(r["snapshot"], str) else r["snapshot"]
        r["ready"] = r["status"] == "approved" and not r["live"]
    campaigns = rows(f"SELECT k.id, k.name FROM planning_campaigns k WHERE k.period_id = %(period)s AND k.status <> 'closed' AND {CAMPAIGN} ORDER BY k.created_at DESC LIMIT 5", p)
    return {
        "ready": {"value": percent(len(found) - len(waiting), len(found)), "ready": len(found) - len(waiting), "total": len(found),
                  "items": listing(waiting, course, lambda r: f"{r['groups'] or 'sans groupe'} · {why(r)}")["items"]},
        "unplaced": {"value": float(sum(r["need"] - r["placed"] for r in short)), "need": float(sum(r["need"] for r in found)), "count": len(short), "outside": sum(not r["covered"] for r in short),
                     "items": listing(short, course, lambda r: f"{r['groups'] or 'sans groupe'} · {hours(r['need'] - r['placed'])} à placer{'' if r['covered'] else ' · dans aucune campagne'}")["items"]},
        "changes": {**listing(asked, lambda r: f"{r['snapshot'].get('course', 'Séance')} ({r['snapshot'].get('modality', '')})",
                              lambda r: ("Remplacer l'enseignant" if r["snapshot"].get("proposed", {}).get("teacher") and r["kind"] == "replace" else KINDS[r["kind"]]) + " · " + ("attend l'accord du responsable" if r["status"] == "submitted" else "approuvée, à intégrer" if r["ready"] else f"dans la version {r['no']}, à publier")),
                    "to_prepare": sum(r["ready"] for r in asked)},
        # le diagnostic complet est plus long : l'écran le demande campagne par campagne
        "campaigns": campaigns,
    }


def unit(p: dict, period: PlanningPeriod) -> dict:
    missing = rows(f"""SELECT c.name AS course, m.code AS modality, d.required_minutes - d.delivered_before_minutes AS need, {GROUPS.format(d='d.id')} AS groups
        FROM teaching_demands d JOIN courses c ON c.id = d.course_id JOIN teaching_modalities m ON m.id = d.modality_id
        WHERE d.planning_period_id = %(period)s AND d.status <> 'completed' AND {MINE}
          AND NOT EXISTS (SELECT 1 FROM teaching_assignments a WHERE a.demand_id = d.id AND a.status <> 'replaced') ORDER BY c.name, m.code, groups""", p)
    # même calcul que l'écran Enseignants : toute la charge de la personne, y compris dans les autres unités
    weeks = max(1, round((period.ends_on - period.starts_on).days / 7))
    load = rows(f"""SELECT concat_ws(' ', t.title, t.last_name, t.first_name) AS name, w.max_weekly_minutes AS most,
          round(COALESCE((SELECT sum(a.assigned_minutes) FROM teaching_assignments a JOIN teaching_demands d ON d.id = a.demand_id WHERE a.teacher_id = t.id AND a.status <> 'replaced' AND d.planning_period_id = %(period)s), 0)::numeric / %(weeks)s) AS weekly
        FROM teachers t JOIN LATERAL (SELECT max_weekly_minutes FROM teacher_workload_policies x WHERE x.teacher_id = t.id ORDER BY x.valid_from DESC LIMIT 1) w ON true
        WHERE t.status <> 'inactive' AND (%(nodes)s::uuid[] IS NULL
          OR EXISTS (SELECT 1 FROM teacher_affiliations f WHERE f.teacher_id = t.id AND f.node_id = ANY(%(nodes)s::uuid[]) AND (f.valid_to IS NULL OR f.valid_to >= %(today)s))
          OR EXISTS (SELECT 1 FROM teaching_assignments a JOIN teaching_demands d ON d.id = a.demand_id WHERE a.teacher_id = t.id AND a.status <> 'replaced' AND d.planning_period_id = %(period)s AND {MINE}))
        ORDER BY t.last_name, t.first_name""", {**p, "weeks": weeks})
    over = sorted((r for r in load if r["weekly"] > r["most"]), key=lambda r: r["most"] / r["weekly"])
    return {"missing": listing(missing, course, lambda r: f"{hours(r['need'])} · {r['groups'] or 'sans groupe'}"),
            "over": {**listing(over, lambda r: r["name"], lambda r: f"{hours(r['weekly'])} par semaine pour {hours(r['most'])} au plus"), "teachers": len(load)},
            "rooms": occupancy(p, period), "lost": lost(p, MINE)}


def occupancy(p: dict, period: PlanningPeriod) -> dict:
    """Heures réservées par le planning officiel, rapportées aux heures d'ouverture de la période (jours fériés déduits)."""
    # les salles prioritaires de l'unité ; à défaut, toutes
    rooms = rows("""SELECT r.id, r.code, r.capacity FROM rooms r WHERE r.status = 'active' AND (%(nodes)s::uuid[] IS NULL
          OR EXISTS (SELECT 1 FROM room_node_priorities x WHERE x.room_id = r.id AND x.node_id = ANY(%(nodes)s::uuid[]))
          OR NOT EXISTS (SELECT 1 FROM room_node_priorities x JOIN rooms q ON q.id = x.room_id AND q.status = 'active' WHERE x.node_id = ANY(%(nodes)s::uuid[]))) ORDER BY r.code""", p)
    policy = rows("""SELECT c.id, c.timezone, COALESCE((SELECT sum(extract(epoch FROM s.end_time - s.start_time) / 60) FROM calendar_time_slots s WHERE s.policy_id = c.id AND s.slot_kind = 'teaching'), 0) AS weekly
        FROM calendar_policies c JOIN organization_nodes n ON n.id = c.scope_node_id WHERE n.is_root
        ORDER BY EXISTS (SELECT 1 FROM calendar_policy_programs x WHERE x.policy_id = c.id), c.priority DESC, c.created_at, c.id LIMIT 1""")
    if not rooms or not policy or not policy[0]["weekly"]:
        return {"value": None, "rooms": len(rooms), "unused": 0, "items": []}
    with cursor() as cur:
        weeks = teaching_weeks(cur, policy[0]["id"], period.starts_on, period.ends_on, policy[0]["timezone"], period.starts_on)
    used = {r["room_id"]: float(r["mn"]) for r in rows("""SELECT x.room_id, sum(extract(epoch FROM o.ends_at - o.starts_at) / 60) AS mn
        FROM course_occurrences o JOIN timetable_versions v ON v.id = o.version_id AND v.state = 'published' JOIN planning_campaigns k ON k.id = v.campaign_id AND k.period_id = %(period)s
        JOIN occurrence_resources r ON r.occurrence_id = o.id JOIN schedulable_resources x ON x.id = r.resource_id AND x.room_id IS NOT NULL WHERE o.status = 'planned' GROUP BY 1""", p)}
    open_ = float(policy[0]["weekly"]) * weeks
    found = sorted(rooms, key=lambda r: (-used.get(r["id"], 0), r["code"]))
    total = sum(used.get(r["id"], 0) for r in rooms)
    return {"value": percent(total, open_ * len(rooms)) if used else None, "rooms": len(rooms), "unused": sum(r["id"] not in used for r in rooms),
            "items": listing(found, lambda r: f"{r['code']} ({r['capacity']} places)", lambda r: f"{percent(used.get(r['id'], 0), open_) or 0} % · {hours(used.get(r['id'], 0))} sur la période")["items"]}


class Dashboard(TenantView):
    NEEDS = {"direction": ("planning.publish", "timetable.read"), "planning": ("planning.manage",), "unit": ("assignments.manage", "resources.read")}

    def get(self, request):
        view = request.query_params.get("view")
        if view not in self.NEEDS:
            raise Problem(422, "invalid", "Vue attendue : direction, planning ou unit.")
        for perm in self.NEEDS[view]:
            self.access.require_any(perm)
        now = timezone.now()
        today = rows("SELECT (%(n)s::timestamptz AT TIME ZONE %(tz)s)::date AS d", {"n": now, "tz": current().timezone})[0]["d"]
        periods = list(PlanningPeriod.objects.order_by("starts_on", "ends_on", "name"))
        if asked := request.query_params.get("period"):
            asked = uuid_of(asked)
            period = next((x for x in periods if x.id == asked), None)
            if period is None:
                raise Problem(404, "not_found", "Période inconnue.")
        else:
            period = next((x for x in periods if x.ends_on >= today), periods[-1] if periods else None)
        out = {"view": view, "period": period and {"id": period.id, "name": period.name, "starts_on": period.starts_on, "ends_on": period.ends_on, "started": period.starts_on <= today},
               "periods": [{"id": x.id, "name": x.name} for x in periods]}
        if period is None:
            return Response(out | {"data": None})
        read = {"direction": "timetable.read", "planning": "planning.manage", "unit": "assignments.manage"}[view]
        nodes = self.access.nodes(read)
        p = {"period": period.id, "now": now, "today": today, "nodes": None if nodes is None else list(nodes)}
        if view == "direction":
            publish = self.access.nodes("planning.publish")
            return Response(out | {"data": direction(p | {"publish": None if publish is None else list(publish)})})
        return Response(out | {"data": planning(p) if view == "planning" else unit(p, period)})
