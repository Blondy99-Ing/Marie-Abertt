"""Contexte client : résolu côté serveur, jamais depuis un identifiant fourni par l'appelant."""
from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from uuid import UUID

from django.db import connections

from . import secrets
from .models import Tenant, TenantDatabase, TenantDomain


@dataclass(frozen=True)
class Ctx:
    id: UUID
    slug: str
    name: str
    timezone: str
    alias: str


_current: ContextVar[Ctx | None] = ContextVar("eduplan_tenant", default=None)


class NoTenant(RuntimeError):
    pass


def current() -> Ctx:
    c = _current.get()
    if c is None:
        raise NoTenant("aucun client dans le contexte")
    return c


def register(alias: str, name: str, user: str, password: str) -> None:
    """Déclare une connexion. Jamais ATOMIC_REQUESTS : Django ouvrirait une transaction sur toutes les bases clientes connues."""
    cfg = {**connections.databases["default"], "NAME": name, "USER": user, "PASSWORD": password, "CONN_MAX_AGE": 0}
    if connections.databases.get(alias) != cfg:
        if alias in connections.databases:
            connections[alias].close()
        connections.databases[alias] = cfg
        if hasattr(connections._connections, alias):
            delattr(connections._connections, alias)


def context_for(tenant: Tenant) -> Ctx:
    tdb = TenantDatabase.objects.get(tenant=tenant, is_active=True)
    alias = f"tenant_{tenant.id.hex}"
    register(alias, tdb.database_name, role_name(tdb.database_name), secrets.read(tdb.secret_ref))
    return Ctx(tenant.id, tenant.slug, tenant.name, tenant.timezone, alias)


def role_name(database: str) -> str:
    return f"{database}_app"


def resolve_host(host: str) -> Tenant | None:
    d = TenantDomain.objects.select_related("tenant").filter(hostname=host, verification_state="verified").first()
    return d.tenant if d else None


@contextmanager
def use(ctx: Ctx):
    token = _current.set(ctx)
    try:
        yield ctx
    finally:
        _current.reset(token)
        if not connections[ctx.alias].in_atomic_block:
            connections[ctx.alias].close()


@contextmanager
def tenant_context(tenant_id):
    """Pour les tâches : le contexte est résolu à nouveau, et le client doit être prêt."""
    with use(context_for(Tenant.objects.get(id=tenant_id, status="ready"))) as c:
        yield c


class TenantRouter:
    def _db(self, model):
        return current().alias if model._meta.app_label == "tenant" else "default"

    def db_for_read(self, model, **hints):
        return self._db(model)

    def db_for_write(self, model, **hints):
        return self._db(model)

    def allow_relation(self, a, b, **hints):
        return a._meta.app_label == b._meta.app_label

    def allow_migrate(self, db, app_label, **hints):
        return (app_label == "tenant") == db.startswith("owner_")
