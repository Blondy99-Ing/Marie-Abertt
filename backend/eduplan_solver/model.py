"""Données d'entrée et de sortie du solveur. Aucun lien avec la base ni avec CP-SAT.

Grille : semaine type découpée en pas de `step` minutes. Un « départ » est l'indice absolu
jour * day_slots + pas, day_slots couvrant la plage [day_start, day_end) du calendrier.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any


def minutes(hhmm: str) -> int:
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def hhmm(total: int) -> str:
    return f"{total // 60:02d}:{total % 60:02d}"


@dataclass(frozen=True)
class Window:
    """Plage hebdomadaire [start, end) en minutes ; jour 1 = lundi (ISO)."""
    day: int
    start: int
    end: int


@dataclass
class Calendar:
    step: int
    windows: list[Window]  # plages d'enseignement ; une pause est un trou entre deux plages
    weeks: int  # semaines réellement enseignées sur la période
    cycle_weeks: int = 2  # 1 = semaine simple, 2 = alternance A/B possible

    @property
    def days(self) -> list[int]:
        return sorted({w.day for w in self.windows})

    @property
    def day_start(self) -> int:
        return min(w.start for w in self.windows)

    @property
    def day_end(self) -> int:
        return max(w.end for w in self.windows)

    @property
    def day_slots(self) -> int:
        return (self.day_end - self.day_start) // self.step

    def slot(self, day: int, minute: int) -> int:
        return (day - 1) * self.day_slots + (minute - self.day_start) // self.step

    def at(self, slot: int) -> tuple[int, int]:
        return slot // self.day_slots + 1, self.day_start + (slot % self.day_slots) * self.step


@dataclass
class Teacher:
    id: str
    name: str
    available: list[Window] | None = None  # None = non renseigné
    preferences: list[tuple[Window, int]] = field(default_factory=list)  # poids > 0 préféré, < 0 à éviter
    max_daily: int = 480
    max_weekly: int = 1500


@dataclass
class Room:
    id: str
    name: str
    capacity: int
    type: str
    equipment: dict[str, int] = field(default_factory=dict)
    zone: str = "z"


@dataclass
class Demand:
    id: str
    label: str
    modality: str
    minutes: int  # volume total sur la période
    min_session: int
    max_session: int
    groups: list[str]  # groupes élémentaires réunis
    teachers: list[str]  # affectation confirmée ; vide = besoin orphelin
    room_types: list[str] = field(default_factory=list)  # vide = tous
    equipment: dict[str, int] = field(default_factory=dict)
    needs_room: bool = True


@dataclass
class Lock:
    """Séance déjà fixée, que le solveur ne déplace pas."""
    demand: str
    day: int
    start: int
    duration: int
    room: str | None
    parity: str = "AB"


@dataclass
class Busy:
    """Occupation hebdomadaire officielle d'une ressource (autre campagne, indisponibilité récurrente)."""
    kind: str  # teacher | room | group
    id: str
    window: Window
    parity: str = "AB"


@dataclass
class Instance:
    name: str
    calendar: Calendar
    groups: dict[str, int]  # groupe élémentaire -> effectif
    teachers: dict[str, Teacher]
    rooms: dict[str, Room]
    demands: dict[str, Demand]
    travel: dict[tuple[str, str], int] = field(default_factory=dict)
    locks: list[Lock] = field(default_factory=list)
    busy: list[Busy] = field(default_factory=list)
    group_max_daily: int = 480  # défaut
    group_daily: dict[str, int] = field(default_factory=dict)  # plafond propre à un groupe
    meta: dict[str, Any] = field(default_factory=dict)
    # placements de la version de base (non verrouillés) : le solveur s'en écarte le moins possible
    previous: list[Lock] = field(default_factory=list)

    def size(self, d: Demand) -> int:
        return sum(self.groups[g] for g in d.groups)

    def daily_cap(self, group: str) -> int:
        return self.group_daily.get(group, self.group_max_daily)

    def travel_minutes(self, a: str, b: str) -> int:
        return 0 if a == b else self.travel.get((a, b), 0)

    def compatible_rooms(self, d: Demand) -> list[Room]:
        if not d.needs_room:
            return []
        n = self.size(d)
        return [r for r in self.rooms.values()
                if r.capacity >= n and (not d.room_types or r.type in d.room_types)
                and all(r.equipment.get(k, 0) >= q for k, q in d.equipment.items())]


@dataclass
class Session:
    """Séance de la semaine type. parity : AB = chaque semaine, A ou B = une semaine sur deux."""
    demand: str
    index: int
    duration: int
    parity: str
    day: int
    start: int
    room: str | None
    locked: bool = False


@dataclass
class Proposal:
    profile: str
    status: str  # optimal | feasible
    sessions: list[Session]
    unplaced: dict[str, int]  # besoin -> minutes par cycle non placées
    soft: dict[str, int]
    objective: float
    seconds: float
    reasons: dict[str, list[str]] = field(default_factory=dict)
    placed_seconds: float = 0.0  # fin de la première phase (volume)
    placed_optimal: bool = False  # aucun volume supplémentaire n'est possible, c'est prouvé
    best_bound: float = 0.0  # borne mathématique du dernier objectif CP-SAT
    relative_gap: float = 0.0  # écart relatif entre la solution et cette borne


@dataclass
class Diagnostic:
    code: str
    severity: str  # error | warning
    subject: str
    message: str


def dump(inst: Instance) -> dict[str, Any]:
    """Forme JSON relue par from_json : l'entrée d'un calcul est figée et rejouable."""
    def win(w: Window) -> list:
        return [w.day, hhmm(w.start), hhmm(w.end)]

    return {
        "name": inst.name,
        "calendar": {"step": inst.calendar.step, "windows": [win(w) for w in inst.calendar.windows], "weeks": inst.calendar.weeks, "cycle_weeks": inst.calendar.cycle_weeks},
        "groups": inst.groups,
        "teachers": [{"id": t.id, "name": t.name, "available": None if t.available is None else [win(w) for w in t.available], "preferences": [[*win(w), x] for w, x in t.preferences], "max_daily": t.max_daily, "max_weekly": t.max_weekly} for t in inst.teachers.values()],
        "rooms": [{"id": r.id, "name": r.name, "capacity": r.capacity, "type": r.type, "equipment": r.equipment, "zone": r.zone} for r in inst.rooms.values()],
        "demands": [{"id": d.id, "label": d.label, "modality": d.modality, "minutes": d.minutes, "min_session": d.min_session, "max_session": d.max_session, "groups": d.groups, "teachers": d.teachers, "room_types": d.room_types, "equipment": d.equipment, "needs_room": d.needs_room} for d in inst.demands.values()],
        "travel": [[a, b, m] for (a, b), m in inst.travel.items()],
        "locks": [{"demand": x.demand, "day": x.day, "start": hhmm(x.start), "duration": x.duration, "room": x.room, "parity": x.parity} for x in inst.locks],
        "previous": [{"demand": x.demand, "day": x.day, "start": hhmm(x.start), "duration": x.duration, "room": x.room, "parity": x.parity} for x in inst.previous],
        "busy": [{"kind": b.kind, "id": b.id, "window": win(b.window), "parity": b.parity} for b in inst.busy],
        "group_max_daily": inst.group_max_daily, "group_daily": inst.group_daily, "meta": inst.meta,
    }


def _win(x: list) -> Window:
    return Window(int(x[0]), minutes(x[1]), minutes(x[2]))


def from_json(data: dict[str, Any]) -> Instance:
    c = data["calendar"]
    inst = Instance(
        name=data["name"],
        calendar=Calendar(step=c["step"], windows=[_win(x) for x in c["windows"]], weeks=c["weeks"], cycle_weeks=c.get("cycle_weeks", 2)),
        groups=dict(data["groups"]),
        teachers={t["id"]: Teacher(t["id"], t["name"], None if t.get("available") is None else [_win(x) for x in t["available"]],
                                   [(_win(x[:3]), x[3]) for x in t.get("preferences", [])], t.get("max_daily", 480), t.get("max_weekly", 1500)) for t in data["teachers"]},
        rooms={r["id"]: Room(r["id"], r["name"], r["capacity"], r["type"], r.get("equipment", {}), r.get("zone", "z")) for r in data["rooms"]},
        demands={d["id"]: Demand(d["id"], d["label"], d["modality"], d["minutes"], d["min_session"], d["max_session"], d["groups"], d.get("teachers", []),
                                 d.get("room_types", []), d.get("equipment", {}), d.get("needs_room", True)) for d in data["demands"]},
        travel={(a, b): m for a, b, m in data.get("travel", [])},
        locks=[Lock(x["demand"], x["day"], minutes(x["start"]), x["duration"], x.get("room"), x.get("parity", "AB")) for x in data.get("locks", [])],
        busy=[Busy(x["kind"], x["id"], _win(x["window"]), x.get("parity", "AB")) for x in data.get("busy", [])],
        group_max_daily=data.get("group_max_daily", 480),
        group_daily=data.get("group_daily", {}),
        meta=data.get("meta", {}),
        previous=[Lock(x["demand"], x["day"], minutes(x["start"]), x["duration"], x.get("room"), x.get("parity", "AB")) for x in data.get("previous", [])],
    )
    check_references(inst)
    return inst


def check_references(inst: Instance) -> None:
    """Rejette une entrée incohérente avant tout calcul."""
    err = []
    cal = inst.calendar
    if cal.step <= 0 or cal.weeks <= 0 or cal.cycle_weeks not in (1, 2):
        err.append("calendrier : pas, nombre de semaines ou cycle invalide")
    for w in cal.windows:
        if w.end <= w.start or not 1 <= w.day <= 7:
            err.append(f"plage invalide : {w}")
        if (w.start - cal.day_start) % cal.step or (w.end - cal.day_start) % cal.step:
            err.append(f"plage non alignée sur le pas de {cal.step} min : {w}")
    for d in inst.demands.values():
        err += [f"{d.id} : groupe inconnu {g}" for g in d.groups if g not in inst.groups]
        err += [f"{d.id} : enseignant inconnu {t}" for t in d.teachers if t not in inst.teachers]
        if not d.groups:
            err.append(f"{d.id} : aucun groupe")
        if not 0 < d.min_session <= d.max_session <= d.minutes:
            err.append(f"{d.id} : durées incohérentes")
    for lk in inst.locks:
        if lk.demand not in inst.demands:
            err.append(f"verrou : besoin inconnu {lk.demand}")
        if lk.room is not None and lk.room not in inst.rooms:
            err.append(f"verrou : salle inconnue {lk.room}")
        if lk.parity not in ("A", "B", "AB") or (lk.start - cal.day_start) % cal.step or lk.duration % cal.step:
            err.append(f"verrou invalide : {lk}")
    tables = {"teacher": inst.teachers, "room": inst.rooms, "group": inst.groups}
    err += [f"occupation : ressource inconnue {b.kind} {b.id}" for b in inst.busy if b.kind not in tables or b.id not in tables[b.kind]]
    if err:
        raise ValueError("Entrée invalide :\n- " + "\n- ".join(err))


def load(path: str) -> Instance:
    with open(path, encoding="utf-8") as f:
        return from_json(json.load(f))
