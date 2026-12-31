"""API de bout en bout, sur de vraies bases PostgreSQL."""
import io
import os
import re
import sys
from types import SimpleNamespace
from datetime import date, datetime, timedelta, timezone

import pytest

pytestmark = pytest.mark.skipif(os.environ.get("EDUPLAN_TEST") != "1", reason="PostgreSQL requis : docker compose run --rm tests")
from conftest import PW, Api, join  # noqa: E402


def sql(world, query, params=None, slug="marie-albert", owner=True):
    from control import provisioning
    from control.models import TenantDatabase
    with provisioning.admin_connection(TenantDatabase.objects.get(tenant_id=world[slug]["id"]).database_name) as cx:
        cur = cx.execute(query, params)
        return cur.fetchall() if cur.description else None


# ── plateforme et isolation ──────────────────────────────────────
def test_provisionnement_idempotent(world):
    p = world["platform"]
    again = p.post("tenants", {"name": "x", "slug": "marie-albert", "admin_email": "a@b.cd", "idempotency_key": "create-marie-albert"}, ok=200)
    assert again["id"] == world["marie-albert"]["id"] and again["job"]["attempts"] == 1
    assert p.post("tenants", {"name": "x", "slug": "autre", "admin_email": "a@b.cd", "idempotency_key": "create-marie-albert"}, ok=409)["code"] == "idempotency"
    assert p.post("tenants", {"name": "x", "slug": "marie-albert", "admin_email": "a@b.cd", "idempotency_key": "k2"}, ok=409)["code"] == "duplicate"
    for bad in ("Majuscule", "control", "-x", "a b"):
        p.post("tenants", {"name": "x", "slug": bad, "admin_email": "a@b.cd", "idempotency_key": "k3"}, ok=400)


def test_console_etablissements(platform, monkeypatch):
    """Console Super Admin : création avec invitation rendue une fois, Keycloak tenu à jour à chaque étape."""
    from control import keycloak_admin
    calls = []
    monkeypatch.setattr(keycloak_admin, "enabled", lambda: True)
    monkeypatch.setattr(keycloak_admin, "sync_tenant", lambda slug, name, hosts: calls.append(("sync", slug, tuple(hosts))))
    monkeypatch.setattr(keycloak_admin, "set_organization_enabled", lambda slug, on: calls.append(("enabled", slug, on)))
    monkeypatch.setattr(keycloak_admin, "ensure_member", lambda slug, email, pw: calls.append(("member", slug, email)))
    assert platform.get("me")["platform_admin"] is True
    assert platform.get("auth/config")["organization"] is None
    body = {"name": "Lycée Console", "slug": "console-test", "admin_email": "Dir@Console.test", "idempotency_key": "console"}
    t = platform.post("tenants", body, ok=202)
    assert t["status"] == "ready" and t["admin_invitation"]["email"] == "dir@console.test" and t["invitations"][0]["accepted_at"] is None
    assert ("sync", "console-test", ("console-test.localhost",)) in calls
    assert "admin_invitation" not in platform.post("tenants", body, ok=200)  # le jeton ne se relit pas
    r = Api("console-test.localhost").post("auth/accept", {"token": t["admin_invitation"]["token"], "password": PW})
    assert r["identity_synced"] is True and ("member", "console-test", "dir@console.test") in calls
    assert platform.get(f"tenants/{t['id']}")["members"] == 1
    assert platform.post(f"tenants/{t['id']}/suspend", {}, ok=200)["status"] == "suspended" and ("enabled", "console-test", False) in calls
    assert platform.post(f"tenants/{t['id']}/resume", {}, ok=200)["status"] == "ready" and ("enabled", "console-test", True) in calls
    assert platform.post(f"tenants/{t['id']}/sync-identity", {}, ok=200)["identity_synced"] is True

    def down(*a):
        raise keycloak_admin.KeycloakError("panne")
    monkeypatch.setattr(keycloak_admin, "set_organization_enabled", down)
    # Keycloak en panne : EduPlan suspend quand même, et le signale
    assert platform.post(f"tenants/{t['id']}/suspend", {}, ok=200)["identity_synced"] is False
    assert platform.post(f"tenants/{t['id']}/sync-identity", {}, ok=502)["code"] == "identity"
    monkeypatch.setattr(keycloak_admin, "enabled", lambda: False)
    assert platform.post(f"tenants/{t['id']}/sync-identity", {}, ok=409)["code"] == "identity_disabled"


def test_identite_de_l_etablissement(world, tmp_path, monkeypatch):
    from django.conf import settings
    from django.core.files.uploadedfile import SimpleUploadedFile

    monkeypatch.setattr(settings, "BRANDING_MEDIA_ROOT", str(tmp_path))
    a = world["admin"]
    s = a.get("settings")
    assert s["slug"] == "marie-albert" and s["timezone"]
    image = SimpleUploadedFile("identite.png", b"\x89PNG\r\n\x1a\ncontenu", content_type="image/png")
    uploaded = a.post("branding/upload", {"kind": "logos", "file": image}, ok=201, fmt="multipart")
    assert uploaded["url"].startswith("/api/v1/branding/assets/logos/")
    assert len(list((tmp_path / "marie-albert" / "logos").glob("*.png"))) == 1
    served = a.c.get(uploaded["url"], HTTP_HOST=world["host"])
    assert served.status_code == 200 and served["Content-Type"] == "image/png"
    assert b"".join(served.streaming_content).startswith(b"\x89PNG")
    r = a.call("patch", "settings", {"name": "Groupe Marie-Albert Douala", "logo": uploaded["url"], "login_background": "/campus.jpg", "primary_color": "#1D5CE5", "accent_color": None}, 200)
    assert r["name"] == "Groupe Marie-Albert Douala" and r["primary_color"] == "#1d5ce5"
    brand = Api(world["host"]).get("branding")
    assert brand["name"] == "Groupe Marie-Albert Douala" and brand["logo"] == uploaded["url"] and brand["login_background"] == "/campus.jpg"
    a.call("patch", "settings", {"primary_color": "bleu"}, 400)
    world["other"].get("settings")  # chaque établissement lit le sien
    a.call("patch", "settings", {"name": "Groupe Marie-Albert"}, 200)


def test_regles_par_defaut(platform):
    """Établissement neuf : règles classiques à la demande, rejouables sans doublon ni écrasement."""
    t = platform.post("tenants", {"name": "Défauts", "slug": "defauts", "admin_email": "a@defauts.test", "idempotency_key": "defauts"}, ok=202)
    made = platform.post(f"tenants/{t['id']}/apply-defaults", {}, ok=200)["created"]
    assert made["modalités"] == 3 and made["niveaux"] == 5 and made["calendriers"] == 1 and made["périodes de planification"] == 2
    token = platform.post(f"tenants/{t['id']}/invite-admin", {"email": "a@defauts.test"})["token"]
    a = Api("defauts.localhost")
    a.post("auth/accept", {"token": token, "password": PW})
    a = Api("defauts.localhost", "a@defauts.test")
    assert a.post("settings/defaults", {}, ok=200)["created"] == {}  # rien de plus : déjà complet
    assert {m["code"] for m in a.get("modalities")["results"]} == {"CM", "TD", "TP"}
    slots = a.get("calendar-slots", limit=100)["results"]
    assert len([s for s in slots if s["slot_kind"] == "teaching"]) == 20
    # tout reste modifiable : une modalité renommée n'est pas rétablie
    cm = next(m for m in a.get("modalities")["results"] if m["code"] == "CM")
    a.call("patch", f"modalities/{cm['id']}", {"name": "Cours en amphi"}, 200)
    a.post("settings/defaults", {}, ok=200)
    assert next(m for m in a.get("modalities")["results"] if m["code"] == "CM")["name"] == "Cours en amphi"


def test_regles_par_defaut_sans_doublon(platform):
    """Un élément déjà saisi (autre casse ou même libellé) n'est pas recréé sous un second code."""
    t = platform.post("tenants", {"name": "Doublons", "slug": "doublons", "admin_email": "a@doublons.test", "idempotency_key": "doublons"}, ok=202)
    token = platform.post(f"tenants/{t['id']}/invite-admin", {"email": "a@doublons.test"})["token"]
    a = Api("doublons.localhost")
    a.post("auth/accept", {"token": token, "password": PW})
    a = Api("doublons.localhost", "a@doublons.test")
    a.post("equipment-types", {"code": "pc", "label": "Poste informatique"})
    a.post("equipment-types", {"code": "vp", "label": "Vidéoprojecteur"})
    made = a.post("settings/defaults", {}, ok=200)["created"]
    assert made["équipements"] == 1  # le tableau seulement
    assert {e["code"] for e in a.get("equipment-types")["results"]} == {"pc", "vp", "TABLEAU"}


def test_profils_scolaires_reutilisables(world):
    """Un profil cible plusieurs cursus et chaque créneau limite librement ses modalités."""
    a = world["admin"]
    root = a.get("nodes", is_root="true")["results"][0]["id"]
    cm = a.get("modalities", q="CM")["results"][0]
    tpe = a.post("modalities", {"code": "TPE", "name": "Travaux personnels encadrés", "requires_room": False})
    master = a.post("programs", {"owner_node": root, "code": "MP", "name": "Master professionnel"})
    ingenieur = a.post("programs", {"owner_node": root, "code": "ING", "name": "Cycle ingénieur"})
    profile = a.post("calendars", {"scope_node": root, "name": "Rythme intensif", "valid_from": "2026-09-01", "timezone": "Africa/Douala", "priority": 10, "programs": [master["id"], ingenieur["id"]]})
    assert set(profile["programs"]) == {master["id"], ingenieur["id"]}
    slot = a.post("calendar-slots", {"policy": profile["id"], "weekday": 6, "start_time": "08:00", "end_time": "12:00", "slot_kind": "teaching", "label": "Projet", "modalities": [cm["id"], tpe["id"]]})
    assert set(slot["modalities"]) == {cm["id"], tpe["id"]}
    a.call("patch", f"calendar-slots/{slot['id']}", {"modalities": [tpe["id"]]}, 200)
    assert a.get(f"calendar-slots/{slot['id']}")["modalities"] == [tpe["id"]]
    # Le fixture est partagé avec les tests du moteur : ne pas modifier son calendrier effectif.
    a.call("delete", f"calendar-slots/{slot['id']}", ok=204)
    a.call("delete", f"calendars/{profile['id']}", ok=204)
    a.call("delete", f"programs/{master['id']}", ok=204)
    a.call("delete", f"programs/{ingenieur['id']}", ok=204)
    a.call("delete", f"modalities/{tpe['id']}", ok=204)


def test_cursus_vers_besoins(platform):
    """De la maquette aux besoins : formation, semestre, matières et volumes, ouverture, génération rejouable."""
    t = platform.post("tenants", {"name": "Cursus", "slug": "cursus", "admin_email": "a@cursus.test", "idempotency_key": "cursus"}, ok=202)
    platform.post(f"tenants/{t['id']}/apply-defaults", {}, ok=200)
    token = platform.post(f"tenants/{t['id']}/invite-admin", {"email": "a@cursus.test"})["token"]
    Api("cursus.localhost").post("auth/accept", {"token": token, "password": PW})
    a = Api("cursus.localhost", "a@cursus.test")
    root = a.get("nodes", is_root="true")["results"][0]["id"]
    mods = {m["code"]: m["id"] for m in a.get("modalities")["results"]}
    l1 = next(x for x in a.get("levels")["results"] if x["code"] == "L1")["id"]
    year = a.get("academic-years")["results"][0]["id"]
    term = next(x for x in a.get("academic-terms")["results"] if x["code"] == "S1")["id"]
    period = next(x for x in a.get("periods")["results"] if x["name"].startswith("Semestre 1"))["id"]
    prog = a.post("programs", {"owner_node": root, "code": "INFO", "name": "Informatique", "status": "active"})
    v1 = a.post("program-versions", {"program": prog["id"], "version_no": 1})
    sem = a.post("semesters", {"program_version": v1["id"], "semester_no": 1, "label": "Semestre 1", "level": l1})
    ue = a.post("units", {"curriculum_semester": sem["id"], "code": "UE1", "title": "Fondamentaux", "order_no": 1})
    course = a.post("courses", {"code": "ALGO", "name": "Algorithmique", "is_active": True})
    cc = a.post("curriculum-courses", {"unit": ue["id"], "course": course["id"]})
    for code, minutes in (("CM", 1200), ("TD", 900)):
        a.post("requirements", {"curriculum_course": cc["id"], "modality": mods[code], "required_minutes": minutes})
    a.post(f"program-versions/{v1['id']}/publish", {}, ok=200)
    # publiée : figée ; une copie en brouillon reprend tout
    v2 = a.post(f"program-versions/{v1['id']}/copy", {}, ok=201)
    assert v2["version_no"] == 2 and v2["status"] == "draft" and a.get("requirements", limit=50)["count"] == 4
    cohort = a.post("cohorts", {"owner_node": root, "academic_year": year, "program_version": v1["id"], "level": l1, "code": "INF1", "label": "Informatique 1", "estimated_size": 60})
    for i in (1, 2):
        a.post("atomic-groups", {"cohort": cohort["id"], "code": f"INF1-{i}", "size_estimate": 30})
    off = a.post("offerings", {"cohort_id": cohort["id"], "curriculum_semester_id": sem["id"], "academic_term_id": term})
    r = a.post(f"offerings/{off['id']}/demands", {"period": period, "whole_cohort": [mods["CM"]]}, ok=200)
    assert r == {"created": 3, "skipped": 0}  # un CM en promotion entière, deux TD par groupe
    assert a.post(f"offerings/{off['id']}/demands", {"period": period, "whole_cohort": [mods["CM"]]}, ok=200) == {"created": 0, "skipped": 3}
    ds = a.get("demands", planning_period=period)["results"]
    assert sorted((d["required_minutes"], len(d["groups"])) for d in ds) == [(900, 1), (900, 1), (1200, 1)] and all(d["status"] == "ready" for d in ds)


def test_import_salles_et_modele(platform):
    """Modèle à télécharger, titres accentués, lieux créés à la demande, charge et disponibilités données à tous."""
    import openpyxl
    t = platform.post("tenants", {"name": "Import", "slug": "import", "admin_email": "a@import.test", "idempotency_key": "import"}, ok=202)
    platform.post(f"tenants/{t['id']}/apply-defaults", {}, ok=200)
    token = platform.post(f"tenants/{t['id']}/invite-admin", {"email": "a@import.test"})["token"]
    Api("import.localhost").post("auth/accept", {"token": token, "password": PW})
    a = Api("import.localhost", "a@import.test")

    def template(kind):
        return openpyxl.load_workbook(io.BytesIO(a.get(f"imports/template/{kind}")))

    def send(kind, rows, ok=201, **extra):
        # on remplit le modèle téléchargé, comme le ferait l'utilisateur
        wb, b = template(kind), io.BytesIO()
        for r in rows:
            wb.worksheets[0].append(r)
        wb.save(b)
        b.seek(0)
        b.name = "f.xlsx"
        return a.post("imports", {"type": kind, "file": b, **extra}, ok=ok, fmt="multipart")

    label = a.get("room-types")["results"][0]["label"]
    assert label in [c.value for c in template("rooms")["Mode d'emploi"]["A"]]
    a.get("imports/template/autre", ok=404)
    assert send("rooms", [], ok=422)["code"] == "empty"
    lines = [["A101", "Mandela", "A", "1er étage", label.upper(), 60], ["A001", "", "A", "RDC", label, 30.0], ["B-1", "", "Annexe", "-1", label, 20]]
    assert [r["errors"] for r in send("rooms", lines)["rows"]] == [["bâtiment ou étage inconnu"]] * 3
    j = send("rooms", lines, create_places="true")
    assert (j["valid"], j["rejected"]) == (3, 0) and len(j["creates"]) == 5 and a.get("buildings")["count"] == 0
    # sans confirmer la création des lieux, l'application n'écrit rien
    assert a.post(f"imports/{j['id']}/apply", ok=409)["code"] == "stale" and a.get("rooms")["count"] == 0
    a.post(f"imports/{j['id']}/apply", {"create_places": True}, ok=200)
    assert (a.get("sites")["count"], a.get("buildings")["count"], a.get("rooms")["count"]) == (1, 2, 3)
    assert sorted(f["floor_number"] for f in a.get("floors")["results"]) == [-1, 0, 1]
    bad = send("rooms", [["A101", "", "a", 1, label, 60], ["A102", "", "A", "haut", "Inconnu", "beaucoup"], ["A103", "", "bâtiment a", 1, label, 40], ["X" * 200, "", "A", 1, label, 5]])
    assert [r["state"] for r in bad["rows"]] == ["rejected", "rejected", "valid", "rejected"] and bad["rows"][0]["errors"] == ["salle déjà présente"] and len(bad["rows"][1]["errors"]) == 3
    r = a.post(f"imports/{bad['id']}/apply", {"mode": "partial"}, ok=200)
    assert (r["valid"], r["rejected"]) == (1, 3) and a.get("rooms")["count"] == 4

    # une ligne donne toutes ses erreurs à la fois
    assert send("teachers", [["E7", "", "Paul", "", "", "pas-un-courriel"]])["rows"][0]["errors"] == ["nom : obligatoire", "email : incorrect"]
    j = send("teachers", [["E1", "Abena", "Paul", "Dr", "", "p@a.cm", 699000000], ["E2", "Biya", "Anne"]])
    slots = [{"weekday": d, "start": "08:00", "end": "12:00"} for d in (1, 2)]
    a.post(f"imports/{j['id']}/apply", {"max_weekly_minutes": 600, "max_daily_minutes": 700, "valid_from": "2026-10-01"}, ok=400)
    a.post(f"imports/{j['id']}/apply", {"max_weekly_minutes": 1200, "max_daily_minutes": 360, "availability": slots, "valid_from": "2026-10-01"}, ok=200)
    assert (a.get("teachers")["count"], a.get("workloads")["count"], a.get("availability")["count"]) == (2, 2, 4)


def test_assistant_nouvelle_formation(platform):
    """Quelques réponses créent la formation, ses promotions et ses besoins ; une erreur n'en laisse aucune trace."""
    t = platform.post("tenants", {"name": "Assistant", "slug": "assistant", "admin_email": "a@assistant.test", "idempotency_key": "assistant"}, ok=202)
    platform.post(f"tenants/{t['id']}/apply-defaults", {}, ok=200)
    token = platform.post(f"tenants/{t['id']}/invite-admin", {"email": "a@assistant.test"})["token"]
    Api("assistant.localhost").post("auth/accept", {"token": token, "password": PW})
    a = Api("assistant.localhost", "a@assistant.test")
    root = a.get("nodes", is_root="true")["results"][0]["id"]
    mods = {m["code"]: m["id"] for m in a.get("modalities")["results"]}
    levels = {x["code"]: x["id"] for x in a.get("levels")["results"]}
    year = a.get("academic-years")["results"][0]["id"]
    terms = {x["code"]: x["id"] for x in a.get("academic-terms")["results"]}
    lab = a.get("room-types")["results"][0]["id"]
    a.post("courses", {"code": "MATHS", "name": "Mathématiques", "is_active": True})
    s1 = {"term": terms["S1"], "courses": [{"name": "Programmation orientée objet", "unit": "Informatique", "minutes": {mods["CM"]: 1200, mods["TP"]: 900}}, {"name": "mathematiques", "minutes": {mods["CM"]: 600}}]}
    body = {"name": "Génie logiciel", "owner_node": root, "level": levels["L1"], "academic_year": year, "semesters": [s1], "students": 65, "groups": 2,
            "modalities": [{"modality": mods["CM"], "whole": True}, {"modality": mods["TP"], "room_types": [lab]}]}
    r = a.post("training-setup", body, ok=201)
    assert (r["code"], r["status"], r["courses"], r["new_courses"], r["demands"], r["without_period"]) == ("GL", "published", 2, 1, 4, [])  # 2 CM en promotion entière, 1 TP par groupe
    assert [g["size_estimate"] for g in a.get("atomic-groups")["results"]] == [33, 32]
    assert {c["code"] for c in a.get("courses")["results"]} == {"MATHS", "POO"}
    assert sorted(len(q["room_types"]) for q in a.get("requirements")["results"]) == [0, 0, 1]
    assert all(d["status"] == "ready" for d in a.get("demands")["results"])
    # erreurs : rien n'est créé
    count = lambda: [a.get(x)["count"] for x in ("programs", "program-versions", "courses", "cohorts", "atomic-groups", "demands")]
    before = count()
    assert a.post("training-setup", body | {"name": "genie  LOGICIEL"}, ok=409)["code"] == "duplicate"
    a.post("training-setup", body | {"name": "Réseaux", "code": "gl"}, ok=409)
    a.post("training-setup", body | {"name": "Réseaux", "groups": 70}, ok=400)
    a.post("training-setup", body | {"name": "Réseaux", "semesters": [{"term": terms["S1"], "courses": [s1["courses"][0], s1["courses"][0]]}]}, ok=422)
    a.post("training-setup", body | {"name": "Réseaux", "semesters": [{"term": terms["S1"], "courses": [{"name": "Câblage", "minutes": {root: 60}}]}]}, ok=422)
    assert count() == before
    # niveau suivant de la même formation, sur deux semestres dont un seul est prêt : la maquette reste modifiable
    r = a.post("training-setup", body | {"program": a.get("programs")["results"][0]["id"], "level": levels["L2"], "publish": False, "semesters": [{"term": terms["S2"], "courses": s1["courses"]}]}, ok=201)
    assert r["status"] == "draft" and r["demands"] == 4 and count()[:2] == [1, 2]
    sem = [s for s in a.get("semesters")["results"] if s["program_version"] == r["version"]]
    assert [s["semester_no"] for s in sem] == [2]
    # l'assistant y revient pour l'autre semestre, sans toucher aux groupes ; ensuite le programme est figé
    more = {"cohort": r["cohort"], "semesters": [s1], "modalities": body["modalities"]}
    a.post("training-setup", more | {"semesters": [{"term": terms["S2"], "courses": s1["courses"]}]}, ok=409)
    r2 = a.post("training-setup", more, ok=201)
    assert (r2["cohort"], r2["status"], r2["demands"], r2["groups"]) == (r["cohort"], "published", 4, r["groups"]) and count()[3:] == [2, 4, 12]
    assert a.post("training-setup", more, ok=409)["code"] == "state"
    a.post("training-setup", {"semesters": [s1]}, ok=400)
    # un responsable limité à une unité n'écrit pas dans le catalogue commun
    unit = a.post("nodes", {"parent": root, "node_type": a.get("node-types")["results"][0]["id"], "code": "DEP", "name": "Département"})["id"]
    world = {"admin": a}
    ru = join(world, "assistant.localhost", "ru@assistant.test", "responsable_unite", unit)
    ru.post("training-setup", body | {"name": "Réseaux"}, ok=403)
    assert "Câblage" in ru.post("training-setup", body | {"name": "Réseaux", "owner_node": unit, "semesters": [{"term": terms["S1"], "courses": [{"name": "Câblage", "minutes": {mods["CM"]: 60}}]}]}, ok=403)["message"]
    assert ru.post("training-setup", body | {"name": "Réseaux", "owner_node": unit}, ok=201)["demands"] == 4
    # accueil : chacun voit les chiffres de son périmètre, avec la liste à traiter
    per = next(x["id"] for x in a.get("periods")["results"] if "1" in x["name"].split()[1])
    d = a.get("dashboard", view="planning", period=per)["data"]
    assert (d["ready"]["value"], d["ready"]["total"], d["unplaced"]["value"], d["campaigns"]) == (0, 12, 3 * 3600, [])
    assert d["unplaced"]["outside"] == 12 and "dans aucune campagne" in d["unplaced"]["items"][0]["detail"]
    assert len(d["ready"]["items"]) == 12 and "aucun enseignant" in d["ready"]["items"][0]["detail"]
    assert a.get("dashboard", view="unit", period=per)["data"]["missing"]["value"] == 12
    mine = lambda: ru.get("dashboard", view="unit", period=per)["data"]
    assert mine()["missing"]["value"] == 4 and mine()["over"] == {"value": 0, "items": [], "teachers": 0}
    prof = a.post("teachers", {"first_name": "Ada", "last_name": "Ngo", "status": "active"})["id"]
    a.post("workloads", {"teacher": prof, "max_weekly_minutes": 30, "max_daily_minutes": 30, "valid_from": "2020-01-01"})
    cohort = next(c["id"] for c in a.get("cohorts")["results"] if c["owner_node"] == unit)
    inside = {g["id"] for g in a.get("atomic-groups")["results"] if g["cohort"] == cohort}
    tg = {g["id"] for g in a.get("teaching-groups")["results"] if {m["atomic_group"] if isinstance(m, dict) else m for m in g["members"]} & inside}
    dem = next(x for x in a.get("demands")["results"] if set(x["groups"]) & tg and x["required_minutes"] == 1200)
    asg = a.post("assignments", {"demand": dem["id"], "teacher": prof, "role": "lead", "assigned_minutes": 1200, "status": "proposed"})["id"]
    assert (mine()["missing"]["value"], mine()["over"]["value"], mine()["over"]["teachers"]) == (3, 1, 1) and "Ngo Ada" == mine()["over"]["items"][0]["title"]
    d = a.get("dashboard", view="planning", period=per)["data"]
    assert d["ready"]["ready"] == 0 and any("à confirmer" in x["detail"] for x in d["ready"]["items"]) and d["changes"] == {"value": 0, "items": [], "to_prepare": 0}
    a.patch(f"assignments/{asg}", {"status": "confirmed"})
    assert a.get("dashboard", view="planning", period=per)["data"]["ready"]["ready"] == 1
    d = a.get("dashboard", view="direction", period=per)["data"]
    assert (d["published"], d["done"]["value"], d["lost"]["value"], d["attendance"]["value"], d["cohorts"]) == (False, None, 0, None, [])
    for view in ("direction", "planning"):
        ru.get("dashboard", view=view, ok=403)
    a.get("dashboard", view="autre", ok=422)
    a.get("dashboard", view="unit", period=root, ok=404)


def test_annee_scolaire_decoupee(platform):
    """Année, trimestres et périodes de planification créés ensemble ; dates incohérentes refusées sans rien laisser."""
    t = platform.post("tenants", {"name": "Annees", "slug": "annees", "admin_email": "a@annees.test", "idempotency_key": "annees"}, ok=202)
    token = platform.post(f"tenants/{t['id']}/invite-admin", {"email": "a@annees.test"})["token"]
    Api("annees.localhost").post("auth/accept", {"token": token, "password": PW})
    a = Api("annees.localhost", "a@annees.test")
    terms = [{"label": "Trimestre 1", "starts_on": "2027-09-01", "ends_on": "2027-12-15"}, {"label": "Trimestre 2", "starts_on": "2028-01-03", "ends_on": "2028-03-31"}]
    body = {"starts_on": "2027-09-01", "ends_on": "2028-07-31", "terms": terms}
    a.post("year-setup", body | {"ends_on": "2028-02-01"}, ok=400)
    a.post("year-setup", body | {"terms": [terms[0], terms[1] | {"starts_on": "2027-12-01"}]}, ok=400)
    a.post("year-setup", body | {"terms": [terms[0], terms[1] | {"label": "trimestre 1"}]}, ok=400)
    assert a.get("academic-years")["count"] == a.get("periods")["count"] == 0
    y = a.post("year-setup", body, ok=201)
    assert y["code"] == "2027-2028" and [x["code"] for x in a.get("academic-terms")["results"]] == ["T1", "T2"]
    assert [(p["name"], p["starts_on"]) for p in a.get("periods")["results"]] == [("Trimestre 1 2027-2028", "2027-09-01"), ("Trimestre 2 2027-2028", "2028-01-03")]
    a.post("year-setup", body, ok=409)
    a.post("year-setup", {"year": y["id"], "terms": terms}, ok=409)
    # année saisie sans découpage : on la complète
    y2 = a.post("academic-years", {"code": "2029", "starts_on": "2029-01-01", "ends_on": "2029-12-01"})
    a.post("year-setup", {"year": y2["id"], "terms": [{"label": "Année", "starts_on": "2029-01-01", "ends_on": "2029-12-01"}]}, ok=201)
    assert a.get("academic-terms")["count"] == 3
    # une période antérieure ajoutée après coup reste à sa place dans le calendrier
    a.post("periods", {"name": "Zéro", "starts_on": "2027-07-01", "ends_on": "2027-08-15"})
    assert [p["name"] for p in a.get("periods")["results"]] == ["Zéro", "Trimestre 1 2027-2028", "Trimestre 2 2027-2028", "Année 2029"]


def test_reprise_apres_panne(platform, monkeypatch):
    from control import provisioning
    from control.models import ProvisioningJob, TenantDatabase
    real = provisioning.seed

    def seed(t):
        raise RuntimeError("panne")

    monkeypatch.setattr(provisioning, "seed", seed)
    t = platform.post("tenants", {"name": "Panne", "slug": "panne", "admin_email": "a@panne.test", "idempotency_key": "panne"}, ok=202)
    assert t["status"] == "provisioning" and t["job"]["state"] == "retryable" and t["job"]["step"] == "seed" and "panne" not in (t["job"]["failure"] or "")
    assert Api("panne.localhost").get("branding", ok=404)["code"] == "unknown_host"
    monkeypatch.setattr(provisioning, "seed", real)
    platform.post(f"tenants/{t['id']}/retry", ok=202)
    assert platform.get(f"tenants/{t['id']}")["status"] == "ready"
    assert ProvisioningJob.objects.filter(tenant_id=t["id"]).count() == 1 and TenantDatabase.objects.filter(tenant_id=t["id"]).count() == 1
    assert Api("panne.localhost").get("branding")["name"] == "Panne"


def test_schema_migre_identique_a_la_reference(world):
    from django.apps import apps
    cols = {(t, c) for t, c in sql(world, "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name <> 'django_migrations'")}
    mod = {(m._meta.db_table, f.column) for m in apps.get_app_config("tenant").get_models() for f in m._meta.concrete_fields if f.column}
    assert cols == mod
    # la base migrée pas à pas et la référence chargée d'un bloc ont le même catalogue
    from control import provisioning
    with provisioning.admin_connection("postgres") as cx:
        for n in ("test_t_ref1", "test_t_ref2"):
            cx.execute(f"CREATE DATABASE {n}")
    for n, f, live in (("test_t_ref1", "02_tenant", None), ("test_t_ref2", "01_control", "test_eduplan_control")):
        with provisioning.admin_connection(n) as cx:
            cx.execute(open(f"/reference/sql/{f}.sql", encoding="utf-8").read())
            ref = catalog(cx)
        from control.models import TenantDatabase
        with provisioning.admin_connection(live or TenantDatabase.objects.get(tenant_id=world["marie-albert"]["id"]).database_name) as cx:
            got = catalog(cx)
        for k in ref:
            assert got[k] == ref[k], (k, got[k] ^ ref[k])


def catalog(cx) -> dict:
    mine = "relnamespace = 'public'::regnamespace AND relname <> 'django_migrations'"
    q = {
        "colonnes": f"SELECT relname, attname, format_type(atttypid, atttypmod), attnotnull, pg_get_expr(adbin, adrelid) FROM pg_class c JOIN pg_attribute a ON attrelid = c.oid AND attnum > 0 AND NOT attisdropped LEFT JOIN pg_attrdef d ON adrelid = c.oid AND adnum = attnum WHERE relkind = 'r' AND {mine}",
        "contraintes": f"SELECT relname, pg_get_constraintdef(k.oid) FROM pg_constraint k JOIN pg_class c ON c.oid = conrelid WHERE {mine}",
        "index": f"SELECT relname, regexp_replace(pg_get_indexdef(indexrelid), 'INDEX \\S+ ON', 'INDEX ON') FROM pg_index JOIN pg_class c ON c.oid = indrelid WHERE {mine}",
        "triggers": f"SELECT relname, pg_get_triggerdef(t.oid) FROM pg_trigger t JOIN pg_class c ON c.oid = tgrelid WHERE NOT tgisinternal AND {mine}",
        "fonctions": "SELECT pg_get_functiondef(p.oid) FROM pg_proc p WHERE pronamespace = 'public'::regnamespace AND NOT EXISTS (SELECT 1 FROM pg_depend WHERE objid = p.oid AND deptype = 'e')",
        "droits": f"SELECT relname, relacl::text LIKE '%%eduplan_app=arwd/%%' FROM pg_class c WHERE relkind = 'r' AND {mine}",
    }
    return {k: set(cx.execute(v).fetchall()) for k, v in q.items()}


def test_modeles_generes_a_jour():
    sys.path.insert(0, "/reference/source")
    from build_sql import load
    sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "tools"))
    import gen_models
    for db, tables in load().items():
        path = os.path.join(os.path.dirname(__file__), "..", "control" if db == "control" else "tenant", "models.py")
        assert open(path, encoding="utf-8").read() == gen_models.generate(db, tables)


def test_hote_inconnu_et_routes_separees(world):
    assert Api("inconnu.localhost").get("branding", ok=404)["code"] == "unknown_host"
    world["admin"].get("/control/v1/tenants", ok=404)
    Api("control.localhost").get("/api/v1/teachers", ok=404)
    assert world["admin"].get("/api/v1/branding")["name"] == "Groupe Marie-Albert"


def test_jeton_d_un_client_sans_valeur_chez_un_autre(world):
    a = Api(world["other_host"])
    a.access = world["admin"].access
    a.get("teachers", ok=401)
    c = Api("control.localhost")
    c.access = world["admin"].access
    c.get("tenants", ok=401)
    s = Api(world["host"])
    s.access = world["platform"].access
    s.get("teachers", ok=401)
    # un jeton de rafraîchissement n'est pas un jeton d'accès, et un jeton falsifié est refusé
    r = Api(world["host"])
    r.access = world["admin"].refresh
    r.get("me", ok=401)
    r.access = world["admin"].access[:-3] + "abc"
    r.get("me", ok=401)
    import jwt
    r.access = jwt.encode({"sub": world["admin"].get("me")["id"], "aud": world["marie-albert"]["id"], "typ": "access", "exp": 9999999999}, "", algorithm="none")
    r.get("me", ok=401)


def test_donnees_etanches(world):
    assert world["admin"].get("teachers")["count"] == 9
    assert world["other"].get("teachers")["count"] == 0
    t = world["admin"].get("teachers")["results"][0]["id"]
    world["other"].get(f"teachers/{t}", ok=404)
    world["other"].patch(f"teachers/{t}", {"grade": "x"}, ok=404)


def test_compte_sql_du_client_limite(world):
    import psycopg
    from django.conf import settings

    from control import secrets, tenancy
    from control.models import TenantDatabase
    d = settings.DATABASES["default"]
    a, b = (TenantDatabase.objects.get(tenant_id=world[s]["id"]) for s in ("marie-albert", "voisin"))
    cred = {"host": d["HOST"], "port": d["PORT"], "user": tenancy.role_name(a.database_name), "password": secrets.read(a.secret_ref)}
    for db in (b.database_name, d["NAME"]):
        if db == d["NAME"]:
            continue
        with pytest.raises(psycopg.OperationalError, match="permission denied"):
            psycopg.connect(dbname=db, **cred)
    with psycopg.connect(dbname=a.database_name, autocommit=True, **cred) as cx:
        for q in ("INSERT INTO active_resource_reservations(resource_id, occupied_range) SELECT id, '[2030-01-01,2030-01-02)' FROM schedulable_resources LIMIT 1", "DELETE FROM django_migrations", "DELETE FROM tenant_audit_events", "CREATE TABLE x(i int)", "ALTER TABLE rooms DISABLE TRIGGER ALL"):
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                cx.execute(q)


def test_base_centrale_inaccessible_aux_clients(world):
    import psycopg
    from django.conf import settings

    from control import secrets, tenancy
    from control.models import TenantDatabase
    d, a = settings.DATABASES["default"], TenantDatabase.objects.get(tenant_id=world["marie-albert"]["id"])
    with pytest.raises(psycopg.OperationalError, match="permission denied"):
        psycopg.connect(host=d["HOST"], port=d["PORT"], dbname=d["NAME"], user=tenancy.role_name(a.database_name), password=secrets.read(a.secret_ref))


def test_suspension(world):
    p, i = world["platform"], world["voisin"]["id"]
    p.post(f"tenants/{i}/suspend", ok=200)
    assert world["other"].get("me", ok=403)["code"] == "suspended"
    p.post(f"tenants/{i}/suspend", ok=409)
    p.post(f"tenants/{i}/resume", ok=200)
    world["other"].get("me")


# ── connexion, invitations, droits ───────────────────────────────
def test_connexion(world):
    a = Api(world["host"])
    for e, p in (("admin@marie-albert.test", "faux"), ("inconnu@x.test", PW), ("admin@voisin.test", PW), ("super@eduplan.test", PW)):
        assert a.post("auth/login", {"email": e, "password": p}, ok=401)["message"] == "Identifiants incorrects."
    a.get("me", ok=401)
    n = a.post("auth/refresh", {"refresh": world["admin"].refresh}, ok=200)
    a.access = n["access"]
    assert a.get("me")["email"] == "admin@marie-albert.test"
    a.post("auth/refresh", {"refresh": world["admin"].access}, ok=401)


def test_configuration_authentification_et_claims_keycloak(world, monkeypatch):
    from django.conf import settings
    from rest_framework.exceptions import AuthenticationFailed
    from control import auth

    cfg = Api(world["host"]).get("auth/config")
    assert cfg["mode"] == "local" and cfg["organization"] == "marie-albert"
    monkeypatch.setattr(settings, "KEYCLOAK_REQUIRE_ORGANIZATION", True)
    monkeypatch.setattr(settings, "KEYCLOAK_REQUIRE_VERIFIED_EMAIL", True)
    claims = {"email": "admin@marie-albert.test", "email_verified": True, "organization": {"marie-albert": {}}}
    assert auth.keycloak_user(claims, str(world["marie-albert"]["id"])).email_normalized == "admin@marie-albert.test"
    for form in (["marie-albert"], [{"alias": "marie-albert"}], "marie-albert"):  # formes émises selon le mappeur
        assert auth.keycloak_user({**claims, "organization": form}, str(world["marie-albert"]["id"])).email_normalized == "admin@marie-albert.test"
    for other in ({"voisin": {}}, ["voisin"], [{"alias": "voisin"}], None):
        with pytest.raises(AuthenticationFailed, match="organisation"):
            auth.keycloak_user({**claims, "organization": other}, str(world["marie-albert"]["id"]))
    # jeton délivré pour Marie-Albert, présenté à un autre établissement où l'utilisateur est aussi membre
    with pytest.raises(AuthenticationFailed, match="organisation"):
        auth.keycloak_user({**claims, "email": "admin@voisin.test"}, str(world["voisin"]["id"]))
    assert auth.keycloak_user({**claims, "email": "admin@voisin.test", "organization": ["voisin"]}, str(world["voisin"]["id"])).email_normalized == "admin@voisin.test"
    with pytest.raises(AuthenticationFailed, match="non vérifiée"):
        auth.keycloak_user({**claims, "email_verified": False}, str(world["marie-albert"]["id"]))


def test_connexion_keycloak_directe_sans_redirection(world, monkeypatch):
    from django.conf import settings
    from control import keycloak_admin

    monkeypatch.setattr(settings, "AUTH_MODE", "keycloak")
    seen = {}

    def password_tokens(email, password, organization):
        seen.update(email=email, password=password, organization=organization)
        return {"access": "access-kc", "refresh": "refresh-kc", "access_token": "access-kc",
                "refresh_token": "refresh-kc", "token_type": "Bearer", "expires_in": 1800}

    monkeypatch.setattr(keycloak_admin, "password_tokens", password_tokens)
    monkeypatch.setattr(keycloak_admin, "refresh_tokens", lambda token: {"access": "access-2", "refresh": token})
    a = Api(world["host"])
    got = a.post("auth/login", {"email": "admin@marie-albert.test", "password": "Secret-2026!"}, ok=200)
    assert got["access_token"] == got["access"] == "access-kc"
    assert seen == {"email": "admin@marie-albert.test", "password": "Secret-2026!", "organization": "marie-albert"}
    assert a.post("auth/refresh", {"refresh_token": "refresh-kc"}, ok=200) == {"access": "access-2", "refresh": "refresh-kc"}


def test_limite_de_tentatives(world, monkeypatch):
    from control.views import LoginThrottle
    monkeypatch.setattr(LoginThrottle, "get_rate", lambda self: "3/min")
    a = Api(world["host"])
    for _ in range(3):
        a.post("auth/login", {"email": "force@brute.test", "password": "x"}, ok=401)
    a.post("auth/login", {"email": "force@brute.test", "password": "x"}, ok=429)


def test_invitation_a_usage_unique_et_mot_de_passe(world):
    ad = world["admin"]
    tok = ad.post("invitations", {"email": "Nouveau@Test.fr", "role": "planificateur"})["token"]
    a = Api(world["host"])
    a.post("auth/accept", {"token": tok, "password": "court"}, ok=422)
    Api(world["other_host"]).post("auth/accept", {"token": tok, "password": PW}, ok=422)
    a.post("auth/accept", {"token": tok, "password": PW})
    a.post("auth/accept", {"token": tok, "password": PW}, ok=422)
    # compte existant invité ailleurs : le mot de passe n'est pas remplaçable par l'invitation
    tok = world["other"].post("invitations", {"email": "nouveau@test.fr", "role": "planificateur"})["token"]
    Api(world["other_host"]).post("auth/accept", {"token": tok, "password": "Autre-mot-2026!"}, ok=403)
    Api(world["other_host"]).post("auth/accept", {"token": tok, "password": PW})
    assert Api(world["host"], "nouveau@test.fr").get("me")["tenant"] == "marie-albert"
    from control.models import TenantInvitation
    assert not TenantInvitation.objects.filter(token_hash=tok).exists()


def test_droits_par_sous_arbre(world):
    ad = world["admin"]
    root = next(n for n in ad.get("nodes")["results"] if n["is_root"])
    fac = ad.post("nodes", {"parent": root["id"], "node_type": root["node_type"], "code": "FSC", "name": "Faculté"})
    dep = ad.post("nodes", {"parent": fac["id"], "node_type": root["node_type"], "code": "INF", "name": "Informatique"})
    autre = ad.post("nodes", {"parent": root["id"], "node_type": root["node_type"], "code": "DRT", "name": "Droit"})
    r = join(world, world["host"], "resp@test.fr", "responsable_unite", fac["id"])
    assert {n["code"] for n in r.get("nodes")["results"]} == {"FSC", "INF"}
    r.get(f"nodes/{autre['id']}", ok=404)
    p = r.post("programs", {"owner_node": dep["id"], "code": "P-INF", "name": "Info"})
    assert r.post("programs", {"owner_node": autre["id"], "code": "P-DRT", "name": "Droit"}, ok=403)["code"] == "forbidden"
    assert ad.get("programs", code="P-DRT")["count"] == 0  # la création refusée est annulée
    r.patch(f"programs/{p['id']}", {"owner_node": autre["id"]}, ok=403)
    assert ad.get(f"programs/{p['id']}")["owner_node"] == dep["id"]
    # référentiel commun : lecture permise, écriture réservée au droit global
    assert r.get("courses")["count"] > 0
    r.post("courses", {"code": "X", "name": "X"}, ok=403)
    r.get("audit-events", ok=403)
    world["fac"], world["dep"], world["autre"], world["root"] = fac, dep, autre, root


def test_pas_d_escalade_de_droits(world):
    ad = world["admin"]
    role = ad.post("roles", {"code": "delegue", "label": "Délégué", "permissions": ["users.manage", "organization.read"]})
    assert sorted(role["permissions"]) == ["organization.read", "users.manage"]
    d = join(world, world["host"], "delegue@test.fr", "delegue", world["fac"]["id"])
    assert d.post("invitations", {"email": "z@z.fr", "role": "admin"}, ok=403)["code"] in ("forbidden", "escalation")
    assert d.post("invitations", {"email": "z@z.fr", "role": "planificateur", "node": world["fac"]["id"]}, ok=403)["code"] == "escalation"
    d.post("invitations", {"email": "z@z.fr", "role": "delegue", "node": world["autre"]["id"]}, ok=403)
    d.post("invitations", {"email": "z@z.fr", "role": "delegue", "node": world["dep"]["id"]})
    d.patch(f"roles/{role['id']}", {"permissions": ["planning.publish"]}, ok=403)
    sysrole = ad.get("roles", code="enseignant")["results"][0]
    ad.patch(f"roles/{sysrole['id']}", {"permissions": ["users.manage"]}, ok=422)


def test_revocation_immediate(world):
    u = join(world, world["host"], "parti@test.fr", "planificateur")
    me = u.get("me")["id"]
    world["admin"].post(f"members/{me}/revoke", ok=204)
    u.get("me", ok=401)
    Api(world["host"]).post("auth/refresh", {"refresh": u.refresh}, ok=401)
    assert world["admin"].post(f"members/{world['admin'].get('me')['id']}/revoke", ok=422)["code"] == "self"


# ── référentiels ─────────────────────────────────────────────────
def test_arbre(world):
    ad, fac, dep, root = world["admin"], world["fac"], world["dep"], world["root"]
    assert "Cycle" in ad.post(f"nodes/{fac['id']}/move", {"parent": dep["id"], "row_version": 1}, ok=422)["message"]
    assert ad.post(f"nodes/{dep['id']}/move", {"parent": root["id"], "row_version": 99}, ok=409)["code"] == "stale"
    assert ad.post(f"nodes/{root['id']}/move", {"parent": fac["id"], "row_version": 1}, ok=422)["code"] == "root"
    ad.post(f"nodes/{root['id']}/archive", {"row_version": 1}, ok=422)
    ad.post(f"nodes/{fac['id']}/archive", {"row_version": 1}, ok=422)
    ad.post("nodes", {"parent": root["id"], "node_type": root["node_type"], "code": "fsc", "name": "doublon"}, ok=409)
    ad.post("nodes", {"node_type": root["node_type"], "code": "R2", "name": "racine 2"}, ok=422)
    assert ad.patch(f"nodes/{dep['id']}", {"name": "Dépt info", "row_version": 1})["row_version"] == 2
    ad.patch(f"nodes/{dep['id']}", {"name": "x", "row_version": 1}, ok=409)
    ad.delete(f"nodes/{dep['id']}", ok=405)
    assert ad.get("audit-events", action="create")["count"] > 0


def test_arbre_libre_types_mixtes_et_fratries(world):
    """Écoles, facultés et campus peuvent coexister ; plusieurs frères du même type sont permis."""
    ad = world["admin"]
    ad.post("settings/defaults", {}, ok=200)
    types = {x["code"]: x for x in ad.get("node-types")["results"]}
    root = next(n for n in ad.get("nodes")["results"] if n["is_root"])

    ens = ad.post("nodes", {"parent": root["id"], "node_type": types["ecole"]["id"], "code": "ENSPD", "name": "ENSPD"})
    ad.post("nodes", {"parent": root["id"], "node_type": types["ecole"]["id"], "code": "ESSEC", "name": "ESSEC"})
    fs = ad.post("nodes", {"parent": root["id"], "node_type": types["faculte"]["id"], "code": "FS", "name": "Faculté des Sciences"})
    ad.post("nodes", {"parent": root["id"], "node_type": types["campus"]["id"], "code": "CDLA", "name": "Campus de Douala"})
    ad.post("nodes", {"parent": ens["id"], "node_type": types["departement"]["id"], "code": "DGI", "name": "Génie informatique"})
    ad.post("nodes", {"parent": fs["id"], "node_type": types["departement"]["id"], "code": "DIN", "name": "Informatique"})

    # Une règle positive n'agit pas comme une liste blanche ; seule une interdiction explicite bloque.
    ad.post("type-rules", {"parent_type": types["ecole"]["id"], "child_type": types["departement"]["id"], "allowed": True})
    ad.post("nodes", {"parent": ens["id"], "node_type": types["filiere"]["id"], "code": "GL", "name": "Génie logiciel"})
    ad.post("type-rules", {"parent_type": types["faculte"]["id"], "child_type": types["campus"]["id"], "allowed": False})
    assert ad.post("nodes", {"parent": fs["id"], "node_type": types["campus"]["id"], "code": "X", "name": "Interdit"}, ok=422)["code"] == "type_rule"


def test_salles_et_enseignants(world):
    ad = world["admin"]
    fl, rt = ad.get("floors")["results"][0]["id"], ad.get("room-types", code="TP")["results"][0]["id"]
    eq = ad.get("equipment-types", code="pc")["results"][0]["id"]
    r = ad.post("rooms", {"floor": fl, "room_type": rt, "code": "NEW", "capacity": 10, "equipment": [{"equipment": eq, "quantity": 5}]})
    assert r["equipment"] == [{"equipment": eq, "quantity": 5}]
    assert ad.patch(f"rooms/{r['id']}", {"equipment": []})["equipment"] == []
    ad.post("rooms", {"floor": fl, "room_type": rt, "code": "new", "capacity": 10}, ok=409)
    ad.post("rooms", {"floor": fl, "room_type": rt, "code": "Z", "capacity": 0}, ok=400)
    ad.post("rooms", {"floor": fl, "room_type": rt, "code": "Z", "capacity": 10, "equipment": [{"equipment": "pas-un-uuid"}]}, ok=422)
    assert ad.get("rooms", code="Z")["count"] == 0
    assert sql(world, "SELECT count(*) FROM schedulable_resources WHERE room_id = %s", (r["id"],)) == [(1,)]
    ad.delete(f"rooms/{r['id']}")
    ad.get("rooms", inconnu="1", ok=422)
    ad.get("rooms", limit="abc", ok=422)
    ad.get("rooms/pas-un-uuid", ok=404)


def test_pas_d_homonymes_dans_les_referentiels(world):
    ad = world["admin"]
    pc = ad.get("equipment-types", code="pc")["results"][0]
    assert ad.post("equipment-types", {"code": "PC", "label": "Autre"}, ok=409)["code"] == "duplicate"
    assert ad.post("equipment-types", {"code": "PC2", "label": pc["label"].upper()}, ok=409)["code"] == "duplicate"
    new = ad.post("equipment-types", {"code": "TAB", "label": "Tableau"})
    ad.patch(f"equipment-types/{new['id']}", {"code": "TAB", "label": "Tableau blanc"})
    ad.patch(f"equipment-types/{new['id']}", {"label": pc["label"]}, ok=409)
    ad.delete(f"equipment-types/{new['id']}")


def test_maquette_publiee_figee(world):
    ad = world["admin"]
    q = ad.get("requirements")["results"][0]
    assert "publiée" in ad.patch(f"requirements/{q['id']}", {"required_minutes": 60}, ok=422)["message"]
    assert "publiée" in ad.patch(f"requirements/{q['id']}", {"room_types": []}, ok=422)["message"]
    assert ad.get(f"requirements/{q['id']}") == q
    p = ad.post("programs", {"owner_node": world["root"]["id"], "code": "VIDE", "name": "Vide"})
    v = ad.post("program-versions", {"program": p["id"], "version_no": 1})
    assert v["status"] == "draft"
    assert ad.post(f"program-versions/{v['id']}/publish", ok=422)["code"] == "incomplete"


def test_affecter_sans_modifier_les_cursus(world):
    ad = world["admin"]
    pl = join(world, world["host"], "affecte@test.fr", "planificateur")
    a = ad.get("assignments")["results"][0]
    pl.patch(f"assignments/{a['id']}", {"status": a["status"]})
    pl.post("courses", {"code": "INTERDIT", "name": "Interdit"}, ok=403)
    direction = join(world, world["host"], "affecte2@test.fr", "direction")
    direction.patch(f"assignments/{a['id']}", {"status": a["status"]}, ok=403)


def test_import_excel(world):
    import openpyxl
    ad = world["admin"]

    def xlsx(rows, head=("matricule", "nom", "prenom", "email")):
        wb, b = openpyxl.Workbook(), io.BytesIO()
        for r in (head, *rows):
            wb.active.append(list(r))
        wb.save(b)
        b.seek(0)
        b.name = "f.xlsx"
        return b

    def send(f, mode="atomic", ok=201):
        return ad.post("imports", {"type": "teachers", "mode": mode, "file": f}, ok=ok, fmt="multipart")

    n = ad.get("teachers")["count"]
    j = send(xlsx([("E1", "Abena", "Paul", "a@b.fr"), ("E1", "Bis", "X", ""), ("", "Sans", "Code", "")]))
    assert (j["valid"], j["rejected"]) == (1, 2) and ad.get("teachers")["count"] == n
    assert ad.post(f"imports/{j['id']}/apply", ok=422)["code"] == "rejected"
    f = [("E1", "Abena", "Paul", "a@b.fr"), ("E2", "Biya", "Anne", "mauvais")]
    j = send(xlsx(f), "partial")
    r = ad.post(f"imports/{j['id']}/apply", ok=200)
    assert (r["valid"], r["rejected"]) == (1, 1) and ad.get("teachers")["count"] == n + 1
    ad.post(f"imports/{j['id']}/apply", ok=409)
    assert send(xlsx([("E9", "x")], ("matricule", "nom")), ok=422)["code"] == "columns"
    bad = io.BytesIO(b"pas un fichier excel")
    bad.name = "x.xlsx"
    assert send(bad, ok=422)["code"] == "file"
    world["other"].get(f"imports/{j['id']}", ok=404)


# ── planification de bout en bout ────────────────────────────────
@pytest.fixture(scope="module")
def plan(world):
    """Campagne calculée : trois propositions en brouillon."""
    ad = world["admin"]
    camp = ad.get("campaigns")["results"][0]["id"]
    # la période fictive a commencé : sans date d'effet future, le calcul est refusé
    assert ad.post(f"campaigns/{camp}/freeze", ok=200)["groups"] == 6
    assert len(ad.get(f"campaigns/{camp}/freeze")["groups"]) == 6
    assert ad.post(f"campaigns/{camp}/runs", {"idempotency_key": "r0"}, ok=422)["code"] == "effective_date"
    from tenant import planning
    real, planning.today = planning.today, lambda: date(2026, 10, 30)
    world["real_today"] = real
    assert ad.post(f"campaigns/{camp}/freeze", ok=200)["groups"] == 6
    d = ad.get(f"campaigns/{camp}/diagnostic")
    assert d["blocking"] == 0 and d["demands"] == 69 and d["weeks"] == 14
    r = ad.post(f"campaigns/{camp}/runs", {"idempotency_key": "r1", "time_limit": 60}, ok=202)
    r = ad.get(f"runs/{r['id']}")
    assert r["status"] in ("feasible", "optimal") and len(r["versions"]) == 3, r
    assert ad.post(f"campaigns/{camp}/runs", {"idempotency_key": "r1"}, ok=200)["id"] == r["id"]
    return {"camp": camp, "v": [v["id"] for v in r["versions"]], "resp": join(world, world["host"], "r1@test.fr", "responsable"), "dir": join(world, world["host"], "d1@test.fr", "direction"), "pl": join(world, world["host"], "pl@test.fr", "planificateur")}


def approve(plan, version=None, change=None, ok=True):
    for who in ("resp", "dir") if version else ("resp",):
        q = [s for s in plan[who].get("approval-steps") if (s["version"] == version if version else s["change_request"] == change)]
        plan[who].post(f"approval-steps/{q[0]['id']}/decide", {"decision": "approved"}, ok=200)


def test_absence_declaree_evitee_par_le_calcul(world, plan):
    """Une absence ponctuelle connue avant le calcul : la séance du jour change de créneau dans sa semaine.
    Le second calcul part du brouillon du premier (base_version) : sans l'absence, il la remettrait au même endroit."""
    ad = world["admin"]
    t = next(x for x in ad.get("teachers")["results"] if x["last_name"] == "Kamga")

    def run(key, **extra):
        r = ad.post(f"campaigns/{plan['camp']}/runs", {"idempotency_key": key, "time_limit": 30, "profiles": ["equilibre"], **extra}, ok=202)
        return ad.get(f"runs/{r['id']}")["versions"][0]

    first = run("absence-a")
    occ = [o for o in ad.get(f"versions/{first['id']}/occurrences", teacher=t["id"]) if o["status"] == "planned"][-3]
    b = ad.post("resource-blocks", {"teacher": t["id"], "from": occ["starts_at"], "to": occ["ends_at"], "reason": "Formation"})
    try:
        second = run("absence-b", base_version=first["id"])
        assert second["coverage"]["absences"]["moved"] >= 1 and second["coverage"]["soft"]["moved"] == 0, (occ, first["coverage"], second["coverage"])
        week = ad.get(f"versions/{second['id']}/occurrences", teacher=t["id"], **{"from": occ["starts_at"][:10], "to": occ["ends_at"][:10]})
        assert not any(o["starts_at"] < occ["ends_at"] and occ["starts_at"] < o["ends_at"] for o in week if o["status"] == "planned")
        ad.post(f"campaigns/{plan['camp']}/runs", {"idempotency_key": "absence-c", "base_version": world["marie-albert"]["id"]}, ok=422)
    finally:
        ad.post(f"resource-blocks/{b['id']}/cancel", ok=200)


def test_ajustement_et_conflits(world, plan):
    pl, v = plan["pl"], plan["v"][1]
    occ = pl.get(f"versions/{v}/occurrences", **{"from": "2026-11-02", "to": "2026-11-08"})
    assert len(occ) > 30
    a, b = occ[0], next(o for o in occ if o["starts_at"] != occ[0]["starts_at"] and {g["id"] for g in o["groups"]} & {g["id"] for g in occ[0]["groups"]})
    r = pl.patch(f"occurrences/{b['id']}", {"starts_at": a["starts_at"]})
    assert "resource_overlap" in {c["constraint_code"] for c in r["conflicts"]}
    assert pl.post(f"versions/{v}/submit", ok=422)["code"] == "conflicts"
    c = r["conflicts"][0]
    assert plan["resp"].post(f"conflicts/{c['id']}/waive", {"reason": "x"}, ok=422)["code"] == "not_waivable"
    r = pl.patch(f"occurrences/{b['id']}", {"starts_at": b["starts_at"], "ends_at": b["ends_at"]})
    assert r["conflicts"] == []
    pl.patch(f"occurrences/{b['id']}", {"starts_at": "2026-11-02T08:00:00"}, ok=422)
    pl.patch(f"occurrences/{b['id']}", {"version": "x"}, ok=422)
    # annuler une séance rend le besoin incomplet ; la dérogation motivée est réservée à l'approbateur
    r = pl.patch(f"occurrences/{b['id']}", {"status": "cancelled"})
    assert {c["constraint_code"] for c in r["conflicts"]} == {"demand_unplaced"}
    c = r["conflicts"][0]["id"]
    pl.post(f"conflicts/{c}/waive", {"reason": "x"}, ok=403)
    plan["resp"].post(f"conflicts/{c}/waive", {"reason": ""}, ok=422)
    plan["resp"].post(f"conflicts/{c}/waive", {"reason": "Séance remplacée par un devoir"}, ok=200)
    assert [x for x in pl.post(f"versions/{v}/conflicts", ok=200) if x["resolved_at"] is None] == []
    pl.patch(f"occurrences/{b['id']}", {"is_locked": True})
    assert pl.patch(f"occurrences/{b['id']}", {"status": "planned"}, ok=409)["code"] == "locked"


def test_circuit_d_approbation_et_publication(world, plan):
    pl, v = plan["pl"], plan["v"][0]
    pl.post(f"versions/{v}/publish", ok=403)
    plan["dir"].post(f"versions/{v}/publish", ok=422)  # pas encore approuvée
    pl.post(f"versions/{v}/submit", ok=200)
    s2 = next(s for s in world["admin"].get(f"versions/{v}")["steps"] if s["step_order"] == 2)["id"]
    assert plan["dir"].post(f"approval-steps/{s2}/decide", {"decision": "approved"}, ok=409)["code"] == "order"
    s1 = plan["resp"].get("approval-steps")[0]["id"]
    plan["dir"].post(f"approval-steps/{s1}/decide", {"decision": "approved"}, ok=403)
    pl.post(f"approval-steps/{s1}/decide", {"decision": "approved"}, ok=403)
    assert plan["resp"].post(f"approval-steps/{s1}/decide", {"decision": "rejected"}, ok=422)["code"] == "reason"
    assert plan["resp"].post(f"approval-steps/{s1}/decide", {"decision": "rejected", "comment": "Trop de trous"}, ok=200)["target_state"] == "rejected"
    pl.post(f"versions/{v}/reopen", ok=200)
    pl.post(f"versions/{v}/submit", ok=200)
    occ = pl.get(f"versions/{v}/occurrences", **{"from": "2026-11-02", "to": "2026-11-03"})[0]
    assert pl.patch(f"occurrences/{occ['id']}", {"status": "cancelled"}, ok=409)["code"] == "state"
    approve(plan, version=v)
    # la période du jeu fictif a commencé : on décale l'horloge de la base en publiant au nom de la date de début
    from control import provisioning
    from control.models import TenantDatabase
    with provisioning.admin_connection(TenantDatabase.objects.get(tenant_id=world["marie-albert"]["id"]).database_name) as cx:
        k, r, a = cx.execute("SELECT kept_count, released_count, added_count FROM publish_version(%s, %s, '2026-11-01')", (v, "00000000-0000-0000-0000-000000000001")).fetchone()
    assert (k, r) == (0, 0) and a > 2500
    assert world["admin"].get(f"versions/{v}")["state"] == "published"
    assert "publiée" in sql_error(world, "UPDATE course_occurrences SET starts_at = starts_at + interval '1 hour' WHERE version_id = %s", (v,))


def sql_error(world, q, p):
    import psycopg
    with pytest.raises(psycopg.Error) as e:
        sql(world, q, p)
    return str(e.value)


def test_publication_par_l_api_et_proposition_perimee(world, plan):
    pl = plan["pl"]
    pl.post(f"versions/{plan['v'][2]}/submit", ok=200)
    approve(plan, version=plan["v"][2])
    assert plan["dir"].post(f"versions/{plan['v'][2]}/publish", ok=409)["code"] == "stale"
    new = pl.post(f"versions/{plan['v'][0]}/fork")["id"]
    pl.post(f"versions/{new}/submit", ok=200)
    approve(plan, version=new)
    r = plan["dir"].post(f"versions/{new}/publish", ok=200)
    assert r["added"] == r["released"] == 0 and r["kept"] > 2500
    assert world["admin"].get(f"versions/{plan['v'][0]}")["state"] == "superseded"
    plan["pub"] = new


def test_controles_sql_apres_publication(world, plan):
    checks = (
        "SELECT count(*) FROM teaching_demands d WHERE d.status = 'ready' AND (SELECT COALESCE(sum(extract(epoch FROM o.ends_at - o.starts_at) / 60), 0) FROM session_identities s JOIN course_occurrences o ON o.session_id = s.id WHERE s.demand_id = d.id AND o.version_id = %(v)s) < d.required_minutes",
        "SELECT count(*) FROM active_resource_reservations a JOIN active_resource_reservations b ON a.resource_id = b.resource_id AND a.id < b.id AND a.occupied_range && b.occupied_range WHERE a.status = 'active' AND b.status = 'active'",
        "SELECT count(*) FROM course_occurrences o JOIN calendar_exceptions x ON tstzrange(x.starts_at, x.ends_at) && tstzrange(o.starts_at, o.ends_at) WHERE o.version_id = %(v)s",
        "SELECT count(*) FROM version_resources(%(v)s) w LEFT JOIN active_resource_reservations a ON a.session_id = w.session_id AND a.resource_id = w.resource_id AND a.occupied_range = w.occupied_range AND a.status = 'active' WHERE a.id IS NULL",
    )
    for q in checks:
        assert sql(world, q, {"v": plan["pub"]}) == [(0,)], q


def test_planning_visible_selon_le_profil(world, plan):
    ad = world["admin"]
    win = {"from": "2026-11-30", "to": "2026-12-05"}
    everything = ad.get("timetable", **win)
    assert len(everything) > 50 and {o["version_id"] for o in everything} == {plan["pub"]}
    # enseignant
    t = next(x for x in ad.get("teachers")["results"] if x["last_name"] == "Ndongo")
    te = join(world, world["host"], "ndongo@test.fr", "enseignant")
    assert te.get("timetable", **win) == []
    ad.patch(f"teachers/{t['id']}", {"global_user_id": te.get("me")["id"]})
    mine = te.get("timetable", **win)
    assert mine and all(t["id"] in [x["id"] for x in o["teachers"]] for o in mine)
    other = next(x for x in ad.get("teachers")["results"] if x["last_name"] == "Mvondo")["id"]
    assert te.get("timetable", teacher=other, **win) == []
    te.get("teachers", ok=403)
    te.get(f"versions/{plan['pub']}/occurrences", ok=403)
    # apprenant
    g = ad.get("atomic-groups", code="GL2-1")["results"][0]["id"]
    st = join(world, world["host"], "etu@test.fr", "apprenant")
    assert st.get("timetable", **win) == []
    ad.post("student-access", {"global_user_id": st.get("me")["id"], "atomic_group": g, "valid_from": "2026-10-01"})
    got = st.get("timetable", **win)
    assert got and all(g in [x["id"] for x in o["groups"]] for o in got)
    g2 = ad.get("atomic-groups", code="RT2-1")["results"][0]["id"]
    assert all(g in [x["id"] for x in o["groups"]] for o in st.get("timetable", group=g2, **win))
    st.get("demands", ok=403)
    csv = ad.get("timetable.csv", **win).decode("utf-8-sig")
    assert csv.startswith("Date;Début;Fin") and len(csv.splitlines()) == len(everything) + 1
    ad.get("timetable", **{"from": "pas-une-date"}, ok=422)
    world["te"], world["st"], world["t"] = te, st, t


def test_disponibilites_par_l_enseignant(world, plan):
    te = world["te"]
    body = {"valid_from": "2026-10-01", "available": [{"weekday": 1, "start": "07:00", "end": "13:30"}, {"weekday": 2, "start": "07:00", "end": "18:15"}], "preferences": [{"weekday": 2, "start": "07:00", "end": "11:15", "weight": 5}]}
    r = te.call("put", "me/availability", body, 200)
    assert len(r["available"]) == 2 and r["preferences"][0]["weight"] == 5 and r["slots"] and r["note"] == ""
    assert te.call("put", "me/availability", {**body, "note": " Pas avant 9 h le lundi "}, 200)["note"] == "Pas avant 9 h le lundi"
    assert te.call("put", "me/availability", body, 200)["note"] == "Pas avant 9 h le lundi"  # une application qui l'ignore ne l'efface pas
    assert world["admin"].get(f"teachers/{world['t']['id']}")["availability_note"] == "Pas avant 9 h le lundi"
    te.call("put", "me/availability", {**body, "note": "x" * 501}, 400)
    te.call("put", "me/availability", {**body, "available": [*body["available"], {"weekday": 1, "start": "13:00", "end": "14:00"}]}, 400)
    te.call("put", "me/availability", {**body, "available": [{"weekday": 1, "start": "10:00", "end": "09:00"}]}, 400)
    assert len(te.get("me/availability")["available"]) == 2
    world["st"].get("me/availability", ok=403)


def test_espace_enseignant_et_appel(world, plan, monkeypatch):
    from tenant import operations
    ad, te = world["admin"], world["te"]
    assert te.get("me/profile")["last_name"] == "Ndongo"
    occ = te.get("timetable", **{"from": "2026-11-30", "to": "2026-12-05"})[0]
    group = occ["groups"][0]["id"]
    student = ad.post("students", {"registration_number": "26-GL-001", "first_name": "Kevin", "last_name": "Abessolo", "email": "kevin@test.fr", "status": "active"})
    ad.post("student-enrollments", {"student": student["id"], "atomic_group": group, "valid_from": "2026-10-01"})
    present = [{"student": student["id"], "status": "present"}]
    start = datetime.fromisoformat(occ["starts_at"].replace("Z", "+00:00"))

    def at(moment):  # une séance publiée ne se modifie pas : on déplace l'horloge, pas la séance
        monkeypatch.setattr(operations, "timezone", SimpleNamespace(now=lambda: moment))

    at(start - timedelta(hours=1))
    te.call("put", f"occurrences/{occ['id']}/attendance", present, 409)
    at(start + timedelta(minutes=30))
    roster = te.get(f"occurrences/{occ['id']}/attendance")
    assert roster["students"][0]["registration_number"] == "26-GL-001" and not roster["closed"]
    saved = te.call("put", f"occurrences/{occ['id']}/attendance", present, 200)
    assert saved["closed"] and saved["students"][0]["status"] == "present"
    world["st"].get(f"occurrences/{occ['id']}/attendance", ok=403)


def test_liste_d_etudiants_et_suivi_des_presences(world, plan, monkeypatch):
    from tenant import attendance, operations
    ad, te = world["admin"], world["te"]
    occ = te.get("timetable", **{"from": "2026-12-07", "to": "2026-12-12"})[0]
    group = occ["groups"][0]["id"]
    row = {"registration_number": "26-IMP-1", "last_name": "Biloa", "first_name": "Esther", "email": ""}
    # tout ou rien : la deuxième ligne est fausse, la première n'est pas créée non plus
    bad = ad.post("students/import", {"group": group, "valid_from": "2026-10-01", "rows": [row, {**row, "last_name": "", "email": "x"}]}, ok=422)
    assert bad["code"] == "rows" and bad["details"]["rows"][0]["row"] == 2 and len(bad["details"]["rows"][0]["errors"]) == 3
    assert ad.get("students", registration_number="26-IMP-1")["count"] == 0
    ad.post("students/import", {"group": group, "valid_from": "2026-10-01", "rows": ["x"]}, ok=422)
    made = ad.post("students/import", {"group": group, "valid_from": "2026-10-01", "rows": [row, {**row, "registration_number": "26-IMP-2", "last_name": "Djomo"}]})
    assert made == {"created": 2, "enrolled": 2}
    again = ad.post("students/import", {"group": group, "valid_from": "2026-10-01", "rows": [row]}, ok=422)
    assert "déjà inscrit" in again["details"]["rows"][0]["errors"][0]
    te.post("students/import", {"group": group, "valid_from": "2026-10-01", "rows": [row]}, ok=403)

    start = datetime.fromisoformat(occ["starts_at"].replace("Z", "+00:00"))

    def at(moment):
        for m in (attendance, operations):
            monkeypatch.setattr(m, "timezone", SimpleNamespace(now=lambda: moment))

    def seen():
        o = ad.get("attendance", **{"from": "2026-12-07", "to": "2026-12-12"})
        return next(x for x in o["sessions"] if x["id"] == occ["id"]), o["absences"]

    at(start - timedelta(days=1))
    assert seen()[0]["attendance"] == "upcoming"
    at(start)
    s, _ = seen()
    roster = te.get(f"occurrences/{occ['id']}/attendance")["students"]
    assert [x["last_name"] for x in roster] == sorted((x["last_name"] for x in roster), key=str.casefold)
    assert s["attendance"] == "open" and s["expected"] == len(roster) >= 2 and s["present"] == 0
    absent = next(x["id"] for x in roster if x["registration_number"] == "26-IMP-1")
    te.call("put", f"occurrences/{occ['id']}/attendance", [{"student": x["id"], "status": "absent" if x["id"] == absent else "present"} for x in roster], 200)
    s, absences = seen()
    assert s["attendance"] == "done" and s["absent"] == 1 and s["present"] == len(roster) - 1
    assert [(a["registration_number"], a["absent"]) for a in absences] == [("26-IMP-1", 1)] and absences[0]["missed_minutes"] > 0
    # l'écran renvoie ce qu'il a reçu, notes vides comprises : un appel enregistré se modifie encore
    again = te.get(f"occurrences/{occ['id']}/attendance")["students"]
    assert all(x["note"] == "" for x in again)
    te.call("put", f"occurrences/{occ['id']}/attendance", [{"student": x["id"], "status": x["status"], "note": n} for x, n in zip(again, [None] + [""] * len(again))], 200)
    # délai passé : l'enseignant ne peut plus rien changer, la scolarité corrige avec un motif conservé au journal
    at(start + timedelta(days=30))
    url = f"occurrences/{occ['id']}/attendance"
    fixed = [{"student": x["id"], "status": "present"} for x in roster]
    te.call("put", url, fixed, 409)
    te.call("put", url, {"students": fixed, "reason": "Erreur de saisie"}, 409)
    assert ad.call("put", url, fixed, 422)["code"] == "reason"
    ad.call("put", url, {"students": fixed, "reason": "  "}, 422)
    ad.call("put", url, {"reason": "Erreur de saisie"}, 400)  # liste absente
    plan["pl"].call("put", url, {"students": fixed, "reason": "Erreur de saisie"}, 200)
    assert seen()[0]["absent"] == 0 and seen()[1] == []
    assert any(e["details"].get("correction") == "Erreur de saisie" for e in ad.get("audit-events", subject_id=occ["id"])["results"])
    at(start - timedelta(days=1))
    ad.call("put", url, {"students": fixed, "reason": "Trop tôt"}, 409)
    at(start + timedelta(days=30))
    assert any(x["attendance"] in ("missing", "empty") for x in ad.get("attendance", **{"from": "2026-12-07", "to": "2026-12-12"})["sessions"])
    # délai propre à l'établissement : rouvert sept jours, l'enseignant corrige lui-même
    at(start + timedelta(days=3))
    assert "2 heures" in te.call("put", url, fixed, 409)["message"] and seen()[0]["attendance"] == "done"
    assert te.get("me")["attendance"] == {"opens": 15, "closes": 120}
    te.call("patch", "settings", {"attendance_closes_minutes": 10080}, 403)
    ad.call("patch", "settings", {"attendance_closes_minutes": -1}, 400)
    assert ad.call("patch", "settings", {"attendance_closes_minutes": 10080}, 200)["attendance_closes_minutes"] == 10080
    te.call("put", url, fixed, 200)
    assert te.get("me")["attendance"]["closes"] == 10080
    ad.call("patch", "settings", {"attendance_closes_minutes": 120}, 200)
    at(start + timedelta(days=30))
    ad.get("attendance", ok=422)
    te.get("attendance", ok=403, **{"from": "2026-12-07", "to": "2026-12-12"})


def test_invitation_relie_la_fiche_enseignant(world):
    ad, host = world["admin"], world["host"]
    t = ad.post("teachers", {"first_name": "Aline", "last_name": "Lien", "email": "Aline.Lien@test.fr", "status": "active"})
    c = join(world, host, "aline.lien@test.fr", "enseignant")
    assert c.get("me")["teacher"] == t["id"] and c.get("me/profile")["last_name"] == "Lien"
    assert next(m for m in ad.get("members") if m["email"] == "aline.lien@test.fr")["teacher"] == t["id"]
    # deux fiches de même courriel : personne n'est relié au hasard
    for n in ("Un", "Deux"):
        ad.post("teachers", {"first_name": n, "last_name": "Double", "email": "double@test.fr", "status": "active"})
    assert join(world, host, "double@test.fr", "enseignant").get("me")["teacher"] is None
    # une invitation annulée ne sert plus
    token = ad.post("invitations", {"email": "annule@test.fr", "role": "enseignant"})["token"]
    inv = next(i for i in ad.get("invitations") if i["email"] == "annule@test.fr")
    ad.delete(f"invitations/{inv['id']}")
    ad.delete(f"invitations/{inv['id']}", ok=404)
    Api(host).post("auth/accept", {"token": token, "password": PW}, ok=422)


def test_connexion_par_matricule(world, plan):
    ad = world["admin"]
    uid = world["te"].get("me")["id"]
    t = next(x for x in ad.get("teachers")["results"] if x["last_name"] == "Ndongo")
    ad.call("patch", f"teachers/{t['id']}", {"global_user_id": uid, "employee_code": "ENS-042"}, 200)
    a = Api(world["host"])
    r = a.post("auth/login", {"email": "ens-042", "password": PW}, ok=200)
    assert r["access"]
    for identifiant, mdp in (("ENS-042", "faux"), ("ENS-999", PW)):
        assert a.post("auth/login", {"email": identifiant, "password": mdp}, ok=401)["message"] == "Identifiants incorrects."
    Api(world["other_host"]).post("auth/login", {"email": "ENS-042", "password": PW}, ok=401)


def test_absence(world, plan):
    ad, te, t = world["admin"], world["te"], world["t"]
    occ = next(o for o in te.get("timetable", **{"from": "2027-01-11", "to": "2027-01-31"}))
    body = {"teacher": t["id"], "from": occ["starts_at"], "to": occ["ends_at"], "reason": "Maladie"}
    other = next(x for x in ad.get("teachers")["results"] if x["last_name"] == "Mvondo")["id"]
    te.post("resource-blocks", {**body, "teacher": other}, ok=403)
    te.post("resource-blocks", {**body, "to": occ["starts_at"]}, ok=422)
    # journées entières : annoncées sans heure, dernier jour compris
    days = te.post("resource-blocks", {**body, "from": "2027-07-14T00:00:00+01:00", "to": "2027-07-16T00:00:00+01:00"})
    assert ad.get("me/notifications")[0]["body"] == "Du mer. 14 juil. au jeu. 15 juil. Aucune séance publiée touchée."
    te.post(f"resource-blocks/{days['id']}/cancel", ok=200)
    b = te.post("resource-blocks", body)
    assert b["state"] == "declared" and [x["session_id"] for x in b["impacted"]] == [occ["session_id"]]
    # la scolarité est prévenue, sans le motif ; pas l'auteur
    n = plan["pl"].get("me/notifications")[0]
    assert n["title"].startswith("Absence déclarée : ") and "Ndongo" in n["title"] and "1 séance à traiter" in n["body"] and "Maladie" not in str(n) and not n["read"]
    assert not any(x["kind"].startswith("absence") for x in te.get("me/notifications"))
    te.post(f"resource-blocks/{b['id']}/activate", ok=403)
    assert ad.post(f"resource-blocks/{b['id']}/activate", ok=409)["code"] == "impacted"
    # demande d'annulation, approuvée, publiée, puis absence effective
    c = te.post("change-requests", {"kind": "cancel", "session": occ["session_id"], "reason": "Maladie"})
    plan["pl"].post(f"change-requests/{c['id']}/draft", ok=409)
    # une seule demande ouverte par séance ; chacun voit ce qui le concerne et ce qu'il peut faire
    assert te.post("change-requests", {"kind": "cancel", "session": occ["session_id"], "reason": "Bis"}, ok=409)["code"] == "duplicate"
    assert te.get(f"sessions/{occ['session_id']}/change-options")["pending"] is True
    seen = {who: next(x for x in w.get("change-requests", open="1") if x["id"] == c["id"]) for who, w in (("te", te), ("resp", plan["resp"]), ("pl", plan["pl"]))}
    assert [(x["stage"], bool(x["decide"]), x["mine"]) for x in seen.values()] == [("submitted", False, True), ("submitted", True, False), ("submitted", False, False)]
    assert seen["pl"]["snapshot"]["course"] == occ["course"] and "Ndongo" in seen["pl"]["snapshot"]["by"] and seen["te"]["can_withdraw"]
    approve(plan, change=c["id"])
    assert plan["pl"].get("dashboard", view="planning")["data"]["changes"]["to_prepare"] == 1
    # une absence non encore traitée n'empêche pas un changement sans rapport : simple avertissement
    f = plan["pl"].post(f"versions/{plan['pub']}/fork")["id"]
    assert {(x["constraint_code"], x["severity"]) for x in plan["pl"].post(f"versions/{f}/conflicts", ok=200)} == {("resource_blocked", "warning")}
    plan["pl"].post(f"versions/{f}/submit", ok=200)
    d = plan["pl"].post(f"change-requests/{c['id']}/draft")
    assert {x["constraint_code"] for x in d["conflicts"]} == {"demand_unplaced"}
    for x in d["conflicts"]:
        plan["resp"].post(f"conflicts/{x['id']}/waive", {"reason": "Rattrapage prévu"}, ok=200)
    plan["pl"].post(f"change-requests/{c['id']}/apply", {"version": d["version"]}, ok=409)
    plan["pl"].post(f"versions/{d['version']}/submit", ok=200)
    approve(plan, version=d["version"])
    r = plan["dir"].post(f"versions/{d['version']}/publish", ok=200)
    assert r["added"] == 0 and r["released"] == len(occ["teachers"]) + len(occ["rooms"]) + len(occ["groups"])
    # la publication clôt la demande
    assert next(x for x in te.get("change-requests") if x["id"] == c["id"])["stage"] == "applied"
    assert plan["pl"].post(f"change-requests/{c['id']}/apply", {"version": d["version"]}, ok=200)["status"] == "applied"
    assert ad.post(f"resource-blocks/{b['id']}/activate", ok=200)["state"] == "active"
    got = te.get("me/notifications")
    assert [x["title"] for x in got[:3]] == ["Absence prise en compte", "Votre emploi du temps a changé", "Demande acceptée"]
    assert got[1]["body"].startswith(f"{occ['course']} du ") and got[1]["body"].endswith(" : annulé") and got[1]["screen"] == "planning"
    assert "Demande approuvée à intégrer" in [x["title"] for x in plan["pl"].get("me/notifications")]
    plan["pub"], world["cancelled"], world["block"] = d["version"], occ, b
    # la dérogation suit la campagne : la version suivante n'a pas à la redemander
    f = plan["pl"].post(f"versions/{plan['pub']}/fork")["id"]
    assert plan["pl"].post(f"versions/{f}/conflicts", ok=200) == []


def test_rattrapage(world, plan):
    ad, te, occ = world["admin"], world["te"], world["cancelled"]
    lost = lambda: plan["dir"].get("dashboard", view="direction")["data"]["lost"]
    assert lost()["value"] == 1 and lost()["items"][0]["date"] == datetime.fromisoformat(occ["starts_at"]).astimezone(timezone.utc).isoformat()
    room = occ["rooms"][0]["id"]
    sat = "2027-01-16T08:00:00+01:00"
    end = (datetime.fromisoformat(sat) + (datetime.fromisoformat(occ["ends_at"]) - datetime.fromisoformat(occ["starts_at"]))).isoformat()
    body = {"kind": "makeup", "demand": occ["demand_id"], "session": occ["session_id"], "reason": "Rattrapage", "proposed": {"starts_at": sat, "ends_at": end, "room": room, "teacher": world["t"]["id"]}}
    te.post("change-requests", {**body, "proposed": {"starts_at": sat}}, ok=422)
    world["st"].post("change-requests", body, ok=403)
    o = te.get(f"sessions/{occ['session_id']}/change-options", **{"from": "2027-01-11"})
    assert o["kinds"] == ["makeup"] and o["slots"] and o["teachers"] == []
    te.post("change-requests", {"kind": "move", "session": occ["session_id"], "reason": "Annulée", "proposed": {"starts_at": sat}}, ok=409)
    c = te.post("change-requests", body)
    approve(plan, change=c["id"])
    d = plan["pl"].post(f"change-requests/{c['id']}/draft")
    assert d["conflicts"] == []
    plan["pl"].post(f"versions/{d['version']}/submit", ok=200)
    approve(plan, version=d["version"])
    r = plan["dir"].post(f"versions/{d['version']}/publish", ok=200)
    assert r["released"] == 0 and r["added"] == 1 + 1 + len(occ["groups"])
    assert sat[:10] in {o["starts_at"][:10] for o in te.get("timetable", **{"from": "2027-01-16", "to": "2027-01-16"})}
    assert lost()["value"] == 0  # rattrapée
    plan["pub"] = d["version"]


def test_demandes_regroupees_dans_une_version(world, plan):
    """Créneaux proposés réellement libres, demandes regroupées, retrait, et portée d'un responsable d'unité."""
    te, pl, resp = world["te"], plan["pl"], plan["resp"]
    a, c, *others = [o for o in te.get("timetable", **{"from": "2027-01-18", "to": "2027-02-14"}) if o["status"] == "planned"]
    # une séance qui a une autre salle libre à la même heure
    b, room = next((o, r) for o in others for r in pl.get(f"sessions/{o['session_id']}/change-options")["rooms"] if r["free"])
    opt = te.get(f"sessions/{a['session_id']}/change-options", **{"from": "2027-01-18"})
    assert opt["kinds"] == ["move", "room", "cancel"] and opt["slots"] and opt["teachers"] == [] and not opt["pending"]
    assert "teacher" in pl.get(f"sessions/{a['session_id']}/change-options")["kinds"]
    world["st"].get(f"sessions/{a['session_id']}/change-options", ok=403)
    # aucun créneau proposé ne chevauche une séance de l'enseignant ou des groupes
    at = datetime.fromisoformat
    week = world["admin"].get("timetable", **{"from": "2027-01-18", "to": "2027-01-31"})
    ids = {g["id"] for g in a["groups"]} | {t["id"] for t in a["teachers"]}
    near = [o for o in week if o["status"] == "planned" and o["id"] != a["id"] and ids & ({g["id"] for g in o["groups"]} | {t["id"] for t in o["teachers"]})]
    assert near and not any(at(s["starts_at"]) < at(o["ends_at"]) and at(o["starts_at"]) < at(s["ends_at"]) for s in opt["slots"] for o in near)
    # selon le calcul, une quinzaine peut n'avoir aucun créneau libre dans ses disponibilités : on regarde les suivantes
    slot = next(s for day in ("2027-01-18", "2027-02-01", "2027-02-15") for s in te.get(f"sessions/{a['session_id']}/change-options", **{"from": day})["slots"] if not s["outside"])
    move = te.post("change-requests", {"kind": "move", "session": a["session_id"], "reason": "Réunion", "proposed": {"starts_at": slot["starts_at"], "room": slot["rooms"][0]}})
    assert move["snapshot"]["starts_at"] and move["snapshot"]["proposed"]["room"]
    te.post("change-requests", {"kind": "move", "session": b["session_id"], "reason": "Passé", "proposed": {"starts_at": "2026-01-05T08:00:00+01:00"}}, ok=422)
    swap = te.post("change-requests", {"kind": "replace", "session": b["session_id"], "reason": "Vidéoprojecteur en panne", "proposed": {"room": room["id"]}})
    gone = te.post("change-requests", {"kind": "cancel", "session": c["session_id"], "reason": "Erreur"})
    pl.post(f"change-requests/{gone['id']}/withdraw", ok=200)
    te.post(f"change-requests/{gone['id']}/withdraw", ok=409)
    assert gone["id"] not in [x["change_request"] for x in resp.get("approval-steps")]
    # un refus est motivé et visible du demandeur
    no = te.post("change-requests", {"kind": "cancel", "session": c["session_id"], "reason": "Convenance"})
    resp.post(f"approval-steps/{next(x for x in resp.get('change-requests') if x['id'] == no['id'])['decide']}/decide", {"decision": "rejected", "comment": "Examen proche"}, ok=200)
    no = next(x for x in te.get("change-requests") if x["id"] == no["id"])
    assert no["stage"] == "rejected" and no["steps"][0]["comment"] == "Examen proche"
    n = te.get("me/notifications")[0]
    assert n["title"] == "Demande refusée" and n["body"].endswith("Examen proche") and n["screen"] == "changes"
    both = [move["id"], swap["id"]]
    pl.post("change-requests/prepare", {"ids": both}, ok=409)  # pas encore approuvées
    for x in both:
        approve(plan, change=x)
    te.post("change-requests/prepare", {"ids": both}, ok=403)
    pl.post("change-requests/prepare", {"ids": []}, ok=422)
    v, = pl.post("change-requests/prepare", {"ids": both[:1]})
    w, = pl.post("change-requests/prepare", {"ids": both[1:]})
    assert v["id"] == w["id"] and w["conflicts"] == []  # la seconde rejoint la version de la première
    pl.post("change-requests/prepare", {"ids": both[:1]}, ok=409)
    te.post(f"change-requests/{move['id']}/withdraw", ok=409)
    x = next(x for x in pl.get("change-requests", open="1") if x["id"] == move["id"])
    assert (x["stage"], x["version"]["id"], x["version"]["errors"]) == ("draft", v["id"], [])
    ru = join(world, world["host"], "ru-chg@test.fr", "responsable_unite", next(n["id"] for n in world["admin"].get("nodes")["results"] if not n["is_root"]))
    assert ru.get("change-requests") == []
    ru.post("change-requests", {"kind": "cancel", "session": c["session_id"], "reason": "Autre unité"}, ok=403)
    pl.post(f"versions/{v['id']}/submit", ok=200)
    approve(plan, version=v["id"])
    plan["dir"].post(f"versions/{v['id']}/publish", ok=200)
    done = {x["id"]: x for x in te.get("change-requests")}
    assert all(done[x]["stage"] == "applied" and done[x]["result_version"] == v["id"] for x in both)
    now = {o["session_id"]: o for o in te.get("timetable", **{"from": "2027-01-18", "to": "2027-02-28"})}
    assert at(now[a["session_id"]]["starts_at"]) == at(slot["starts_at"]) and now[b["session_id"]]["rooms"][0]["id"] == room["id"]
    plan["pub"] = v["id"]
    # une seule notification résume les deux changements ; aucune « demande appliquée » en double
    n = te.get("me/notifications")[0]
    assert n["title"] == "Votre emploi du temps a changé" and len(n["body"].splitlines()) == 2 and "déplacé au" in n["body"] and f"salle {room['code']}" in n["body"]


def test_publication_refusee_sur_absence_declaree(world, plan):
    ad, te, t = world["admin"], world["te"], world["t"]
    occ = te.get("timetable", **{"from": "2027-01-25", "to": "2027-02-05"})[0]
    new = plan["pl"].post(f"versions/{plan['pub']}/fork")["id"]
    plan["pl"].post(f"versions/{new}/submit", ok=200)
    approve(plan, version=new)
    b = te.post("resource-blocks", {"teacher": t["id"], "from": "2027-02-05T07:00:00+01:00", "to": "2027-02-05T18:00:00+01:00", "reason": "Congrès"})
    plan["dir"].post(f"versions/{new}/publish", ok=200)  # rien de nouveau sur cette plage
    d = plan["pl"].post(f"versions/{new}/fork")["id"]
    o = next(x for x in plan["pl"].get(f"versions/{d}/occurrences", teacher=t["id"], **{"from": occ["starts_at"][:10], "to": occ["starts_at"][:10]}))
    r = plan["pl"].patch(f"occurrences/{o['id']}", {"starts_at": "2027-02-05T07:00:00+01:00"})
    assert "resource_blocked" in {c["constraint_code"] for c in r["conflicts"]}
    assert plan["pl"].post(f"versions/{d}/submit", ok=422)["code"] == "conflicts"
    te.post(f"resource-blocks/{b['id']}/cancel", ok=200)
    plan["pub"] = new


def test_constat_et_passe_intouchable(world, plan):
    te = world["te"]
    past = te.get("timetable", **{"from": "2026-11-02", "to": "2026-11-15"})[0]
    future = te.get("timetable", **{"from": "2027-02-01", "to": "2027-02-28"})[0]
    assert datetime.fromisoformat(past["starts_at"]) < datetime.now(timezone.utc) < datetime.fromisoformat(future["starts_at"]) + timedelta(days=3650)
    if datetime.fromisoformat(future["starts_at"]) > datetime.now(timezone.utc):
        assert te.post(f"sessions/{future['session_id']}/execution", {"status": "delivered"}, ok=422)["code"] == "future"
    world["st"].post(f"sessions/{past['session_id']}/execution", {"status": "delivered"}, ok=403)
    te.post(f"sessions/{past['session_id']}/execution", {"status": "delivered"}, ok=200)
    d = plan["pl"].post(f"versions/{plan['pub']}/fork")["id"]
    o = next(x for x in plan["pl"].get(f"versions/{d}/occurrences", teacher=world["t"]["id"], **{"from": past["starts_at"][:10], "to": past["starts_at"][:10]}) if x["session_id"] == past["session_id"])
    plan["pl"].patch(f"occurrences/{o['id']}", {"status": "cancelled"})
    for c in plan["pl"].get(f"versions/{d}/conflicts"):
        if c["resolved_at"] is None:
            plan["resp"].post(f"conflicts/{c['id']}/waive", {"reason": "x"}, ok=200)
    plan["pl"].post(f"versions/{d}/submit", ok=200)
    approve(plan, version=d)
    assert "passée" in plan["dir"].post(f"versions/{d}/publish", ok=422)["message"]
    assert world["admin"].get(f"versions/{plan['pub']}")["state"] == "published"


def test_notifications(world, plan):
    te, pl = world["te"], plan["pl"]
    mine, inbox = te.get("me/notifications"), te.get("me/inbox")
    assert inbox["notifications"] == len([x for x in mine if not x["read"]]) > 2
    other = pl.get("me/notifications")[0]["id"]
    assert te.post("me/notifications", {"ids": [other]}, ok=200)["read"] == 0  # jamais celles d'un autre
    assert te.post("me/notifications", {"ids": [mine[0]["id"]]}, ok=200)["read"] == 1
    assert te.get("me/notifications")[0]["read"] and te.get("me/inbox")["notifications"] == inbox["notifications"] - 1
    te.post("me/notifications", {"ids": "x"}, ok=422)
    te.post("me/notifications", {}, ok=200)
    assert te.get("me/inbox")["notifications"] == 0 and pl.get("me/inbox")["notifications"] > 0


def test_mes_heures(world, plan, monkeypatch):
    """Les heures se recoupent avec le planning publié de l'enseignant."""
    from tenant import teaching
    te, at, now = world["te"], datetime.fromisoformat, datetime(2026, 12, 14, tzinfo=timezone.utc)
    monkeypatch.setattr(teaching, "timezone", SimpleNamespace(now=lambda: now))
    seen = {o["id"]: o for a, b in (("2026-10-01", "2026-12-31"), ("2027-01-01", "2027-03-31")) for o in te.get("timetable", **{"from": a, "to": b})}.values()
    mn = lambda xs: sum((at(o["ends_at"]) - at(o["starts_at"])).total_seconds() / 60 for o in xs)
    on = [o for o in seen if o["status"] == "planned" and o["execution_status"] != "not_delivered"]
    courses = [c for p in te.get("me/hours") for c in p["courses"]]
    assert sum(c["done"] for c in courses) == mn([o for o in on if at(o["ends_at"]) <= now]) > 0
    assert sum(c["coming"] for c in courses) == mn([o for o in on if at(o["ends_at"]) > now]) > 0
    assert sum(c["confirmed"] for c in courses) == mn([o for o in on if o["execution_status"] == "delivered"]) > 0
    assert sum(c["lost"] for c in courses) == mn([o for o in seen if o["status"] == "cancelled"]) > 0
    assert all(c["total"] <= c["done"] + c["coming"] + c["unplanned"] for c in courses)
    world["st"].get("me/hours", ok=403)


def test_cahier_de_texte(world, plan, monkeypatch):
    from tenant import teaching
    ad, te = world["admin"], world["te"]
    a = te.get("timetable", **{"from": "2026-12-07", "to": "2026-12-12"})[0]
    b = next(o for o in te.get("timetable", **{"from": "2026-12-14", "to": "2027-01-15"}) if o["demand_id"] == a["demand_id"] and o["status"] == "planned")
    start = datetime.fromisoformat(a["starts_at"])
    url = f"sessions/{a['session_id']}/log"
    body = {"content": "  Chapitre 1 : les suites ", "homework": "Exercices 3 à 5"}
    monkeypatch.setattr(teaching, "timezone", SimpleNamespace(now=lambda: start - timedelta(minutes=1)))
    assert te.call("put", url, body, 409)["code"] == "future" and te.get(url) == {"open": False, "log": None, "previous": None}
    monkeypatch.setattr(teaching, "timezone", SimpleNamespace(now=lambda: start + timedelta(hours=1)))
    te.call("put", url, {"content": "  "}, 400)
    r = te.call("put", url, body, 200)
    assert r["open"] and (r["log"]["content"], r["log"]["homework"]) == ("Chapitre 1 : les suites", "Exercices 3 à 5")
    # réécrit, jamais doublé ; la séance suivante du même cours le rappelle
    assert te.call("put", url, {"content": "Chapitre 1 et 2"}, 200)["log"]["homework"] == ""
    assert te.get(f"sessions/{b['session_id']}/log")["previous"]["content"] == "Chapitre 1 et 2"
    q = {"from": a["starts_at"][:10], "to": a["starts_at"][:10]}
    for who in (te, plan["resp"], ad):
        assert next(o for o in who.get("lesson-logs", **q) if o["session_id"] == a["session_id"])["log"]["content"] == "Chapitre 1 et 2"
    # ni un apprenant, ni un rôle sans gestion des séances n'écrit
    for who in (world["st"], plan["resp"]):
        who.call("put", url, body, 403)
    assert ad.call("put", url, {"content": "Corrigé"}, 200)["log"]["content"] == "Corrigé"


def test_messagerie(world, plan):
    te, pl, resp, st = world["te"], plan["pl"], plan["resp"], world["st"]
    st.get("contacts", ok=403)
    st.get("conversations", ok=403)
    ids = {k: w.get("me")["id"] for k, w in (("te", te), ("pl", pl), ("resp", resp), ("st", st), ("dir", plan["dir"]), ("autre", world["other"]))}
    book = te.get("contacts")
    names = {p["id"]: p for p in book["people"]}
    assert not book["broadcast"] and ids["pl"] in names and names[ids["pl"]]["role"] == "Planificateur"
    assert not {ids["te"], ids["st"], ids["autre"]} & set(names)
    assert "Ndongo" in next(p for p in pl.get("contacts")["people"] if p["id"] == ids["te"])["name"]
    for bad in ({"members": [], "body": "x"}, {"members": [ids["te"]], "body": "x"}, {"members": [ids["st"]], "body": "x"}, {"members": [ids["autre"]], "body": "x"}, {"members": [ids["pl"]], "body": "  "}, {"members": [ids["pl"]], "body": "x" * 4001}):
        te.post("conversations", bad, ok=422)
    c = te.post("conversations", {"members": [ids["pl"]], "body": "Bonjour, la salle A201 est en travaux."})
    assert c["kind"] == "direct" and c["unread"] == 0 and c["seen_at"] is None and c["title"] == names[ids["pl"]]["name"]
    # la même paire retrouve le même fil, dans les deux sens
    assert pl.post("conversations", {"members": [ids["te"]], "body": "Merci, je regarde."})["id"] == c["id"]
    assert te.get("me/inbox")["messages"] == 1 and pl.get("me/inbox")["messages"] == 0  # répondre vaut lecture
    url = f"conversations/{c['id']}"
    t = te.get(url)
    assert [(m["mine"], m["body"][:5]) for m in t["messages"]] == [(True, "Bonjo"), (False, "Merci")] and t["seen_at"] and not t["more"] and "Ndongo" not in t["title"]
    late = pl.post(url, {"body": "Salle B104 à la place ?"})
    te.post(f"{url}/read", {"message": t["messages"][-1]["id"]}, ok=204)
    assert te.get("me/inbox")["messages"] == 1  # arrivé après la lecture : toujours non lu
    te.post(f"{url}/read", {"message": late["id"]}, ok=204)
    te.post(f"{url}/read", {"message": t["messages"][0]["id"]}, ok=204)
    assert te.get("me/inbox")["messages"] == 0  # la lecture ne recule pas
    assert late["id"] in [m["id"] for m in te.get(url, after=t["messages"][-1]["id"])["messages"]]
    assert [m["id"] for m in te.get(url, before=late["id"])["messages"]] == [m["id"] for m in t["messages"]]
    # personne d'autre n'y entre, pas même l'administrateur
    for who in (resp, world["admin"]):
        who.get(url, ok=404)
        who.post(url, {"body": "x"}, ok=404)
        who.post(f"{url}/read", {"message": late["id"]}, ok=404)
    # groupe : réservé à qui en a le droit, avec un objet
    team = {"members": [ids["te"], ids["dir"]], "body": "Réunion lundi à 9 h."}
    te.post("conversations", {"members": [ids["pl"], ids["dir"]], "subject": "Projet", "body": "x"}, ok=403)
    assert pl.post("conversations", team, ok=422)["code"] == "subject"
    g = pl.post("conversations", {**team, "subject": "Conseil"})
    assert te.get("conversations")[0]["title"] == "Conseil" and te.get("conversations")[0]["unread"] == 1
    te.post(f"conversations/{g['id']}", {"body": "Présent"})
    assert [m["by"] for m in plan["dir"].get(f"conversations/{g['id']}")["messages"]][1].count("Ndongo") == 1
    # longue conversation : par pages, sans trou ni doublon
    for i in range(65):
        pl.post(url, {"body": f"n{i}"})
    last = te.get(url)
    old = te.get(url, before=last["messages"][0]["id"])
    assert last["more"] and not old["more"] and len(last["messages"]) == 60 and len(old["messages"]) == 8
    assert len({m["id"] for m in (*old["messages"], *last["messages"])}) == 68


def test_accueil_de_la_direction(world, plan, monkeypatch):
    """Les chiffres se recoupent avec le planning officiel et la feuille d'appel."""
    from tenant import dashboard
    now = datetime(2026, 12, 14, tzinfo=timezone.utc)
    monkeypatch.setattr(dashboard, "timezone", SimpleNamespace(now=lambda: now))
    at = datetime.fromisoformat
    seen = {}
    for a, b in (("2026-10-01", "2026-11-15"), ("2026-11-16", "2026-11-30"), ("2026-12-01", "2026-12-14")):
        seen |= {o["id"]: o for o in plan["dir"].get("timetable", **{"from": a, "to": b})}
    past = [o for o in seen.values() if at(o["ends_at"]) <= now]
    mn = lambda xs: sum((at(o["ends_at"]) - at(o["starts_at"])).total_seconds() / 60 for o in xs)
    d = plan["dir"].get("dashboard", view="direction")["data"]
    done = [o for o in past if o["execution_status"] == "delivered"]
    assert done and d["published"] and (d["done"]["done"], d["done"]["planned"]) == (mn(done), mn(past))
    assert d["done"]["unmarked"] == len([o for o in past if o["status"] == "planned" and o["execution_status"] == "planned"]) and len(d["done"]["items"]) == 100
    assert d["attendance"] == {"value": 100, "present": d["attendance"]["marked"], "marked": d["attendance"]["marked"]} and d["attendance"]["marked"] >= 3
    assert d["to_publish"]["value"] == sum(v["state"] == "approved" for v in world["admin"].get("versions", limit=500)["results"])
    assert len(d["cohorts"]) > 1 and all(0 <= c["value"] <= 100 for c in d["cohorts"])
    p = plan["pl"].get("dashboard", view="planning")["data"]
    assert p["ready"]["value"] == 100 and (p["unplaced"]["value"], p["unplaced"]["outside"]) == (0, 0) and plan["camp"] in [c["id"] for c in p["campaigns"]]
    u = world["admin"].get("dashboard", view="unit")["data"]
    assert u["missing"]["value"] == 0 and 0 < u["rooms"]["value"] <= 100 and u["rooms"]["rooms"] == len(u["rooms"]["items"])
    plan["resp"].get("dashboard", view="direction", ok=403)
    world["te"].get("dashboard", view="direction", ok=403)


def test_calendrier_reserve_a_une_formation(world, plan):
    """Un profil limité à une formation ne remplace pas le calendrier général, même plus prioritaire."""
    ad, camp = world["admin"], plan["camp"]
    before = ad.get(f"campaigns/{camp}/diagnostic")
    root, program = ad.get("nodes", is_root="true")["results"][0]["id"], ad.get("programs")["results"][0]["id"]
    profile = ad.post("calendars", {"scope_node": root, "name": "Profil réservé", "valid_from": "2026-10-01", "timezone": "Africa/Douala", "priority": 10, "programs": [program]})
    after = ad.get(f"campaigns/{camp}/diagnostic")
    ad.delete(f"calendars/{profile['id']}")
    assert (after["weeks"], after["blocking"]) == (before["weeks"], before["blocking"])


def test_date_d_effet(world, plan):
    """Recalcul en cours de semestre : le passé officiel est repris, seul le volume restant est planifié."""
    ad, pl, camp = world["admin"], plan["pl"], plan["camp"]
    assert "hors de la période" in ad.patch(f"campaigns/{camp}", {"effective_from": "2028-01-01"}, ok=422)["message"]
    from tenant import planning
    planning.today = lambda: date(2026, 11, 30)
    ad.patch(f"campaigns/{camp}", {"effective_from": "2026-11-30"})
    assert ad.post(f"campaigns/{camp}/runs", {"idempotency_key": "e0"}, ok=422)["code"] == "effective_date"
    ad.patch(f"campaigns/{camp}", {"effective_from": "2026-12-07"})
    # un enseignant saisi en cours de période est planifiable dès que ses disponibilités précèdent la date d'effet
    tid = world["t"]["id"]
    blocked = lambda: tid in {f["subject"] for f in ad.get(f"campaigns/{camp}/diagnostic")["findings"] if f["code"] == "teacher_without_availability"}
    windows = [w for w in ad.get("availability", limit=500)["results"] if w["teacher"] == tid and w["effect"] == "available"]
    assert windows and not blocked()
    for since, expected in (("2026-12-01", False), ("2026-12-08", True), (windows[0]["valid_from"], False)):
        for w in windows:
            ad.patch(f"availability/{w['id']}", {"valid_from": since})
        assert blocked() is expected, since
    # Un autre profil ne doit jamais gonfler le nombre de semaines du profil
    # retenu. Sans filtrage par policy, ses créneaux sans fermetures masquaient
    # les vacances du calendrier général et produisaient des volumes incomplets
    # seulement visibles au moment de soumettre la proposition.
    root = ad.get("nodes", is_root="true")["results"][0]["id"]
    parasite = ad.post("calendars", {"scope_node": root, "name": "Profil sans fermetures", "valid_from": "2026-10-01", "timezone": "Africa/Douala", "priority": -10})
    source = ad.get("calendar-slots", limit=100)["results"]
    for s in source:
        if s["policy"] != parasite["id"]:
            ad.post("calendar-slots", {"policy": parasite["id"], "weekday": s["weekday"], "start_time": s["start_time"], "end_time": s["end_time"], "slot_kind": s["slot_kind"], "label": s["label"], "modalities": s.get("modalities", [])})
    # une matière déjà entièrement assurée hors EduPlan n'est plus à planifier
    done = ad.get("demands", limit=200)["results"]
    x = next(d for d in done if d["required_minutes"] == 1800)
    before = ad.get(f"campaigns/{camp}/diagnostic")
    ad.patch(f"demands/{x['id']}", {"delivered_before_minutes": x["required_minutes"]})
    after = ad.get(f"campaigns/{camp}/diagnostic")
    assert after["demands"] == before["demands"] - 1 and after["weeks"] < 14 and after["effective_from"] == "2026-12-07"
    ad.patch(f"demands/{x['id']}", {"delivered_before_minutes": x["required_minutes"] + 1}, ok=422)
    ad.patch(f"demands/{x['id']}", {"delivered_before_minutes": 0})
    r = ad.post(f"campaigns/{camp}/runs", {"idempotency_key": "e1", "time_limit": 40, "profiles": ["equilibre"]}, ok=202)
    r = ad.get(f"runs/{r['id']}")
    assert r["status"] in ("feasible", "optimal"), r
    v = r["versions"][0]["id"]
    cut = "2026-12-06"
    old = {(o["session_id"], o["starts_at"]) for o in pl.get(f"versions/{plan['pub']}/occurrences", to=cut)}
    new = pl.get(f"versions/{v}/occurrences")
    assert {(o["session_id"], o["starts_at"]) for o in new if o["starts_at"] < "2026-12-06T23:00"} == old and len(old) > 200
    assert all(o["is_locked"] for o in new if o["starts_at"] < "2026-12-06T23:00")
    assert [c for c in pl.post(f"versions/{v}/conflicts", ok=200) if c["constraint_code"] == "demand_unplaced" and c["resolved_at"] is None] == []
    ad.delete(f"calendars/{parasite['id']}")
    planning.today = lambda: date(2026, 10, 30)


@pytest.fixture
def firebase(monkeypatch, tmp_path):
    """Faux Google, sur un vrai port : jeton contre signature vérifiée, puis envoi. « replies » impose des réponses par téléphone."""
    import json
    import threading
    from http.server import BaseHTTPRequestHandler, HTTPServer
    from urllib.parse import parse_qs

    import jwt
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from tenant import push
    key = rsa.generate_private_key(65537, 2048)
    fake = SimpleNamespace(sent=[], tokens=0, replies={})

    class Google(BaseHTTPRequestHandler):
        def do_POST(self):
            raw = self.rfile.read(int(self.headers["Content-Length"]))
            if self.path == "/token":
                claims = jwt.decode(parse_qs(raw.decode())["assertion"][0], key.public_key(), ["RS256"], audience=f"{url}/token")
                assert claims["iss"] == "edu@projet.test" and claims["scope"].endswith("firebase.messaging")
                fake.tokens += 1
                status, body = 200, {"access_token": f"jeton-{fake.tokens}", "expires_in": 3600}
            else:
                assert self.path == "/v1/projects/projet-test/messages:send" and self.headers["Authorization"] == f"Bearer jeton-{fake.tokens}"
                m = json.loads(raw)["message"]
                queue = fake.replies.get(m["fid"])
                status, body = queue.pop(0) if queue else (200, {"name": "ok"})
                if status == 200:
                    fake.sent.append(m)
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps(body).encode())

        def log_message(self, *a):
            pass
    server = HTTPServer(("127.0.0.1", 0), Google)
    url = f"http://127.0.0.1:{server.server_port}"
    threading.Thread(target=server.serve_forever, daemon=True).start()
    pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode()
    (tmp_path / "sa.json").write_text(json.dumps({"project_id": "projet-test", "client_email": "edu@projet.test", "private_key_id": "cle-1", "private_key": pem, "token_uri": f"{url}/token"}))
    monkeypatch.setattr(push, "CREDENTIALS", str(tmp_path / "sa.json"))
    monkeypatch.setattr(push, "FCM", url)
    monkeypatch.setitem(push._token, "until", 0.0)
    yield fake
    server.shutdown()


def test_alertes_telephone(world, plan, firebase, monkeypatch):
    """Application fermée : le bon téléphone, sans contenu privé, et jamais au prix de l'action elle-même."""
    from tenant import push, tasks
    te, pl, ids = join(world, world["host"], "alertes@test.fr", "enseignant"), plan["pl"], {}
    for k, w in (("te", te), ("pl", pl), ("dir", plan["dir"])):
        ids[k] = str(w.get("me")["id"])
    write = lambda text="Texte privé", who=pl, to="te": who.post("conversations", {"members": [ids[to]], "body": text})
    write()
    assert firebase.sent == [] and firebase.tokens == 0  # aucun téléphone inscrit : rien ne sort
    phones = lambda: {r[0]: str(r[1]) for r in sql(world, "SELECT installation, user_id FROM push_devices")}
    te.call("put", "me/devices/a b", {}, 422)
    Api("marie-albert.localhost").call("put", "me/devices/telephone-prof-1", {}, 401)
    for x in ("telephone-prof-1", "telephone-prof-1", "telephone-prof-2"):
        te.call("put", f"me/devices/{x}", {}, 204)
    assert phones() == {"telephone-prof-1": ids["te"], "telephone-prof-2": ids["te"]}
    # message : l'expéditeur est nommé, le texte reste dans EduPlan
    c = write()
    assert {m["fid"] for m in firebase.sent} == {"telephone-prof-1", "telephone-prof-2"} and firebase.tokens == 1
    m = firebase.sent[0]
    assert m["notification"]["title"].startswith("Message de ") and "Texte privé" not in str(firebase.sent)
    assert m["data"] == {"screen": "messages", "conversation": str(c["id"]), "user": ids["te"]}
    assert m["android"]["priority"] == "HIGH" and m["android"]["notification"] == {"channel_id": "alertes", "visibility": "PRIVATE", "tag": str(c["id"])}
    # on ne se prévient pas soi-même
    firebase.sent.clear()
    write(who=te, to="pl")
    assert firebase.sent == []
    # désinstallée : oubliée ; en panne : reprise, sans redire aux autres
    gone = (404, {"error": {"status": "NOT_FOUND", "details": [{"@type": "x", "errorCode": "UNREGISTERED"}]}})
    firebase.replies = {"telephone-prof-1": [gone], "telephone-prof-2": [(503, {}), (429, {"error": "x"})]}
    write()
    assert set(phones()) == {"telephone-prof-2"} and [m["fid"] for m in firebase.sent] == ["telephone-prof-2"]
    # jeton Google refusé : redemandé
    firebase.sent.clear()
    firebase.replies = {"telephone-prof-2": [(401, {})]}
    write()
    assert firebase.tokens == 2 and len(firebase.sent) == 1
    # une notification d'emploi du temps porte dates et salles ; un motif de refus, non
    from control.tenancy import tenant_context
    from tenant import notify
    import uuid
    firebase.sent.clear()
    with tenant_context(world["marie-albert"]["id"]):
        me = uuid.UUID(ids["te"])
        notify.send([me], "timetable.changed", uuid.uuid4(), "Votre emploi du temps a changé", "Algèbre : annulé", "planning", date="2027-01-05T09:15:00Z")
        notify.send([me], "change.rejected", uuid.uuid4(), "Demande refusée", "Motif confidentiel", "changes")
    assert [m["notification"]["body"] for m in firebase.sent] == ["Algèbre : annulé", "Ouvrez EduPlan pour voir le détail."]
    assert firebase.sent[0]["data"]["date"] == "2027-01-05T09:15:00Z" and "date" not in firebase.sent[1]["data"]
    # file d'attente en panne : le message part quand même
    firebase.sent.clear()
    with monkeypatch.context() as mp:
        mp.setattr(tasks.push_alert, "apply_async", lambda *a, **k: (_ for _ in ()).throw(OSError("redis")))
        write("Malgré la panne")
    assert te.get("conversations")[0]["last"] == "Malgré la panne" and firebase.sent == []
    # oublié depuis longtemps, ou sans configuration : silence
    sql(world, "UPDATE push_devices SET last_seen_at = now() - interval '61 days'")
    write()
    assert firebase.sent == []
    te.call("put", "me/devices/telephone-prof-2", {}, 204)
    with monkeypatch.context() as mp:
        mp.setattr(push, "CREDENTIALS", "/absent.json")
        write()
    assert firebase.sent == [] and phones()
    # le téléphone change de main : l'ancien compte ne peut plus le retirer, et n'y est plus prévenu
    plan["dir"].call("put", "me/devices/telephone-prof-2", {}, 204)
    te.delete("me/devices/telephone-prof-2")
    assert phones() == {"telephone-prof-2": ids["dir"]}
    write()
    assert firebase.sent == []
    plan["dir"].delete("me/devices/telephone-prof-2")
    assert phones() == {}


def test_calcul_defaillant_ne_reste_pas_en_cours(world, plan, monkeypatch):
    from tenant import tasks
    monkeypatch.setattr(tasks, "proposals", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("boum")))
    r = world["admin"].post(f"campaigns/{plan['camp']}/runs", {"idempotency_key": "r2"}, ok=202)
    r = world["admin"].get(f"runs/{r['id']}")
    assert r["status"] == "error" and r["versions"] == [] and "boum" not in str(r)
    world["admin"].post(f"campaigns/{plan['camp']}/runs", {"idempotency_key": "r3", "time_limit": 99999}, ok=400)
    world["te"].post(f"campaigns/{plan['camp']}/runs", {"idempotency_key": "r4"}, ok=403)


def test_resultat_fautif_jamais_enregistre(world, plan, monkeypatch):
    from tenant import tasks
    monkeypatch.setattr(tasks, "verify", lambda *a: ["violation"])
    # assez de temps pour trouver une solution même sur une machine chargée : c'est la vérification qui doit la rejeter
    r = world["admin"].post(f"campaigns/{plan['camp']}/runs", {"idempotency_key": "r5", "time_limit": 30, "profiles": ["equilibre"]}, ok=202)
    r = world["admin"].get(f"runs/{r['id']}")
    assert r["status"] == "error" and r["versions"] == []


def test_documentation_openapi(world):
    a = Api(world["host"])
    a.c.credentials()
    r = a.c.get("/api/v1/schema", HTTP_HOST=world["host"], HTTP_ACCEPT="application/vnd.oai.openapi+json")
    assert r.status_code == 200 and len(re.findall(rb"/api/v1/", r.content)) > 80


def test_toutes_les_routes_exigent_une_connexion(world):
    """Aucune route oubliée : sans jeton, tout répond 401, sauf la liste blanche."""
    from eduplan_api import urls_tenant
    open_routes = {"auth/config", "auth/login", "auth/refresh", "auth/accept", "branding", "schema"}
    u = "00000000-0000-0000-0000-000000000000"
    a, n = Api(world["host"]), 0
    for p in urls_tenant.api:
        route = str(p.pattern)
        if route in open_routes or route.startswith("branding/assets/"):
            continue
        path = re.sub(r"<[a-z]+:(\w+)>", lambda m: "x" if m[1] == "action" else u, route)
        for method in ("get", "post", "patch", "delete"):
            a.call(method, path)
            assert a.last.status_code in (401, 405), (method, path, a.last.status_code)
            n += a.last.status_code == 401
    assert n > 200
