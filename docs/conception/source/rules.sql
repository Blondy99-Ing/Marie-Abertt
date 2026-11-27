-- EduPlan 4.2 : règles que de simples contraintes ne peuvent pas exprimer (base tenant).

-- R1. Une ressource réservable est créée avec l'enseignant, la salle ou le groupe élémentaire.
CREATE FUNCTION trg_create_resource() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'teachers' THEN
    INSERT INTO schedulable_resources(kind, teacher_id) VALUES ('teacher', NEW.id);
  ELSIF TG_TABLE_NAME = 'rooms' THEN
    INSERT INTO schedulable_resources(kind, room_id) VALUES ('room', NEW.id);
  ELSE
    INSERT INTO schedulable_resources(kind, atomic_group_id) VALUES ('atomic_group', NEW.id);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER teachers_resource AFTER INSERT ON teachers FOR EACH ROW EXECUTE FUNCTION trg_create_resource();
CREATE TRIGGER rooms_resource AFTER INSERT ON rooms FOR EACH ROW EXECUTE FUNCTION trg_create_resource();
CREATE TRIGGER atomic_groups_resource AFTER INSERT ON atomic_groups FOR EACH ROW EXECUTE FUNCTION trg_create_resource();

-- R2. Arbre : pas de cycle, racine ni déplacée ni supprimée.
CREATE FUNCTION trg_tree() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_root THEN RAISE EXCEPTION 'La racine ne peut pas être supprimée' USING ERRCODE='P0001'; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.is_root <> NEW.is_root THEN
    RAISE EXCEPTION 'Le statut de racine est immuable' USING ERRCODE='P0001';
  END IF;
  IF NEW.parent_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.parent_id IS DISTINCT FROM OLD.parent_id) THEN
    PERFORM pg_advisory_xact_lock(hashtext('organization_nodes'));
    IF EXISTS (
      WITH RECURSIVE up AS (
        SELECT id, parent_id FROM organization_nodes WHERE id = NEW.parent_id
        UNION SELECT n.id, n.parent_id FROM organization_nodes n JOIN up ON n.id = up.parent_id)
      SELECT 1 FROM up WHERE id = NEW.id) THEN
      RAISE EXCEPTION 'Cycle dans l''arborescence' USING ERRCODE='P0001';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER nodes_tree BEFORE INSERT OR UPDATE OR DELETE ON organization_nodes FOR EACH ROW EXECUTE FUNCTION trg_tree();

-- R3. Maquette publiée : contenu figé ; seul le passage à « retired » est permis.
CREATE FUNCTION trg_program_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r jsonb; st text;
BEGIN
  FOREACH r IN ARRAY (CASE TG_OP WHEN 'INSERT' THEN ARRAY[to_jsonb(NEW)]
                                 WHEN 'DELETE' THEN ARRAY[to_jsonb(OLD)]
                                 ELSE ARRAY[to_jsonb(OLD), to_jsonb(NEW)] END) LOOP
    CASE TG_TABLE_NAME
      WHEN 'curriculum_semesters' THEN
        SELECT status INTO st FROM program_versions WHERE id = (r->>'program_version_id')::uuid;
      WHEN 'curriculum_units' THEN
        SELECT v.status INTO st FROM curriculum_semesters s JOIN program_versions v ON v.id=s.program_version_id WHERE s.id = (r->>'curriculum_semester_id')::uuid;
      WHEN 'curriculum_courses' THEN
        SELECT v.status INTO st FROM curriculum_units u JOIN curriculum_semesters s ON s.id=u.curriculum_semester_id JOIN program_versions v ON v.id=s.program_version_id WHERE u.id = (r->>'unit_id')::uuid;
      WHEN 'course_requirements' THEN
        SELECT v.status INTO st FROM curriculum_courses c JOIN curriculum_units u ON u.id=c.unit_id JOIN curriculum_semesters s ON s.id=u.curriculum_semester_id JOIN program_versions v ON v.id=s.program_version_id WHERE c.id = (r->>'curriculum_course_id')::uuid;
      ELSE
        SELECT v.status INTO st FROM course_requirements q JOIN curriculum_courses c ON c.id=q.curriculum_course_id JOIN curriculum_units u ON u.id=c.unit_id JOIN curriculum_semesters s ON s.id=u.curriculum_semester_id JOIN program_versions v ON v.id=s.program_version_id WHERE q.id = (r->>'course_requirement_id')::uuid;
    END CASE;
    IF st IN ('published','retired') THEN
      RAISE EXCEPTION 'Maquette publiée : créez une nouvelle version' USING ERRCODE='P0001';
    END IF;
  END LOOP;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE FUNCTION trg_program_version_state() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN RAISE EXCEPTION 'Maquette publiée : suppression interdite' USING ERRCODE='P0001'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.status <> 'draft' AND (NEW.program_id, NEW.version_no) IS DISTINCT FROM (OLD.program_id, OLD.version_no)
     OR (OLD.status, NEW.status) IN (('published','draft'),('retired','draft'),('retired','published')) THEN
    RAISE EXCEPTION 'Maquette publiée : retour en arrière interdit' USING ERRCODE='P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER program_versions_state BEFORE UPDATE OR DELETE ON program_versions FOR EACH ROW EXECUTE FUNCTION trg_program_version_state();
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['curriculum_semesters','curriculum_units','curriculum_courses','course_requirements','requirement_equipment','requirement_room_types'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION trg_program_frozen()', t||'_frozen', t);
  END LOOP; END $$;

-- R4. Couverture : matière, modalité et semestre du besoin et de l'exigence concordent.
CREATE FUNCTION trg_coverage() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM teaching_demands d, course_requirements q
      JOIN curriculum_courses c ON c.id = q.curriculum_course_id
      JOIN curriculum_units u ON u.id = c.unit_id, curriculum_term_offerings o
    WHERE d.id = NEW.demand_id AND q.id = NEW.course_requirement_id AND o.id = NEW.offering_id
      AND q.modality_id = d.modality_id AND c.course_id = d.course_id
      AND u.curriculum_semester_id = o.curriculum_semester_id) THEN
    RAISE EXCEPTION 'Besoin, exigence et ouverture incohérents' USING ERRCODE='P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER coverage_check BEFORE INSERT OR UPDATE ON demand_coverages FOR EACH ROW EXECUTE FUNCTION trg_coverage();

-- R5. Un besoin « prêt » a des groupes, une couverture, et chaque groupe relève d'une promotion couverte.
CREATE FUNCTION trg_demand_ready() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.course_id, NEW.modality_id) IS DISTINCT FROM (OLD.course_id, OLD.modality_id)
     AND EXISTS (SELECT 1 FROM demand_coverages WHERE demand_id = NEW.id) THEN
    RAISE EXCEPTION 'Matière et modalité figées dès qu''une couverture existe' USING ERRCODE='P0001';
  END IF;
  IF NEW.status = 'ready' AND OLD.status <> 'ready' THEN
    IF NOT EXISTS (SELECT 1 FROM demand_coverages WHERE demand_id = NEW.id) THEN
      RAISE EXCEPTION 'Besoin sans couverture' USING ERRCODE='P0001';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM teaching_demand_groups g JOIN teaching_group_members m USING (teaching_group_id) WHERE g.demand_id = NEW.id) THEN
      RAISE EXCEPTION 'Besoin sans groupe' USING ERRCODE='P0001';
    END IF;
    IF EXISTS (
      SELECT 1 FROM teaching_demand_groups g JOIN teaching_group_members m USING (teaching_group_id) JOIN atomic_groups a ON a.id = m.atomic_group_id
      WHERE g.demand_id = NEW.id AND a.cohort_id NOT IN (
        SELECT o.cohort_id FROM demand_coverages c JOIN curriculum_term_offerings o ON o.id = c.offering_id WHERE c.demand_id = NEW.id)) THEN
      RAISE EXCEPTION 'Groupe hors des promotions couvertes' USING ERRCODE='P0001';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER demand_ready BEFORE UPDATE ON teaching_demands FOR EACH ROW EXECUTE FUNCTION trg_demand_ready();

-- R6. Phase incluse dans sa période.
CREATE FUNCTION trg_phase() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM planning_periods p WHERE p.id = NEW.period_id AND NEW.starts_on >= p.starts_on AND NEW.ends_on <= p.ends_on) THEN
    RAISE EXCEPTION 'Phase hors de sa période' USING ERRCODE='P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER phase_in_period BEFORE INSERT OR UPDATE ON planning_phases FOR EACH ROW EXECUTE FUNCTION trg_phase();

-- R7. Version publiée ou remplacée : contenu figé. Contrôle par lot (table de transition x), rapide sur de gros volumes.
CREATE FUNCTION trg_frozen_by_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM x JOIN timetable_versions v ON v.id = x.version_id WHERE v.state IN ('published','superseded')) THEN
    RAISE EXCEPTION 'Version publiée : créez une nouvelle version' USING ERRCODE='P0001';
  END IF; RETURN NULL;
END $$;
CREATE FUNCTION trg_frozen_by_occurrence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM x JOIN course_occurrences o ON o.id = x.occurrence_id JOIN timetable_versions v ON v.id = o.version_id WHERE v.state IN ('published','superseded')) THEN
    RAISE EXCEPTION 'Version publiée : créez une nouvelle version' USING ERRCODE='P0001';
  END IF; RETURN NULL;
END $$;
CREATE FUNCTION trg_frozen_by_series() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM x JOIN session_series r ON r.id = x.series_id JOIN timetable_versions v ON v.id = r.version_id WHERE v.state IN ('published','superseded')) THEN
    RAISE EXCEPTION 'Version publiée : créez une nouvelle version' USING ERRCODE='P0001';
  END IF; RETURN NULL;
END $$;
DO $$ DECLARE r record; e record; BEGIN
  FOR r IN SELECT * FROM (VALUES ('session_series','version'),('course_occurrences','version'),('series_groups','series'),('series_resources','series'),('occurrence_groups','occurrence'),('occurrence_resources','occurrence')) t(tab,k) LOOP
    FOR e IN SELECT * FROM (VALUES ('ins','INSERT','NEW'),('del','DELETE','OLD'),('upo','UPDATE','OLD'),('upn','UPDATE','NEW')) t(n,op,tt) LOOP
      EXECUTE format('CREATE TRIGGER %I AFTER %s ON %I REFERENCING %s TABLE AS x FOR EACH STATEMENT EXECUTE FUNCTION %I()', r.tab||'_frozen_'||e.n, e.op, r.tab, e.tt, 'trg_frozen_by_'||r.k);
    END LOOP;
  END LOOP; END $$;

-- R8. Transitions d'état d'une version ; la publication passe par publish_version().
CREATE FUNCTION trg_version_state() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.state IN ('published','superseded') THEN RAISE EXCEPTION 'Version publiée : suppression interdite' USING ERRCODE='P0001'; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'draft' THEN RAISE EXCEPTION 'Une version naît en brouillon' USING ERRCODE='P0001'; END IF;
    RETURN NEW;
  END IF;
  IF OLD.state IN ('published','superseded') AND
     (NEW.campaign_id, NEW.version_no, NEW.run_id, NEW.based_on_version_id, NEW.published_at) IS DISTINCT FROM
     (OLD.campaign_id, OLD.version_no, OLD.run_id, OLD.based_on_version_id, OLD.published_at) THEN
    RAISE EXCEPTION 'Version publiée : attributs figés' USING ERRCODE='P0001';
  END IF;
  IF NEW.state <> OLD.state THEN
    IF (OLD.state, NEW.state) NOT IN (('draft','submitted'),('submitted','approved'),('submitted','rejected'),('submitted','draft'),
       ('rejected','draft'),('approved','draft'),('approved','published'),('published','superseded')) THEN
      RAISE EXCEPTION 'Transition interdite : % vers %', OLD.state, NEW.state USING ERRCODE='P0001';
    END IF;
    IF NEW.state IN ('published','superseded') AND (current_setting('eduplan.publishing', true) IS DISTINCT FROM 'on'
       OR current_user <> (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = 'timetable_versions'::regclass)) THEN
      RAISE EXCEPTION 'Publication réservée à publish_version()' USING ERRCODE='P0001';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER versions_state BEFORE INSERT OR UPDATE OR DELETE ON timetable_versions FOR EACH ROW EXECUTE FUNCTION trg_version_state();

-- R9. Placement, séance et série appartiennent à la même campagne et à la même version.
CREATE FUNCTION trg_occurrence_campaign() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM x JOIN timetable_versions v ON v.id = x.version_id JOIN session_identities s ON s.id = x.session_id WHERE s.campaign_id <> v.campaign_id) THEN
    RAISE EXCEPTION 'Séance et version de campagnes différentes' USING ERRCODE='P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM x JOIN session_series r ON r.id = x.series_id WHERE r.version_id <> x.version_id) THEN
    RAISE EXCEPTION 'Série d''une autre version' USING ERRCODE='P0001';
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER occurrence_campaign_ins AFTER INSERT ON course_occurrences REFERENCING NEW TABLE AS x FOR EACH STATEMENT EXECUTE FUNCTION trg_occurrence_campaign();
CREATE TRIGGER occurrence_campaign_upd AFTER UPDATE ON course_occurrences REFERENCING NEW TABLE AS x FOR EACH STATEMENT EXECUTE FUNCTION trg_occurrence_campaign();

-- R10. Registre : horaire conforme au placement, aucune indisponibilité déclarée ; une ligne ne peut qu'être libérée.
CREATE FUNCTION trg_reservation_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.resource_id, NEW.occupied_range, NEW.session_id, NEW.source_occurrence_id, NEW.block_id) IS DISTINCT FROM
     (OLD.resource_id, OLD.occupied_range, OLD.session_id, OLD.source_occurrence_id, OLD.block_id) OR (OLD.status='released' AND NEW.status='active') THEN
    RAISE EXCEPTION 'Une réservation ne peut qu''être libérée' USING ERRCODE='P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER reservations_update BEFORE UPDATE ON active_resource_reservations FOR EACH ROW EXECUTE FUNCTION trg_reservation_update();
CREATE FUNCTION trg_reservation_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM x JOIN course_occurrences o ON o.id = x.source_occurrence_id WHERE o.status <> 'planned' OR tstzrange(o.starts_at, o.ends_at) <> x.occupied_range) THEN
    RAISE EXCEPTION 'Horaire différent du placement' USING ERRCODE='P0001';
  END IF;
  -- sérialise avec resource_blocks, dans un ordre stable, puis relit les indisponibilités validées
  PERFORM 1 FROM schedulable_resources WHERE id IN (SELECT resource_id FROM x) ORDER BY id FOR NO KEY UPDATE;
  IF EXISTS (SELECT 1 FROM x JOIN resource_blocks b ON b.resource_id = x.resource_id AND b.state <> 'cancelled' AND b.occupied_range && x.occupied_range WHERE x.session_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Ressource indisponible (absence, maintenance ou fermeture)' USING ERRCODE='23P01';
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER reservations_insert AFTER INSERT ON active_resource_reservations REFERENCING NEW TABLE AS x FOR EACH STATEMENT EXECUTE FUNCTION trg_reservation_insert();

-- R11. Une indisponibilité effective occupe le registre ; annulée, elle le libère.
CREATE FUNCTION trg_block() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM schedulable_resources WHERE id = NEW.resource_id FOR NO KEY UPDATE;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.state = 'cancelled' OR (OLD.state <> 'declared' AND (NEW.resource_id, NEW.occupied_range) IS DISTINCT FROM (OLD.resource_id, OLD.occupied_range)) THEN
      RAISE EXCEPTION 'Indisponibilité figée : annulez-la et créez-en une autre' USING ERRCODE='P0001';
    END IF;
    IF OLD.state = 'active' AND NEW.state <> 'active' THEN
      UPDATE active_resource_reservations SET status='released', released_at=now() WHERE block_id = NEW.id AND status='active';
    END IF;
  END IF;
  IF NEW.state = 'active' AND (TG_OP = 'INSERT' OR OLD.state <> 'active') THEN
    INSERT INTO active_resource_reservations(resource_id, occupied_range, block_id) VALUES (NEW.resource_id, NEW.occupied_range, NEW.id);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER blocks_project AFTER INSERT OR UPDATE ON resource_blocks FOR EACH ROW EXECUTE FUNCTION trg_block();

-- R12. Journaux en ajout seul.
CREATE FUNCTION trg_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Journal en ajout seul' USING ERRCODE='P0001'; END $$;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['tenant_audit_events','organization_node_events','publication_events'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION trg_append_only()', t||'_ro', t);
  END LOOP; END $$;

-- R13. Composition d'un groupe de cours figée tant qu'une version officielle l'utilise.
CREATE FUNCTION trg_group_members() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM occurrence_groups g JOIN course_occurrences o ON o.id = g.occurrence_id JOIN timetable_versions v ON v.id = o.version_id
             WHERE v.state = 'published' AND g.teaching_group_id IN (NEW.teaching_group_id, OLD.teaching_group_id)) THEN
    RAISE EXCEPTION 'Groupe utilisé par un emploi du temps publié : créez un autre groupe' USING ERRCODE='P0001';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER group_members_frozen BEFORE INSERT OR UPDATE OR DELETE ON teaching_group_members FOR EACH ROW EXECUTE FUNCTION trg_group_members();

-- R14. Date d'effet d'une campagne : dans sa période.
CREATE FUNCTION trg_campaign_effective() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.effective_from IS NOT NULL AND NOT EXISTS (SELECT 1 FROM planning_periods p WHERE p.id = NEW.period_id AND NEW.effective_from BETWEEN p.starts_on AND p.ends_on) THEN
    RAISE EXCEPTION 'Date d''effet hors de la période' USING ERRCODE='P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER campaign_effective BEFORE INSERT OR UPDATE ON planning_campaigns FOR EACH ROW EXECUTE FUNCTION trg_campaign_effective();

-- F1. Dates d'une série (semaine simple, A/B ou n semaines), hors fermetures.
CREATE FUNCTION expand_series(p_series uuid, p_closed tstzmultirange DEFAULT '{}') RETURNS TABLE(starts_at timestamptz, ends_at timestamptz)
LANGUAGE sql STABLE AS $$
  SELECT x.s, x.s + make_interval(mins => r.duration_minutes)
  FROM session_series r
  CROSS JOIN LATERAL generate_series(r.starts_on::timestamp, r.ends_on::timestamp, interval '1 day') d
  CROSS JOIN LATERAL (SELECT (d::date + r.local_start_time) AT TIME ZONE r.timezone AS s) x
  WHERE r.id = p_series
    AND (r.frequency = 'one_time' OR (
         extract(isodow FROM d) = r.weekday
         AND mod((date_trunc('week', d)::date - date_trunc('week', r.anchor_date::timestamp)::date) / 7, r.week_interval::int) = 0))
    AND NOT (p_closed && tstzrange(x.s, x.s + make_interval(mins => r.duration_minutes)))
$$;

-- F2. Ressources voulues par une version : enseignants, salles, et TOUS les groupes élémentaires.
CREATE FUNCTION version_resources(p_version uuid) RETURNS TABLE(occurrence_id uuid, session_id uuid, resource_id uuid, occupied_range tstzrange)
LANGUAGE sql STABLE AS $$
  SELECT o.id, o.session_id, r.resource_id, tstzrange(o.starts_at, o.ends_at)
  FROM course_occurrences o JOIN occurrence_resources r ON r.occurrence_id = o.id
  WHERE o.version_id = p_version AND o.status = 'planned'
  UNION
  SELECT o.id, o.session_id, s.id, tstzrange(o.starts_at, o.ends_at)
  FROM course_occurrences o JOIN occurrence_groups g ON g.occurrence_id = o.id
    JOIN teaching_group_members m ON m.teaching_group_id = g.teaching_group_id
    JOIN schedulable_resources s ON s.atomic_group_id = m.atomic_group_id
  WHERE o.version_id = p_version AND o.status = 'planned'
$$;

-- F3. Publication différentielle et atomique. p_now n'est passé que par les tests.
CREATE FUNCTION publish_version(p_version uuid, p_actor uuid, p_now timestamptz DEFAULT now()) RETURNS publication_events LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v timetable_versions; prev uuid; ev publication_events; n_keep int; n_rel int; n_add int;
BEGIN
  SELECT * INTO v FROM timetable_versions WHERE id = p_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'Version inconnue' USING ERRCODE='P0001'; END IF;
  PERFORM 1 FROM planning_campaigns WHERE id = v.campaign_id FOR UPDATE;
  SELECT * INTO v FROM timetable_versions WHERE id = p_version FOR UPDATE;
  IF v.state <> 'approved' THEN RAISE EXCEPTION 'Version non approuvée' USING ERRCODE='P0001'; END IF;
  SELECT id INTO prev FROM timetable_versions WHERE campaign_id = v.campaign_id AND state = 'published';
  IF v.based_on_version_id IS DISTINCT FROM prev THEN
    RAISE EXCEPTION 'Version périmée : une autre version a été publiée entre-temps' USING ERRCODE='P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM approval_steps WHERE version_id = p_version)
     OR EXISTS (SELECT 1 FROM approval_steps WHERE version_id = p_version AND decision <> 'approved') THEN
    RAISE EXCEPTION 'Approbations incomplètes' USING ERRCODE='P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM planning_conflicts WHERE version_id = p_version AND severity='error' AND resolved_at IS NULL) THEN
    RAISE EXCEPTION 'Conflits bloquants non résolus' USING ERRCODE='P0001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM course_occurrences o JOIN session_identities s ON s.id=o.session_id JOIN teaching_demands d ON d.id=s.demand_id JOIN teaching_modalities m ON m.id=d.modality_id
    WHERE o.version_id = p_version AND o.status='planned' AND (
      NOT EXISTS (SELECT 1 FROM occurrence_resources r JOIN schedulable_resources x ON x.id=r.resource_id WHERE r.occurrence_id=o.id AND x.kind='teacher' AND r.role='lead')
      OR (m.requires_room AND NOT EXISTS (SELECT 1 FROM occurrence_resources r JOIN schedulable_resources x ON x.id=r.resource_id WHERE r.occurrence_id=o.id AND x.kind='room' AND r.role='room'))
      OR NOT EXISTS (SELECT 1 FROM occurrence_groups g JOIN teaching_group_members gm USING (teaching_group_id) WHERE g.occurrence_id=o.id))) THEN
    RAISE EXCEPTION 'Séance sans enseignant, salle ou groupe' USING ERRCODE='P0001';
  END IF;

  CREATE TEMP TABLE _want ON COMMIT DROP AS SELECT * FROM version_resources(p_version);
  CREATE TEMP TABLE _have ON COMMIT DROP AS
    SELECT a.id, a.session_id, a.resource_id, a.occupied_range FROM active_resource_reservations a JOIN session_identities s ON s.id = a.session_id
    WHERE s.campaign_id = v.campaign_id AND a.status='active';
  ANALYZE _want; ANALYZE _have;

  -- Le passé et le réalisé sont intouchables : ni retrait, ni modification, ni ajout rétroactif.
  IF EXISTS (
    SELECT 1 FROM _have h JOIN session_identities s ON s.id=h.session_id
    WHERE (lower(h.occupied_range) <= p_now OR s.execution_status <> 'planned')
      AND NOT EXISTS (SELECT 1 FROM _want w WHERE (w.session_id, w.resource_id, w.occupied_range) = (h.session_id, h.resource_id, h.occupied_range)))
  OR EXISTS (
    SELECT 1 FROM _want w
    WHERE lower(w.occupied_range) <= p_now
      AND NOT EXISTS (SELECT 1 FROM _have h WHERE (h.session_id, h.resource_id, h.occupied_range) = (w.session_id, w.resource_id, w.occupied_range))) THEN
    RAISE EXCEPTION 'Séance passée ou réalisée modifiée' USING ERRCODE='P0001';
  END IF;

  UPDATE active_resource_reservations a SET status='released', released_at=now() FROM _have h
  WHERE a.id = h.id AND NOT EXISTS (SELECT 1 FROM _want w WHERE (w.session_id, w.resource_id, w.occupied_range) = (h.session_id, h.resource_id, h.occupied_range));
  GET DIAGNOSTICS n_rel = ROW_COUNT;
  INSERT INTO active_resource_reservations(resource_id, occupied_range, session_id, source_occurrence_id)
  SELECT w.resource_id, w.occupied_range, w.session_id, w.occurrence_id FROM _want w
  WHERE NOT EXISTS (SELECT 1 FROM _have h WHERE (h.session_id, h.resource_id, h.occupied_range) = (w.session_id, w.resource_id, w.occupied_range))
  ORDER BY w.resource_id, w.occupied_range;   -- ordre stable : évite les interblocages
  GET DIAGNOSTICS n_add = ROW_COUNT;
  n_keep := (SELECT count(*) FROM _have) - n_rel;

  PERFORM set_config('eduplan.publishing', 'on', true);
  UPDATE timetable_versions SET state='superseded' WHERE id = prev;
  UPDATE timetable_versions SET state='published', published_at=now() WHERE id = p_version;
  PERFORM set_config('eduplan.publishing', 'off', true);
  INSERT INTO publication_events(version_id, previous_version_id, actor_user_id, kept_count, released_count, added_count)
  VALUES (p_version, prev, p_actor, n_keep, n_rel, n_add) RETURNING * INTO ev;
  INSERT INTO tenant_outbox_events(event_type, aggregate_id, payload)
  VALUES ('planning.timetable.published.v1', p_version, jsonb_build_object('previous', prev, 'added', n_add, 'released', n_rel));
  DROP TABLE _want; DROP TABLE _have;
  RETURN ev;
END $$;

-- F4. Nouvelle version de travail : copie la version officielle, sans changer l'identité des séances.
CREATE FUNCTION fork_version(p_from uuid, p_actor uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE nv uuid;
BEGIN
  INSERT INTO timetable_versions(campaign_id, version_no, based_on_version_id, created_by)
  SELECT campaign_id, (SELECT max(version_no)+1 FROM timetable_versions x WHERE x.campaign_id=t.campaign_id), id, p_actor FROM timetable_versions t WHERE id = p_from RETURNING id INTO nv;
  CREATE TEMP TABLE _s ON COMMIT DROP AS SELECT id AS old, gen_random_uuid() AS new FROM session_series WHERE version_id = p_from;
  INSERT INTO session_series(id, version_id, demand_id, frequency, week_interval, anchor_date, weekday, starts_on, ends_on, local_start_time, duration_minutes, timezone, is_locked)
  SELECT m.new, nv, s.demand_id, s.frequency, s.week_interval, s.anchor_date, s.weekday, s.starts_on, s.ends_on, s.local_start_time, s.duration_minutes, s.timezone, s.is_locked FROM session_series s JOIN _s m ON m.old=s.id;
  INSERT INTO series_groups SELECT m.new, g.teaching_group_id FROM series_groups g JOIN _s m ON m.old=g.series_id;
  INSERT INTO series_resources SELECT m.new, r.resource_id, r.role FROM series_resources r JOIN _s m ON m.old=r.series_id;
  CREATE TEMP TABLE _o ON COMMIT DROP AS SELECT id AS old, gen_random_uuid() AS new FROM course_occurrences WHERE version_id = p_from;
  INSERT INTO course_occurrences(id, version_id, session_id, series_id, starts_at, ends_at, status, is_locked)
  SELECT m.new, nv, o.session_id, sm.new, o.starts_at, o.ends_at, o.status, o.is_locked FROM course_occurrences o JOIN _o m ON m.old=o.id LEFT JOIN _s sm ON sm.old=o.series_id;
  INSERT INTO occurrence_groups SELECT m.new, g.teaching_group_id FROM occurrence_groups g JOIN _o m ON m.old=g.occurrence_id;
  INSERT INTO occurrence_resources SELECT m.new, r.resource_id, r.role FROM occurrence_resources r JOIN _o m ON m.old=r.occurrence_id;
  DROP TABLE _s; DROP TABLE _o;
  RETURN nv;
END $$;

-- D1. Rôle applicatif : jamais d'écriture directe dans le registre officiel ni dans les journaux.
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='eduplan_app') THEN CREATE ROLE eduplan_app NOLOGIN; END IF; END $$;
GRANT USAGE ON SCHEMA public TO eduplan_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO eduplan_app;
REVOKE INSERT, UPDATE, DELETE ON active_resource_reservations, publication_events FROM eduplan_app;
REVOKE UPDATE, DELETE ON tenant_audit_events, organization_node_events FROM eduplan_app;
REVOKE EXECUTE ON FUNCTION publish_version(uuid, uuid, timestamptz), fork_version(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION publish_version(uuid, uuid, timestamptz), fork_version(uuid, uuid) TO eduplan_app;
