"""Jeux de données. Tous fictifs : `demo` reprend les maquettes EduPlan, `synthetic` sert aux mesures de charge."""
from __future__ import annotations

import random

WEEK = [[d, a, b] for d in range(1, 6) for a, b in (("07:00", "09:00"), ("09:15", "11:15"), ("11:30", "13:30"), ("14:00", "16:00"), ("16:15", "18:15"))]
ALL_DAY = [[d, "07:00", "18:15"] for d in range(1, 6)]


def _avail(closed: list[tuple[int, str]]) -> list[list]:
    """Disponible partout sauf les demi-journées indiquées (jour, 'am' ou 'pm')."""
    out = []
    for d in range(1, 6):
        if (d, "am") not in closed:
            out.append([d, "07:00", "13:30"])
        if (d, "pm") not in closed:
            out.append([d, "13:30", "18:15"])
    return out


def demo(resolved: bool = True) -> dict:
    """L1 à L3 Génie logiciel et L2 Réseaux, campus de Douala.

    resolved=False reproduit les trois points bloquants de l'écran Diagnostic : Anglais technique sans enseignant,
    M. Mbelek sans disponibilités, TP de Réseaux sans enseignant.
    """
    groups = {"GL1-1": 25, "GL1-2": 25, "GL2-1": 20, "GL2-2": 28, "GL3-1": 24, "RT2-1": 26}
    teachers = [
        ("t1", "Dr. Ndongo Jean", [(1, "pm"), (5, "pm")]),
        ("t2", "Mme Ayissi Claire", [(3, "am")]),
        ("t3", "Mme Fotsing Sandrine", [(2, "am"), (4, "am")]),
        ("t4", "Mme Mvondo Estelle", [(5, "pm")]),
        ("t5", "M. Essomba Francis", [(1, "am")]),
        ("t6", "Dr. Nguimatsia Rodrigue", [(3, "pm")]),
        ("t7", "Dr. Kamga Paul", []),
        ("t8", "M. Mbelek Jean-Paul", [(4, "pm")]),
        ("t9", "Mme Njoya Rose", []),
    ]
    tl = [{"id": i, "name": n, "available": _avail(c), "max_daily": 360, "max_weekly": 1320} for i, n, c in teachers]
    tl[0]["preferences"] = [[2, "07:00", "11:15", 5], [3, "07:00", "11:15", 5]]
    tl[4]["preferences"] = [[5, "14:00", "18:15", -8]]
    if not resolved:
        tl[7]["available"] = None
    rooms = [
        ("S101", 120, "CM", {"vp": 1}), ("A101", 60, "CM", {"vp": 1}), ("S102", 60, "TD", {"vp": 1}), ("A103", 40, "TD", {"vp": 1}),
        ("S203", 40, "TD", {"vp": 1}), ("S204", 40, "TD", {}), ("Labo 1", 30, "TP", {"vp": 1, "pc": 30}), ("Labo 2", 30, "TP", {"vp": 1, "pc": 30}), ("Labo 3", 30, "TP", {"pc": 30}),
    ]
    G1, G2, G3, R2 = ["GL1-1", "GL1-2"], ["GL2-1", "GL2-2"], ["GL3-1"], ["RT2-1"]
    # code, nom, groupes, heures CM / TD / TP, enseignants CM / TD / TP
    S = [
        ("INF210", "Algorithmique", G2, 30, 20, 10, "t1", "t2", "t5"), ("INF220", "Base de données", G2, 20, 20, 10, "t5", "t5", "t5"),
        ("INF330", "Génie logiciel", G2, 30, 15, 0, "t6", "t6", ""), ("INF340", "Réseaux informatiques", G2, 20, 20, 10, "t7", "t7", "t6" if resolved else ""),
        ("INF350", "Systèmes d'exploitation", G2, 20, 15, 15, "t8", "t8", "t8"), ("MAT120", "Mathématiques appliquées", G2, 20, 20, 0, "t4", "t4", ""),
        ("ANG210", "Anglais technique", G2, 0, 30, 0, "", "t2" if resolved else "", ""),
        ("INF110", "Initiation à la programmation", G1, 30, 20, 20, "t2", "t2", "t9"), ("INF120", "Architecture des ordinateurs", G1, 30, 20, 10, "t5", "t9", "t9"),
        ("MAT110", "Mathématiques discrètes", G1, 30, 20, 0, "t1", "t1", ""), ("MAT115", "Algèbre linéaire", G1, 20, 20, 0, "t4", "t4", ""),
        ("ANG110", "Anglais général", G1, 0, 30, 0, "", "t3", ""), ("INF130", "Bureautique et web", G1, 10, 10, 20, "t9", "t9", "t9"),
        ("INF410", "Intelligence artificielle", G3, 30, 15, 15, "t7", "t7", "t7"), ("INF420", "Architecture logicielle", G3, 30, 20, 10, "t6", "t6", "t6"),
        ("INF430", "Gestion de projet", G3, 20, 20, 0, "t3", "t3", ""),
        ("RES210", "Protocoles réseau", R2, 30, 20, 10, "t7", "t7", "t7"), ("RES220", "Administration système", R2, 20, 10, 30, "t8", "t8", "t8"),
        ("RES230", "Sécurité des réseaux", R2, 30, 15, 15, "t6", "t6", "t6"),
    ]
    demands = []
    for code, name, gs, cm, td, tp, a, b, c in S:
        if cm:
            demands.append({"id": f"{code}-CM", "label": f"{name} (CM)", "modality": "CM", "minutes": cm * 60, "groups": gs, "teachers": [a] if a else [], "room_types": ["CM"], "equipment": {"vp": 1}})
        for g in gs if td else []:
            demands.append({"id": f"{code}-TD-{g}", "label": f"{name} (TD {g})", "modality": "TD", "minutes": td * 60, "groups": [g], "teachers": [b] if b else [], "room_types": ["TD", "CM"]})
        for g in gs if tp else []:
            demands.append({"id": f"{code}-TP-{g}", "label": f"{name} (TP {g})", "modality": "TP", "minutes": tp * 60, "groups": [g], "teachers": [c] if c else [], "room_types": ["TP"], "equipment": {"pc": 20}})
    # cours mutualisé entre L2 Génie logiciel et L2 Réseaux
    demands.append({"id": "COM200-CM", "label": "Communication (CM mutualisé)", "modality": "CM", "minutes": 20 * 60, "groups": G2 + R2, "teachers": ["t3"], "room_types": ["CM"], "equipment": {"vp": 1}})
    for d in demands:
        d["min_session"], d["max_session"] = 60, 120
    return {
        "name": "Marie-Albert, démonstration" + ("" if resolved else " (non corrigée)"),
        "calendar": {"step": 15, "windows": WEEK, "weeks": 14, "cycle_weeks": 2},
        "groups": groups, "teachers": tl, "group_max_daily": 480,
        "rooms": [{"id": n, "name": n, "capacity": c, "type": t, "equipment": e, "zone": "Douala"} for n, c, t, e in rooms],
        "demands": demands,
        "meta": {"period": ["2026-11-02", "2027-02-28"], "timezone": "Africa/Douala", "closed": [["2026-12-21", "2027-01-04"], ["2027-02-11", "2027-02-12"]]},
    }


def synthetic(groups: int, seed: int = 1, load: float = 0.62, sites: int = 1) -> dict:
    """Promotions de 4 groupes : CM communs, TD par groupe, TP par groupe. `load` = part de la semaine occupée par un groupe."""
    rnd = random.Random(seed)
    gs = {f"G{i:03d}": rnd.randint(22, 30) for i in range(groups)}
    names = list(gs)
    cohorts = [names[i:i + 4] for i in range(0, groups, 4)]
    week_hours = 50 * load
    demands, n_t = [], 0
    courses = round(week_hours / 5)  # chaque matière : 2 h CM, 2 h TD, 1 h TP en moyenne par semaine
    for ci, c in enumerate(cohorts):
        site = ci % sites
        for k in range(courses):
            hours = {"CM": 28, "TD": 28, "TP": 14}
            base = {"min_session": 60, "max_session": 120}
            demands.append({"id": f"C{ci}M{k}-CM", "label": "CM", "modality": "CM", "minutes": hours["CM"] * 60, "groups": c, "teachers": [f"T{n_t}"], "room_types": [f"CM{site}"], **base})
            t_td = f"T{n_t}"
            n_t += 1
            for g in c:
                demands.append({"id": f"C{ci}M{k}-TD-{g}", "label": "TD", "modality": "TD", "minutes": hours["TD"] * 60, "groups": [g], "teachers": [t_td], "room_types": [f"TD{site}"], **base})
                demands.append({"id": f"C{ci}M{k}-TP-{g}", "label": "TP", "modality": "TP", "minutes": hours["TP"] * 60, "groups": [g], "teachers": [f"T{n_t}"], "room_types": [f"TP{site}"], **base})
            n_t += 1
    teachers = []
    for i in range(n_t):
        closed = [(rnd.randint(1, 5), rnd.choice(["am", "pm"])) for _ in range(rnd.randint(0, 2))]
        teachers.append({"id": f"T{i}", "name": f"Enseignant {i}", "available": _avail(closed), "max_daily": 480, "max_weekly": 1500})
    rooms = []
    per_site = -(-len(cohorts) // sites)
    for s in range(sites):
        rooms += [{"id": f"cm{s}-{i}", "name": f"Amphi {s}-{i}", "capacity": 130, "type": f"CM{s}", "zone": f"Z{s}"} for i in range(max(1, round(per_site * 0.6)))]
        rooms += [{"id": f"td{s}-{i}", "name": f"Salle {s}-{i}", "capacity": 40, "type": f"TD{s}", "zone": f"Z{s}"} for i in range(max(2, round(per_site * 4 * 0.42)))]
        rooms += [{"id": f"tp{s}-{i}", "name": f"Labo {s}-{i}", "capacity": 32, "type": f"TP{s}", "zone": f"Z{s}"} for i in range(max(1, round(per_site * 4 * 0.24)))]
    return {
        "name": f"Synthétique {groups} groupes", "calendar": {"step": 15, "windows": WEEK, "weeks": 14, "cycle_weeks": 2},
        "groups": gs, "teachers": teachers, "rooms": rooms, "demands": demands, "group_max_daily": 480,
        "travel": [[f"Z{a}", f"Z{b}", 45] for a in range(sites) for b in range(sites) if a != b],
    }
