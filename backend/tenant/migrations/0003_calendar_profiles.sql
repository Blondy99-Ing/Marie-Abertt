CREATE TABLE calendar_policy_programs (
  policy_id uuid NOT NULL REFERENCES calendar_policies(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  PRIMARY KEY (policy_id, program_id)
);

CREATE TABLE calendar_time_slot_modalities (
  slot_id uuid NOT NULL REFERENCES calendar_time_slots(id) ON DELETE CASCADE,
  modality_id uuid NOT NULL REFERENCES teaching_modalities(id) ON DELETE CASCADE,
  PRIMARY KEY (slot_id, modality_id)
);

CREATE INDEX ON calendar_policy_programs (program_id);
CREATE INDEX ON calendar_time_slot_modalities (modality_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON calendar_policy_programs, calendar_time_slot_modalities TO eduplan_app;
