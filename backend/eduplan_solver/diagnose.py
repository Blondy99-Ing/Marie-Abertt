"""Diagnostic préalable : ce qui rend la campagne impossible ou tendue, avant de lancer le calcul."""
from __future__ import annotations

from collections import defaultdict

from .model import Calendar, Demand, Diagnostic, Instance, Window
from .split import Piece, split


def pieces_of(inst: Instance) -> dict[str, list[Piece]]:
    locked = defaultdict(list)
    for lk in inst.locks:
        locked[lk.demand].append((lk.duration, lk.parity))
    return {d.id: split(inst.calendar, d, locked[d.id]) for d in inst.demands.values()}


def overlaps(a: Window, b: Window) -> bool:
    return a.day == b.day and a.start < b.end and b.start < a.end


def legal_starts(inst: Instance, d: Demand, duration: int) -> list[int]:
    """Départs compatibles avec le calendrier, la disponibilité des enseignants et les occupations hebdomadaires fixes."""
    cal: Calendar = inst.calendar
    merged = {t: merge(inst.teachers[t].available or []) for t in d.teachers}
    fixed = [b.window for b in inst.busy if b.parity == "AB" and ((b.kind == "teacher" and b.id in d.teachers) or (b.kind == "group" and b.id in d.groups))]
    out = []
    for w in cal.windows:
        for m in range(w.start, w.end - duration + 1, cal.step):
            s = Window(w.day, m, m + duration)
            if all(any(a.day == s.day and a.start <= s.start and s.end <= a.end for a in merged[t]) for t in d.teachers) and not any(overlaps(s, b) for b in fixed):
                out.append(cal.slot(w.day, m))
    return sorted(set(out))


def merge(ws: list[Window]) -> list[Window]:
    out: list[Window] = []
    for w in sorted(ws, key=lambda x: (x.day, x.start)):
        if out and out[-1].day == w.day and w.start <= out[-1].end:
            out[-1] = Window(w.day, out[-1].start, max(out[-1].end, w.end))
        else:
            out.append(w)
    return out


def diagnose(inst: Instance) -> list[Diagnostic]:
    out: list[Diagnostic] = []
    pcs = pieces_of(inst)
    week_open = sum(w.end - w.start for w in inst.calendar.windows)
    t_load, g_load = defaultdict(float), defaultdict(float)
    r_load = defaultdict(float)
    for d in inst.demands.values():
        weekly = sum(p.duration * (0.5 if p.biweekly else 1) for p in pcs[d.id])
        for t in d.teachers:
            t_load[t] += weekly
        for g in d.groups:
            g_load[g] += weekly
        if not d.teachers:
            out.append(Diagnostic("demand_without_teacher", "error", d.id, f"{d.label} : aucun enseignant affecté ({d.minutes // 60} h)"))
            continue
        missing = [t for t in d.teachers if inst.teachers[t].available is None]
        for t in missing:
            out.append(Diagnostic("teacher_without_availability", "error", t, f"{inst.teachers[t].name} : disponibilités non renseignées, « {d.label} » ne peut pas être placé"))
        if d.needs_room:
            rooms = inst.compatible_rooms(d)
            if not rooms:
                out.append(Diagnostic("no_compatible_room", "error", d.id, f"{d.label} : aucune salle pour {inst.size(d)} places" + (f", type {'/'.join(d.room_types)}" if d.room_types else "") + (f", équipement {', '.join(d.equipment)}" if d.equipment else "")))
            else:
                r_load[frozenset(r.id for r in rooms)] += weekly
        if not missing:
            for p in pcs[d.id]:
                if not legal_starts(inst, d, p.duration):
                    out.append(Diagnostic("no_legal_start", "error", d.id, f"{d.label} : aucun créneau de {p.duration} min compatible avec le calendrier et les disponibilités"))
                    break
    for t, load in t_load.items():
        te = inst.teachers[t]
        if te.available is not None:
            avail = sum(max(0, min(a.end, w.end) - max(a.start, w.start)) for a in merge(te.available) for w in inst.calendar.windows if a.day == w.day)
            if load > avail:
                out.append(Diagnostic("teacher_overbooked", "error", t, f"{te.name} : {load / 60:.1f} h par semaine pour {avail / 60:.1f} h disponibles"))
            elif load > 0.85 * avail:
                out.append(Diagnostic("teacher_tight", "warning", t, f"{te.name} : {load / 60:.1f} h par semaine sur {avail / 60:.1f} h disponibles"))
        if load > te.max_weekly:
            out.append(Diagnostic("teacher_over_limit", "error", t, f"{te.name} : {load / 60:.1f} h par semaine, plafond {te.max_weekly / 60:.1f} h"))
    for g, load in g_load.items():
        if load > week_open:
            out.append(Diagnostic("group_overbooked", "error", g, f"Groupe {g} : {load / 60:.1f} h par semaine pour {week_open / 60:.1f} h ouvertes"))
    for rooms, load in r_load.items():
        # toute demande dont les salles possibles sont incluses dans cet ensemble le consomme
        total = sum(v for k, v in r_load.items() if k <= rooms)
        if total > week_open * len(rooms):
            out.append(Diagnostic("rooms_overbooked", "error", ",".join(sorted(rooms)), f"{len(rooms)} salle(s) possibles pour {total / 60:.1f} h par semaine ; {week_open * len(rooms) / 60:.1f} h offertes"))
    seen, uniq = set(), []
    for x in out:
        if (x.code, x.subject) not in seen:
            seen.add((x.code, x.subject))
            uniq.append(x)
    return uniq
