CREATE TABLE push_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  installation varchar(64) NOT NULL,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ON push_devices (installation);
CREATE INDEX ON push_devices (user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON push_devices TO eduplan_app;
