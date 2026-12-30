"""Modèle CP-SAT de la semaine type.

Trois temps : placer les séances en comptant les salles par famille (rapide), attribuer les salles, puis améliorer
le confort sans perdre de volume. La première phase ne sert que d'amorce : le modèle complet garde le dernier mot.
L'enseignant est fixé par l'affectation ; le solveur choisit créneau, salle et parité.
"""
from __future__ import annotations

import time
from collections import defaultdict
from dataclasses import dataclass, field

from ortools.sat.python import cp_model

from .diagnose import legal_starts, merge, pieces_of
from .model import Instance, Proposal, Session, Window

PROFILES: dict[str, dict[str, int]] = {
    # La stabilité n'est plus une pondération : elle constitue le deuxième niveau strict de
    # l'optimisation lexicographique, après le volume et avant le confort.
    "equilibre": {"gaps": 4, "preferences": 4, "rooms": 1, "late": 1},
    "etudiants": {"gaps": 10, "preferences": 1, "rooms": 1, "late": 3},
    "enseignants": {"gaps": 1, "preferences": 10, "rooms": 1, "late": 1},
}


@dataclass
class _Var:
    demand: str
    index: int
    duration: int
    biweekly: bool
    present: cp_model.IntVar
    start: cp_model.IntVar
    rooms: dict[str, cp_model.IntVar] = field(default_factory=dict)
    in_week: dict[str, object] = field(default_factory=dict)  # "A"/"B" -> littéral de présence cette semaine-là
    day: dict[int, cp_model.IntVar] = field(default_factory=dict)
    locked: bool = False
    starts: list[int] = field(default_factory=list)
    family: frozenset[str] = frozenset()  # salles possibles


def zones_are_fixed(inst: Instance) -> bool:
    """Vrai si chaque besoin n'a de salles possibles que dans une zone : la phase agrégée connaît alors les trajets."""
    return not inst.travel or all(len({r.zone for r in inst.compatible_rooms(d)}) <= 1 for d in inst.demands.values())


class Model:
    def __init__(self, inst: Instance, aggregate: bool = False):
        self.inst = inst
        self.aggregate = aggregate
        self.cal = inst.calendar
        self.m = cp_model.CpModel()
        self.vars: list[_Var] = []
        self.parities = ["A", "B"] if self.cal.cycle_weeks == 2 else ["A"]
        self.impossible: dict[str, int] = {}  # besoin -> minutes de séances sans aucun créneau ou salle
        self._sessions()
        self._no_overlap()
        self._daily_limits()
        self._travel()

    # ── variables ────────────────────────────────────────────────
    def _sessions(self) -> None:
        inst, m, cal = self.inst, self.m, self.cal
        for lk in inst.locks:
            d = inst.demands[lk.demand]
            v = _Var(d.id, 1000 + len(self.vars), lk.duration, lk.parity != "AB", m.new_constant(1), m.new_constant(cal.slot(lk.day, lk.start)), locked=True, starts=[cal.slot(lk.day, lk.start)])
            v.in_week = {p: m.new_constant(1 if lk.parity == "AB" or lk.parity == p else 0) for p in self.parities}
            if lk.room:
                v.rooms = {} if self.aggregate else {lk.room: m.new_constant(1)}
                v.family = frozenset([lk.room])
            v.day = {x: m.new_constant(1 if x == lk.day else 0) for x in cal.days}
            self.vars.append(v)
        for did, pieces in pieces_of(inst).items():
            d = inst.demands[did]
            rooms = inst.compatible_rooms(d)
            prev = None
            for p in pieces:
                starts = legal_starts(inst, d, p.duration) if d.teachers else []
                if not starts or (d.needs_room and not rooms):
                    self.impossible[did] = self.impossible.get(did, 0) + p.duration * (1 if p.biweekly else len(self.parities))
                    continue
                n = f"{did}_{p.index}"
                v = _Var(did, p.index, p.duration, p.biweekly, m.new_bool_var(f"p_{n}"), m.new_int_var_from_domain(cp_model.Domain.from_values(starts), f"s_{n}"), starts=starts)
                if p.biweekly:
                    in_a = m.new_bool_var(f"a_{n}")
                    v.in_week = {"A": in_a, "B": m.new_bool_var(f"b_{n}")}
                    m.add(v.in_week["A"] + v.in_week["B"] == v.present)
                else:
                    v.in_week = {x: v.present for x in self.parities}
                v.family = frozenset(r.id for r in rooms)
                if not self.aggregate:
                    v.rooms = {r.id: m.new_bool_var(f"r_{n}_{r.id}") for r in rooms}
                if d.needs_room and not self.aggregate:
                    m.add(sum(v.rooms.values()) == v.present)
                for x in cal.days:
                    v.day[x] = m.new_bool_var(f"d_{n}_{x}")
                    lo, hi = (x - 1) * cal.day_slots, x * cal.day_slots - 1
                    m.add_linear_constraint(v.start, lo, hi).only_enforce_if(v.day[x])
                m.add(sum(v.day.values()) == 1)
                # symétrie : séances identiques d'un même besoin, dans l'ordre et à des jours différents
                if prev is not None and (prev.duration, prev.biweekly) == (v.duration, v.biweekly):
                    m.add(prev.start < v.start).only_enforce_if(v.present)
                    m.add_implication(v.present, prev.present)
                    if len([q for q in pieces if not q.biweekly]) <= len(cal.days):
                        for x in cal.days:
                            m.add(prev.day[x] + v.day[x] <= 1).only_enforce_if([prev.present, v.present])
                prev = v
                self.vars.append(v)

    # ── contraintes fortes ───────────────────────────────────────
    def _no_overlap(self) -> None:
        m, cal = self.m, self.cal
        iv: dict[tuple, list] = defaultdict(list)
        for k, v in enumerate(self.vars):
            d, size = self.inst.demands[v.demand], v.duration // cal.step
            for p in self.parities:
                base = m.new_optional_fixed_size_interval_var(v.start, size, v.in_week[p], f"i{k}{p}")
                for t in d.teachers:
                    iv["teacher", t, p].append(base)
                for g in d.groups:
                    iv["group", g, p].append(base)
                if self.aggregate and v.family:
                    iv["family", v.family, p].append(base)
                for r, lit in v.rooms.items():
                    if v.locked or not v.biweekly:
                        both = lit if not v.locked else v.in_week[p]
                    else:
                        both = m.new_bool_var(f"rw{k}{p}{r}")
                        m.add_bool_and(lit, v.in_week[p]).only_enforce_if(both)
                        m.add_bool_or(lit.negated(), v.in_week[p].negated(), both)
                    iv["room", r, p].append(m.new_optional_fixed_size_interval_var(v.start, size, both, f"ir{k}{p}{r}"))
        # occupations officielles : fusionnées par ressource, sinon deux blocs superposés rendraient tout infaisable
        fixed = defaultdict(list)
        for b in self.inst.busy:
            for p in self.parities:
                if b.parity in ("AB", p) and b.window.day in cal.days:
                    lo, hi = max(b.window.start, cal.day_start), min(b.window.end, cal.day_end)
                    if hi > lo:
                        lo -= (lo - cal.day_start) % cal.step
                        hi += -(hi - cal.day_start) % cal.step
                        fixed[b.kind, b.id, p].append(Window(b.window.day, lo, hi))
        for key, ws in fixed.items():
            for w in merge(ws):
                iv[key].append(m.new_fixed_size_interval_var(cal.slot(w.day, w.start), (w.end - w.start) // cal.step, "busy"))
        if self.aggregate:
            # condition de Hall : les séances dont la famille est incluse dans S ne dépassent jamais le nombre de salles de S
            families = {k[1] for k in iv if k[0] == "family"}
            for fam in families:
                for p in self.parities:
                    lst = [i for k, v in iv.items() if k[0] == "family" and k[2] == p and k[1] <= fam for i in v]
                    lst += [i for r in fam for i in iv.get(("room", r, p), [])]
                    if len(lst) > len(fam):
                        m.add_cumulative(lst, [1] * len(lst), len(fam))
        for k, lst in iv.items():
            if len(lst) > 1 and k[0] != "family":
                m.add_no_overlap(lst)

    def _daily_limits(self) -> None:
        by = defaultdict(list)
        for v in self.vars:
            d = self.inst.demands[v.demand]
            for t in d.teachers:
                by["teacher", t].append(v)
            for g in d.groups:
                by["group", g].append(v)
        for (kind, rid), vs in by.items():
            cap = self.inst.teachers[rid].max_daily if kind == "teacher" else self.inst.daily_cap(rid)
            for p in self.parities:
                for x in self.cal.days:
                    if sum(v.duration for v in vs) > cap:
                        self.m.add(sum(v.duration * self._on(v, p, x) for v in vs) <= cap)
                if kind == "teacher":
                    cap_w = self.inst.teachers[rid].max_weekly
                    if sum(v.duration for v in vs) > cap_w:
                        self.m.add(sum(v.duration * v.in_week[p] for v in vs) <= cap_w)

    def _on(self, v: _Var, p: str, x: int):
        """Littéral : séance v présente la semaine p, le jour x."""
        key = (id(v), p if v.biweekly else "AB", x)
        if not hasattr(self, "_cache"):
            self._cache = {}
        if key not in self._cache:
            b = self.m.new_bool_var("")
            self.m.add_bool_and(v.in_week[p], v.day[x]).only_enforce_if(b)
            self.m.add_bool_or(v.in_week[p].negated(), v.day[x].negated(), b)
            self._cache[key] = b
        return self._cache[key]

    def _travel(self) -> None:
        """Temps de trajet entre zones pour enseignants et groupes, dans la même journée."""
        inst, m, cal = self.inst, self.m, self.cal
        if not inst.travel:
            return
        zones = sorted({r.zone for r in inst.rooms.values()})
        zlit: dict[int, dict[str, object]] = {}
        for k, v in enumerate(self.vars):
            zlit[k] = {}
            for z in zones:
                if self.aggregate:
                    if v.family and {inst.rooms[r].zone for r in v.family} == {z}:
                        zlit[k][z] = v.present
                    continue
                lits = [l for r, l in v.rooms.items() if inst.rooms[r].zone == z]
                if lits:
                    b = m.new_bool_var(f"z{k}{z}")
                    m.add(sum(lits) == b)
                    zlit[k][z] = b
        done = set()
        by = defaultdict(list)
        for k, v in enumerate(self.vars):
            d = inst.demands[v.demand]
            for rid in [("t", t) for t in d.teachers] + [("g", g) for g in d.groups]:
                by[rid].append(k)
        for ks in by.values():
            for a in range(len(ks)):
                for b in range(a + 1, len(ks)):
                    i, j = ks[a], ks[b]
                    if (i, j) in done:
                        continue
                    done.add((i, j))
                    vi, vj = self.vars[i], self.vars[j]
                    for za, la in zlit[i].items():
                        for zb, lb in zlit[j].items():
                            t1, t2 = inst.travel_minutes(za, zb), inst.travel_minutes(zb, za)
                            if not t1 and not t2:
                                continue
                            s1, s2 = -(-t1 // cal.step), -(-t2 // cal.step)
                            for p in self.parities:
                                before = m.new_bool_var("")
                                cond = [la, lb, vi.in_week[p], vj.in_week[p]]
                                # jours différents : rien à imposer
                                same = m.new_bool_var("")
                                for x in cal.days:
                                    m.add_bool_or(vi.day[x].negated(), vj.day[x].negated(), same)
                                m.add(vj.start >= vi.start + vi.duration // cal.step + s1).only_enforce_if(cond + [same, before])
                                m.add(vi.start >= vj.start + vj.duration // cal.step + s2).only_enforce_if(cond + [same, before.negated()])
                                if not (vi.biweekly or vj.biweekly):
                                    break

    # ── objectifs ────────────────────────────────────────────────
    def placed_minutes(self):
        n = len(self.parities)
        return sum(v.duration * (1 if v.biweekly else n) * v.present for v in self.vars)

    def soft_terms(self) -> dict[str, object]:
        inst, m, cal = self.inst, self.m, self.cal
        terms: dict[str, list] = {"gaps": [], "preferences": [], "rooms": [], "late": [], "stability": []}
        before = previous_slots(inst)
        for k, v in enumerate(self.vars):
            d = inst.demands[v.demand]
            if v.locked:
                continue
            # stabilité : 0 sur un créneau de la version de base (de même durée si possible), 1 ailleurs
            if before.get(v.demand):
                same = {s for s, dur in before[v.demand] if dur == v.duration} or {s for s, _ in before[v.demand]}
                cost = {s: 0 if s in same else 1 for s in v.starts}
                if len(set(cost.values())) > 1:
                    x = m.new_bool_var(f"moved{k}")
                    m.add_allowed_assignments([v.start, x], list(cost.items()))
                    terms["stability"].append(x)
            # préférences et fin de journée : coût par départ
            cost_pref, cost_late = {}, {}
            for s in v.starts:
                day, mn = cal.at(s)
                c = 0
                for t in d.teachers:
                    for w, weight in inst.teachers[t].preferences:
                        if w.day == day:  # au prorata de la durée réellement dans la plage
                            c -= weight * (max(0, min(w.end, mn + v.duration) - max(w.start, mn)) // cal.step)
                cost_pref[s] = c
                cost_late[s] = max(0, (mn + v.duration - (cal.day_end - 120)) // cal.step)
            for name, costs in (("preferences", cost_pref), ("late", cost_late)):
                if len(set(costs.values())) > 1:
                    x = m.new_int_var(min(costs.values()), max(costs.values()), f"{name}{k}")
                    m.add_allowed_assignments([v.start, x], list(costs.items()))
                    terms[name].append(x)
            n = inst.size(d)
            terms["rooms"] += [((inst.rooms[r].capacity - n) // 20) * lit for r, lit in v.rooms.items() if (inst.rooms[r].capacity - n) >= 20]
        # trous des groupes : amplitude de la journée moins la charge, semaine par semaine
        by_g = defaultdict(list)
        for v in self.vars:
            for g in inst.demands[v.demand].groups:
                by_g[g].append(v)
        for g, vs in by_g.items():
            for p in self.parities:
                for x in cal.days:
                    lo, hi = (x - 1) * cal.day_slots, x * cal.day_slots
                    first, last = m.new_int_var(lo, hi, ""), m.new_int_var(lo, hi, "")
                    load = []
                    for v in vs:
                        on = self._on(v, p, x)
                        m.add(first <= v.start).only_enforce_if(on)
                        m.add(last >= v.start + v.duration // cal.step).only_enforce_if(on)
                        load.append(v.duration // cal.step * on)
                    gap = m.new_int_var(0, cal.day_slots, "")
                    m.add(gap + first + sum(load) >= last)
                    terms["gaps"].append(gap)
        return {k: sum(t) if t else 0 for k, t in terms.items()}


def previous_slots(inst: Instance) -> dict[str, list[tuple[int, int]]]:
    """Créneaux (indice, durée) de la version de base, par besoin."""
    out: dict[str, list[tuple[int, int]]] = defaultdict(list)
    for p in inst.previous:
        if p.demand in inst.demands:
            out[p.demand].append((inst.calendar.slot(p.day, p.start), p.duration))
    return out


def moved_sessions(inst: Instance, sessions: list[Session]) -> int:
    """Séances non verrouillées qui ne retrouvent pas un créneau (jour, heure) de la version de base."""
    seen: dict[str, set[tuple[int, int]]] = defaultdict(set)
    for p in inst.previous:
        seen[p.demand].add((p.day, p.start))
    return sum(1 for x in sessions if not x.locked and seen.get(x.demand) and (x.day, x.start) not in seen[x.demand])


def _extract(md: Model, s: cp_model.CpSolver) -> list[Session]:
    out = []
    for v in md.vars:
        if not s.value(v.present):
            continue
        day, mn = md.cal.at(s.value(v.start))
        weeks = [p for p in md.parities if s.value(v.in_week[p])]
        parity = "AB" if len(weeks) == len(md.parities) else weeks[0]
        room = next((r for r, l in v.rooms.items() if s.value(l)), None)
        out.append(Session(v.demand, v.index, v.duration, parity, day, mn, room, v.locked))
    return sorted(out, key=lambda x: (x.day, x.start, x.demand, x.index))


def assign_rooms(inst: Instance, sessions: list[Session], seconds: float, workers: int) -> dict[tuple[str, int], str]:
    """Horaires fixés : attribue les salles en plaçant le plus de minutes possible."""
    m = cp_model.CpModel()
    x: dict[tuple, dict[str, cp_model.IntVar]] = {}
    for a in sessions:
        d = inst.demands[a.demand]
        if not d.needs_room or a.locked:
            continue
        free = []
        for r in inst.compatible_rooms(d):
            w = Window(a.day, a.start, a.start + a.duration)
            taken = any(b.kind == "room" and b.id == r.id and b.window.day == w.day and b.window.start < w.end and w.start < b.window.end and (b.parity == "AB" or a.parity in ("AB", b.parity)) for b in inst.busy)
            taken = taken or any(lk.room == r.id and lk.day == a.day and lk.start < w.end and w.start < lk.start + lk.duration and ("AB" in (lk.parity, a.parity) or lk.parity == a.parity) for lk in inst.locks)
            if not taken:
                free.append(r.id)
        x[a.demand, a.index] = {r: m.new_bool_var("") for r in free}
        if free:
            m.add_at_most_one(x[a.demand, a.index].values())
    todo = [a for a in sessions if (a.demand, a.index) in x]
    for i, a in enumerate(todo):
        for b in todo[i + 1:]:
            if a.day == b.day and a.start < b.start + b.duration and b.start < a.start + a.duration and ("AB" in (a.parity, b.parity) or a.parity == b.parity):
                xa, xb = x[a.demand, a.index], x[b.demand, b.index]
                for r in xa.keys() & xb.keys():
                    m.add_at_most_one([xa[r], xb[r]])
    m.maximize(sum(a.duration * v for a in todo for v in x[a.demand, a.index].values()))
    s = cp_model.CpSolver()
    s.parameters.max_time_in_seconds = max(1.0, seconds)
    s.parameters.num_workers = workers
    if s.solve(m) not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return {}
    return {k: r for k, v in x.items() for r, l in v.items() if s.value(l)}


def warm_start(inst: Instance, md: Model, seconds: float, workers: int, seed: int) -> None:
    """Phase agrégée puis attribution des salles ; le résultat est donné comme amorce au modèle complet."""
    ag = Model(inst, aggregate=True)
    ag.m.maximize(ag.placed_minutes())
    s = cp_model.CpSolver()
    s.parameters.num_workers = workers
    s.parameters.random_seed = seed
    s.parameters.max_time_in_seconds = max(1.0, seconds * 0.85)
    if s.solve(ag.m) not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return
    got = _extract(ag, s)
    rooms = assign_rooms(inst, got, seconds * 0.15, workers)
    by = {(x.demand, x.index): x for x in got}
    for v in md.vars:
        if v.locked:
            continue
        x = by.get((v.demand, v.index))
        ok = x is not None and (not inst.demands[v.demand].needs_room or (v.demand, v.index) in rooms)
        md.m.add_hint(v.present, 1 if ok else 0)
        if v.biweekly:
            for p in ("A", "B"):
                md.m.add_hint(v.in_week[p], 1 if ok and x.parity == p else 0)
        if x is None:
            continue
        md.m.add_hint(v.start, md.cal.slot(x.day, x.start))
        for d, b in v.day.items():
            md.m.add_hint(b, 1 if d == x.day else 0)
        for rid, b in v.rooms.items():
            md.m.add_hint(b, 1 if ok and rooms.get((v.demand, v.index)) == rid else 0)


def hint_previous(inst: Instance, md: Model) -> None:
    """Amorce le recalcul avec la version de base par appariement besoin/durée.

    C'est l'équivalent d'un matching biparti très simple : chaque séance précédente est affectée
    à une variable encore libre de même besoin et, prioritairement, de même durée et même rythme,
    dans l'ordre de la semaine : le modèle l'impose aux séances identiques, et une amorce qui le
    contredit serait rejetée en bloc. Une référence
    devenue impossible reste un simple indice que CP-SAT peut ignorer.
    """
    available: dict[str, list[_Var]] = defaultdict(list)
    for v in md.vars:
        if not v.locked:
            available[v.demand].append(v)
    for p in sorted(inst.previous, key=lambda x: (x.day, x.start)):
        choices = available.get(p.demand, [])
        if not choices:
            continue
        i = min(range(len(choices)), key=lambda i: (choices[i].duration != p.duration, choices[i].biweekly != (p.parity != "AB")))
        v = choices.pop(i)
        slot = md.cal.slot(p.day, p.start)
        if slot not in v.starts:
            continue
        md.m.add_hint(v.present, 1)
        md.m.add_hint(v.start, slot)
        for day, lit in v.day.items():
            md.m.add_hint(lit, 1 if day == p.day else 0)
        if v.biweekly:
            for parity, lit in v.in_week.items():
                md.m.add_hint(lit, 1 if parity == p.parity else 0)
        if p.room is not None:
            for room, lit in v.rooms.items():
                md.m.add_hint(lit, 1 if room == p.room else 0)


def solve(inst: Instance, profile: str = "equilibre", time_limit: float = 60, workers: int = 8, seed: int = 1, log: bool = False) -> Proposal | None:
    """Optimisation lexicographique : volume, stabilité, puis confort.

    Une somme pondérée ne garantit pas la stabilité : assez de petits gains de confort pouvaient
    autrefois justifier des dizaines de déplacements. Chaque niveau est maintenant figé avant de
    passer au suivant, ce qui donne une priorité mathématique stricte.
    """
    t0 = time.perf_counter()
    md = Model(inst)
    s = cp_model.CpSolver()
    s.parameters.num_workers = workers
    s.parameters.random_seed = seed
    s.parameters.log_search_progress = log
    n = len(md.parities)
    total = sum(v.duration * (1 if v.biweekly else n) for v in md.vars)

    # 1. volume placé. Une version de base encore valable et complète suffit : la retrouver d'emblée laisse
    # le temps de calcul à la stabilité et au confort. Sinon, recherche à partir de l'amorce agrégée.
    md.m.maximize(md.placed_minutes())
    st = cp_model.UNKNOWN
    if inst.previous:
        hint_previous(inst, md)
        s.parameters.fix_variables_to_their_hinted_value = True
        s.parameters.max_time_in_seconds = max(1.0, time_limit * 0.2)
        st = s.solve(md.m)
        s.parameters.fix_variables_to_their_hinted_value = False
        md.m.clear_hints()
    kept = st in (cp_model.OPTIMAL, cp_model.FEASIBLE) and int(s.objective_value) == total
    if kept:
        st = cp_model.OPTIMAL  # tout est placé : la borne absolue est atteinte
    else:
        if zones_are_fixed(inst):
            warm_start(inst, md, time_limit * 0.45, workers, seed)
        s.parameters.max_time_in_seconds = max(1.0, time_limit * 0.75 - (time.perf_counter() - t0))
        st = s.solve(md.m)
    if st not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return None
    placed, first_status = int(s.objective_value), st
    placed_at = round(time.perf_counter() - t0, 1)
    hint = {i: s.value(md.m.get_int_var_from_proto_index(i)) for i in range(len(md.m.proto.variables))}
    sessions = _extract(md, s)

    # 2. stabilité, sans perdre de volume. C'est un objectif distinct : aucun gain de confort ne
    # peut ensuite déplacer une séance supplémentaire.
    w = PROFILES[profile]
    terms = md.soft_terms()
    md.m.add(md.placed_minutes() >= placed)
    md.m.clear_hints()
    if inst.previous and not kept:
        hint_previous(inst, md)
    else:
        for i, val in hint.items():
            md.m.add_hint(md.m.get_int_var_from_proto_index(i), val)
    stability_status = cp_model.OPTIMAL
    if not isinstance(terms["stability"], int):
        md.m.minimize(terms["stability"])
        remaining = max(1.0, time_limit - (time.perf_counter() - t0))
        s.parameters.max_time_in_seconds = max(1.0, remaining * 0.40)
        stability_status = s.solve(md.m)
        if stability_status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            best_stability = int(s.value(terms["stability"]))
            if best_stability == 0:  # somme de booléens : zéro atteint sa borne absolue
                stability_status = cp_model.OPTIMAL
            md.m.add(terms["stability"] <= best_stability)
            hint = {i: s.value(md.m.get_int_var_from_proto_index(i)) for i in range(len(md.m.proto.variables))}
            sessions = _extract(md, s)
            md.m.clear_hints()
            for i, val in hint.items():
                md.m.add_hint(md.m.get_int_var_from_proto_index(i), val)

    # 3. confort à stabilité minimale fixée.
    comfort = sum(w[k] * terms[k] for k in w)
    md.m.minimize(comfort)
    s.parameters.max_time_in_seconds = max(1.0, time_limit - (time.perf_counter() - t0))
    st2 = s.solve(md.m)
    soft, objective = {}, 0.0
    if st2 in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        sessions = _extract(md, s)
        soft = {k: int(s.value(t)) if not isinstance(t, int) else t for k, t in terms.items()}
        objective = s.objective_value

    done = defaultdict(int)
    for x in sessions:
        done[x.demand] += x.duration * (n if x.parity == "AB" else 1)
    want = defaultdict(int)
    for v in md.vars:
        want[v.demand] += v.duration * (1 if v.biweekly else n)
    for k, x in md.impossible.items():
        want[k] += x
    unplaced = {k: want[k] - done[k] for k in want if want[k] > done[k]}
    status = "optimal" if first_status == cp_model.OPTIMAL and stability_status == cp_model.OPTIMAL and st2 == cp_model.OPTIMAL else "feasible"
    if inst.previous:
        soft["moved"] = moved_sessions(inst, sessions)
        soft["base_sessions"] = len(inst.previous)
    prop = Proposal(profile, status, sessions, unplaced, soft, objective, round(time.perf_counter() - t0, 2))
    prop.placed_seconds, prop.placed_optimal = placed_at, first_status == cp_model.OPTIMAL
    if st2 in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        prop.best_bound = float(s.best_objective_bound)
        prop.relative_gap = abs(prop.objective - prop.best_bound) / max(1.0, abs(prop.objective))
    prop.reasons = explain(inst, prop, md, proven=first_status == cp_model.OPTIMAL) if unplaced else {}
    return prop


def explain(inst: Instance, prop: Proposal, md: Model, proven: bool) -> dict[str, list[str]]:
    """Pistes lisibles pour chaque besoin non placé. Ce n'est pas un noyau minimal d'infaisabilité."""
    out: dict[str, list[str]] = {}
    for did in prop.unplaced:
        d, why = inst.demands[did], []
        if not d.teachers:
            why.append("aucun enseignant affecté")
        why += [f"disponibilités de {inst.teachers[t].name} non renseignées" for t in d.teachers if inst.teachers[t].available is None]
        rooms = inst.compatible_rooms(d)
        if d.needs_room and not rooms:
            why.append("aucune salle compatible")
        if not why:
            dur = d.min_session
            starts = legal_starts(inst, d, -(-dur // md.cal.step) * md.cal.step)
            if not starts:
                why.append("aucun créneau commun au calendrier et aux enseignants")
            else:
                block = defaultdict(int)
                for s in starts:
                    day, mn = md.cal.at(s)
                    for x in prop.sessions:
                        if x.day == day and x.start < mn + dur and mn < x.start + x.duration:
                            o = inst.demands[x.demand]
                            for t in set(o.teachers) & set(d.teachers):
                                block[f"enseignant {inst.teachers[t].name}"] += 1
                            for g in set(o.groups) & set(d.groups):
                                block[f"groupe {g}"] += 1
                top = sorted(block.items(), key=lambda z: -z[1])[:2]
                why += [f"{k} déjà occupé sur {min(v, len(starts))} des {len(starts)} départs possibles" for k, v in top] or ["salles ou plafonds saturés sur les créneaux possibles"]
        if not proven:
            why.append("non prouvé : le temps de calcul était limité")
        out[did] = why
    return out


def proposals(inst: Instance, time_limit: float = 60, workers: int = 8, profiles: list[str] | None = None) -> list[Proposal]:
    out = []
    for i, p in enumerate(profiles or list(PROFILES)):
        r = solve(inst, p, time_limit, workers, seed=i + 1)
        if r:
            out.append(r)
    return out
