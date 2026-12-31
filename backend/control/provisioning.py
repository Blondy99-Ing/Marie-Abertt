"""Création d'un client, étape par étape, reprise sans rien recréer."""
from __future__ import annotations

import hashlib
import logging
import secrets as rnd

import psycopg
from django.conf import settings
from django.core.management import call_command
from django.db import connections, transaction
from django.utils import timezone
from psycopg import sql

from . import secrets, tenancy
from .models import DatabaseCluster, ProvisioningJob, SchemaDeployment, Tenant, TenantBranding, TenantDatabase, TenantDomain, TenantInvitation

log = logging.getLogger(__name__)


def admin_connection(dbname: str | None = None):
    d = settings.DATABASES["default"]
    return psycopg.connect(host=d["HOST"], port=d["PORT"], user=d["USER"], password=d["PASSWORD"], dbname=dbname or d["NAME"], autocommit=True)


@transaction.atomic
def request_tenant(*, name: str, slug: str, timezone_name: str, admin_email: str, key: str, hostname: str | None = None) -> tuple[Tenant, ProvisioningJob, bool, str | None]:
    """Rend aussi le jeton d'invitation de l'administrateur, une seule fois, à la création."""
    job = ProvisioningJob.objects.select_related("tenant").filter(idempotency_key=key).first()
    if job:
        return job.tenant, job, False, None
    t = Tenant.objects.create(name=name, slug=slug, status="pending", timezone=timezone_name)
    TenantDomain.objects.create(tenant=t, hostname=(hostname or f"{slug}.{settings.BASE_DOMAIN}").lower(), kind="platform", verification_state="pending", tls_state="pending")
    TenantBranding.objects.create(tenant=t, display_name=name)
    job = ProvisioningJob.objects.create(tenant=t, job_type="create", idempotency_key=key, state="queued", step="database")
    token = invite(t, admin_email, "admin", None, None)
    return t, job, True, token


def invite(tenant: Tenant, email: str, role: str, scope, author) -> str:
    """Le jeton n'est renvoyé qu'une fois ; seule son empreinte est conservée."""
    token = rnd.token_urlsafe(32)
    TenantInvitation.objects.create(tenant=tenant, email_normalized=email.strip().lower(), token_hash=hashlib.sha256(token.encode()).hexdigest(), role_code=role, scope_node_id=scope, invited_by_id=author, expires_at=timezone.now() + settings.INVITATION_TTL)
    return token


def run_job(job_id) -> ProvisioningJob:
    job = ProvisioningJob.objects.select_related("tenant").get(id=job_id)
    with admin_connection() as lock:
        # une seule exécution à la fois pour ce client
        lock.execute("SELECT pg_advisory_lock(hashtext(%s))", (f"provision:{job.tenant_id}",))
        job.refresh_from_db()
        if job.state == "done":
            return job
        job.state, job.attempts, job.started_at, job.failure_detail = "running", job.attempts + 1, job.started_at or timezone.now(), None
        job.save()
        t = Tenant.objects.get(id=job.tenant_id)
        t.status = "provisioning" if t.status == "pending" else t.status
        t.save()
        try:
            for step in (database, role, migrate, seed, check, identity, activate):
                job.step = step.__name__
                job.save()
                step(t)
        except Exception as exc:  # noqa: BLE001 : l'étape et un message sans secret sont conservés, la reprise repart d'ici
            log.exception("provisionnement %s, étape %s", t.slug, job.step)
            job.state, job.failure_detail = "retryable", f"{type(exc).__name__}"
            job.save()
            return job
        job.state, job.finished_at, job.step = "done", timezone.now(), None
        job.save()
    return job


def _tdb(t: Tenant) -> TenantDatabase:
    return TenantDatabase.objects.get(tenant=t, is_active=True)


def database(t: Tenant) -> None:
    cluster, _ = DatabaseCluster.objects.get_or_create(name="principal", defaults={"endpoint_ref": "POSTGRES_HOST", "status": "accepting"})
    name = f"{settings.TENANT_DB_PREFIX}{t.id.hex[:16]}"
    tdb, _ = TenantDatabase.objects.get_or_create(tenant=t, is_active=True, defaults={"cluster": cluster, "database_name": name, "secret_ref": f"file:{name}", "schema_release": ""})
    with admin_connection() as cx:
        if not cx.execute("SELECT 1 FROM pg_database WHERE datname = %s", (tdb.database_name,)).fetchone():
            cx.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(tdb.database_name)))
        # ni la base du client ni la base centrale ne s'ouvrent à un autre compte
        for db in (tdb.database_name, settings.DATABASES["default"]["NAME"]):
            cx.execute(sql.SQL("REVOKE ALL ON DATABASE {} FROM PUBLIC").format(sql.Identifier(db)))


def role(t: Tenant) -> None:
    tdb = _tdb(t)
    pw, name = secrets.ensure(tdb.secret_ref), tenancy.role_name(tdb.database_name)
    with admin_connection() as cx:
        if not cx.execute("SELECT 1 FROM pg_roles WHERE rolname = 'eduplan_app'").fetchone():
            cx.execute("CREATE ROLE eduplan_app NOLOGIN")
        if not cx.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (name,)).fetchone():
            cx.execute(sql.SQL("CREATE ROLE {} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE").format(sql.Identifier(name)))
        cx.execute(sql.SQL("ALTER ROLE {} PASSWORD {}").format(sql.Identifier(name), sql.Literal(pw)))
        cx.execute(sql.SQL("GRANT eduplan_app TO {}").format(sql.Identifier(name)))
        cx.execute(sql.SQL("GRANT CONNECT ON DATABASE {} TO {}").format(sql.Identifier(tdb.database_name), sql.Identifier(name)))


def owner_alias(tdb: TenantDatabase) -> str:
    d, alias = settings.DATABASES["default"], f"owner_{tdb.tenant_id.hex}"
    tenancy.register(alias, tdb.database_name, d["USER"], d["PASSWORD"])
    return alias


def migrate(t: Tenant) -> None:
    tdb = _tdb(t)
    alias = owner_alias(tdb)
    n = SchemaDeployment.objects.filter(tenant_database=tdb, release_tag=settings.SCHEMA_RELEASE).count() + 1
    dep = SchemaDeployment.objects.create(tenant_database=tdb, release_tag=settings.SCHEMA_RELEASE, state="running", attempt=n, started_at=timezone.now())
    try:
        call_command("migrate", "tenant", database=alias, interactive=False, verbosity=0)
        with connections[alias].cursor() as cur:
            cur.execute("REVOKE ALL ON django_migrations FROM eduplan_app")
        dep.state = "ok"
        tdb.schema_release = settings.SCHEMA_RELEASE
        tdb.save()
    except Exception as exc:
        dep.state, dep.error_detail = "failed", type(exc).__name__
        raise
    finally:
        dep.finished_at = timezone.now()
        dep.save()
        connections[alias].close()


def seed(t: Tenant) -> None:
    from tenant.seed import seed as seed_tenant
    with tenancy.use(tenancy.context_for(t)) as ctx, transaction.atomic(using=ctx.alias):
        seed_tenant(t)


def check(t: Tenant) -> None:
    from tenant.models import OrganizationNode, TenantSettings
    with tenancy.use(tenancy.context_for(t)):
        root = OrganizationNode.objects.get(is_root=True)
        assert TenantSettings.objects.get().root_node_id == root.id and str(TenantSettings.objects.get().tenant_id) == str(t.id)


def identity(t: Tenant) -> None:
    """Organisation Keycloak et adresse autorisée ; sans Keycloak configuré, rien à faire."""
    from . import keycloak_admin
    if keycloak_admin.enabled():
        keycloak_admin.sync_tenant(t.slug, t.name, list(TenantDomain.objects.filter(tenant=t).values_list("hostname", flat=True)))


def activate(t: Tenant) -> None:
    TenantDomain.objects.filter(tenant=t, kind="platform").update(verification_state="verified", tls_state="issued", is_primary=True)
    Tenant.objects.filter(id=t.id, status__in=["pending", "provisioning"]).update(status="ready")
