"""Échanges entre le solveur et la base cliente : jeu fictif, lecture d'une campagne, enregistrement des versions."""
from __future__ import annotations

import hashlib
import json
import uuid
from collections import defaultdict
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import psycopg
from psycopg.types.json import Jsonb

from . import datasets
from .model import Busy, Calendar, Demand, Instance, Lock, Proposal, Room, Teacher, Window, check_references, dump, hhmm

NS = uuid.UUID("5f0c6f0e-8a55-4d0e-9a3e-6f1d1c7c4a40")
ACTOR = uuid.uuid5(NS, "planificateur")


LABELS = {"equilibre": "équilibrée", "etudiants": "confort des étudiants", "enseignants": "préférences des enseignants"}


def u(x: str) -> uuid.UUID:
    return uuid.uuid5(NS, x)


# ── données de démonstration ─────────────────────────────────────
def seed(cur: psycopg.Cursor, actor: uuid.UUID = ACTOR, base: bool = True, shift_weeks: int = 0, resolved: bool = True) -> None:
    """base=False : la racine, les paramètres, les rôles et les contraintes existent déjà (client provisionné)."""
    data = datasets.demo(resolved)
    if shift_weeks:  # décalage entier de semaines : l'alternance A/B et les fermetures gardent leur place
        def move(d: str) -> str:
            return (date.fromisoformat(d) + timedelta(weeks=shift_weeks)).isoformat()

        data["meta"]["period"] = [move(d) for d in data["meta"]["period"]]
        data["meta"]["closed"] = [[move(a), move(b)] for a, b in data["meta"]["closed"]]
    tz = data["meta"]["timezone"]
    start, end = data["meta"]["period"]

    def ins(table: str, **kw):
        cur.execute(f"INSERT INTO {table} ({', '.join(kw)}) VALUES ({', '.join(['%s'] * len(kw))})", list(kw.values()))

    if base:
        ins("organization_node_types", id=u("nt"), code="groupe", label="Groupe", category="mixed")
        ins("organization_nodes", id=u("root"), node_type_id=u("nt"), code="GMA", name="Groupe Marie-Albert", is_root=True)
        ins("tenant_settings", tenant_id=u("tenant"), root_node_id=u("root"), timezone=tz)
        ins("roles", id=u("resp"), code="responsable", label="Responsable pédagogique")
        ins("roles", id=u("dir"), code="direction", label="Direction académique")
        root = u("root")
    else:
        cur.execute("SELECT id FROM organization_nodes WHERE is_root")
        root = cur.fetchone()[0]
    ins("academic_years", id=u("y"), code="2026-2027", starts_on="2026-10-01", ends_on="2027-07-31")
    ins("academic_terms", id=u("s1"), academic_year_id=u("y"), code="S1", label="Semestre 1", starts_on=start, ends_on=end)
    for m, n in (("CM", "Cours magistral"), ("TD", "Travaux dirigés"), ("TP", "Travaux pratiques")):
        ins("teaching_modalities", id=u("m" + m), code=m, name=n)
        ins("room_types", id=u("rt" + m), code=m, label=n)
    for e, n in (("vp", "Vidéoprojecteur"), ("pc", "Poste informatique")):
        ins("equipment_types", id=u("e" + e), code=e, label=n)
    ins("sites", id=u("site"), code="DLA", name="Campus de Douala", timezone=tz)
    ins("buildings", id=u("bat"), site_id=u("site"), code="A", name="Bâtiment A")
    ins("floors", id=u("fl"), building_id=u("bat"), label="RDC", floor_number=0)
    for r in data["rooms"]:
        ins("rooms", id=u("r" + r["id"]), floor_id=u("fl"), room_type_id=u("rt" + r["type"]), code=r["id"], name=r["name"], capacity=r["capacity"])
        for e, q in r["equipment"].items():
            ins("room_equipment", room_id=u("r" + r["id"]), equipment_id=u("e" + e), quantity=q)
    for t in data["teachers"]:
        title, last, first = t["name"].split(" ", 2)
        ins("teachers", id=u(t["id"]), title=title, last_name=last, first_name=first)
        ins("teacher_workload_policies", teacher_id=u(t["id"]), max_weekly_minutes=t["max_weekly"], max_daily_minutes=t["max_daily"], valid_from=start)
        for d, a, b in t["available"] or []:
            ins("teacher_availability", teacher_id=u(t["id"]), weekday=d, time_start=a, time_end=b, effect="available", valid_from=start)
        for d, a, b, w in t.get("preferences", []):
            ins("teacher_preferences", teacher_id=u(t["id"]), weekday=d, time_start=a, time_end=b, weight=w)
    # calendrier : les trous entre créneaux sont les pauses
    ins("calendar_policies", id=u("cal"), scope_node_id=root, name="Calendrier général", valid_from=start, timezone=tz)
    for i, (d, a, b) in enumerate(data["calendar"]["windows"]):
        ins("calendar_time_slots", policy_id=u("cal"), weekday=d, start_time=a, end_time=b, slot_kind="teaching", label=f"Créneau {i % 5 + 1}")
    for a, b in data["meta"]["closed"]:
        cur.execute("INSERT INTO calendar_exceptions(policy_id, starts_at, ends_at, kind) VALUES (%s, %s::timestamp AT TIME ZONE %s, %s::timestamp AT TIME ZONE %s, 'closure')", (u("cal"), a, tz, b, tz))
    # maquettes, promotions, groupes
    cohorts = {"GL1": ("GL", "L1", 1), "GL2": ("GL", "L2", 3), "GL3": ("GL", "L3", 5), "RT2": ("RT", "L2", 3)}
    for i, lv in enumerate(("L1", "L2", "L3"), 1):
        ins("academic_levels", id=u(lv), code=lv, label=f"Licence {i}", sort_order=i)
    for p, n in (("GL", "Génie logiciel"), ("RT", "Réseaux et télécoms")):
        ins("programs", id=u("p" + p), owner_node_id=root, code=p, name=n)
        ins("program_versions", id=u("pv" + p), program_id=u("p" + p), version_no=1)
    for c, (p, lv, sem) in cohorts.items():
        ins("curriculum_semesters", id=u("sem" + c), program_version_id=u("pv" + p), semester_no=sem, label=f"S{sem}", level_id=u(lv))
        ins("curriculum_units", id=u("ue" + c), curriculum_semester_id=u("sem" + c), code="UE1", title="Enseignements")
        ins("cohorts", id=u("co" + c), owner_node_id=root, academic_year_id=u("y"), program_version_id=u("pv" + p), level_id=u(lv), code=c, label=f"{lv} {p}")
        ins("curriculum_term_offerings", id=u("of" + c), cohort_id=u("co" + c), curriculum_semester_id=u("sem" + c), academic_term_id=u("s1"), program_version_id=u("pv" + p), level_id=u(lv), academic_year_id=u("y"), status="open")
    for g, n in data["groups"].items():
        ins("atomic_groups", id=u("g" + g), cohort_id=u("co" + g.split("-")[0]), code=g, size_estimate=n)
    ins("planning_periods", id=u("per"), name="Semestre 1", starts_on=start, ends_on=end)
    seen: set[str] = set()

    def once(key: str) -> bool:
        if key in seen:
            return False
        seen.add(key)
        return True

    for d in data["demands"]:
        code = d["id"].split("-")[0]
        m = d["modality"]
        cos = sorted({g.split("-")[0] for g in d["groups"]})
        if once("c" + code):
            ins("courses", id=u("c" + code), code=code, name=d["label"].split(" (")[0])
        for c in cos:
            if once(f"cc{code}{c}"):
                ins("curriculum_courses", id=u(f"cc{code}{c}"), unit_id=u("ue" + c), course_id=u("c" + code))
            if once(f"rq{code}{c}{m}"):
                ins("course_requirements", id=u(f"rq{code}{c}{m}"), curriculum_course_id=u(f"cc{code}{c}"), modality_id=u("m" + m), required_minutes=d["minutes"])
                for rt in d["room_types"]:
                    ins("requirement_room_types", course_requirement_id=u(f"rq{code}{c}{m}"), room_type_id=u("rt" + rt))
                for e, q in d.get("equipment", {}).items():
                    ins("requirement_equipment", course_requirement_id=u(f"rq{code}{c}{m}"), equipment_id=u("e" + e), min_quantity=q)
        tg = "+".join(d["groups"])
        if once("tg" + tg):
            ins("teaching_groups", id=u("tg" + tg), code=tg, label=tg)
            for g in d["groups"]:
                ins("teaching_group_members", teaching_group_id=u("tg" + tg), atomic_group_id=u("g" + g))
        did = u("d" + d["id"])
        ins("teaching_demands", id=did, planning_period_id=u("per"), course_id=u("c" + code), modality_id=u("m" + m), required_minutes=d["minutes"], min_session_minutes=d["min_session"], max_session_minutes=d["max_session"])
        for c in cos:
            ins("demand_coverages", demand_id=did, offering_id=u("of" + c), course_requirement_id=u(f"rq{code}{c}{m}"))
        ins("teaching_demand_groups", demand_id=did, teaching_group_id=u("tg" + tg))
        for t in d["teachers"]:
            ins("teaching_assignments", demand_id=did, teacher_id=u(t), assigned_minutes=d["minutes"], status="confirmed", assigned_by=actor)
        cur.execute("UPDATE teaching_demands SET status = 'ready' WHERE id = %s", (did,))
    cur.execute("UPDATE program_versions SET status = 'published', published_at = now()")
    for code, strength in (("demand_unplaced", "hard"), ("resource_overlap", "hard")) if base else ():
        ins("constraint_definitions", code=code, default_strength=strength, engine_version="1")
    ins("planning_campaigns", id=u("camp"), name="Emplois du temps, semestre 1", kind="term", period_id=u("per"), owner_node_id=root, created_by=actor)
    for c in cohorts:
        ins("planning_scopes", campaign_id=u("camp"), cohort_id=u("co" + c))
    cur.execute("INSERT INTO planning_campaign_groups(campaign_id, atomic_group_id) SELECT %s, a.id FROM atomic_groups a JOIN planning_scopes s ON s.cohort_id = a.cohort_id WHERE s.campaign_id = %s", (u("camp"), u("camp")))


# ── lecture ──────────────────────────────────────────────────────
def teaching_weeks(cur: psycopg.Cursor, policy: uuid.UUID, start: date, end: date, tz: str, origin: date) -> int:
    """Plus grand nombre de semaines que tout jour ouvré garantit, en comptant séparément les semaines A et B."""
    cur.execute("""
        SELECT s.weekday, mod((date_trunc('week', d)::date - date_trunc('week', %(o)s::date)::date) / 7, 2) AS b, count(DISTINCT d)
        FROM generate_series(%(a)s::date, %(e)s::date, interval '1 day') d
        JOIN calendar_time_slots s ON s.weekday = extract(isodow FROM d) AND s.slot_kind = 'teaching'
        WHERE s.policy_id = %(policy)s
          AND NOT EXISTS (SELECT 1 FROM calendar_exceptions x WHERE x.policy_id = s.policy_id AND x.kind <> 'opening'
              AND tstzrange(x.starts_at, x.ends_at) && tstzrange((d::date + s.start_time) AT TIME ZONE %(tz)s, (d::date + s.end_time) AT TIME ZONE %(tz)s))
        GROUP BY 1, 2""", {"policy": policy, "a": start, "e": end, "tz": tz, "o": origin})
    n: dict = defaultdict(dict)
    for wd, b, c in cur.fetchall():
        n[wd][int(b)] = c
    best = 0
    for w in range(1, 54):
        if all(x.get(0, 0) >= (w + 1) // 2 and x.get(1, 0) >= w // 2 for x in n.values()):
            best = w
    return best


def read_instance(cur: psycopg.Cursor, campaign: uuid.UUID, step: int = 15, base: uuid.UUID | None = None, fresh: bool = False) -> Instance:
    """Construit l'entrée du solveur depuis la base. Prototype : un seul calendrier, celui de la racine."""
    cur.execute("SELECT p.id, p.starts_on, p.ends_on, c.effective_from FROM planning_campaigns c JOIN planning_periods p ON p.id = c.period_id WHERE c.id = %s", (campaign,))
    period, start, end, effective = cur.fetchone()
    effective = max(start, effective or start)
    # un profil réservé à certaines formations ne vaut pas pour tout l'établissement ; l'ordre départage toujours les égalités
    cur.execute("""SELECT c.id, c.timezone FROM calendar_policies c JOIN organization_nodes n ON n.id = c.scope_node_id WHERE n.is_root
        ORDER BY EXISTS (SELECT 1 FROM calendar_policy_programs x WHERE x.policy_id = c.id), c.priority DESC, c.created_at, c.id LIMIT 1""")
    policy, tz = cur.fetchone()

    def mn(t) -> int:
        return t.hour * 60 + t.minute

    cur.execute("SELECT weekday, start_time, end_time FROM calendar_time_slots WHERE policy_id = %s AND slot_kind = 'teaching'", (policy,))
    cal = Calendar(step, [Window(d, mn(a), mn(b)) for d, a, b in cur.fetchall()], teaching_weeks(cur, policy, effective, end, tz, start))
    cur.execute("SELECT g.id, g.size_estimate, c.max_daily_minutes FROM planning_campaign_groups x JOIN atomic_groups g ON g.id = x.atomic_group_id JOIN cohorts c ON c.id = g.cohort_id WHERE x.campaign_id = %s", (campaign,))
    rows = cur.fetchall()
    groups = {str(i): n for i, n, _ in rows}
    daily = {str(i): m for i, _, m in rows}

    # charge et disponibilités valables à la date d'effet : un enseignant arrivé en cours de période doit pouvoir être planifié
    cur.execute("SELECT t.id, concat_ws(' ', t.title, t.last_name, t.first_name), w.max_daily_minutes, w.max_weekly_minutes FROM teachers t LEFT JOIN LATERAL (SELECT * FROM teacher_workload_policies p WHERE p.teacher_id = t.id AND p.valid_from <= %s ORDER BY valid_from DESC LIMIT 1) w ON true WHERE t.status = 'active'", (effective,))
    teachers = {str(i): Teacher(str(i), n, None, [], d or 480, w or 1500) for i, n, d, w in cur.fetchall()}
    cur.execute("SELECT teacher_id, weekday, time_start, time_end FROM teacher_availability WHERE effect = 'available' AND valid_from <= %s AND (valid_to IS NULL OR valid_to >= %s)", (effective, end))
    for i, d, a, b in cur.fetchall():
        if str(i) in teachers:
            t = teachers[str(i)]
            t.available = (t.available or []) + [Window(d, mn(a), mn(b))]
    cur.execute("SELECT teacher_id, weekday, time_start, time_end, weight FROM teacher_preferences")
    for i, d, a, b, w in cur.fetchall():
        if str(i) in teachers:
            teachers[str(i)].preferences.append((Window(d, mn(a), mn(b)), w))

    cur.execute("SELECT r.id, r.code, r.capacity, y.code, COALESCE(r.travel_zone_id, s.travel_zone_id) FROM rooms r JOIN room_types y ON y.id = r.room_type_id JOIN floors f ON f.id = r.floor_id JOIN buildings b ON b.id = f.building_id JOIN sites s ON s.id = b.site_id WHERE r.status = 'active'")
    rooms = {str(i): Room(str(i), n, c, t, {}, str(z)) for i, n, c, t, z in cur.fetchall()}
    cur.execute("SELECT room_id, e.code, quantity FROM room_equipment x JOIN equipment_types e ON e.id = x.equipment_id")
    for i, e, q in cur.fetchall():
        if str(i) in rooms:
            rooms[str(i)].equipment[e] = q
    cur.execute("SELECT from_zone_id, to_zone_id, min(minimum_minutes) FROM travel_times GROUP BY 1, 2")
    travel = {(str(a), str(b)): m for a, b, m in cur.fetchall()}

    demands: dict[str, Demand] = {}
    cur.execute("""
        SELECT d.id, c.name || ' (' || m.code || ')', m.code,
          -- volume restant : moins ce qui a été assuré hors EduPlan, moins les séances officielles antérieures à la date d'effet
          d.required_minutes - d.delivered_before_minutes - COALESCE((SELECT sum(extract(epoch FROM o.ends_at - o.starts_at) / 60)::int FROM course_occurrences o JOIN timetable_versions v ON v.id = o.version_id AND v.state = 'published'
            JOIN session_identities s ON s.id = o.session_id WHERE s.demand_id = d.id AND s.campaign_id = %(c)s AND o.status = 'planned' AND s.execution_status <> 'not_delivered' AND o.starts_at < %(x)s::timestamp AT TIME ZONE %(tz)s), 0),
          d.min_session_minutes, d.max_session_minutes, m.requires_room,
          (SELECT array_agg(y.code) FROM demand_room_types x JOIN room_types y ON y.id = x.room_type_id WHERE x.demand_id = d.id),
          (SELECT array_agg(DISTINCT gm.atomic_group_id::text) FROM teaching_demand_groups g JOIN teaching_group_members gm USING (teaching_group_id) WHERE g.demand_id = d.id),
          (SELECT array_agg(a.teacher_id::text) FROM teaching_assignments a WHERE a.demand_id = d.id AND a.status = 'confirmed'),
          (SELECT jsonb_agg(k.t) FROM (SELECT jsonb_agg(y.code) t FROM demand_coverages v JOIN requirement_room_types x ON x.course_requirement_id = v.course_requirement_id JOIN room_types y ON y.id = x.room_type_id WHERE v.demand_id = d.id GROUP BY v.course_requirement_id) k),
          (SELECT jsonb_object_agg(k.code, k.q) FROM (SELECT e.code, max(x.min_quantity) q FROM demand_coverages v JOIN requirement_equipment x ON x.course_requirement_id = v.course_requirement_id JOIN equipment_types e ON e.id = x.equipment_id WHERE v.demand_id = d.id GROUP BY 1) k)
        FROM teaching_demands d JOIN courses c ON c.id = d.course_id JOIN teaching_modalities m ON m.id = d.modality_id
        WHERE d.planning_period_id = %(p)s AND d.status = 'ready'""", {"p": period, "c": campaign, "x": effective, "tz": tz})
    for i, label, m, total, lo, hi, room, override, gs, ts, types, eq in cur.fetchall():
        types, eq = (json.loads(x) if isinstance(x, str) else x for x in (types, eq))  # Django renvoie le JSON en texte
        if set(gs) <= set(groups) and total > 0:
            # reliquat plus court qu'une séance normale : une séance raccourcie, alignée sur le pas
            hi = min(hi, -(-total // step) * step)
            lo, total = min(lo, hi), max(total, hi)
            # cours mutualisé : un type de salle doit convenir à toutes les exigences qui en précisent
            common = set.intersection(*map(set, types)) if types else set()
            if types and not common:
                common = {"(types incompatibles entre maquettes)"}
            demands[str(i)] = Demand(str(i), label, m, total, lo, hi, sorted(gs), sorted(ts or []), sorted(override) if override else sorted(common), eq or {}, room)

    # occupations officielles des autres campagnes, ramenées à la semaine type (prudent : toute occupation bloque son créneau)
    cur.execute("""
        SELECT r.kind, COALESCE(r.teacher_id, r.room_id, r.atomic_group_id)::text, extract(isodow FROM lower(a.occupied_range) AT TIME ZONE %(tz)s)::int,
               (lower(a.occupied_range) AT TIME ZONE %(tz)s)::time, (upper(a.occupied_range) AT TIME ZONE %(tz)s)::time,
               mod((date_trunc('week', lower(a.occupied_range) AT TIME ZONE %(tz)s)::date - date_trunc('week', %(a)s::date)::date) / 7, 2)::int
        FROM active_resource_reservations a JOIN schedulable_resources r ON r.id = a.resource_id JOIN session_identities s ON s.id = a.session_id
        WHERE a.status = 'active' AND s.campaign_id <> %(c)s AND a.occupied_range && tstzrange(%(x)s::timestamptz, %(e)s::timestamptz + interval '1 day')
        GROUP BY 1, 2, 3, 4, 5, 6""", {"tz": tz, "a": start, "x": effective, "e": end, "c": campaign})
    names = {"teacher": teachers, "room": rooms, "atomic_group": groups}
    busy = [Busy("group" if k == "atomic_group" else k, i, Window(d, mn(a), mn(b)), "AB"[p]) for k, i, d, a, b, p in cur.fetchall() if i in names[k]]
    # version de base : par défaut la version publiée. Ses séances verrouillées (série, ou une occurrence à venir) restent
    # en place ; les autres servent de référence de stabilité. `fresh` : tout recalculer, sans référence.
    locks, previous = [], []
    if not fresh:
        if base is None:
            cur.execute("SELECT id FROM timetable_versions WHERE campaign_id = %s AND state = 'published'", (campaign,))
            base = (cur.fetchone() or [None])[0]
        if base is not None:
            cur.execute("""
                SELECT s.demand_id::text, s.weekday, s.local_start_time, s.duration_minutes, s.week_interval, s.anchor_date,
                  s.is_locked OR EXISTS (SELECT 1 FROM course_occurrences o WHERE o.series_id = s.id AND o.is_locked AND o.status = 'planned'
                                          AND o.starts_at >= %(x)s::timestamp AT TIME ZONE %(tz)s),
                  (SELECT x.room_id::text FROM course_occurrences o JOIN occurrence_resources r ON r.occurrence_id = o.id
                     JOIN schedulable_resources x ON x.id = r.resource_id AND x.kind = 'room' WHERE o.series_id = s.id ORDER BY o.starts_at LIMIT 1)
                FROM session_series s WHERE s.version_id = %(v)s AND s.ends_on >= %(x)s""", {"v": base, "x": effective, "tz": tz})
            for did, wd, t, dur, interval, anchor, is_locked, room in cur.fetchall():
                if did not in demands:
                    continue
                parity = "AB" if interval == 1 else "AB"[((anchor - start).days // 7) % 2]
                (locks if is_locked else previous).append(Lock(did, wd, mn(t), dur, room if room in rooms else None, parity))
    inst = Instance("Base cliente", cal, groups, teachers, rooms, demands, travel, locks, busy, 480, daily,
                    {"start": start.isoformat(), "end": end.isoformat(), "effective": effective.isoformat(), "timezone": tz, "policy": str(policy),
                     "base_version": str(base) if base and not fresh else None}, previous)
    check_references(inst)
    return inst


# ── enregistrement ───────────────────────────────────────────────
def create_run(cur: psycopg.Cursor, inst: Instance, campaign: uuid.UUID, limit: int, actor: uuid.UUID, key: str | None = None) -> uuid.UUID:
    snap = dump(inst)
    digest = hashlib.sha256(json.dumps(snap, sort_keys=True).encode()).hexdigest()
    run = uuid.uuid4()
    cur.execute("INSERT INTO planning_runs(id, campaign_id, idempotency_key, input_snapshot, input_hash, model_version, status, time_limit_seconds, requested_by) VALUES (%s,%s,%s,%s,%s,'cp-sat-proto-1','queued',%s,%s)",
                (run, campaign, key or str(run), Jsonb(snap), digest, limit, actor))
    return run


def finish_run(cur: psycopg.Cursor, run: uuid.UUID, props: list[Proposal], diagnostic: list[dict]) -> None:
    status = "infeasible" if not props else "optimal" if all(p.status == "optimal" for p in props) else "feasible"
    cur.execute("UPDATE planning_runs SET status = %s, finished_at = now(), diagnostic = %s, updated_at = now() WHERE id = %s", (status, Jsonb({"findings": diagnostic}), run))


def store(cur: psycopg.Cursor, inst: Instance, campaign: uuid.UUID, props: list[Proposal], run: uuid.UUID, actor: uuid.UUID = ACTOR) -> list[uuid.UUID]:
    start, end = date.fromisoformat(inst.meta["start"]), date.fromisoformat(inst.meta["end"])
    cur.execute("SELECT COALESCE(max(version_no), 0) FROM timetable_versions WHERE campaign_id = %s", (campaign,))
    no = cur.fetchone()[0]
    cur.execute("SELECT id FROM timetable_versions WHERE campaign_id = %s AND state = 'published'", (campaign,))
    based = (cur.fetchone() or [None])[0]
    cur.execute("SELECT COALESCE(teacher_id, room_id, atomic_group_id)::text, id FROM schedulable_resources")
    res = dict(cur.fetchall())
    cur.execute("SELECT g.demand_id::text, array_agg(g.teaching_group_id) FROM teaching_demand_groups g GROUP BY 1")
    tgs = dict(cur.fetchall())
    cur.execute("SELECT COALESCE(range_agg(tstzrange(starts_at, ends_at)), '{}')::text FROM calendar_exceptions WHERE policy_id = %s AND kind <> 'opening'", (inst.meta["policy"],))
    closed = cur.fetchone()[0]
    effective = date.fromisoformat(inst.meta["effective"])
    monday = start - timedelta(days=start.isoweekday() - 1)
    out = []
    for p in props:
        no += 1
        ver = uuid.uuid4()
        out.append(ver)
        cur.execute("INSERT INTO timetable_versions(id, campaign_id, version_no, label, run_id, based_on_version_id, objective_value, coverage, created_by) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                    (ver, campaign, no, f"Proposition {LABELS.get(p.profile, p.profile)}", run, based, p.objective,
                     Jsonb({"unplaced_minutes_per_cycle": p.unplaced, "soft": p.soft,
                            "optimality": {"status": p.status, "objective": p.objective,
                                           "best_bound": p.best_bound, "relative_gap": p.relative_gap}}), actor))
        series, sg, sr = [], [], []
        dated: dict[str, list] = defaultdict(list)
        for x in p.sessions:
            sid = uuid.uuid4()
            biweekly = x.parity != "AB" and inst.calendar.cycle_weeks == 2
            anchor = monday + timedelta(days=7 if x.parity == "B" else 0)
            series.append((sid, ver, x.demand, "weekly", 2 if biweekly else 1, anchor, x.day, effective, end, hhmm(x.start), x.duration, inst.meta["timezone"], x.locked))
            sg += [(sid, g) for g in tgs[x.demand]]
            sr += [(sid, res[t], "lead" if i == 0 else "assistant") for i, t in enumerate(inst.demands[x.demand].teachers)] + ([(sid, res[x.room], "room")] if x.room else [])
        cur.executemany("INSERT INTO session_series(id, version_id, demand_id, frequency, week_interval, anchor_date, weekday, starts_on, ends_on, local_start_time, duration_minutes, timezone, is_locked) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)", series)
        cur.executemany("INSERT INTO series_groups VALUES (%s,%s)", sg)
        cur.executemany("INSERT INTO series_resources VALUES (%s,%s,%s)", sr)
        # dates réelles, hors fermetures, arrêtées dès que le volume du besoin est atteint
        cur.execute("SELECT s.demand_id::text, s.id, x.starts_at, x.ends_at, s.duration_minutes FROM session_series s CROSS JOIN LATERAL expand_series(s.id, %s::tstzmultirange) x WHERE s.version_id = %s ORDER BY x.starts_at, s.id", (closed, ver))
        for d, sid, a, b, dur in cur.fetchall():
            if sum(z[3] for z in dated[d]) < inst.demands[d].minutes:
                dated[d].append((sid, a, b, dur))
        ids, occ = [], []
        for d, lst in dated.items():
            for sid, a, b, _ in lst:
                si, oi = uuid.uuid4(), uuid.uuid4()
                ids.append((si, campaign, d, "solver"))
                occ.append((oi, ver, si, sid, a, b))
        cur.executemany("INSERT INTO session_identities(id, campaign_id, demand_id, origin) VALUES (%s,%s,%s,%s)", ids)
        cur.executemany("INSERT INTO course_occurrences(id, version_id, session_id, series_id, starts_at, ends_at) VALUES (%s,%s,%s,%s,%s,%s)", occ)
        cur.execute("INSERT INTO occurrence_groups SELECT o.id, g.teaching_group_id FROM course_occurrences o JOIN series_groups g ON g.series_id = o.series_id WHERE o.version_id = %s", (ver,))
        cur.execute("INSERT INTO occurrence_resources SELECT o.id, r.resource_id, r.role FROM course_occurrences o JOIN series_resources r ON r.series_id = o.series_id WHERE o.version_id = %s", (ver,))
        # absences et fermetures ponctuelles déjà déclarées : la séance du jour est déplacée dans sa semaine
        absences = avoid_blocks(cur, inst, campaign, ver)
        cur.execute("UPDATE timetable_versions SET coverage = coalesce(coverage, '{}'::jsonb) || %s WHERE id = %s", (Jsonb({"absences": absences}), ver))
        if based:  # le passé officiel est repris à l'identique, avec les mêmes identités de séance
            cur.execute("""INSERT INTO course_occurrences(id, version_id, session_id, starts_at, ends_at, status, is_locked)
              SELECT gen_random_uuid(), %s, session_id, starts_at, ends_at, status, true FROM course_occurrences WHERE version_id = %s AND starts_at < %s::timestamp AT TIME ZONE %s""", (ver, based, effective, inst.meta["timezone"]))
            for t, c in (("occurrence_groups", "teaching_group_id"), ("occurrence_resources", "resource_id, role")):
                cur.execute(f"INSERT INTO {t} SELECT n.id, {', '.join('x.' + k for k in c.split(', '))} FROM course_occurrences n JOIN course_occurrences o ON o.session_id = n.session_id AND o.version_id = %s JOIN {t} x ON x.occurrence_id = o.id WHERE n.version_id = %s", (based, ver))
        for d, m in p.unplaced.items():
            cur.execute("INSERT INTO planning_conflicts(version_id, run_id, demand_id, constraint_code, severity, source, details) VALUES (%s,%s,%s,'demand_unplaced','error','solver',%s)", (ver, run, d, Jsonb({"minutes_per_cycle": m, "reasons": p.reasons.get(d, [])})))
    return out

def avoid_blocks(cur: psycopg.Cursor, inst: Instance, campaign: uuid.UUID, ver: uuid.UUID) -> dict[str, int]:
    """Séances datées qui tombent sur une absence, une maintenance ou une fermeture déclarée (resource_blocks).

    La semaine type ne peut pas éviter un empêchement ponctuel : on déplace la séance concernée dans la même semaine,
    vers le créneau le plus proche où toutes ses ressources (enseignants, salle, groupes) sont libres, l'enseignant
    disponible, le calendrier ouvert et l'établissement non fermé. Sans créneau, elle reste : le conflit la signale.
    Les plafonds quotidiens ne sont pas revérifiés ici (le contrôle de la version les relit).
    """
    tz = ZoneInfo(inst.meta["timezone"])
    effective, end = date.fromisoformat(inst.meta["effective"]), date.fromisoformat(inst.meta["end"])
    lo = datetime.combine(effective, time(0), tz)
    hi = datetime.combine(end + timedelta(days=1), time(0), tz)
    cur.execute("SELECT resource_id::text, lower(occupied_range), upper(occupied_range) FROM resource_blocks WHERE state <> 'cancelled' AND occupied_range && tstzrange(%s, %s)", (lo, hi))
    blocks: dict[str, list[tuple[datetime, datetime]]] = defaultdict(list)
    for r, a, b in cur.fetchall():
        blocks[r].append((a, b))
    if not blocks:
        return {"moved": 0, "unresolved": 0}
    cur.execute("""
        SELECT o.id, o.starts_at, o.ends_at, ARRAY(
          SELECT r.resource_id::text FROM occurrence_resources r WHERE r.occurrence_id = o.id
          UNION SELECT x.id::text FROM occurrence_groups g JOIN teaching_group_members m USING (teaching_group_id)
                JOIN schedulable_resources x ON x.atomic_group_id = m.atomic_group_id WHERE g.occurrence_id = o.id)
        FROM course_occurrences o WHERE o.version_id = %s AND o.status = 'planned' AND o.starts_at >= %s""", (ver, lo))
    occ = cur.fetchall()
    busy: dict[str, list[list]] = defaultdict(list)  # ressource -> [début, fin, occurrence]
    for oid, a, b, res in occ:
        for r in res:
            busy[r].append([a, b, oid])
    cur.execute("""
        SELECT a.resource_id::text, lower(a.occupied_range), upper(a.occupied_range) FROM active_resource_reservations a
        JOIN session_identities s ON s.id = a.session_id WHERE a.status = 'active' AND s.campaign_id <> %s AND a.occupied_range && tstzrange(%s, %s)""", (campaign, lo, hi))
    for r, a, b in cur.fetchall():
        busy[r].append([a, b, None])
    cur.execute("SELECT lower(r), upper(r) FROM calendar_exceptions x, LATERAL (SELECT tstzrange(x.starts_at, x.ends_at) r) z WHERE x.policy_id = %s AND x.kind <> 'opening'", (inst.meta["policy"],))
    closed = cur.fetchall()
    cur.execute("SELECT id::text, teacher_id::text FROM schedulable_resources WHERE kind = 'teacher'")
    teacher_of = dict(cur.fetchall())

    def hit(spans, a, b, skip=None) -> bool:
        return any(x[0] < b and a < x[1] and (len(x) < 3 or x[2] != skip) for x in spans)

    def available(res, day: int, m0: int, m1: int) -> bool:
        for r in res:
            t = inst.teachers.get(teacher_of.get(r, ""))
            if t and t.available is not None and not any(w.day == day and w.start <= m0 and m1 <= w.end for w in t.available):
                return False
        return True

    moved = unresolved = 0
    for oid, a, b, res in occ:
        if not any(hit(blocks[r], a, b) for r in res):
            continue
        dur = b - a
        la = a.astimezone(tz)
        monday = la.date() - timedelta(days=la.weekday())
        orig = la.isoweekday() * 1440 + la.hour * 60 + la.minute
        cands = []
        for w in inst.calendar.windows:
            day = monday + timedelta(days=w.day - 1)
            if not effective <= day <= end:
                continue
            for m0 in range(w.start, w.end - int(dur.total_seconds() // 60) + 1, inst.calendar.step):
                s0 = datetime.combine(day, time(m0 // 60, m0 % 60), tz)
                cands.append((abs(w.day * 1440 + m0 - orig) + (0 if w.day == la.isoweekday() else 10000), s0, w.day, m0))
        for _, s0, wd, m0 in sorted(cands, key=lambda c: c[0]):
            s1 = s0 + dur
            if any(c0 < s1 and s0 < c1 for c0, c1 in closed):
                continue
            if any(hit(blocks[r], s0, s1) or hit(busy[r], s0, s1, oid) for r in res):
                continue
            if not available(res, wd, m0, m0 + int(dur.total_seconds() // 60)):
                continue
            cur.execute("UPDATE course_occurrences SET starts_at = %s, ends_at = %s WHERE id = %s", (s0, s1, oid))
            for r in res:
                for x in busy[r]:
                    if x[2] == oid:
                        x[0], x[1] = s0, s1
            moved += 1
            break
        else:
            unresolved += 1
    return {"moved": moved, "unresolved": unresolved}
