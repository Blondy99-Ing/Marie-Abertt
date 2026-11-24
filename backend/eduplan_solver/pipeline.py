"""Chaîne complète sur la base cliente 4.0 : données de démonstration, lecture, calcul, enregistrement, publication."""
from __future__ import annotations

import hashlib
import json
import os
import time
import uuid
from collections import defaultdict
from dataclasses import asdict
from datetime import date, datetime, timedelta

import psycopg
from psycopg.types.json import Jsonb

from . import datasets
from .diagnose import diagnose
from .model import Busy, Calendar, Demand, Instance, Proposal, Room, Teacher, Window, check_references, hhmm
from .solver import proposals
from .verify import verify

NS = uuid.UUID("5f0c6f0e-8a55-4d0e-9a3e-6f1d1c7c4a40")
ACTOR = uuid.uuid5(NS, "planificateur")


def u(x: str) -> uuid.UUID:
    return uuid.uuid5(NS, x)


# ── données de démonstration ─────────────────────────────────────
def seed(cur: psycopg.Cursor) -> None:
    data = datasets.demo()
    tz = data["meta"]["timezone"]
    start, end = data["meta"]["period"]

    def ins(table: str, **kw):
        cur.execute(f"INSERT INTO {table} ({', '.join(kw)}) VALUES ({', '.join(['%s'] * len(kw))})", list(kw.values()))

    ins("organization_node_types", id=u("nt"), code="groupe", label="Groupe", category="mixed")
    ins("organization_nodes", id=u("root"), node_type_id=u("nt"), code="GMA", name="Groupe Marie-Albert", is_root=True)
    ins("tenant_settings", tenant_id=u("tenant"), root_node_id=u("root"), timezone=tz)
    ins("roles", id=u("resp"), code="responsable", label="Responsable pédagogique")
    ins("roles", id=u("dir"), code="direction", label="Direction académique")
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
        for d, a, b in t["available"]:
            ins("teacher_availability", teacher_id=u(t["id"]), weekday=d, time_start=a, time_end=b, effect="available", valid_from=start)
        for d, a, b, w in t.get("preferences", []):
            ins("teacher_preferences", teacher_id=u(t["id"]), weekday=d, time_start=a, time_end=b, weight=w)
    # calendrier : les trous entre créneaux sont les pauses
    ins("calendar_policies", id=u("cal"), scope_node_id=u("root"), name="Calendrier général", valid_from=start, timezone=tz)
    for i, (d, a, b) in enumerate(data["calendar"]["windows"]):
        ins("calendar_time_slots", policy_id=u("cal"), weekday=d, start_time=a, end_time=b, slot_kind="teaching", label=f"Créneau {i % 5 + 1}")
    for a, b in data["meta"]["closed"]:
        cur.execute("INSERT INTO calendar_exceptions(policy_id, starts_at, ends_at, kind) VALUES (%s, %s::timestamp AT TIME ZONE %s, %s::timestamp AT TIME ZONE %s, 'closure')", (u("cal"), a, tz, b, tz))
    # maquettes, promotions, groupes
    cohorts = {"GL1": ("GL", "L1", 1), "GL2": ("GL", "L2", 3), "GL3": ("GL", "L3", 5), "RT2": ("RT", "L2", 3)}
    for i, lv in enumerate(("L1", "L2", "L3"), 1):
        ins("academic_levels", id=u(lv), code=lv, label=f"Licence {i}", sort_order=i)
    for p, n in (("GL", "Génie logiciel"), ("RT", "Réseaux et télécoms")):
        ins("programs", id=u("p" + p), owner_node_id=u("root"), code=p, name=n)
        ins("program_versions", id=u("pv" + p), program_id=u("p" + p), version_no=1)
    for c, (p, lv, sem) in cohorts.items():
        ins("curriculum_semesters", id=u("sem" + c), program_version_id=u("pv" + p), semester_no=sem, label=f"S{sem}", level_id=u(lv))
        ins("curriculum_units", id=u("ue" + c), curriculum_semester_id=u("sem" + c), code="UE1", title="Enseignements")
        ins("cohorts", id=u("co" + c), owner_node_id=u("root"), academic_year_id=u("y"), program_version_id=u("pv" + p), level_id=u(lv), code=c, label=f"{lv} {p}")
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
                ins("course_requirements", id=u(f"rq{code}{c}{m}"), curriculum_course_id=u(f"cc{code}{c}"), modality_id=u("m" + m), required_minutes=d["minutes"], room_type_id=u("rt" + m))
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
            ins("teaching_assignments", demand_id=did, teacher_id=u(t), assigned_minutes=d["minutes"], status="confirmed", assigned_by=ACTOR)
        cur.execute("UPDATE teaching_demands SET status = 'ready' WHERE id = %s", (did,))
    cur.execute("UPDATE program_versions SET status = 'published', published_at = now()")
    for code, strength in (("demand_unplaced", "hard"), ("resource_overlap", "hard")):
        ins("constraint_definitions", code=code, default_strength=strength, engine_version="1")
    ins("planning_campaigns", id=u("camp"), name="Emplois du temps, semestre 1", kind="term", period_id=u("per"), owner_node_id=u("root"), created_by=ACTOR)
    for c in cohorts:
        ins("planning_scopes", campaign_id=u("camp"), cohort_id=u("co" + c))
    cur.execute("INSERT INTO planning_campaign_groups(campaign_id, atomic_group_id) SELECT %s, a.id FROM atomic_groups a JOIN planning_scopes s ON s.cohort_id = a.cohort_id WHERE s.campaign_id = %s", (u("camp"), u("camp")))


# ── lecture ──────────────────────────────────────────────────────
def teaching_weeks(cur: psycopg.Cursor, start: date, end: date, tz: str) -> int:
    """Plus grand nombre de semaines que tout jour ouvré garantit, en comptant séparément les semaines A et B."""
    cur.execute("""
        SELECT s.weekday, mod((date_trunc('week', d)::date - date_trunc('week', %(a)s::date)::date) / 7, 2) AS b, count(DISTINCT d)
        FROM generate_series(%(a)s::date, %(e)s::date, interval '1 day') d
        JOIN calendar_time_slots s ON s.weekday = extract(isodow FROM d) AND s.slot_kind = 'teaching'
        WHERE NOT EXISTS (SELECT 1 FROM calendar_exceptions x WHERE x.policy_id = s.policy_id AND x.kind <> 'opening'
              AND tstzrange(x.starts_at, x.ends_at) && tstzrange((d::date + s.start_time) AT TIME ZONE %(tz)s, (d::date + s.end_time) AT TIME ZONE %(tz)s))
        GROUP BY 1, 2""", {"a": start, "e": end, "tz": tz})
    n: dict = defaultdict(dict)
    for wd, b, c in cur.fetchall():
        n[wd][int(b)] = c
    best = 0
    for w in range(1, 54):
        if all(x.get(0, 0) >= (w + 1) // 2 and x.get(1, 0) >= w // 2 for x in n.values()):
            best = w
    return best


def read_instance(cur: psycopg.Cursor, campaign: uuid.UUID, step: int = 15) -> Instance:
    """Construit l'entrée du solveur depuis la base. Prototype : un seul calendrier, celui de la racine."""
    cur.execute("SELECT p.id, p.starts_on, p.ends_on FROM planning_campaigns c JOIN planning_periods p ON p.id = c.period_id WHERE c.id = %s", (campaign,))
    period, start, end = cur.fetchone()
    cur.execute("SELECT c.id, c.timezone FROM calendar_policies c JOIN organization_nodes n ON n.id = c.scope_node_id WHERE n.is_root ORDER BY c.priority DESC LIMIT 1")
    policy, tz = cur.fetchone()

    def mn(t) -> int:
        return t.hour * 60 + t.minute

    cur.execute("SELECT weekday, start_time, end_time FROM calendar_time_slots WHERE policy_id = %s AND slot_kind = 'teaching'", (policy,))
    cal = Calendar(step, [Window(d, mn(a), mn(b)) for d, a, b in cur.fetchall()], teaching_weeks(cur, start, end, tz))
    cur.execute("SELECT g.id, g.size_estimate FROM planning_campaign_groups x JOIN atomic_groups g ON g.id = x.atomic_group_id WHERE x.campaign_id = %s", (campaign,))
    groups = {str(i): n for i, n in cur.fetchall()}

    cur.execute("SELECT t.id, concat_ws(' ', t.title, t.last_name, t.first_name), w.max_daily_minutes, w.max_weekly_minutes FROM teachers t LEFT JOIN LATERAL (SELECT * FROM teacher_workload_policies p WHERE p.teacher_id = t.id AND p.valid_from <= %s ORDER BY valid_from DESC LIMIT 1) w ON true WHERE t.status = 'active'", (start,))
    teachers = {str(i): Teacher(str(i), n, None, [], d or 480, w or 1500) for i, n, d, w in cur.fetchall()}
    cur.execute("SELECT teacher_id, weekday, time_start, time_end FROM teacher_availability WHERE effect = 'available' AND valid_from <= %s AND (valid_to IS NULL OR valid_to >= %s)", (start, end))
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
        SELECT d.id, c.name || ' (' || m.code || ')', m.code, d.required_minutes, d.min_session_minutes, d.max_session_minutes, m.requires_room, o.code,
          (SELECT array_agg(DISTINCT gm.atomic_group_id::text) FROM teaching_demand_groups g JOIN teaching_group_members gm USING (teaching_group_id) WHERE g.demand_id = d.id),
          (SELECT array_agg(a.teacher_id::text) FROM teaching_assignments a WHERE a.demand_id = d.id AND a.status = 'confirmed'),
          (SELECT array_agg(DISTINCT y.code) FROM demand_coverages v JOIN course_requirements q ON q.id = v.course_requirement_id JOIN room_types y ON y.id = q.room_type_id WHERE v.demand_id = d.id),
          (SELECT jsonb_object_agg(k.code, k.q) FROM (SELECT e.code, max(x.min_quantity) q FROM demand_coverages v JOIN requirement_equipment x ON x.course_requirement_id = v.course_requirement_id JOIN equipment_types e ON e.id = x.equipment_id WHERE v.demand_id = d.id GROUP BY 1) k)
        FROM teaching_demands d JOIN courses c ON c.id = d.course_id JOIN teaching_modalities m ON m.id = d.modality_id LEFT JOIN room_types o ON o.id = d.room_type_id
        WHERE d.planning_period_id = %s AND d.status = 'ready'""", (period,))
    for i, label, m, total, lo, hi, room, override, gs, ts, types, eq in cur.fetchall():
        if set(gs) <= set(groups):
            demands[str(i)] = Demand(str(i), label, m, total, lo, hi, sorted(gs), sorted(ts or []), [override] if override else sorted(types or []), eq or {}, room)

    # occupations officielles des autres campagnes, ramenées à la semaine type (prudent : toute occupation bloque son créneau)
    cur.execute("""
        SELECT r.kind, COALESCE(r.teacher_id, r.room_id, r.atomic_group_id)::text, extract(isodow FROM lower(a.occupied_range) AT TIME ZONE %(tz)s)::int,
               (lower(a.occupied_range) AT TIME ZONE %(tz)s)::time, (upper(a.occupied_range) AT TIME ZONE %(tz)s)::time,
               mod((date_trunc('week', lower(a.occupied_range) AT TIME ZONE %(tz)s)::date - date_trunc('week', %(a)s::date)::date) / 7, 2)::int
        FROM active_resource_reservations a JOIN schedulable_resources r ON r.id = a.resource_id JOIN session_identities s ON s.id = a.session_id
        WHERE a.status = 'active' AND s.campaign_id <> %(c)s AND a.occupied_range && tstzrange(%(a)s::timestamptz, %(e)s::timestamptz + interval '1 day')
        GROUP BY 1, 2, 3, 4, 5, 6""", {"tz": tz, "a": start, "e": end, "c": campaign})
    names = {"teacher": teachers, "room": rooms, "atomic_group": groups}
    busy = [Busy("group" if k == "atomic_group" else k, i, Window(d, mn(a), mn(b)), "AB"[p]) for k, i, d, a, b, p in cur.fetchall() if i in names[k]]
    inst = Instance("Base cliente", cal, groups, teachers, rooms, demands, travel, [], busy, 480, {"start": start, "end": end, "timezone": tz, "policy": policy})
    check_references(inst)
    return inst


# ── enregistrement ───────────────────────────────────────────────
def store(cur: psycopg.Cursor, inst: Instance, campaign: uuid.UUID, props: list[Proposal], limit: int) -> list[uuid.UUID]:
    snap = {"demands": {k: asdict(v) for k, v in inst.demands.items()}, "groups": inst.groups, "weeks": inst.calendar.weeks, "step": inst.calendar.step}
    digest = hashlib.sha256(json.dumps(snap, sort_keys=True).encode()).hexdigest()
    run = uuid.uuid4()
    cur.execute("INSERT INTO planning_runs(id, campaign_id, idempotency_key, input_snapshot, input_hash, model_version, status, time_limit_seconds, started_at, finished_at, requested_by) VALUES (%s,%s,%s,%s,%s,'cp-sat-proto-1',%s,%s,now(),now(),%s)",
                (run, campaign, str(run), Jsonb(snap), digest, "optimal" if all(p.status == "optimal" for p in props) else "feasible", limit, ACTOR))
    cur.execute("SELECT COALESCE(max(version_no), 0) FROM timetable_versions WHERE campaign_id = %s", (campaign,))
    no = cur.fetchone()[0]
    cur.execute("SELECT id FROM timetable_versions WHERE campaign_id = %s AND state = 'published'", (campaign,))
    based = (cur.fetchone() or [None])[0]
    cur.execute("SELECT COALESCE(teacher_id, room_id, atomic_group_id)::text, id FROM schedulable_resources")
    res = dict(cur.fetchall())
    cur.execute("SELECT g.demand_id::text, array_agg(g.teaching_group_id) FROM teaching_demand_groups g GROUP BY 1")
    tgs = dict(cur.fetchall())
    cur.execute("SELECT COALESCE(range_agg(tstzrange(starts_at, ends_at)), '{}') FROM calendar_exceptions WHERE policy_id = %s AND kind <> 'opening'", (inst.meta["policy"],))
    closed = cur.fetchone()[0]
    monday = inst.meta["start"] - timedelta(days=inst.meta["start"].isoweekday() - 1)
    out = []
    for p in props:
        no += 1
        ver = uuid.uuid4()
        out.append(ver)
        cur.execute("INSERT INTO timetable_versions(id, campaign_id, version_no, label, run_id, based_on_version_id, objective_value, coverage, created_by) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                    (ver, campaign, no, f"Proposition {p.profile}", run, based, p.objective, Jsonb({"unplaced_minutes_per_cycle": p.unplaced, "soft": p.soft}), ACTOR))
        series, sg, sr = [], [], []
        dated: dict[str, list] = defaultdict(list)
        for x in p.sessions:
            sid = uuid.uuid4()
            biweekly = x.parity != "AB" and inst.calendar.cycle_weeks == 2
            anchor = monday + timedelta(days=7 if x.parity == "B" else 0)
            series.append((sid, ver, x.demand, "weekly", 2 if biweekly else 1, anchor, x.day, inst.meta["start"], inst.meta["end"], hhmm(x.start), x.duration, inst.meta["timezone"], x.locked))
            sg += [(sid, g) for g in tgs[x.demand]]
            sr += [(sid, res[t], "lead" if i == 0 else "assistant") for i, t in enumerate(inst.demands[x.demand].teachers)] + ([(sid, res[x.room], "room")] if x.room else [])
        cur.executemany("INSERT INTO session_series(id, version_id, demand_id, frequency, week_interval, anchor_date, weekday, starts_on, ends_on, local_start_time, duration_minutes, timezone, is_locked) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)", series)
        cur.executemany("INSERT INTO series_groups VALUES (%s,%s)", sg)
        cur.executemany("INSERT INTO series_resources VALUES (%s,%s,%s)", sr)
        # dates réelles, hors fermetures, arrêtées dès que le volume du besoin est atteint
        cur.execute("SELECT s.demand_id::text, s.id, x.starts_at, x.ends_at, s.duration_minutes FROM session_series s CROSS JOIN LATERAL expand_series(s.id, %s) x WHERE s.version_id = %s ORDER BY x.starts_at, s.id", (closed, ver))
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
        for d, m in p.unplaced.items():
            cur.execute("INSERT INTO planning_conflicts(version_id, run_id, demand_id, constraint_code, severity, source, details) VALUES (%s,%s,%s,'demand_unplaced','error','solver',%s)", (ver, run, d, Jsonb({"minutes_per_cycle": m, "reasons": p.reasons.get(d, [])})))
    return out


def approve_and_publish(cur: psycopg.Cursor, ver: uuid.UUID, now: datetime | None = None):
    cur.execute("UPDATE timetable_versions SET state = 'submitted' WHERE id = %s", (ver,))
    for i, role in enumerate(("resp", "dir"), 1):
        cur.execute("INSERT INTO approval_steps(version_id, step_order, role_id, decision, decided_by, decided_at) VALUES (%s,%s,%s,'approved',%s,now())", (ver, i, u(role), u("decideur" + role)))
    cur.execute("UPDATE timetable_versions SET state = 'approved' WHERE id = %s", (ver,))
    # la période de démonstration a déjà commencé : la date de référence est le début de la campagne
    cur.execute("SELECT kept_count, released_count, added_count FROM publish_version(%s, %s, %s)", (ver, ACTOR, now))
    return cur.fetchone()


def run(dsn: str | None, limit: float, workers: int) -> int:
    dsn = dsn or os.environ["EDUPLAN_TENANT_DSN"]
    with psycopg.connect(dsn) as cx, cx.cursor() as cur:
        cur.execute("SELECT EXISTS (SELECT 1 FROM tenant_settings)")
        if cur.fetchone()[0]:
            print("Base déjà initialisée. Pour repartir de zéro : docker compose down -v")
            return 2
        seed(cur)
        cx.commit()
        camp = u("camp")
        inst = read_instance(cur, camp)
        print(f"1. Lecture : {len(inst.demands)} besoins, {len(inst.groups)} groupes, {len(inst.teachers)} enseignants, {len(inst.rooms)} salles, {inst.calendar.weeks} semaines")
        bad = [x for x in diagnose(inst) if x.severity == "error"]
        for x in bad:
            print("   bloquant :", x.message)
        t = time.perf_counter()
        props = proposals(inst, limit, workers)
        for p in props:
            errs = verify(inst, p)
            print(f"2. Calcul {p.profile} : {p.status}, {len(p.sessions)} séances par cycle, {len(p.unplaced)} besoin(s) incomplet(s), {len(errs)} violation(s)")
            if errs:
                print("\n".join(errs[:10]))
                return 1
        print(f"   {time.perf_counter() - t:.0f} s au total")
        vers = store(cur, inst, camp, props, int(limit))
        cx.commit()
        cur.execute("SELECT v.version_no, v.label, count(o.id) FROM timetable_versions v JOIN course_occurrences o ON o.version_id = v.id GROUP BY 1, 2 ORDER BY 1")
        for n, lab, c in cur.fetchall():
            print(f"3. Version {n} enregistrée ({lab}) : {c} séances datées")
        now = datetime.combine(inst.meta["start"], datetime.min.time()).astimezone()
        k, r, a = approve_and_publish(cur, vers[0], now)
        cx.commit()
        print(f"4. Publiée : {a} réservations officielles ajoutées")
        # relecture indépendante, en SQL
        checks = {
            "besoins dont le volume publié est insuffisant": """SELECT count(*) FROM teaching_demands d WHERE (SELECT COALESCE(sum(extract(epoch FROM o.ends_at - o.starts_at) / 60), 0) FROM session_identities s JOIN course_occurrences o ON o.session_id = s.id WHERE s.demand_id = d.id AND o.version_id = %(v)s) < d.required_minutes""",
            "chevauchements dans le registre": "SELECT count(*) FROM active_resource_reservations a JOIN active_resource_reservations b ON a.resource_id = b.resource_id AND a.id < b.id AND a.occupied_range && b.occupied_range WHERE a.status = 'active' AND b.status = 'active'",
            "séances un jour de fermeture": "SELECT count(*) FROM course_occurrences o JOIN calendar_exceptions x ON tstzrange(x.starts_at, x.ends_at) && tstzrange(o.starts_at, o.ends_at) WHERE o.version_id = %(v)s",
            "salles trop petites": """SELECT count(*) FROM course_occurrences o JOIN occurrence_resources r ON r.occurrence_id = o.id AND r.role = 'room' JOIN schedulable_resources s ON s.id = r.resource_id JOIN rooms m ON m.id = s.room_id
                WHERE o.version_id = %(v)s AND m.capacity < (SELECT sum(a.size_estimate) FROM occurrence_groups g JOIN teaching_group_members gm USING (teaching_group_id) JOIN atomic_groups a ON a.id = gm.atomic_group_id WHERE g.occurrence_id = o.id)""",
        }
        fail = 0
        for label, sql in checks.items():
            cur.execute(sql, {"v": vers[0]})
            n = cur.fetchone()[0]
            fail += n
            print(f"5. Contrôle SQL, {label} : {n}")
        try:
            approve_and_publish(cur, vers[1], now)
            print("6. ERREUR : une proposition périmée a été publiée")
            fail += 1
        except psycopg.errors.RaiseException as ex:
            cx.rollback()
            print(f"6. Publier la 2e proposition est refusé : {str(ex).splitlines()[0]}")
    print("RÉUSSI" if not fail else f"ÉCHEC ({fail})")
    return 1 if fail else 0
