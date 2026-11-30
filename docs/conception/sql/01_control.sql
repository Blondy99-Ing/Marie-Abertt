-- EduPlan 4.2 : base control. Fichier généré par source/build_sql.py ; modifier schema.dsl.

BEGIN;

-- Organisation cliente contractuelle ; unité d'isolation.
CREATE TABLE tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(200) NOT NULL,
  slug varchar(100) NOT NULL,
  legal_name varchar(250),
  status varchar(24) NOT NULL CHECK (status IN ('pending', 'provisioning', 'ready', 'suspended', 'closed')),
  timezone varchar(64) NOT NULL,
  default_locale varchar(12) NOT NULL DEFAULT 'fr',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Noms d'hôte autorisés d'un client.
CREATE TABLE tenant_domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  hostname varchar(253) NOT NULL,
  kind varchar(20) NOT NULL CHECK (kind IN ('platform', 'custom')),
  verification_state varchar(20) NOT NULL CHECK (verification_state IN ('pending', 'verified', 'failed')),
  tls_state varchar(20) NOT NULL CHECK (tls_state IN ('pending', 'issued', 'failed')),
  is_primary boolean NOT NULL DEFAULT false,
  CHECK (hostname = lower(hostname)),
  CHECK (NOT is_primary OR (verification_state='verified' AND tls_state='issued')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Identité visuelle simple active (MVP).
CREATE TABLE tenant_branding (
  tenant_id uuid PRIMARY KEY,
  display_name varchar(200) NOT NULL,
  logo_asset_key varchar(512),
  login_background_asset_key varchar(512),
  primary_color char(7),
  accent_color char(7),
  theme_version integer NOT NULL DEFAULT 1,
  CHECK (primary_color ~ '^#[0-9A-Fa-f]{6}$' AND accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Comptes d'authentification globaux.
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email_normalized varchar(254) NOT NULL,
  password_hash text,
  is_active boolean NOT NULL DEFAULT true,
  is_platform_admin boolean NOT NULL DEFAULT false,
  mfa_state varchar(16) NOT NULL DEFAULT 'disabled' CHECK (mfa_state IN ('disabled', 'enabled', 'required')),
  last_login_at timestamptz,
  CHECK (email_normalized = lower(email_normalized)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Adhésion d'un utilisateur à un client.
CREATE TABLE tenant_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  status varchar(16) NOT NULL CHECK (status IN ('invited', 'active', 'revoked')),
  joined_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Invitation sécurisée, y compris celle du premier administrateur.
CREATE TABLE tenant_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  email_normalized varchar(254) NOT NULL,
  token_hash char(64) NOT NULL,
  role_code varchar(80) NOT NULL,
  scope_node_id uuid,
  invited_by uuid,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Serveurs PostgreSQL disponibles.
CREATE TABLE database_clusters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(100) NOT NULL,
  endpoint_ref varchar(255) NOT NULL,
  region varchar(80),
  status varchar(16) NOT NULL CHECK (status IN ('accepting', 'draining', 'offline')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Emplacement de la base d'un client, avec historique.
CREATE TABLE tenant_databases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  cluster_id uuid NOT NULL,
  database_name varchar(128) NOT NULL,
  secret_ref varchar(512) NOT NULL,
  schema_release varchar(80) NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Modules commercialisables.
CREATE TABLE module_catalog (
  code varchar(64) PRIMARY KEY,
  name varchar(120) NOT NULL,
  api_version varchar(24) NOT NULL,
  lifecycle varchar(16) NOT NULL CHECK (lifecycle IN ('planned', 'beta', 'stable', 'deprecated')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Droit d'un client sur un module.
CREATE TABLE tenant_module_entitlements (
  tenant_id uuid NOT NULL,
  module_code varchar(64) NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  effective_at timestamptz,
  PRIMARY KEY (tenant_id, module_code)
);
-- Opérations de création, suspension ou déplacement.
CREATE TABLE provisioning_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  job_type varchar(20) NOT NULL CHECK (job_type IN ('create', 'suspend', 'move', 'close')),
  idempotency_key varchar(120) NOT NULL,
  state varchar(16) NOT NULL CHECK (state IN ('queued', 'running', 'failed', 'retryable', 'done')),
  step varchar(60),
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts >=0),
  failure_detail text,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Déploiement d'une version de schéma sur une base.
CREATE TABLE schema_deployments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_database_id uuid NOT NULL,
  release_tag varchar(80) NOT NULL,
  state varchar(16) NOT NULL CHECK (state IN ('queued', 'running', 'ok', 'failed')),
  attempt smallint NOT NULL DEFAULT 1 CHECK (attempt >=1),
  started_at timestamptz,
  finished_at timestamptz,
  error_detail text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Journal du Super Admin, en ajout seul.
CREATE TABLE control_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid,
  actor_user_id uuid,
  action varchar(90) NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX ON tenants (lower(slug));
CREATE UNIQUE INDEX ON tenant_domains (hostname);
CREATE UNIQUE INDEX ON tenant_domains (tenant_id) WHERE is_primary;
CREATE UNIQUE INDEX ON users (email_normalized);
CREATE UNIQUE INDEX ON tenant_memberships (tenant_id, user_id);
CREATE UNIQUE INDEX ON tenant_invitations (token_hash);
CREATE UNIQUE INDEX ON database_clusters (name);
CREATE UNIQUE INDEX ON tenant_databases (tenant_id) WHERE is_active;
CREATE UNIQUE INDEX ON tenant_databases (cluster_id, database_name);
CREATE UNIQUE INDEX ON provisioning_jobs (idempotency_key);
CREATE UNIQUE INDEX ON schema_deployments (tenant_database_id, release_tag, attempt);

ALTER TABLE tenant_domains ADD FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT;
ALTER TABLE tenant_branding ADD FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE tenant_memberships ADD FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT;
ALTER TABLE tenant_memberships ADD FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE tenant_invitations ADD FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT;
ALTER TABLE tenant_invitations ADD FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE tenant_databases ADD FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT;
ALTER TABLE tenant_databases ADD FOREIGN KEY (cluster_id) REFERENCES database_clusters(id) ON DELETE RESTRICT;
ALTER TABLE tenant_module_entitlements ADD FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT;
ALTER TABLE tenant_module_entitlements ADD FOREIGN KEY (module_code) REFERENCES module_catalog(code) ON DELETE RESTRICT;
ALTER TABLE provisioning_jobs ADD FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT;
ALTER TABLE schema_deployments ADD FOREIGN KEY (tenant_database_id) REFERENCES tenant_databases(id) ON DELETE RESTRICT;
ALTER TABLE control_audit_events ADD FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT;
ALTER TABLE control_audit_events ADD FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE RESTRICT;





CREATE INDEX ON tenant_domains (tenant_id);
CREATE INDEX ON tenant_memberships (user_id);
CREATE INDEX ON tenant_invitations (tenant_id);
CREATE INDEX ON tenant_invitations (invited_by);
CREATE INDEX ON tenant_databases (tenant_id);
CREATE INDEX ON tenant_module_entitlements (module_code);
CREATE INDEX ON provisioning_jobs (state, tenant_id);
CREATE INDEX ON provisioning_jobs (tenant_id);
CREATE INDEX ON control_audit_events (tenant_id, occurred_at DESC);
CREATE INDEX ON control_audit_events (actor_user_id);

COMMIT;
