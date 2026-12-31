-- Une demande de changement connaît la version de travail qui la prépare, garde la séance d'origine et peut être retirée.
ALTER TABLE change_requests ADD COLUMN draft_version_id uuid REFERENCES timetable_versions(id) ON DELETE RESTRICT;
ALTER TABLE change_requests ADD COLUMN snapshot jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE change_requests DROP CONSTRAINT change_requests_status_check;
ALTER TABLE change_requests ADD CHECK (status IN ('draft', 'submitted', 'approved', 'rejected', 'applied', 'withdrawn'));
CREATE INDEX ON change_requests (draft_version_id);
