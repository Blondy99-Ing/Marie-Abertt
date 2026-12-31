"""Demandes de changement après publication : dépôt, créneaux libres, décision, mise en version."""
from collections import defaultdict
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework.response import Response

from control.errors import Problem
from control.tenancy import current
from eduplan_solver.diagnose import merge
from eduplan_solver.model import Window

from .base import TenantView, audit, get, locked
from .models import ApprovalStep, ChangeRequest, CourseOccurrence, OccurrenceGroup, OccurrenceResource, PlanningCampaign, SessionIdentity, TeachingDemand, TeachingDemandGroup, TimetableVersion
from .operations import own_teacher
from .perms import rows
from .planning import change, conflicts, create_steps, cursor, moment, recheck, resource, your_turn
from .timetable import occurrences, uuid_of

OPEN = ("submitted", "approved")
FIELDS = {"move": ({"starts_at"}, {"ends_at", "room"}), "cancel": (set(), set()), "replace": (set(), {"teacher", "room"}), "makeup": ({"starts_at", "ends_at", "room", "teacher"}, set()), "add": ({"starts_at", "ends_at", "room", "teacher"}, set())}


def campaign_of(session, demand) -> PlanningCampaign:
    """La campagne de la séance, sinon la première de la période du besoin."""
    c = session.campaign if session else PlanningCampaign.objects.filter(period_id=demand.planning_period_id).order_by("created_at").first()
    if c is None:
        raise Problem(422, "campaign", "Aucune campagne pour ce besoin.")
    return c


def official(session_id) -> dict | None:
    """La séance dans l'emploi du temps publié, annulée ou non."""
    return next(iter(occurrences(["o.session_id = %(s)s", "v.state = 'published'"], {"s": session_id}, 1)), None)


def replaced(session_id) -> bool:
    return bool(rows("""SELECT 1 FROM session_identities x JOIN course_occurrences y ON y.session_id = x.id AND y.status = 'planned' JOIN timetable_versions w ON w.id = y.version_id AND w.state = 'published'
        WHERE x.replaces_session_id = %(s)s LIMIT 1""", {"s": session_id}))


def is_mine(user_id, o: dict | None, demand=None) -> bool:
    """Un enseignant n'agit que sur ses séances, ou sur un cours qui lui est affecté."""
    t = own_teacher(user_id)
    if t is None:
        return False
    if o:
        return any(x["id"] == str(t.id) for x in o["teachers"])
    return bool(demand and rows("SELECT 1 FROM teaching_assignments WHERE demand_id = %(d)s AND teacher_id = %(t)s AND status = 'confirmed'", {"d": demand.id, "t": t.id}))


def kinds_for(o: dict | None, now, staff: bool) -> list[str]:
    """Ce qu'on peut demander pour cette séance, aujourd'hui."""
    if o is None:
        return []
    if o["status"] == "cancelled" or o["execution_status"] == "not_delivered":
        return [] if replaced(o["session_id"]) else ["makeup"]
    if o["starts_at"] <= now:
        return []
    return ["move", "room", "teacher", "cancel"] if staff else ["move", "room", "cancel"]


def live_version(c: ChangeRequest, published: dict) -> TimetableVersion | None:
    """La version qui prépare la demande, tant qu'elle peut encore être publiée."""
    v = c.draft_version if c.draft_version_id else None
    return v if v and v.state != "superseded" and v.based_on_version_id == published.get(v.campaign_id) else None


def published_ids() -> dict:
    return dict(TimetableVersion.objects.filter(state="published").values_list("campaign_id", "id"))


STAGE = {"draft": "draft", "submitted": "review", "approved": "to_publish", "rejected": "refused"}


def views(access, user_id, found: list[ChangeRequest]) -> list[dict]:
    """Demandes visibles : les siennes, et celles des campagnes dont on a la charge."""
    published, seen, out = published_ids(), {}, []
    steps = defaultdict(list)
    for s in ApprovalStep.objects.filter(change_request__in=[c.id for c in found]).select_related("role").order_by("step_order"):
        steps[s.change_request_id].append(s)
    for c in found:
        camp = campaign_of(c.session if c.session_id else None, c.demand)
        node, mine = camp.owner_node_id, c.requested_by == user_id
        if not mine and not any(access.has(p, node) for p in ("operations.manage", "planning.approve", "planning.manage")):
            continue
        manage, v = access.has("planning.manage", node), live_version(c, published) if c.status == "approved" else None
        stage = c.status if c.status != "approved" else STAGE.get(v.state, "to_prepare") if v else "to_prepare"
        version = None
        if v:
            version = {"id": v.id, "no": v.version_no, "state": v.state, "errors": None}
            if access.has("planning.read", node):
                if v.id not in seen:
                    seen[v.id] = [{"id": x["id"], "code": x["constraint_code"], "subject": x["subject"], "resource": x["resource"], "starts_at": x["starts_at"], "details": x["details"]}
                                  for x in conflicts(v.id) if x["resolved_at"] is None and x["severity"] == "error"]
                version["errors"] = seen[v.id]
        turn = next((s for s in steps[c.id] if s.decision != "approved"), None)
        decide = turn.id if turn and c.status == "submitted" and turn.decision == "pending" and access.has("planning.approve", node) and access.has_role(turn.role_id, node) else None
        out.append({"id": c.id, "kind": c.request_kind, "session": c.session_id, "demand": c.demand_id, "reason": c.reason, "proposed": c.proposed_changes, "status": c.status, "stage": stage, "requested_by": c.requested_by,
                    "result_version": c.result_version_id, "created_at": c.created_at, "snapshot": c.snapshot, "mine": mine, "campaign": {"id": camp.id, "name": camp.name}, "version": version, "decide": decide,
                    "can_prepare": manage and stage == "to_prepare", "can_withdraw": (mine or manage) and (c.status == "submitted" or stage == "to_prepare"),
                    "steps": [{"id": s.id, "step_order": s.step_order, "role__code": s.role.code, "decision": s.decision, "comment": s.comment} for s in steps[c.id]]})
    return out


def view(self, request, c: ChangeRequest) -> dict:
    return views(self.access, request.user.id, [c])[0]


class Changes(TenantView):
    def get(self, request):
        self.access.require_any("operations.manage", "planning.approve", "planning.manage", "changes.request")
        qs = ChangeRequest.objects.select_related("session__campaign", "demand", "draft_version").order_by("-created_at")
        if request.query_params.get("open"):
            qs = qs.filter(status__in=OPEN)
        if all(self.access.nodes(p) is False for p in ("operations.manage", "planning.approve", "planning.manage")):
            qs = qs.filter(requested_by=request.user.id)
        return Response(views(self.access, request.user.id, list(qs[:300])))

    def post(self, request):
        self.access.require_any("changes.request")
        d, now = request.data, timezone.now()
        kind, reason = d.get("kind"), str(d.get("reason", "")).strip()
        if kind not in FIELDS or not reason:
            raise Problem(422, "invalid", "Nature et motif obligatoires.")
        prop = d.get("proposed", {})
        if not isinstance(prop, dict):
            raise Problem(422, "invalid", "« proposed » doit être un objet.")
        session = demand = None
        if kind in ("makeup", "add"):
            demand = get(TeachingDemand, uuid_of(d.get("demand")), "Besoin")
        if d.get("session") or demand is None:
            # verrouillée : deux demandes simultanées pour la même séance ne passent pas toutes les deux
            session = locked(SessionIdentity, uuid_of(d.get("session")), "Séance")
        if session and demand and session.demand_id != demand.id:
            raise Problem(422, "invalid", "Cette séance appartient à un autre cours.")
        o = official(session.id) if session else None
        staff = self.access.has("operations.manage", campaign_of(session, demand).owner_node_id)
        if not staff and not is_mine(request.user.id, o, None if session else demand):
            raise Problem(403, "forbidden", "Vous ne pouvez demander un changement que pour vos séances.")
        names = check_proposal(kind, prop, now)
        if session:
            asked = {"move": {"move"}, "cancel": {"cancel"}, "replace": {"room", "teacher"}, "makeup": {"makeup"}, "add": {"makeup", "move"}}[kind]
            if not asked & set(kinds_for(o, now, True)):
                raise Problem(409, "state", "Cette séance n'est pas à rattraper." if kind == "makeup" else "Cette séance est passée, annulée ou absente de l'emploi du temps publié.")
            if ChangeRequest.objects.filter(session=session, status__in=OPEN).exists():
                raise Problem(409, "duplicate", "Une demande est déjà en cours pour cette séance.")
        c = ChangeRequest.objects.create(request_kind=kind, reason=reason[:2000], proposed_changes=prop, requested_by=request.user.id, status="submitted", submitted_at=now, session=session, demand=demand,
                                         snapshot=snapshot(o, demand or session.demand) | {"proposed": names, "by": asker(request)})
        create_steps("change", change_request=c)
        your_turn(c, request.user.id)
        audit(request, "request", "change-requests", c.id, nature=kind)
        return Response(view(self, request, c), status=201)


def asker(request) -> str:
    t = own_teacher(request.user.id)
    return " ".join(x for x in (t.title, t.last_name, t.first_name) if x) if t else request.user.email


def snapshot(o: dict | None, demand: TeachingDemand) -> dict:
    """La séance telle qu'elle est au dépôt : la demande reste lisible une fois l'emploi du temps changé."""
    if o:
        return {"course": o["course"], "modality": o["modality"], "groups": [g["code"] for g in o["groups"]], "starts_at": o["starts_at"].isoformat(), "ends_at": o["ends_at"].isoformat(),
                "rooms": [r["code"] for r in o["rooms"]], "teachers": [t["name"] for t in o["teachers"]]}
    r = rows("""SELECT c.name AS course, m.code AS modality, (SELECT string_agg(g.code, ',' ORDER BY g.code) FROM teaching_demand_groups x JOIN teaching_groups g ON g.id = x.teaching_group_id WHERE x.demand_id = d.id) AS groups
        FROM teaching_demands d JOIN courses c ON c.id = d.course_id JOIN teaching_modalities m ON m.id = d.modality_id WHERE d.id = %(d)s""", {"d": demand.id})[0]
    return {"course": r["course"], "modality": r["modality"], "groups": (r["groups"] or "").split(","), "starts_at": None, "ends_at": None, "rooms": [], "teachers": []}


def check_proposal(kind: str, p: dict, now) -> dict:
    """Vérifie la proposition ; rend le nom de la salle et de l'enseignant demandés."""
    need, may = FIELDS[kind]
    if not need <= set(p) or not set(p) <= need | may or (kind == "replace" and not p):
        raise Problem(422, "invalid", f"Proposition attendue : {', '.join(sorted(need | may)) or 'aucune'}.")
    at = {k: moment(p[k]) for k in ("starts_at", "ends_at") if k in p}
    if "starts_at" in at and at["starts_at"] <= now:
        raise Problem(422, "past", "Le nouvel horaire doit être à venir.")
    if len(at) == 2 and at["ends_at"] <= at["starts_at"]:
        raise Problem(422, "invalid", "La fin doit suivre le début.")
    names = {}
    if "room" in p:
        names["room"] = resource("room", p["room"]).room.code
    if "teacher" in p:
        t = resource("teacher", p["teacher"]).teacher
        names["teacher"] = " ".join(x for x in (t.title, t.last_name, t.first_name) if x)
    return names


# ── mise en version ──────────────────────────────────────────────
def prepare(request, c: ChangeRequest) -> TimetableVersion:
    """Applique la demande approuvée dans une version de travail, commune aux demandes de la même campagne :
    une version par demande rendrait les autres périmées à la première publication."""
    camp, published = campaign_of(c.session if c.session_id else None, c.demand), published_ids()
    pub = published.get(camp.id)
    if pub is None:
        raise Problem(409, "state", "Aucune version publiée à modifier.")
    if v := live_version(c, published):
        raise Problem(409, "state", f"Demande déjà intégrée à la version {v.version_no}.")
    v = TimetableVersion.objects.select_for_update().filter(campaign=camp, state="draft", based_on_version_id=pub, id__in=ChangeRequest.objects.filter(status="approved").exclude(draft_version=None).values("draft_version_id")).order_by("-version_no").first()
    if v is None:
        with cursor() as cur:
            cur.execute("SELECT fork_version(%s, %s)", (pub, request.user.id))
            new = cur.fetchone()[0]
        TimetableVersion.objects.filter(id=new).update(label="Changements demandés")
        v = TimetableVersion.objects.get(id=new)
    p = c.proposed_changes
    if c.request_kind in ("makeup", "add"):
        s = SessionIdentity.objects.create(campaign=camp, demand=c.demand, origin="makeup" if c.request_kind == "makeup" else "manual", replaces_session=c.session if c.session_id else None)
        o = CourseOccurrence.objects.create(version=v, session=s, starts_at=moment(p["starts_at"]), ends_at=moment(p["ends_at"]))
        OccurrenceGroup.objects.bulk_create([OccurrenceGroup(occurrence=o, teaching_group_id=g) for g in TeachingDemandGroup.objects.filter(demand=c.demand).values_list("teaching_group_id", flat=True)])
        OccurrenceResource.objects.create(occurrence=o, resource=resource("teacher", p["teacher"]), role="lead")
        OccurrenceResource.objects.create(occurrence=o, resource=resource("room", p["room"]), role="room")
    else:
        o = CourseOccurrence.objects.filter(version=v, session=c.session).first()
        if o is None:
            raise Problem(409, "state", f"{c.snapshot.get('course', 'Cette séance')} : la séance n'est plus dans la version publiée. Retirez la demande.")
        change(o, {"status": "cancelled"} if c.request_kind == "cancel" else dict(p))
    c.draft_version = v
    c.save()
    audit(request, "draft", "change-requests", c.id, version=str(v.id))
    return v


class Prepare(TenantView):
    """Regroupe des demandes approuvées dans une version de travail par campagne. Tout ou rien."""

    def post(self, request):
        ids = request.data.get("ids") if isinstance(request.data, dict) else None
        if not isinstance(ids, list) or not 0 < len(ids) <= 100:
            raise Problem(422, "invalid", "Indiquez les demandes à intégrer.")
        done = {}
        for pk in sorted({uuid_of(x) for x in ids}):
            c = approved(self, pk)
            v = prepare(request, c)
            done[v.id] = v
        return Response([{"id": v.id, "no": v.version_no, "campaign": v.campaign_id, "conflicts": [x for x in recheck(v.id) if x["resolved_at"] is None]} for v in done.values()], status=201)


def approved(self, pk) -> ChangeRequest:
    c = locked(ChangeRequest, pk, "Demande")
    self.access.require("planning.manage", campaign_of(c.session if c.session_id else None, c.demand).owner_node_id)
    if c.status != "approved":
        raise Problem(409, "state", "Demande non approuvée.")
    return c


class ChangeAction(TenantView):
    """draft : met la demande approuvée en version. apply : la clôt (fait d'office à la publication). withdraw : la retire."""

    def post(self, request, pk, action):
        if action == "withdraw":
            return self.withdraw(request, pk)
        if action == "draft":
            v = prepare(request, approved(self, pk))
            return Response({"version": v.id, "conflicts": [x for x in recheck(v.id) if x["resolved_at"] is None]}, status=201)
        if action != "apply":
            raise Problem(404, "not_found", "Action inconnue.")
        asked = uuid_of(request.data.get("version"))
        done = get(ChangeRequest, pk, "Demande")
        if done.status == "applied" and done.result_version_id == asked:
            self.access.require("planning.manage", campaign_of(done.session if done.session_id else None, done.demand).owner_node_id)
            return Response(view(self, request, done))
        c, v = approved(self, pk), get(TimetableVersion, asked, "Version")
        if v.state not in ("published", "superseded"):
            raise Problem(409, "state", "Publiez d'abord la version.")
        if c.session_id and v.campaign_id != c.session.campaign_id:
            raise Problem(422, "invalid", "Version d'une autre campagne.")
        c.status, c.result_version = "applied", v
        c.save()
        audit(request, "apply", "change-requests", c.id)
        return Response(view(self, request, c))

    def withdraw(self, request, pk):
        c = locked(ChangeRequest, pk, "Demande")
        node = campaign_of(c.session if c.session_id else None, c.demand).owner_node_id
        if c.requested_by != request.user.id:
            self.access.require("planning.manage", node)
        if c.status not in OPEN:
            raise Problem(409, "state", "Cette demande est déjà close.")
        if live_version(c, published_ids()):
            raise Problem(409, "state", "Cette demande est déjà intégrée à une version en préparation.")
        c.status = "withdrawn"
        c.save()
        audit(request, "withdraw", "change-requests", c.id)
        return Response(view(self, request, c))


# ── choix possibles ──────────────────────────────────────────────
ROOMS = """SELECT x.id AS res, r.id, r.code, r.capacity FROM rooms r JOIN schedulable_resources x ON x.room_id = r.id
  WHERE r.status = 'active' AND r.capacity >= %(size)s
    AND CASE WHEN EXISTS (SELECT 1 FROM demand_room_types q WHERE q.demand_id = %(d)s) THEN EXISTS (SELECT 1 FROM demand_room_types q WHERE q.demand_id = %(d)s AND q.room_type_id = r.room_type_id)
        ELSE NOT EXISTS (SELECT 1 FROM demand_coverages v WHERE v.demand_id = %(d)s AND EXISTS (SELECT 1 FROM requirement_room_types q WHERE q.course_requirement_id = v.course_requirement_id)
                           AND NOT EXISTS (SELECT 1 FROM requirement_room_types q WHERE q.course_requirement_id = v.course_requirement_id AND q.room_type_id = r.room_type_id)) END
    AND NOT EXISTS (SELECT 1 FROM demand_coverages v JOIN requirement_equipment q ON q.course_requirement_id = v.course_requirement_id WHERE v.demand_id = %(d)s
                      AND NOT EXISTS (SELECT 1 FROM room_equipment e WHERE e.room_id = r.id AND e.equipment_id = q.equipment_id AND e.quantity >= q.min_quantity))
  ORDER BY r.id::text <> ALL(%(now)s), r.capacity, r.code"""


class Options(TenantView):
    """Pour une séance : ce qui peut être demandé, et les horaires où l'enseignant, les groupes et une salle adaptée sont libres.
    Indicatif : la version de travail est contrôlée à nouveau."""

    def get(self, request, pk):
        self.access.require_any("changes.request")
        s, now = get(SessionIdentity, pk, "Séance"), timezone.now()
        o, tz = official(s.id), ZoneInfo(current().timezone)
        staff = self.access.has("operations.manage", s.campaign.owner_node_id)
        if not staff and not is_mine(request.user.id, o):
            raise Problem(403, "forbidden", "Vous ne pouvez demander un changement que pour vos séances.")
        kinds, period = kinds_for(o, now, staff), s.campaign.period
        pending = ChangeRequest.objects.filter(session=s, status__in=OPEN).exists()
        out = {"session": o, "kinds": [] if pending else kinds, "pending": pending, "until": period.ends_on, "slots": [], "rooms": [], "teachers": []}
        if pending or not kinds:
            return Response(out)
        first = max(self.day(request.query_params.get("from")) or now.astimezone(tz).date(), now.astimezone(tz).date(), period.starts_on)
        last = min(first + timedelta(days=13), period.ends_on)
        length = o["ends_at"] - o["starts_at"]
        groups = rows("SELECT x.id AS res, a.size_estimate AS n FROM schedulable_resources x JOIN atomic_groups a ON a.id = x.atomic_group_id WHERE a.id = ANY(%(g)s::uuid[])", {"g": [g["id"] for g in o["groups"]]})
        people = [t["id"] for t in o["teachers"]]
        who = [r["id"] for r in rows("SELECT id FROM schedulable_resources WHERE teacher_id = ANY(%(t)s::uuid[])", {"t": people})] + [g["res"] for g in groups]
        rooms = rows(ROOMS, {"size": sum(g["n"] for g in groups), "d": s.demand_id, "now": [r["id"] for r in o["rooms"]]})
        lo, hi = datetime(first.year, first.month, first.day, tzinfo=tz), datetime(last.year, last.month, last.day, tzinfo=tz) + timedelta(days=1)
        busy = self.busy(s.id, min(lo, o["starts_at"]), max(hi, o["ends_at"]))

        def free(res, a, b):
            return not any(x < b and a < y for x, y in busy[res])

        if "move" in kinds or "makeup" in kinds:
            for a, outside in self.starts(first, last, length, tz, people):
                b = a + length
                if a <= now or a == o["starts_at"] and o["status"] == "planned" or not all(free(r, a, b) for r in who):
                    continue
                if ok := [r["id"] for r in rooms if free(r["res"], a, b)]:
                    out["slots"].append({"starts_at": a, "ends_at": b, "outside": outside, "rooms": ok})
        a, b = o["starts_at"], o["ends_at"]
        taken = {r["id"] for r in o["rooms"]}
        out["rooms"] = [{"id": r["id"], "code": r["code"], "capacity": r["capacity"], "free": str(r["id"]) not in taken and free(r["res"], a, b)} for r in rooms]
        if "teacher" in kinds:
            local, held = a.astimezone(tz), Window(a.astimezone(tz).isoweekday(), minutes(a.astimezone(tz)), minutes(b.astimezone(tz)))
            found = rows("""SELECT x.id AS res, t.id, concat_ws(' ', t.title, t.last_name, t.first_name) AS name,
                  EXISTS (SELECT 1 FROM teaching_assignments q JOIN teaching_demands e ON e.id = q.demand_id WHERE q.teacher_id = t.id AND q.status <> 'replaced' AND e.course_id = %(c)s) AS knows
                FROM teachers t JOIN schedulable_resources x ON x.teacher_id = t.id WHERE t.status = 'active' AND t.id <> ALL(%(t)s::uuid[]) ORDER BY 4 DESC, t.last_name, t.first_name""", {"t": people, "c": s.demand.course_id})
            open_ = availability([r["id"] for r in found], local.date())
            out["teachers"] = [{"id": r["id"], "name": r["name"], "knows": r["knows"], "outside": not covers(open_[str(r["id"])], held)} for r in found if free(r["res"], a, b)]
        return Response(out)

    @staticmethod
    def day(v):
        try:
            return parse_date(v) if v else None
        except ValueError:
            return None

    @staticmethod
    def busy(session_id, lo, hi) -> dict:
        """Réservations officielles et absences ; la séance elle-même libère sa place."""
        out = defaultdict(list)
        for r in rows("""SELECT resource_id, lower(occupied_range) AS a, upper(occupied_range) AS b FROM active_resource_reservations WHERE status = 'active' AND session_id IS DISTINCT FROM %(s)s AND occupied_range && tstzrange(%(a)s, %(b)s)
                UNION ALL SELECT resource_id, lower(occupied_range), upper(occupied_range) FROM resource_blocks WHERE state <> 'cancelled' AND occupied_range && tstzrange(%(a)s, %(b)s)""", {"s": session_id, "a": lo, "b": hi}):
            out[r["resource_id"]].append((r["a"], r["b"]))
        return out

    @staticmethod
    def starts(first, last, length, tz, people):
        """Débuts possibles selon le calendrier de l'établissement ; signale ceux hors des disponibilités déclarées."""
        policy = rows("""SELECT c.id FROM calendar_policies c JOIN organization_nodes n ON n.id = c.scope_node_id WHERE n.is_root
            ORDER BY EXISTS (SELECT 1 FROM calendar_policy_programs x WHERE x.policy_id = c.id), c.priority DESC, c.created_at, c.id LIMIT 1""")
        if not policy:
            return
        p = {"p": policy[0]["id"]}
        slots = [Window(r["weekday"], minutes(r["start_time"]), minutes(r["end_time"])) for r in rows("SELECT weekday, start_time, end_time FROM calendar_time_slots WHERE policy_id = %(p)s AND slot_kind = 'teaching' ORDER BY 1, 2", p)]
        closed = [(r["starts_at"], r["ends_at"]) for r in rows("SELECT starts_at, ends_at FROM calendar_exceptions WHERE policy_id = %(p)s AND kind <> 'opening'", p)]
        size, whole = int(length.total_seconds() // 60), merge(slots)
        for n in range((last - first).days + 1):
            d = first + timedelta(days=n)
            here = [w for w in slots if w.day == d.isoweekday()]
            open_ = availability(people, d)
            for m in sorted({m for w in here for m in range(w.start, w.end, size)}):
                w = Window(d.isoweekday(), m, m + size)
                a = datetime(d.year, d.month, d.day, m // 60, m % 60, tzinfo=tz)
                if covers(whole, w) and not any(x < a + length and a < y for x, y in closed):
                    yield a, not all(covers(open_[t], w) for t in people)


def minutes(t) -> int:
    return t.hour * 60 + t.minute


def covers(windows: list[Window], w: Window) -> bool:
    return any(x.day == w.day and x.start <= w.start and w.end <= x.end for x in windows)


def availability(teachers: list, day) -> dict:
    out = defaultdict(list)
    for r in rows("SELECT teacher_id, weekday, time_start, time_end FROM teacher_availability WHERE effect = 'available' AND teacher_id = ANY(%(t)s::uuid[]) AND weekday = %(w)s AND valid_from <= %(d)s AND (valid_to IS NULL OR valid_to >= %(d)s)",
                  {"t": [str(t) for t in teachers], "d": day, "w": day.isoweekday()}):
        out[str(r["teacher_id"])].append(Window(r["weekday"], minutes(r["time_start"]), minutes(r["time_end"])))
    return defaultdict(list, {k: merge(v) for k, v in out.items()})
