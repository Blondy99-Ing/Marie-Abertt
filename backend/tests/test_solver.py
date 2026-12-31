"""Scénarios de la recette §20.4 : CM/TD, A/B, trajets, capacité, équipements, charge, verrous, infaisabilité."""
import copy

import pytest
from ortools.sat.python import cp_model

from eduplan_solver import datasets
from eduplan_solver.diagnose import diagnose
from eduplan_solver.model import Session, from_json
from eduplan_solver.solver import Model, hint_previous, proposals, solve
from eduplan_solver.split import split, weeks_of
from eduplan_solver.verify import verify

MORNING = [[1, "08:00", "10:00"]]


def base(**kw):
    d = {
        "name": "t", "calendar": {"step": 30, "windows": [[1, "08:00", "12:00"], [2, "08:00", "12:00"]], "weeks": 10, "cycle_weeks": 2},
        "groups": {"g1": 20, "g2": 20},
        "teachers": [{"id": t, "name": t, "available": [[1, "08:00", "12:00"], [2, "08:00", "12:00"]]} for t in ("t1", "t2", "t3")],
        "rooms": [{"id": "A", "name": "A", "capacity": 50, "type": "std"}, {"id": "B", "name": "B", "capacity": 30, "type": "std"}],
        "demands": [],
    }
    d.update(kw)
    return d


def dem(i, groups, teacher, minutes=1200, **kw):
    return {"id": i, "label": i, "modality": "X", "minutes": minutes, "min_session": 120, "max_session": 120, "groups": groups, "teachers": [teacher] if teacher else [], **kw}


def run(data, **kw):
    inst = from_json(data)
    p = solve(inst, time_limit=kw.pop("time_limit", 10), workers=4, **kw)
    assert p is not None
    assert verify(inst, p) == []
    return inst, p


def test_cm_bloque_les_td_de_ses_groupes():
    # une seule plage de 2 h : le CM des deux groupes et un TD ne tiennent pas ensemble
    d = base(demands=[dem("CM", ["g1", "g2"], "t1"), dem("TD1", ["g1"], "t2")])
    d["calendar"]["windows"] = MORNING
    _, p = run(d)
    assert len(p.sessions) == 1 and len(p.unplaced) == 1


def test_td_disjoints_en_parallele():
    d = base(demands=[dem("TD1", ["g1"], "t1"), dem("TD2", ["g2"], "t2")])
    d["calendar"]["windows"] = MORNING
    _, p = run(d)
    assert not p.unplaced and p.status == "optimal"
    assert {x.room for x in p.sessions} == {"A", "B"}


def test_alternance_a_b_partage_le_meme_creneau():
    # 10 h sur 10 semaines = 2 h une semaine sur deux ; deux besoins du même groupe tiennent sur un seul créneau
    d = base(demands=[dem("X", ["g1"], "t1", 600), dem("Y", ["g1"], "t2", 600)])
    d["calendar"]["windows"] = MORNING
    _, p = run(d)
    assert not p.unplaced and {x.parity for x in p.sessions} == {"A", "B"}


def test_effectif_total_des_groupes_determine_la_salle():
    _, p = run(base(demands=[dem("CM", ["g1", "g2"], "t1")]))
    assert p.sessions[0].room == "A"


def test_type_et_equipement():
    d = base(demands=[dem("TP", ["g1"], "t1", room_types=["lab"], equipment={"pc": 20})])
    d["rooms"] += [{"id": "L1", "name": "L1", "capacity": 30, "type": "lab", "equipment": {"pc": 10}}, {"id": "L2", "name": "L2", "capacity": 30, "type": "lab", "equipment": {"pc": 25}}]
    _, p = run(d)
    assert p.sessions[0].room == "L2"


def test_aucune_salle_compatible():
    d = base(demands=[dem("TP", ["g1"], "t1", room_types=["lab"])])
    inst, p = run(d)
    assert p.unplaced == {"TP": 240} and p.reasons["TP"] == ["aucune salle compatible"]
    assert [x.code for x in diagnose(inst)] == ["no_compatible_room"]


def test_besoin_sans_enseignant_conserve_et_explique():
    inst, p = run(base(demands=[dem("X", ["g1"], None), dem("Y", ["g1"], "t1")]))
    assert p.unplaced == {"X": 240} and p.reasons["X"] == ["aucun enseignant affecté"]
    assert {x.demand for x in p.sessions} == {"Y"}
    assert "demand_without_teacher" in {x.code for x in diagnose(inst)}


def test_disponibilites_non_renseignees():
    d = base(demands=[dem("X", ["g1"], "t1")])
    d["teachers"][0]["available"] = None
    inst, p = run(d)
    assert "X" in p.unplaced and "non renseignées" in p.reasons["X"][0]


def test_disponibilite_enseignant():
    d = base(demands=[dem("X", ["g1"], "t1")])
    d["teachers"][0]["available"] = [[2, "10:00", "12:00"]]
    _, p = run(d)
    assert (p.sessions[0].day, p.sessions[0].start) == (2, 600)


def test_pause_jamais_traversee():
    d = base(demands=[dem("X", ["g1"], "t1")])
    d["calendar"]["windows"] = [[1, "08:00", "09:00"], [1, "09:30", "10:30"]]
    inst, p = run(d)
    assert "X" in p.unplaced
    assert "no_legal_start" in {x.code for x in diagnose(inst)}


def _campus(minutes):
    d = base(demands=[dem("X", ["g1"], "t1", room_types=["z1"]), dem("Y", ["g2"], "t1", room_types=["z2"])], travel=[["Z1", "Z2", minutes], ["Z2", "Z1", minutes]])
    d["rooms"] = [{"id": "A", "name": "A", "capacity": 50, "type": "z1", "zone": "Z1"}, {"id": "B", "name": "B", "capacity": 50, "type": "z2", "zone": "Z2"}]
    d["calendar"]["windows"] = [[1, "08:00", "12:30"]]
    d["teachers"][0]["available"] = [[1, "08:00", "12:30"]]
    return d


def test_trajet_entre_campus_possible():
    _, p = run(_campus(30))
    assert not p.unplaced
    a, b = sorted(p.sessions, key=lambda x: x.start)
    assert b.start - (a.start + a.duration) >= 30


def test_trajet_entre_campus_trop_long():
    _, p = run(_campus(60))
    assert len(p.unplaced) == 1


def test_plafond_quotidien_enseignant():
    d = base(demands=[dem("X", ["g1"], "t1"), dem("Y", ["g2"], "t1")])
    d["teachers"][0]["max_daily"] = 120
    _, p = run(d)
    assert not p.unplaced and len({x.day for x in p.sessions}) == 2


def test_plafond_hebdomadaire_enseignant():
    d = base(demands=[dem("X", ["g1"], "t1"), dem("Y", ["g2"], "t1")])
    d["teachers"][0]["max_weekly"] = 120
    inst, p = run(d)
    assert len(p.unplaced) == 1
    assert "teacher_over_limit" in {x.code for x in diagnose(inst)}


def test_seance_verrouillee_respectee():
    d = base(demands=[dem("X", ["g1"], "t1"), dem("Y", ["g1"], "t2")], locks=[{"demand": "X", "day": 1, "start": "09:00", "duration": 120, "room": "A"}])
    _, p = run(d)
    lk = next(x for x in p.sessions if x.demand == "X")
    assert lk.locked and (lk.day, lk.start, lk.room) == (1, 540, "A")
    assert not p.unplaced


def test_recalcul_stable_garde_les_creneaux_precedents():
    """Même entrée, référence sur un placement valide mais non optimal : le recalcul le garde."""
    d = base(demands=[dem("X", ["g1"], "t1"), dem("Y", ["g2"], "t2")],
             previous=[{"demand": "X", "day": 2, "start": "10:00", "duration": 120}, {"demand": "Y", "day": 2, "start": "08:00", "duration": 120}])
    inst, p = run(d)
    got = {x.demand: (x.day, x.start) for x in p.sessions}
    assert got == {"X": (2, 600), "Y": (2, 480)} and p.soft["moved"] == 0


def test_recalcul_ne_deplace_que_le_necessaire():
    """Le créneau précédent de X est désormais occupé : seul X bouge."""
    d = base(demands=[dem("X", ["g1"], "t1"), dem("Y", ["g2"], "t2")],
             previous=[{"demand": "X", "day": 1, "start": "08:00", "duration": 120}, {"demand": "Y", "day": 2, "start": "08:00", "duration": 120}],
             busy=[{"kind": "teacher", "id": "t1", "window": [1, "08:00", "10:00"]}])
    _, p = run(d)
    got = {x.demand: (x.day, x.start) for x in p.sessions}
    assert got["Y"] == (2, 480) and got["X"] != (1, 480) and p.soft["moved"] == 1


def test_amorce_du_recalcul_quel_que_soit_l_ordre_de_lecture():
    """La version de base est lue sans ordre garanti : l'amorce doit rester une solution complète du modèle."""
    d = datasets.demo()
    first = solve(from_json(d), time_limit=30, workers=4)
    d["previous"] = [{"demand": x.demand, "day": x.day, "start": f"{x.start // 60:02}:{x.start % 60:02}", "duration": x.duration, "room": x.room, "parity": x.parity} for x in reversed(first.sessions) if not x.locked]
    md = Model(from_json(d))
    hint_previous(md.inst, md)
    s = cp_model.CpSolver()
    s.parameters.fix_variables_to_their_hinted_value, s.parameters.max_time_in_seconds = True, 20
    assert s.solve(md.m) in (cp_model.OPTIMAL, cp_model.FEASIBLE)
    # même avec peu de temps, un planning encore valable n'est pas bouleversé
    again = solve(from_json(d), time_limit=8, workers=2)
    assert again.soft["moved"] == 0 and not again.unplaced


def test_stabilite_est_lexicographique_devant_tout_gain_de_confort():
    """Même un gain cumulé énorme sur les trous ne peut déplacer une séance encore faisable."""
    # 20 groupes × 6 demi-heures de trou × poids 4 = 480, davantage que l'ancienne
    # pénalité de déplacement (400) : l'ancienne somme pondérée préférait donc déplacer Y.
    groups = {f"g{i}": 1 for i in range(20)}
    all_groups = list(groups)
    d = base(
        groups=groups,
        teachers=[{"id": t, "name": t, "available": [[1, "08:00", "14:00"]]} for t in ("t1", "t2", "t3")],
        rooms=[{"id": "A", "name": "A", "capacity": 100, "type": "std"},
               {"id": "B", "name": "B", "capacity": 100, "type": "std"}],
        calendar={"step": 30, "windows": [[1, "08:00", "14:00"]], "weeks": 10, "cycle_weeks": 2},
        demands=[dem("X", all_groups, "t1", 600, min_session=60, max_session=60),
                 dem("Y", all_groups, "t2", 600, min_session=60, max_session=60)],
        previous=[{"demand": "X", "day": 1, "start": "08:00", "duration": 60},
                  {"demand": "Y", "day": 1, "start": "12:00", "duration": 60}],
    )
    _, p = run(d, time_limit=15)
    assert {(x.demand, x.day, x.start) for x in p.sessions} == {("X", 1, 480), ("Y", 1, 720)}
    assert p.soft["moved"] == 0
    assert p.relative_gap == 0


def test_verrous_contradictoires():
    inst = from_json(base(demands=[dem("X", ["g1"], "t1"), dem("Y", ["g1"], "t2")], locks=[{"demand": x, "day": 1, "start": "08:00", "duration": 120, "room": r} for x, r in (("X", "A"), ("Y", "B"))]))
    assert solve(inst, time_limit=5) is None


def test_occupation_officielle_evitee_meme_superposee():
    d = base(demands=[dem("X", ["g1"], "t1")], busy=[{"kind": "room", "id": r, "window": w} for r in ("A", "B") for w in ([1, "08:00", "11:00"], [1, "10:00", "12:00"], [2, "08:00", "10:00"])])
    _, p = run(d)
    assert (p.sessions[0].day, p.sessions[0].start) == (2, 600)


def test_occupation_semaine_a_seulement():
    d = base(demands=[dem("X", ["g1"], "t1", 600)], busy=[{"kind": "group", "id": "g1", "window": [1, "08:00", "10:00"], "parity": "A"}])
    d["calendar"]["windows"] = MORNING
    _, p = run(d)
    assert p.sessions[0].parity == "B"


def test_preference_suivie_sans_perdre_de_volume():
    d = base(demands=[dem("X", ["g1"], "t1")])
    d["teachers"][0]["preferences"] = [[2, "10:00", "12:00", 5]]
    _, p = run(d, profile="enseignants")
    assert (p.sessions[0].day, p.sessions[0].start) == (2, 600)


@pytest.mark.parametrize("minutes", [60 * h for h in range(2, 61)])
@pytest.mark.parametrize("weeks", [7, 10, 14, 15])
def test_decoupage_couvre_le_volume(minutes, weeks):
    inst = from_json(base(demands=[{**dem("X", ["g1"], "t1", minutes), "min_session": 60}]))
    inst.calendar.weeks = weeks
    d = inst.demands["X"]
    ps = split(inst.calendar, d)
    worst = sum(p.duration * weeks_of(inst.calendar, "B" if p.biweekly else "AB") for p in ps)
    assert worst >= minutes
    assert all(60 <= p.duration <= 120 for p in ps)


def test_entree_incoherente_rejetee():
    with pytest.raises(ValueError, match="groupe inconnu"):
        from_json(base(demands=[dem("X", ["absent"], "t1")]))


def test_le_controle_detecte_une_solution_fausse():
    inst, p = run(base(demands=[dem("TD1", ["g1"], "t1"), dem("TD2", ["g2"], "t2")]))
    bad = copy.deepcopy(p)
    a = bad.sessions[0]
    bad.sessions[1] = Session(bad.sessions[1].demand, 0, 120, "AB", a.day, a.start, a.room)
    assert any("se chevauchent" in e for e in verify(inst, bad))
    bad.sessions = bad.sessions[:1]
    assert any("sans être déclaré incomplet" in e for e in verify(inst, bad))


def test_demo_complete_trois_propositions():
    inst = from_json(datasets.demo())
    assert [x for x in diagnose(inst) if x.severity == "error"] == []
    ps = proposals(inst, time_limit=30, workers=4)
    assert len(ps) == 3
    for p in ps:
        assert verify(inst, p) == [] and not p.unplaced, p.unplaced


def test_demo_non_corrigee_signale_les_trois_blocages():
    inst = from_json(datasets.demo(resolved=False))
    codes = {(x.code, x.subject.split("-")[0]) for x in diagnose(inst) if x.severity == "error"}
    assert {("demand_without_teacher", "ANG210"), ("demand_without_teacher", "INF340"), ("teacher_without_availability", "t8")} <= codes
    p = solve(inst, time_limit=20, workers=4)
    assert verify(inst, p) == []
    assert {k.split("-")[0] for k in p.unplaced} == {"ANG210", "INF340", "INF350", "RES220"}
