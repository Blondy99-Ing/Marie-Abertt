"""Découpe un volume en séances de la semaine type, avec alternance A/B quand il le faut."""
from __future__ import annotations

from dataclasses import dataclass

from .model import Calendar, Demand


@dataclass(frozen=True)
class Piece:
    demand: str
    index: int
    duration: int
    biweekly: bool  # vrai = une semaine sur deux, la parité est décidée par le solveur


def weeks_of(cal: Calendar, parity: str) -> int:
    """Semaines enseignées pour une parité ; la première semaine est une semaine A."""
    if parity == "AB":
        return cal.weeks
    return (cal.weeks + 1) // 2 if parity == "A" else cal.weeks // 2


def split(cal: Calendar, d: Demand, locked: list[tuple[int, str]] = ()) -> list[Piece]:
    """Choisit nombre et durée des séances pour couvrir le volume au plus juste.

    `locked` : (durée, parité) des séances déjà fixées, déduites du volume.
    La dernière semaine est tronquée à la matérialisation, donc un léger dépassement est sans effet.
    """
    remaining = d.minutes - sum(dur * weeks_of(cal, p) for dur, p in locked)
    if remaining <= 0:
        return []
    first = -(-d.min_session // cal.step) * cal.step
    best = None
    for dur in range(first, d.max_session + 1, cal.step):
        # unités : une séance bimensuelle vaut la parité la moins favorable (semaines B), une hebdomadaire toutes les semaines
        half = weeks_of(cal, "B") if cal.cycle_weeks == 2 else 0
        for weekly in range(0, remaining // (dur * cal.weeks) + 2):
            for bi in ((0, 1) if half else (0,)):
                total = dur * (weekly * cal.weeks + bi * half)
                if total < remaining or weekly + bi == 0:
                    continue
                key = (total - remaining, weekly + bi, -dur)
                if best is None or key < best[0]:
                    best = (key, dur, weekly, bi)
    if best is None:
        raise ValueError(f"{d.id} : aucune durée de séance alignée sur le pas entre {d.min_session} et {d.max_session} min")
    _, dur, weekly, bi = best
    return [Piece(d.id, i, dur, i >= weekly) for i in range(weekly + bi)]
