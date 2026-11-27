"""Démonstration par HTTP, bibliothèque standard seulement : client, jeu fictif, calcul, approbation, publication.

Usage : python backend/tools/demo.py            client « marie-albert », jusqu'à la publication
        python backend/tools/demo.py --brute    client « atelier », avec des blocages à corriger à l'écran

La pile doit tourner et le client ne pas exister.
"""
import argparse
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

args = argparse.ArgumentParser()
args.add_argument("--brute", action="store_true")
BRUTE = args.parse_args().brute
SLUG, NAME = ("atelier", "Atelier EduPlan") if BRUTE else ("marie-albert", "Groupe Marie-Albert")
BASE = os.environ.get("EDUPLAN_URL", "http://127.0.0.1:8000")
PW = os.environ.get("EDUPLAN_DEMO_PASSWORD", "Demo-EduPlan-2026!")


def call(host, method, path, data=None, token=None):
    req = urllib.request.Request(BASE + path, method=method, data=json.dumps(data).encode() if data is not None else None, headers={"Host": host, "Content-Type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {})})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            body = r.read()
            return json.loads(body) if body else None
    except urllib.error.HTTPError as e:
        sys.exit(f"{method} {path} : {e.code} {e.read().decode()[:400]}")


def manage(*args):
    subprocess.run(["docker", "compose", "exec", "-T", "-e", f"EDUPLAN_ADMIN_PASSWORD={PW}", "api", "python", "manage.py", *args], check=True, stdout=subprocess.DEVNULL)


C, H = "control.localhost", f"{SLUG}.localhost"
manage("create_platform_admin", "super@eduplan.local")
sup = call(C, "POST", "/control/v1/auth/login", {"email": "super@eduplan.local", "password": PW})["access"]
t = call(C, "POST", "/control/v1/tenants", {"name": NAME, "slug": SLUG, "admin_email": "admin@eduplan.local", "idempotency_key": f"demo-{SLUG}"}, sup)
t0 = time.time()
while t["status"] != "ready":
    if time.time() - t0 > 90:
        sys.exit(f"provisionnement bloqué : {t['job']}")
    time.sleep(1)
    t = call(C, "GET", f"/control/v1/tenants/{t['id']}", token=sup)
print(f"1. Client créé en {time.time() - t0:.0f} s : {t['hosts'][0]}")
inv = call(C, "POST", f"/control/v1/tenants/{t['id']}/invite-admin", {"email": "admin@eduplan.local"}, sup)["token"]
tok = {"admin": call(H, "POST", "/api/v1/auth/accept", {"token": inv, "password": PW})["access"]}
for role in ("planificateur", "responsable", "direction"):
    i = call(H, "POST", "/api/v1/invitations", {"email": f"{role}@eduplan.local", "role": role}, tok["admin"])["token"]
    tok[role] = call(H, "POST", "/api/v1/auth/accept", {"token": i, "password": PW})["access"]
print("2. Comptes : admin, planificateur, responsable, direction (@eduplan.local)")
manage("seed_demo", SLUG, *(["--brute"] if BRUTE else []))
camp = call(H, "GET", "/api/v1/campaigns", token=tok["planificateur"])["results"][0]["id"]
d = call(H, "GET", f"/api/v1/campaigns/{camp}/diagnostic", token=tok["planificateur"])
print(f"3. Diagnostic : {d['demands']} besoins, {d['blocking']} blocage")
if BRUTE:
    sys.exit(0)
r = call(H, "POST", f"/api/v1/campaigns/{camp}/runs", {"idempotency_key": "demo", "time_limit": 60}, tok["planificateur"])
t0 = time.time()
while r["status"] in ("queued", "running"):
    time.sleep(2)
    r = call(H, "GET", f"/api/v1/runs/{r['id']}", token=tok["planificateur"])
print(f"4. Calcul par le worker : {r['status']}, {len(r['versions'])} propositions en {time.time() - t0:.0f} s")
v = r["versions"][0]["id"]
call(H, "POST", f"/api/v1/versions/{v}/submit", {}, tok["planificateur"])
for role in ("responsable", "direction"):
    s = next(x for x in call(H, "GET", "/api/v1/approval-steps", token=tok[role]) if x["version"] == v)
    call(H, "POST", f"/api/v1/approval-steps/{s['id']}/decide", {"decision": "approved"}, tok[role])
print("5. Soumise et approuvée aux deux niveaux")
p = call(H, "POST", f"/api/v1/versions/{v}/publish", {}, tok["direction"])
print(f"6. Publiée : {p['added']} réservations officielles")
n = call(H, "GET", "/api/v1/timetable", token=tok["admin"])
print(f"7. Planning officiel : {len(n)} séances")
