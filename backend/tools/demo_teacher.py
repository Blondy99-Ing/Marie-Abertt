"""Compte enseignant de démonstration, relié à une fiche : pour essayer l'application mobile.

Usage : python backend/tools/demo_teacher.py [nom de famille]   (pile démarrée, après demo.py ; rejouable)
"""
import json
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

BASE, H = "http://127.0.0.1:8000", "marie-albert.localhost"
EMAIL = "enseignant@eduplan.local"
PW = re.search(r'"(Demo-[^"]+)"', (Path(__file__).parent / "demo.py").read_text(encoding="utf-8")).group(1)
LAST = sys.argv[1] if len(sys.argv) > 1 else "Kamga"


def call(method, path, data=None, token=None, ok=True):
    req = urllib.request.Request(f"{BASE}/api/v1/{path}", method=method, data=json.dumps(data).encode() if data is not None else None,
                                 headers={"Host": H, "Content-Type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {})})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        if ok:
            sys.exit(f"{method} {path} : {e.code} {e.read().decode()[:300]}")
        return None


admin = call("POST", "auth/login", {"email": "admin@eduplan.local", "password": PW})["access"]
if not call("POST", "auth/login", {"email": EMAIL, "password": PW}, ok=False):
    token = call("POST", "invitations", {"email": EMAIL, "role": "enseignant"}, admin)["token"]
    call("POST", "auth/accept", {"token": token, "password": PW})
user = next(m for m in call("GET", "members", token=admin) if m["email"] == EMAIL)["user"]
teacher = call("GET", f"teachers?q={LAST}", token=admin)["results"][0]
# un matricule pour essayer « Email ou matricule »
code = teacher["employee_code"] or "ENS-001"
if teacher["global_user_id"] != user or teacher["employee_code"] != code:
    call("PATCH", f"teachers/{teacher['id']}", {"global_user_id": user, "employee_code": code}, admin)
print(f"matricule : {code}")
print(f"{EMAIL} relié à {teacher['title'] or ''} {teacher['last_name']} {teacher['first_name']}")

# quelques étudiants fictifs dans ses groupes, pour pouvoir essayer l'appel
if not call("GET", "students?limit=1", token=admin)["count"]:
    codes = {g["code"] for o in call("GET", f"timetable?teacher={teacher['id']}", token=admin) for g in o["groups"]}
    groups = [g for g in call("GET", "atomic-groups?limit=500", token=admin)["results"] if g["code"] in codes]
    for g in groups:
        for n in range(1, 9):
            st = call("POST", "students", {"registration_number": f"DEMO-{g['code']}-{n:02d}", "first_name": f"Étudiant {n:02d}", "last_name": f"Fictif {g['code']}", "status": "active"}, admin)
            call("POST", "student-enrollments", {"student": st["id"], "atomic_group": g["id"], "valid_from": "2026-09-01"}, admin)
    print(f"{8 * len(groups)} étudiants fictifs ajoutés ({', '.join(sorted(codes))})")
