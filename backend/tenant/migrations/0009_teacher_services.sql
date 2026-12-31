-- Délai d'appel réglable par établissement, au lieu d'être écrit dans le code.
ALTER TABLE tenant_settings ADD COLUMN attendance_opens_minutes integer NOT NULL DEFAULT 15 CHECK (attendance_opens_minutes between 0 and 1440);
ALTER TABLE tenant_settings ADD COLUMN attendance_closes_minutes integer NOT NULL DEFAULT 120 CHECK (attendance_closes_minutes between 0 and 43200);
ALTER TABLE teachers ADD COLUMN availability_note varchar(500);
ALTER TABLE notification_deliveries ADD COLUMN read_at timestamptz;
CREATE INDEX ON notification_deliveries (recipient_user_id, created_at DESC);

CREATE TABLE lesson_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES session_identities(id) ON DELETE RESTRICT,
  content text NOT NULL,
  homework text,
  written_by uuid NOT NULL,
  written_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ON lesson_logs (session_id);

CREATE TABLE conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind varchar(10) NOT NULL CHECK (kind IN ('direct', 'group')),
  subject varchar(160),
  direct_key varchar(80),
  created_by uuid NOT NULL,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind='direct') = (direct_key IS NOT NULL)),
  CHECK (kind='direct' OR subject IS NOT NULL),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ON conversations (direct_key) WHERE direct_key IS NOT NULL;
CREATE INDEX ON conversations (last_message_at);

CREATE TABLE conversation_members (
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  last_read_at timestamptz,
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX ON conversation_members (user_id);

CREATE TABLE conversation_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_user_id uuid NOT NULL,
  body text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(body) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON conversation_messages (conversation_id, sent_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON lesson_logs, conversations, conversation_members, conversation_messages TO eduplan_app;

INSERT INTO permissions (code, module_code, description) VALUES
  ('messages.use', 'messages', 'Utiliser la messagerie'),
  ('messages.broadcast', 'messages', 'Écrire à un groupe de personnes') ON CONFLICT (code) DO NOTHING;
-- tout le personnel échange ; les apprenants n'y ont pas accès d'office
INSERT INTO role_permissions (role_id, permission_code)
SELECT DISTINCT role_id, 'messages.use' FROM role_permissions WHERE permission_code IN ('availability.self', 'planning.read', 'operations.manage', 'organization.manage')
UNION SELECT DISTINCT role_id, 'messages.broadcast' FROM role_permissions WHERE permission_code IN ('planning.read', 'operations.manage', 'organization.manage')
ON CONFLICT DO NOTHING;
