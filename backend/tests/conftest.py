"""Base centrale de test, deux clients réellement provisionnés, tout est supprimé à la fin."""
import os

import pytest

if os.environ.get("EDUPLAN_TEST") == "1":
    os.environ["POSTGRES_DB"] = "test_eduplan_control"
    os.environ["EDUPLAN_TENANT_DB_PREFIX"] = "test_t_"
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "eduplan_api.settings")
    import django
    django.setup()

PW = "Mot-de-passe-2026!"


class Api:
    """Client HTTP lié à un hôte et à un utilisateur."""

    def __init__(self, host, email=None, password=PW):
        from rest_framework.test import APIClient
        self.c, self.host, self.access, self.refresh = APIClient(), host, None, None
        if email:
            r = self.post(self.prefix + "/auth/login", {"email": email, "password": password}, ok=200)
            self.access, self.refresh = r["access"], r["refresh"]

    @property
    def prefix(self):
        return "/control/v1" if self.host.startswith("control.") else "/api/v1"

    def call(self, method, path, data=None, ok=None, fmt="json"):
        path = path if path.startswith("/") else f"{self.prefix}/{path}"
        h = {"HTTP_HOST": self.host}
        if self.access:
            h["HTTP_AUTHORIZATION"] = f"Bearer {self.access}"
        kw = {} if method in ("get", "delete") else {"format": fmt}
        r = getattr(self.c, method)(path, data, **kw, **h)
        self.last = r
        body = r.json() if r.content and r["Content-Type"].startswith("application/json") else r.content
        if ok is not None:
            assert r.status_code == ok, (method, path, r.status_code, body)
        return body

    def get(self, path, ok=200, **q):
        return self.call("get", path, q or None, ok)

    def post(self, path, data=None, ok=201, **kw):
        return self.call("post", path, data if data is not None else {}, ok, **kw)

    def patch(self, path, data, ok=200):
        return self.call("patch", path, data, ok)

    def delete(self, path, ok=204):
        return self.call("delete", path, None, ok)


def join(world, host, email, role, node=None, by="admin"):
    """Invite, accepte, et renvoie un client connecté."""
    t = world[by].post("invitations", {"email": email, "role": role, **({"node": node} if node else {})})["token"]
    Api(host).post("auth/accept", {"token": t, "password": PW})
    return Api(host, email)


@pytest.fixture(scope="session")
def platform():
    import psycopg
    from django.conf import settings
    from django.core.management import call_command
    from django.db import connections

    from control.provisioning import admin_connection

    def wipe():
        connections.close_all()
        with admin_connection("postgres") as cx:
            for (n,) in cx.execute("SELECT datname FROM pg_database WHERE datname LIKE 'test\\_t\\_%%' OR datname = 'test_eduplan_control'").fetchall():
                cx.execute(psycopg.sql.SQL("DROP DATABASE {} WITH (FORCE)").format(psycopg.sql.Identifier(n)))
            for (n,) in cx.execute("SELECT rolname FROM pg_roles WHERE rolname LIKE 'test\\_t\\_%%'").fetchall():
                cx.execute(psycopg.sql.SQL("DROP ROLE {}").format(psycopg.sql.Identifier(n)))

    assert settings.DATABASES["default"]["NAME"] == "test_eduplan_control"
    wipe()
    with admin_connection("postgres") as cx:
        cx.execute("CREATE DATABASE test_eduplan_control")
    call_command("migrate", verbosity=0, interactive=False)
    os.environ["EDUPLAN_ADMIN_PASSWORD"] = PW
    call_command("create_platform_admin", "super@eduplan.test", verbosity=0)
    yield Api("control.localhost", "super@eduplan.test")
    wipe()


@pytest.fixture(scope="session")
def world(platform):
    """Deux clients : « marie-albert » avec le jeu fictif, « voisin » vide."""
    from django.core.management import call_command
    out = {"platform": platform}
    for slug, name in (("marie-albert", "Groupe Marie-Albert"), ("voisin", "Institut Voisin")):
        t = platform.post("tenants", {"name": name, "slug": slug, "admin_email": f"admin@{slug}.test", "idempotency_key": f"create-{slug}"}, ok=202)
        assert t["status"] == "ready", t
        token = platform.post(f"tenants/{t['id']}/invite-admin", {"email": f"admin@{slug}.test"})["token"]
        Api(f"{slug}.localhost").post("auth/accept", {"token": token, "password": PW})
        out[slug] = t
    call_command("seed_demo", "marie-albert", shift=0, verbosity=0)
    out["host"], out["other_host"] = "marie-albert.localhost", "voisin.localhost"
    out["admin"] = Api(out["host"], "admin@marie-albert.test")
    out["other"] = Api(out["other_host"], "admin@voisin.test")
    return out
