"""Contrôle indépendant d'une proposition : relit les règles sans utiliser le modèle CP-SAT."""
from __future__ import annotations

from collections import defaultdict

from .diagnose import merge
from .model import Instance, Proposal, Session, Window
from .split import weeks_of


def verify(inst: Instance, prop: Proposal) -> list[str]:
    err: list[str] = []
    cal = inst.calendar
    use: dict[tuple, list[tuple[Window, Session]]] = defaultdict(list)
    minutes = defaultdict(int)
    for x in prop.sessions:
        d = inst.demands[x.demand]
        w = Window(x.day, x.start, x.start + x.duration)
        tag = f"{x.demand}#{x.index}"
        minutes[x.demand] += x.duration * weeks_of(cal, x.parity)
        if not any(c.day == w.day and c.start <= w.start and w.end <= c.end for c in cal.windows) and not x.locked:
            err.append(f"{tag} hors calendrier ou sur une pause")
        if (x.start - cal.day_start) % cal.step or x.duration % cal.step:
            err.append(f"{tag} non aligné sur le pas")
        if not d.min_session <= x.duration <= d.max_session and not x.locked:
            err.append(f"{tag} durée {x.duration} hors bornes")
        if not d.teachers:
            err.append(f"{tag} placé sans enseignant")
        for t in d.teachers:
            av = inst.teachers[t].available
            if not x.locked and (av is None or not any(a.day == w.day and a.start <= w.start and w.end <= a.end for a in merge(av))):
                err.append(f"{tag} hors disponibilité de {t}")
        if d.needs_room:
            if x.room is None:
                err.append(f"{tag} sans salle")
            elif not x.locked and x.room not in {r.id for r in inst.compatible_rooms(d)}:
                err.append(f"{tag} salle {x.room} incompatible")
        res = [("teacher", t) for t in d.teachers] + [("group", g) for g in d.groups] + ([("room", x.room)] if x.room else [])
        for p in ("A", "B") if cal.cycle_weeks == 2 else ("A",):
            if x.parity in ("AB", p):
                for k in res:
                    use[(*k, p)].append((w, x))
    for b in inst.busy:
        for p in ("A", "B") if cal.cycle_weeks == 2 else ("A",):
            if b.parity in ("AB", p):
                for w, x in use[b.kind, b.id, p]:
                    if w.day == b.window.day and w.start < b.window.end and b.window.start < w.end:
                        err.append(f"{x.demand} sur une occupation officielle de {b.kind} {b.id}")
    for (kind, rid, p), lst in use.items():
        lst.sort(key=lambda z: (z[0].day, z[0].start))
        for (a, xa), (b, xb) in zip(lst, lst[1:]):
            if a.day != b.day:
                continue
            if b.start < a.end:
                err.append(f"{kind} {rid} semaine {p} : {xa.demand} et {xb.demand} se chevauchent")
            elif kind != "room" and xa.room and xb.room:
                need = inst.travel_minutes(inst.rooms[xa.room].zone, inst.rooms[xb.room].zone)
                if b.start - a.end < need:
                    err.append(f"{kind} {rid} semaine {p} : {need} min de trajet, {b.start - a.end} disponibles")
        if kind == "room":
            continue
        cap = inst.teachers[rid].max_daily if kind == "teacher" else inst.group_max_daily
        per_day = defaultdict(int)
        for w, _ in lst:
            per_day[w.day] += w.end - w.start
        err += [f"{kind} {rid} semaine {p} jour {d} : {v} min, plafond {cap}" for d, v in per_day.items() if v > cap]
        if kind == "teacher" and sum(per_day.values()) > inst.teachers[rid].max_weekly:
            err.append(f"enseignant {rid} semaine {p} : plafond hebdomadaire dépassé")
    for d in inst.demands.values():
        if d.id not in prop.unplaced and minutes[d.id] < d.minutes:
            err.append(f"{d.id} : {minutes[d.id]} min placées sur {d.minutes}, sans être déclaré incomplet")
    for lk in inst.locks:
        if not any(x.locked and (x.demand, x.day, x.start, x.duration, x.room, x.parity) == (lk.demand, lk.day, lk.start, lk.duration, lk.room, lk.parity) for x in prop.sessions):
            err.append(f"verrou déplacé : {lk}")
    return err
