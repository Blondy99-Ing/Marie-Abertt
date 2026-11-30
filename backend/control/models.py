"""Modèles de la base control. Fichier généré par tools/gen_models.py : ne pas modifier à la main."""
import uuid

from django.core.validators import MinValueValidator
from django.db import models
from django.utils import timezone


class Tenant(models.Model):
    """Organisation cliente contractuelle ; unité d'isolation."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    name = models.CharField(max_length=200)
    slug = models.CharField(max_length=100)
    legal_name = models.CharField(max_length=250, null=True, blank=True)
    status = models.CharField(max_length=24, choices=[('pending', 'pending'), ('provisioning', 'provisioning'), ('ready', 'ready'), ('suspended', 'suspended'), ('closed', 'closed')])
    timezone = models.CharField(max_length=64)
    default_locale = models.CharField(max_length=12, default='fr')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "tenants"


class TenantDomain(models.Model):
    """Noms d'hôte autorisés d'un client."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    tenant = models.ForeignKey("Tenant", models.DO_NOTHING, db_column='tenant_id', related_name='+')
    hostname = models.CharField(max_length=253)
    kind = models.CharField(max_length=20, choices=[('platform', 'platform'), ('custom', 'custom')])
    verification_state = models.CharField(max_length=20, choices=[('pending', 'pending'), ('verified', 'verified'), ('failed', 'failed')])
    tls_state = models.CharField(max_length=20, choices=[('pending', 'pending'), ('issued', 'issued'), ('failed', 'failed')])
    is_primary = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "tenant_domains"


class TenantBranding(models.Model):
    """Identité visuelle simple active (MVP)."""
    tenant = models.OneToOneField("Tenant", models.DO_NOTHING, primary_key=True, db_column='tenant_id', related_name='+')
    display_name = models.CharField(max_length=200)
    logo_asset_key = models.CharField(max_length=512, null=True, blank=True)
    login_background_asset_key = models.CharField(max_length=512, null=True, blank=True)
    primary_color = models.CharField(max_length=7, null=True, blank=True)
    accent_color = models.CharField(max_length=7, null=True, blank=True)
    theme_version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "tenant_branding"


class User(models.Model):
    """Comptes d'authentification globaux."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    email_normalized = models.CharField(max_length=254)
    password_hash = models.TextField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    is_platform_admin = models.BooleanField(default=False)
    mfa_state = models.CharField(max_length=16, default='disabled', choices=[('disabled', 'disabled'), ('enabled', 'enabled'), ('required', 'required')])
    last_login_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "users"


class TenantMembership(models.Model):
    """Adhésion d'un utilisateur à un client."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    tenant = models.ForeignKey("Tenant", models.DO_NOTHING, db_column='tenant_id', related_name='+')
    user = models.ForeignKey("User", models.DO_NOTHING, db_column='user_id', related_name='+')
    status = models.CharField(max_length=16, choices=[('invited', 'invited'), ('active', 'active'), ('revoked', 'revoked')])
    joined_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "tenant_memberships"


class TenantInvitation(models.Model):
    """Invitation sécurisée, y compris celle du premier administrateur."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    tenant = models.ForeignKey("Tenant", models.DO_NOTHING, db_column='tenant_id', related_name='+')
    email_normalized = models.CharField(max_length=254)
    token_hash = models.CharField(max_length=64)
    role_code = models.CharField(max_length=80)
    scope_node_id = models.UUIDField(null=True, blank=True)
    invited_by = models.ForeignKey("User", models.DO_NOTHING, db_column='invited_by', related_name='+', null=True, blank=True)
    expires_at = models.DateTimeField()
    accepted_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "tenant_invitations"


class DatabaseCluster(models.Model):
    """Serveurs PostgreSQL disponibles."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    name = models.CharField(max_length=100)
    endpoint_ref = models.CharField(max_length=255)
    region = models.CharField(max_length=80, null=True, blank=True)
    status = models.CharField(max_length=16, choices=[('accepting', 'accepting'), ('draining', 'draining'), ('offline', 'offline')])
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "database_clusters"


class TenantDatabase(models.Model):
    """Emplacement de la base d'un client, avec historique."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    tenant = models.ForeignKey("Tenant", models.DO_NOTHING, db_column='tenant_id', related_name='+')
    cluster = models.ForeignKey("DatabaseCluster", models.DO_NOTHING, db_column='cluster_id', related_name='+')
    database_name = models.CharField(max_length=128)
    secret_ref = models.CharField(max_length=512)
    schema_release = models.CharField(max_length=80)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "tenant_databases"


class ModuleCatalog(models.Model):
    """Modules commercialisables."""
    code = models.CharField(max_length=64, primary_key=True)
    name = models.CharField(max_length=120)
    api_version = models.CharField(max_length=24)
    lifecycle = models.CharField(max_length=16, choices=[('planned', 'planned'), ('beta', 'beta'), ('stable', 'stable'), ('deprecated', 'deprecated')])
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "module_catalog"


class TenantModuleEntitlement(models.Model):
    """Droit d'un client sur un module."""
    pk = models.CompositePrimaryKey('tenant_id', 'module_id')
    tenant = models.ForeignKey("Tenant", models.DO_NOTHING, db_column='tenant_id', related_name='+')
    module = models.ForeignKey("ModuleCatalog", models.DO_NOTHING, db_column='module_code', related_name='+')
    enabled = models.BooleanField(default=False)
    effective_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        managed = False
        db_table = "tenant_module_entitlements"


class ProvisioningJob(models.Model):
    """Opérations de création, suspension ou déplacement."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    tenant = models.ForeignKey("Tenant", models.DO_NOTHING, db_column='tenant_id', related_name='+')
    job_type = models.CharField(max_length=20, choices=[('create', 'create'), ('suspend', 'suspend'), ('move', 'move'), ('close', 'close')])
    idempotency_key = models.CharField(max_length=120)
    state = models.CharField(max_length=16, choices=[('queued', 'queued'), ('running', 'running'), ('failed', 'failed'), ('retryable', 'retryable'), ('done', 'done')])
    step = models.CharField(max_length=60, null=True, blank=True)
    attempts = models.SmallIntegerField(default=0, validators=[MinValueValidator(0)])
    failure_detail = models.TextField(null=True, blank=True)
    started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "provisioning_jobs"


class SchemaDeployment(models.Model):
    """Déploiement d'une version de schéma sur une base."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    tenant_database = models.ForeignKey("TenantDatabase", models.DO_NOTHING, db_column='tenant_database_id', related_name='+')
    release_tag = models.CharField(max_length=80)
    state = models.CharField(max_length=16, choices=[('queued', 'queued'), ('running', 'running'), ('ok', 'ok'), ('failed', 'failed')])
    attempt = models.SmallIntegerField(default=1, validators=[MinValueValidator(1)])
    started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    error_detail = models.TextField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "schema_deployments"


class ControlAuditEvent(models.Model):
    """Journal du Super Admin, en ajout seul."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    tenant = models.ForeignKey("Tenant", models.DO_NOTHING, db_column='tenant_id', related_name='+', null=True, blank=True)
    actor_user = models.ForeignKey("User", models.DO_NOTHING, db_column='actor_user_id', related_name='+', null=True, blank=True)
    action = models.CharField(max_length=90)
    details = models.JSONField(default=dict)
    occurred_at = models.DateTimeField(default=timezone.now)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "control_audit_events"
