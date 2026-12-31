-- EduPlan 4.2 : base tenant. Fichier généré par source/build_sql.py ; modifier schema.dsl.

BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Ligne unique d'ancrage de la base.
CREATE TABLE tenant_settings (
  tenant_id uuid PRIMARY KEY,
  root_node_id uuid NOT NULL,
  locale varchar(16) NOT NULL DEFAULT 'fr',
  timezone varchar(64) NOT NULL,
  only_row boolean NOT NULL DEFAULT true,
  attendance_opens_minutes integer NOT NULL DEFAULT 15 CHECK (attendance_opens_minutes between 0 and 1440),
  attendance_closes_minutes integer NOT NULL DEFAULT 120 CHECK (attendance_closes_minutes between 0 and 43200),
  CHECK (only_row),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Types d'entité définis par le client.
CREATE TABLE organization_node_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(80) NOT NULL,
  label varchar(160) NOT NULL,
  category varchar(20) NOT NULL CHECK (category IN ('administrative', 'academic', 'mixed')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Arborescence libre ; une racine protégée.
CREATE TABLE organization_nodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id uuid,
  node_type_id uuid NOT NULL,
  code varchar(80) NOT NULL,
  name varchar(200) NOT NULL,
  description text,
  is_root boolean NOT NULL DEFAULT false,
  row_version integer NOT NULL DEFAULT 1,
  archived_at timestamptz,
  CHECK (is_root = (parent_id IS NULL)),
  CHECK (NOT is_root OR archived_at IS NULL),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Capacités métier connues du code.
CREATE TABLE capability_definitions (
  code varchar(90) PRIMARY KEY,
  module_code varchar(64) NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Activation d'une capacité sur un nœud.
CREATE TABLE node_capabilities (
  node_id uuid NOT NULL,
  capability_code varchar(90) NOT NULL,
  effect varchar(8) NOT NULL CHECK (effect IN ('allow', 'deny')),
  inherit_to_children boolean NOT NULL DEFAULT true,
  PRIMARY KEY (node_id, capability_code)
);
-- Relations parent-enfant permises.
CREATE TABLE organization_type_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_type_id uuid NOT NULL,
  child_type_id uuid NOT NULL,
  allowed boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Historique de l'arbre.
CREATE TABLE organization_node_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id uuid NOT NULL,
  actor_user_id uuid NOT NULL,
  event_type varchar(20) NOT NULL CHECK (event_type IN ('create', 'move', 'rename', 'archive', 'capability')),
  payload jsonb NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Rôles locaux.
CREATE TABLE roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(80) NOT NULL,
  label varchar(160) NOT NULL,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Actions autorisables.
CREATE TABLE permissions (
  code varchar(90) PRIMARY KEY,
  module_code varchar(64) NOT NULL,
  description varchar(250) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Permissions d'un rôle.
CREATE TABLE role_permissions (
  role_id uuid NOT NULL,
  permission_code varchar(90) NOT NULL,
  PRIMARY KEY (role_id, permission_code)
);
-- Rôle donné à un utilisateur sur un périmètre.
CREATE TABLE user_role_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  global_user_id uuid NOT NULL,
  role_id uuid NOT NULL,
  scope_node_id uuid NOT NULL,
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  granted_by uuid NOT NULL,
  CHECK (valid_until IS NULL OR valid_until > valid_from),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Journal métier, en ajout seul.
CREATE TABLE tenant_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid,
  action varchar(100) NOT NULL,
  subject_type varchar(80) NOT NULL,
  subject_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Événements à diffuser après validation.
CREATE TABLE tenant_outbox_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type varchar(100) NOT NULL,
  aggregate_id uuid NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >=0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Envois de notification.
CREATE TABLE notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outbox_event_id uuid NOT NULL,
  recipient_user_id uuid NOT NULL,
  channel varchar(16) NOT NULL CHECK (channel IN ('email', 'in_app')),
  status varchar(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >=0),
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Téléphones à prévenir quand l'application est fermée.
CREATE TABLE push_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  installation varchar(64) NOT NULL,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Années académiques.
CREATE TABLE academic_years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(30) NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  CHECK (ends_on > starts_on),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Périodes réelles d'une année.
CREATE TABLE academic_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id uuid NOT NULL,
  code varchar(40) NOT NULL,
  label varchar(100) NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  CHECK (ends_on > starts_on),
  UNIQUE (id, academic_year_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Niveaux pédagogiques.
CREATE TABLE academic_levels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(60) NOT NULL,
  label varchar(120) NOT NULL,
  sort_order integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Formations.
CREATE TABLE programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_node_id uuid NOT NULL,
  code varchar(80) NOT NULL,
  name varchar(220) NOT NULL,
  status varchar(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Maquette versionnée, figée à la publication.
CREATE TABLE program_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid NOT NULL,
  version_no integer NOT NULL CHECK (version_no >0),
  status varchar(16) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'retired')),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Semestre relatif, indépendant de toute année civile.
CREATE TABLE curriculum_semesters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_version_id uuid NOT NULL,
  semester_no smallint NOT NULL CHECK (semester_no between 1 and 20),
  label varchar(80) NOT NULL,
  level_id uuid NOT NULL,
  UNIQUE (id, program_version_id, level_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Unités d'enseignement ; le niveau vient du semestre.
CREATE TABLE curriculum_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  curriculum_semester_id uuid NOT NULL,
  code varchar(60) NOT NULL,
  title varchar(200) NOT NULL,
  credits numeric(6,2) CHECK (credits >=0),
  order_no smallint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Catalogue des matières.
CREATE TABLE courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(80) NOT NULL,
  name varchar(220) NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Matière d'une UE.
CREATE TABLE curriculum_courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id uuid NOT NULL,
  course_id uuid NOT NULL,
  coefficient numeric(8,3) CHECK (coefficient >=0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- CM, TD, TP ou autre.
CREATE TABLE teaching_modalities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(30) NOT NULL,
  name varchar(120) NOT NULL,
  requires_room boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Exigence de maquette : volume et type de salle.
CREATE TABLE course_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  curriculum_course_id uuid NOT NULL,
  modality_id uuid NOT NULL,
  required_minutes integer NOT NULL CHECK (required_minutes >0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Types de salle acceptés par une exigence ; aucun = tous.
CREATE TABLE requirement_room_types (
  course_requirement_id uuid NOT NULL,
  room_type_id uuid NOT NULL,
  PRIMARY KEY (course_requirement_id, room_type_id)
);
-- Équipements exigés.
CREATE TABLE requirement_equipment (
  course_requirement_id uuid NOT NULL,
  equipment_id uuid NOT NULL,
  min_quantity integer NOT NULL DEFAULT 1 CHECK (min_quantity >0),
  PRIMARY KEY (course_requirement_id, equipment_id)
);
-- Promotion d'une année, d'une maquette et d'un niveau.
CREATE TABLE cohorts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_node_id uuid NOT NULL,
  academic_year_id uuid NOT NULL,
  program_version_id uuid NOT NULL,
  level_id uuid NOT NULL,
  code varchar(60) NOT NULL,
  label varchar(150) NOT NULL,
  estimated_size integer NOT NULL DEFAULT 0 CHECK (estimated_size >=0),
  max_daily_minutes integer NOT NULL DEFAULT 480 CHECK (max_daily_minutes between 60 and 1440),
  UNIQUE (id, program_version_id, level_id),
  UNIQUE (id, academic_year_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Ouverture d'un semestre pour une promotion, sur une période réelle.
CREATE TABLE curriculum_term_offerings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id uuid NOT NULL,
  curriculum_semester_id uuid NOT NULL,
  academic_term_id uuid NOT NULL,
  program_version_id uuid NOT NULL,
  level_id uuid NOT NULL,
  academic_year_id uuid NOT NULL,
  status varchar(16) NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'open', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Groupes élémentaires disjoints ; unité de collision.
CREATE TABLE atomic_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id uuid NOT NULL,
  code varchar(60) NOT NULL,
  size_estimate integer NOT NULL CHECK (size_estimate >=0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Groupe de cours, composé de groupes élémentaires.
CREATE TABLE teaching_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(80) NOT NULL,
  label varchar(150) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Composition d'un groupe de cours.
CREATE TABLE teaching_group_members (
  teaching_group_id uuid NOT NULL,
  atomic_group_id uuid NOT NULL,
  PRIMARY KEY (teaching_group_id, atomic_group_id)
);
-- Lecture du planning par un apprenant, sans module Étudiants.
CREATE TABLE student_group_access (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  global_user_id uuid NOT NULL,
  atomic_group_id uuid NOT NULL,
  valid_from date NOT NULL,
  valid_to date,
  CHECK (valid_to IS NULL OR valid_to >= valid_from),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Besoin à planifier : une même séance pour tous ses groupes.
CREATE TABLE teaching_demands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  planning_period_id uuid NOT NULL,
  phase_id uuid,
  course_id uuid NOT NULL,
  modality_id uuid NOT NULL,
  required_minutes integer NOT NULL CHECK (required_minutes >0),
  delivered_before_minutes integer NOT NULL DEFAULT 0 CHECK (delivered_before_minutes >=0),
  min_session_minutes integer NOT NULL CHECK (min_session_minutes >0),
  max_session_minutes integer NOT NULL,
  status varchar(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ready', 'blocked', 'completed')),
  CHECK (min_session_minutes <= max_session_minutes AND max_session_minutes <= required_minutes),
  CHECK (delivered_before_minutes <= required_minutes),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Types de salle propres à un besoin ; remplacent ceux de la maquette.
CREATE TABLE demand_room_types (
  demand_id uuid NOT NULL,
  room_type_id uuid NOT NULL,
  PRIMARY KEY (demand_id, room_type_id)
);
-- Ouvertures et exigences couvertes ; plusieurs pour un cours mutualisé.
CREATE TABLE demand_coverages (
  demand_id uuid NOT NULL,
  offering_id uuid NOT NULL,
  course_requirement_id uuid NOT NULL,
  PRIMARY KEY (demand_id, offering_id, course_requirement_id)
);
-- Groupes réunis par le besoin.
CREATE TABLE teaching_demand_groups (
  demand_id uuid NOT NULL,
  teaching_group_id uuid NOT NULL,
  PRIMARY KEY (demand_id, teaching_group_id)
);
-- Enseignants.
CREATE TABLE teachers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  global_user_id uuid,
  employee_code varchar(80),
  title varchar(20),
  first_name varchar(120) NOT NULL,
  last_name varchar(120) NOT NULL,
  grade varchar(80),
  email varchar(254),
  phone varchar(35),
  status varchar(16) NOT NULL DEFAULT 'active' CHECK (status IN ('pending', 'active', 'inactive')),
  availability_note varchar(500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Disponibilités hebdomadaires.
CREATE TABLE teacher_availability (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL,
  weekday smallint NOT NULL CHECK (weekday between 1 and 7),
  time_start time NOT NULL,
  time_end time NOT NULL,
  effect varchar(16) NOT NULL CHECK (effect IN ('available', 'unavailable')),
  valid_from date NOT NULL,
  valid_to date,
  CHECK (time_end > time_start),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Préférences souples.
CREATE TABLE teacher_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL,
  weekday smallint NOT NULL CHECK (weekday between 1 and 7),
  time_start time NOT NULL,
  time_end time NOT NULL,
  weight smallint NOT NULL CHECK (weight between -10 and 10),
  CHECK (time_end > time_start),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Charge maximale.
CREATE TABLE teacher_workload_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL,
  max_weekly_minutes integer NOT NULL CHECK (max_weekly_minutes >0),
  max_daily_minutes integer NOT NULL CHECK (max_daily_minutes >0),
  valid_from date NOT NULL,
  valid_to date,
  CHECK (max_daily_minutes <= max_weekly_minutes),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Matières maîtrisées.
CREATE TABLE teacher_qualifications (
  teacher_id uuid NOT NULL,
  course_id uuid NOT NULL,
  valid_from date,
  valid_to date,
  PRIMARY KEY (teacher_id, course_id)
);
-- Rattachements.
CREATE TABLE teacher_affiliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL,
  node_id uuid NOT NULL,
  valid_from date NOT NULL,
  valid_to date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Enseignant confirmé d'un besoin ; fixe pour le solveur.
CREATE TABLE teaching_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  demand_id uuid NOT NULL,
  teacher_id uuid NOT NULL,
  role varchar(16) NOT NULL DEFAULT 'lead' CHECK (role IN ('lead', 'assistant')),
  assigned_minutes integer NOT NULL CHECK (assigned_minutes >0),
  status varchar(16) NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'confirmed', 'replaced')),
  assigned_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Lieux physiques.
CREATE TABLE sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id uuid,
  code varchar(60) NOT NULL,
  name varchar(160) NOT NULL,
  address text,
  timezone varchar(64) NOT NULL,
  travel_zone_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Bâtiments.
CREATE TABLE buildings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL,
  code varchar(40) NOT NULL,
  name varchar(160) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Étages.
CREATE TABLE floors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  building_id uuid NOT NULL,
  label varchar(80) NOT NULL,
  floor_number smallint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Types de salle.
CREATE TABLE room_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(50) NOT NULL,
  label varchar(120) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Salles.
CREATE TABLE rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  floor_id uuid NOT NULL,
  room_type_id uuid NOT NULL,
  code varchar(60) NOT NULL,
  name varchar(120),
  capacity integer NOT NULL CHECK (capacity >0),
  status varchar(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  travel_zone_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Types d'équipement.
CREATE TABLE equipment_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(60) NOT NULL,
  label varchar(120) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Équipements d'une salle.
CREATE TABLE room_equipment (
  room_id uuid NOT NULL,
  equipment_id uuid NOT NULL,
  quantity integer NOT NULL CHECK (quantity >=0),
  PRIMARY KEY (room_id, equipment_id)
);
-- Priorité non exclusive d'une unité.
CREATE TABLE room_node_priorities (
  room_id uuid NOT NULL,
  node_id uuid NOT NULL,
  priority smallint NOT NULL CHECK (priority >=0),
  PRIMARY KEY (room_id, node_id)
);
-- Zones de déplacement.
CREATE TABLE travel_zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(50) NOT NULL,
  name varchar(150) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Temps minimal entre deux zones, par sens.
CREATE TABLE travel_times (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_zone_id uuid NOT NULL,
  to_zone_id uuid NOT NULL,
  transport_mode varchar(30) NOT NULL DEFAULT 'default',
  minimum_minutes integer NOT NULL CHECK (minimum_minutes >=0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Identité réservable, créée automatiquement.
CREATE TABLE schedulable_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind varchar(16) NOT NULL CHECK (kind IN ('teacher', 'room', 'atomic_group')),
  teacher_id uuid,
  room_id uuid,
  atomic_group_id uuid,
  CHECK (num_nonnulls(teacher_id, room_id, atomic_group_id) = 1),
  CHECK ((kind='teacher') = (teacher_id IS NOT NULL) AND (kind='room') = (room_id IS NOT NULL) AND (kind='atomic_group') = (atomic_group_id IS NOT NULL)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Toute indisponibilité datée : absence, maintenance, fermeture.
CREATE TABLE resource_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id uuid NOT NULL,
  block_kind varchar(16) NOT NULL CHECK (block_kind IN ('absence', 'maintenance', 'closure', 'other')),
  occupied_range tstzrange NOT NULL,
  reason text NOT NULL,
  state varchar(16) NOT NULL DEFAULT 'declared' CHECK (state IN ('declared', 'active', 'cancelled')),
  created_by uuid NOT NULL,
  CHECK (NOT isempty(occupied_range) AND NOT lower_inf(occupied_range) AND NOT upper_inf(occupied_range)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Règles horaires héritables. Priorité : site, puis nœud, puis racine.
CREATE TABLE calendar_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_node_id uuid,
  site_id uuid,
  name varchar(150) NOT NULL,
  valid_from date NOT NULL,
  valid_to date,
  timezone varchar(64) NOT NULL,
  priority integer NOT NULL DEFAULT 0,
  CHECK (num_nonnulls(scope_node_id, site_id) = 1),
  CHECK (valid_to IS NULL OR valid_to >= valid_from),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Créneaux et pauses.
CREATE TABLE calendar_time_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_id uuid NOT NULL,
  weekday smallint NOT NULL CHECK (weekday between 1 and 7),
  start_time time NOT NULL,
  end_time time NOT NULL,
  slot_kind varchar(16) NOT NULL CHECK (slot_kind IN ('teaching', 'break', 'closed')),
  label varchar(80),
  CHECK (end_time > start_time),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Programmes utilisant un profil horaire réutilisable.
CREATE TABLE calendar_policy_programs (
  policy_id uuid NOT NULL,
  program_id uuid NOT NULL,
  PRIMARY KEY (policy_id, program_id)
);
-- Modalités autorisées sur un créneau ; vide signifie toutes.
CREATE TABLE calendar_time_slot_modalities (
  slot_id uuid NOT NULL,
  modality_id uuid NOT NULL,
  PRIMARY KEY (slot_id, modality_id)
);
-- Jours fériés, vacances, fermetures, ouvertures.
CREATE TABLE calendar_exceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  kind varchar(16) NOT NULL CHECK (kind IN ('holiday', 'vacation', 'closure', 'opening')),
  reason text,
  CHECK (ends_at > starts_at),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Fenêtre libre de planification.
CREATE TABLE planning_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(120) NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  CHECK (ends_on >= starts_on),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Découpage facultatif.
CREATE TABLE planning_phases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_id uuid NOT NULL,
  name varchar(120) NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  CHECK (ends_on >= starts_on),
  UNIQUE (id, period_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Campagne de planification.
CREATE TABLE planning_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(180) NOT NULL,
  kind varchar(16) NOT NULL CHECK (kind IN ('term', 'month', 'custom')),
  period_id uuid NOT NULL,
  owner_node_id uuid NOT NULL,
  status varchar(16) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'running', 'review', 'closed')),
  effective_from date,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Ciblage saisi par l'utilisateur.
CREATE TABLE planning_scopes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL,
  node_id uuid,
  program_id uuid,
  cohort_id uuid,
  teaching_group_id uuid,
  scope_mode varchar(8) NOT NULL DEFAULT 'include' CHECK (scope_mode IN ('include', 'exclude')),
  CHECK (num_nonnulls(node_id, program_id, cohort_id, teaching_group_id) = 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Périmètre résolu et figé au lancement.
CREATE TABLE planning_campaign_groups (
  campaign_id uuid NOT NULL,
  atomic_group_id uuid NOT NULL,
  resolved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (campaign_id, atomic_group_id)
);
-- Contraintes connues du moteur.
CREATE TABLE constraint_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(100) NOT NULL,
  default_strength varchar(8) NOT NULL CHECK (default_strength IN ('hard', 'soft')),
  is_safety boolean NOT NULL DEFAULT false,
  params_schema jsonb NOT NULL DEFAULT '{}'::jsonb,
  engine_version varchar(50) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Réglages d'une campagne.
CREATE TABLE campaign_constraint_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL,
  constraint_id uuid NOT NULL,
  strength varchar(8) NOT NULL CHECK (strength IN ('hard', 'soft')),
  enabled boolean NOT NULL DEFAULT true,
  weight integer NOT NULL DEFAULT 1 CHECK (weight >=0),
  parameters jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Calculs du solveur.
CREATE TABLE planning_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL,
  idempotency_key varchar(100) NOT NULL,
  input_snapshot jsonb NOT NULL,
  input_hash char(64) NOT NULL,
  model_version varchar(50) NOT NULL,
  status varchar(16) NOT NULL CHECK (status IN ('queued', 'running', 'optimal', 'feasible', 'infeasible', 'unknown', 'error')),
  time_limit_seconds integer NOT NULL CHECK (time_limit_seconds >0),
  started_at timestamptz,
  finished_at timestamptz,
  diagnostic jsonb,
  requested_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Versions d'emploi du temps ; figées après publication.
CREATE TABLE timetable_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL,
  version_no integer NOT NULL CHECK (version_no >0),
  label varchar(150),
  state varchar(16) NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'submitted', 'approved', 'rejected', 'published', 'superseded')),
  run_id uuid,
  based_on_version_id uuid,
  objective_value numeric,
  coverage jsonb,
  created_by uuid NOT NULL,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Séance répétée : jour, heure, cycle et durée.
CREATE TABLE session_series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL,
  demand_id uuid NOT NULL,
  frequency varchar(10) NOT NULL CHECK (frequency IN ('weekly', 'one_time')),
  week_interval smallint NOT NULL DEFAULT 1 CHECK (week_interval between 1 and 8),
  anchor_date date NOT NULL,
  weekday smallint NOT NULL CHECK (weekday between 1 and 7),
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  local_start_time time NOT NULL,
  duration_minutes integer NOT NULL CHECK (duration_minutes >0),
  timezone varchar(64) NOT NULL,
  is_locked boolean NOT NULL DEFAULT false,
  CHECK (ends_on >= starts_on),
  CHECK (frequency <> 'one_time' OR starts_on = ends_on),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Groupes d'une série.
CREATE TABLE series_groups (
  series_id uuid NOT NULL,
  teaching_group_id uuid NOT NULL,
  PRIMARY KEY (series_id, teaching_group_id)
);
-- Enseignants et salles d'une série.
CREATE TABLE series_resources (
  series_id uuid NOT NULL,
  resource_id uuid NOT NULL,
  role varchar(16) NOT NULL CHECK (role IN ('lead', 'assistant', 'room')),
  PRIMARY KEY (series_id, resource_id)
);
-- Identité stable d'une séance, conservée entre les versions.
CREATE TABLE session_identities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL,
  demand_id uuid NOT NULL,
  origin varchar(16) NOT NULL CHECK (origin IN ('solver', 'manual', 'makeup', 'import')),
  replaces_session_id uuid,
  execution_status varchar(16) NOT NULL DEFAULT 'planned' CHECK (execution_status IN ('planned', 'delivered', 'not_delivered')),
  execution_recorded_by uuid,
  execution_recorded_at timestamptz,
  CHECK (replaces_session_id IS NULL OR replaces_session_id <> id),
  CHECK ((execution_status='planned') = (execution_recorded_by IS NULL AND execution_recorded_at IS NULL)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Placement daté d'une séance dans une version.
CREATE TABLE course_occurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL,
  session_id uuid NOT NULL,
  series_id uuid,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status varchar(12) NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'cancelled')),
  is_locked boolean NOT NULL DEFAULT false,
  CHECK (ends_at > starts_at),
  UNIQUE (id, session_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Groupes d'un placement.
CREATE TABLE occurrence_groups (
  occurrence_id uuid NOT NULL,
  teaching_group_id uuid NOT NULL,
  PRIMARY KEY (occurrence_id, teaching_group_id)
);
-- Enseignants et salles d'un placement ; l'horaire vient du placement.
CREATE TABLE occurrence_resources (
  occurrence_id uuid NOT NULL,
  resource_id uuid NOT NULL,
  role varchar(16) NOT NULL CHECK (role IN ('lead', 'assistant', 'room')),
  PRIMARY KEY (occurrence_id, resource_id)
);
-- Registre officiel unique, protégé par exclusion SQL.
CREATE TABLE active_resource_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id uuid NOT NULL,
  occupied_range tstzrange NOT NULL,
  session_id uuid,
  source_occurrence_id uuid,
  block_id uuid,
  status varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'released')),
  released_at timestamptz,
  CHECK (num_nonnulls(session_id, block_id) = 1),
  CHECK ((session_id IS NULL) = (source_occurrence_id IS NULL)),
  CHECK ((status='released') = (released_at IS NOT NULL)),
  CHECK (NOT isempty(occupied_range)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Conflits et besoins non placés d'une version.
CREATE TABLE planning_conflicts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL,
  run_id uuid,
  occurrence_id uuid,
  demand_id uuid,
  constraint_code varchar(100) NOT NULL,
  severity varchar(10) NOT NULL CHECK (severity IN ('error', 'warning')),
  source varchar(16) NOT NULL CHECK (source IN ('solver', 'manual', 'publication', 'validation')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Demandes de modification.
CREATE TABLE change_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_kind varchar(12) NOT NULL CHECK (request_kind IN ('move', 'cancel', 'replace', 'makeup', 'add')),
  session_id uuid,
  demand_id uuid,
  reason text NOT NULL,
  proposed_changes jsonb NOT NULL DEFAULT '{}'::jsonb,
  status varchar(12) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'approved', 'rejected', 'applied', 'withdrawn')),
  requested_by uuid NOT NULL,
  submitted_at timestamptz,
  result_version_id uuid,
  draft_version_id uuid,
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  CHECK (CASE WHEN request_kind IN ('makeup','add') THEN demand_id IS NOT NULL ELSE session_id IS NOT NULL END),
  CHECK ((status='applied') = (result_version_id IS NOT NULL)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Étapes d'approbation.
CREATE TABLE approval_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  change_request_id uuid,
  version_id uuid,
  step_order smallint NOT NULL CHECK (step_order >0),
  role_id uuid NOT NULL,
  decision varchar(10) NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending', 'approved', 'rejected')),
  decided_by uuid,
  decided_at timestamptz,
  comment text,
  CHECK (num_nonnulls(change_request_id, version_id) = 1),
  CHECK ((decision='pending') = (decided_by IS NULL) AND (decision='pending') = (decided_at IS NULL)),
  CHECK (decision <> 'rejected' OR length(trim(comment)) > 0 AND comment IS NOT NULL),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Journal des publications.
CREATE TABLE publication_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL,
  previous_version_id uuid,
  actor_user_id uuid NOT NULL,
  kept_count integer NOT NULL,
  released_count integer NOT NULL,
  added_count integer NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Imports Excel.
CREATE TABLE import_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_type varchar(40) NOT NULL,
  template_version varchar(20) NOT NULL,
  file_key varchar(512) NOT NULL,
  file_hash char(64) NOT NULL,
  mode varchar(8) NOT NULL DEFAULT 'atomic' CHECK (mode IN ('atomic', 'partial')),
  state varchar(12) NOT NULL CHECK (state IN ('uploaded', 'validated', 'applied', 'cancelled', 'error')),
  requested_by uuid NOT NULL,
  applied_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Résultat ligne par ligne.
CREATE TABLE import_job_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL,
  row_no integer NOT NULL CHECK (row_no >0),
  state varchar(10) NOT NULL CHECK (state IN ('valid', 'rejected', 'applied')),
  raw jsonb NOT NULL,
  errors jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Étudiant connu de l'établissement, indépendamment de son compte de connexion.
CREATE TABLE students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  global_user_id uuid,
  registration_number varchar(80) NOT NULL,
  first_name varchar(120) NOT NULL,
  last_name varchar(120) NOT NULL,
  email varchar(254),
  status varchar(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  UNIQUE (registration_number),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Inscription datée d'un étudiant dans un groupe élémentaire.
CREATE TABLE student_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL,
  atomic_group_id uuid NOT NULL,
  valid_from date NOT NULL,
  valid_to date,
  CHECK (valid_to IS NULL OR valid_to >= valid_from),
  UNIQUE (student_id, atomic_group_id, valid_from),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Présence relevée pour une séance.
CREATE TABLE attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  occurrence_id uuid NOT NULL,
  student_id uuid NOT NULL,
  status varchar(16) NOT NULL CHECK (status IN ('present', 'absent')),
  marked_by uuid NOT NULL,
  marked_at timestamptz NOT NULL DEFAULT now(),
  note varchar(250),
  UNIQUE (occurrence_id, student_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Cahier de texte : ce qui a été fait pendant une séance.
CREATE TABLE lesson_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL,
  content text NOT NULL,
  homework text,
  written_by uuid NOT NULL,
  written_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Échange entre membres d'un établissement.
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
-- Participants et point de lecture.
CREATE TABLE conversation_members (
  conversation_id uuid NOT NULL,
  user_id uuid NOT NULL,
  last_read_at timestamptz,
  PRIMARY KEY (conversation_id, user_id)
);
-- Messages, en ajout seul.
CREATE TABLE conversation_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL,
  sender_user_id uuid NOT NULL,
  body text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(body) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX ON tenant_settings (only_row);
CREATE UNIQUE INDEX ON tenant_settings (root_node_id);
CREATE UNIQUE INDEX ON organization_node_types (lower(code));
CREATE UNIQUE INDEX ON organization_nodes (is_root) WHERE is_root;
CREATE UNIQUE INDEX ON organization_nodes (parent_id, lower(code)) WHERE archived_at IS NULL;
CREATE UNIQUE INDEX ON organization_type_rules (parent_type_id, child_type_id);
CREATE UNIQUE INDEX ON roles (code);
CREATE UNIQUE INDEX ON user_role_assignments (global_user_id, role_id, scope_node_id, valid_from);
CREATE UNIQUE INDEX ON notification_deliveries (outbox_event_id, recipient_user_id, channel);
CREATE UNIQUE INDEX ON push_devices (installation);
CREATE UNIQUE INDEX ON academic_years (code);
CREATE UNIQUE INDEX ON academic_terms (academic_year_id, code);
CREATE UNIQUE INDEX ON academic_levels (code);
CREATE UNIQUE INDEX ON programs (lower(code));
CREATE UNIQUE INDEX ON program_versions (program_id, version_no);
CREATE UNIQUE INDEX ON curriculum_semesters (program_version_id, semester_no);
CREATE UNIQUE INDEX ON curriculum_units (curriculum_semester_id, lower(code));
CREATE UNIQUE INDEX ON courses (lower(code));
CREATE UNIQUE INDEX ON curriculum_courses (unit_id, course_id);
CREATE UNIQUE INDEX ON teaching_modalities (code);
CREATE UNIQUE INDEX ON course_requirements (curriculum_course_id, modality_id);
CREATE UNIQUE INDEX ON cohorts (academic_year_id, program_version_id, level_id, lower(code));
CREATE UNIQUE INDEX ON curriculum_term_offerings (cohort_id, curriculum_semester_id, academic_term_id);
CREATE UNIQUE INDEX ON atomic_groups (cohort_id, lower(code));
CREATE UNIQUE INDEX ON teaching_groups (lower(code));
CREATE UNIQUE INDEX ON student_group_access (global_user_id, atomic_group_id, valid_from);
CREATE UNIQUE INDEX ON teachers (employee_code) WHERE employee_code IS NOT NULL;
CREATE UNIQUE INDEX ON teachers (global_user_id) WHERE global_user_id IS NOT NULL;
CREATE UNIQUE INDEX ON teacher_workload_policies (teacher_id, valid_from);
CREATE UNIQUE INDEX ON teacher_affiliations (teacher_id, node_id, valid_from);
CREATE UNIQUE INDEX ON teaching_assignments (demand_id, teacher_id) WHERE status <> 'replaced';
CREATE UNIQUE INDEX ON sites (lower(code));
CREATE UNIQUE INDEX ON buildings (site_id, lower(code));
CREATE UNIQUE INDEX ON floors (building_id, floor_number);
CREATE UNIQUE INDEX ON room_types (code);
CREATE UNIQUE INDEX ON rooms (floor_id, lower(code));
CREATE UNIQUE INDEX ON equipment_types (code);
CREATE UNIQUE INDEX ON travel_zones (code);
CREATE UNIQUE INDEX ON travel_times (from_zone_id, to_zone_id, transport_mode);
CREATE UNIQUE INDEX ON schedulable_resources (teacher_id);
CREATE UNIQUE INDEX ON schedulable_resources (room_id);
CREATE UNIQUE INDEX ON schedulable_resources (atomic_group_id);
CREATE UNIQUE INDEX ON calendar_time_slots (policy_id, weekday, start_time);
CREATE UNIQUE INDEX ON constraint_definitions (code);
CREATE UNIQUE INDEX ON campaign_constraint_settings (campaign_id, constraint_id);
CREATE UNIQUE INDEX ON planning_runs (campaign_id, idempotency_key);
CREATE UNIQUE INDEX ON timetable_versions (campaign_id, version_no);
CREATE UNIQUE INDEX ON timetable_versions (campaign_id) WHERE state='published';
CREATE UNIQUE INDEX ON course_occurrences (version_id, session_id);
CREATE UNIQUE INDEX ON approval_steps (change_request_id, step_order) WHERE change_request_id IS NOT NULL;
CREATE UNIQUE INDEX ON approval_steps (version_id, step_order) WHERE version_id IS NOT NULL;
CREATE UNIQUE INDEX ON import_jobs (import_type, file_hash) WHERE state='applied';
CREATE UNIQUE INDEX ON import_job_rows (job_id, row_no);
CREATE UNIQUE INDEX ON lesson_logs (session_id);
CREATE UNIQUE INDEX ON conversations (direct_key) WHERE direct_key IS NOT NULL;

ALTER TABLE tenant_settings ADD FOREIGN KEY (root_node_id) REFERENCES organization_nodes(id) ON DELETE RESTRICT;
ALTER TABLE organization_nodes ADD FOREIGN KEY (parent_id) REFERENCES organization_nodes(id) ON DELETE RESTRICT;
ALTER TABLE organization_nodes ADD FOREIGN KEY (node_type_id) REFERENCES organization_node_types(id) ON DELETE RESTRICT;
ALTER TABLE node_capabilities ADD FOREIGN KEY (node_id) REFERENCES organization_nodes(id) ON DELETE CASCADE;
ALTER TABLE node_capabilities ADD FOREIGN KEY (capability_code) REFERENCES capability_definitions(code) ON DELETE RESTRICT;
ALTER TABLE organization_type_rules ADD FOREIGN KEY (parent_type_id) REFERENCES organization_node_types(id) ON DELETE RESTRICT;
ALTER TABLE organization_type_rules ADD FOREIGN KEY (child_type_id) REFERENCES organization_node_types(id) ON DELETE RESTRICT;
ALTER TABLE organization_node_events ADD FOREIGN KEY (node_id) REFERENCES organization_nodes(id) ON DELETE RESTRICT;
ALTER TABLE role_permissions ADD FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE;
ALTER TABLE role_permissions ADD FOREIGN KEY (permission_code) REFERENCES permissions(code) ON DELETE RESTRICT;
ALTER TABLE user_role_assignments ADD FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE RESTRICT;
ALTER TABLE user_role_assignments ADD FOREIGN KEY (scope_node_id) REFERENCES organization_nodes(id) ON DELETE RESTRICT;
ALTER TABLE notification_deliveries ADD FOREIGN KEY (outbox_event_id) REFERENCES tenant_outbox_events(id) ON DELETE RESTRICT;
ALTER TABLE academic_terms ADD FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE RESTRICT;
ALTER TABLE programs ADD FOREIGN KEY (owner_node_id) REFERENCES organization_nodes(id) ON DELETE RESTRICT;
ALTER TABLE program_versions ADD FOREIGN KEY (program_id) REFERENCES programs(id) ON DELETE RESTRICT;
ALTER TABLE curriculum_semesters ADD FOREIGN KEY (program_version_id) REFERENCES program_versions(id) ON DELETE CASCADE;
ALTER TABLE curriculum_semesters ADD FOREIGN KEY (level_id) REFERENCES academic_levels(id) ON DELETE RESTRICT;
ALTER TABLE curriculum_units ADD FOREIGN KEY (curriculum_semester_id) REFERENCES curriculum_semesters(id) ON DELETE CASCADE;
ALTER TABLE curriculum_courses ADD FOREIGN KEY (unit_id) REFERENCES curriculum_units(id) ON DELETE CASCADE;
ALTER TABLE curriculum_courses ADD FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE RESTRICT;
ALTER TABLE course_requirements ADD FOREIGN KEY (curriculum_course_id) REFERENCES curriculum_courses(id) ON DELETE CASCADE;
ALTER TABLE course_requirements ADD FOREIGN KEY (modality_id) REFERENCES teaching_modalities(id) ON DELETE RESTRICT;
ALTER TABLE requirement_room_types ADD FOREIGN KEY (course_requirement_id) REFERENCES course_requirements(id) ON DELETE CASCADE;
ALTER TABLE requirement_room_types ADD FOREIGN KEY (room_type_id) REFERENCES room_types(id) ON DELETE RESTRICT;
ALTER TABLE requirement_equipment ADD FOREIGN KEY (course_requirement_id) REFERENCES course_requirements(id) ON DELETE CASCADE;
ALTER TABLE requirement_equipment ADD FOREIGN KEY (equipment_id) REFERENCES equipment_types(id) ON DELETE RESTRICT;
ALTER TABLE cohorts ADD FOREIGN KEY (owner_node_id) REFERENCES organization_nodes(id) ON DELETE RESTRICT;
ALTER TABLE cohorts ADD FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE RESTRICT;
ALTER TABLE cohorts ADD FOREIGN KEY (program_version_id) REFERENCES program_versions(id) ON DELETE RESTRICT;
ALTER TABLE cohorts ADD FOREIGN KEY (level_id) REFERENCES academic_levels(id) ON DELETE RESTRICT;
ALTER TABLE atomic_groups ADD FOREIGN KEY (cohort_id) REFERENCES cohorts(id) ON DELETE RESTRICT;
ALTER TABLE teaching_group_members ADD FOREIGN KEY (teaching_group_id) REFERENCES teaching_groups(id) ON DELETE CASCADE;
ALTER TABLE teaching_group_members ADD FOREIGN KEY (atomic_group_id) REFERENCES atomic_groups(id) ON DELETE RESTRICT;
ALTER TABLE student_group_access ADD FOREIGN KEY (atomic_group_id) REFERENCES atomic_groups(id) ON DELETE RESTRICT;
ALTER TABLE teaching_demands ADD FOREIGN KEY (planning_period_id) REFERENCES planning_periods(id) ON DELETE RESTRICT;
ALTER TABLE teaching_demands ADD FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE RESTRICT;
ALTER TABLE teaching_demands ADD FOREIGN KEY (modality_id) REFERENCES teaching_modalities(id) ON DELETE RESTRICT;
ALTER TABLE demand_room_types ADD FOREIGN KEY (demand_id) REFERENCES teaching_demands(id) ON DELETE CASCADE;
ALTER TABLE demand_room_types ADD FOREIGN KEY (room_type_id) REFERENCES room_types(id) ON DELETE RESTRICT;
ALTER TABLE demand_coverages ADD FOREIGN KEY (demand_id) REFERENCES teaching_demands(id) ON DELETE CASCADE;
ALTER TABLE demand_coverages ADD FOREIGN KEY (offering_id) REFERENCES curriculum_term_offerings(id) ON DELETE RESTRICT;
ALTER TABLE demand_coverages ADD FOREIGN KEY (course_requirement_id) REFERENCES course_requirements(id) ON DELETE RESTRICT;
ALTER TABLE teaching_demand_groups ADD FOREIGN KEY (demand_id) REFERENCES teaching_demands(id) ON DELETE CASCADE;
ALTER TABLE teaching_demand_groups ADD FOREIGN KEY (teaching_group_id) REFERENCES teaching_groups(id) ON DELETE RESTRICT;
ALTER TABLE teacher_availability ADD FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE;
ALTER TABLE teacher_preferences ADD FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE;
ALTER TABLE teacher_workload_policies ADD FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE;
ALTER TABLE teacher_qualifications ADD FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE;
ALTER TABLE teacher_qualifications ADD FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE RESTRICT;
ALTER TABLE teacher_affiliations ADD FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE;
ALTER TABLE teacher_affiliations ADD FOREIGN KEY (node_id) REFERENCES organization_nodes(id) ON DELETE RESTRICT;
ALTER TABLE teaching_assignments ADD FOREIGN KEY (demand_id) REFERENCES teaching_demands(id) ON DELETE RESTRICT;
ALTER TABLE teaching_assignments ADD FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE RESTRICT;
ALTER TABLE sites ADD FOREIGN KEY (node_id) REFERENCES organization_nodes(id) ON DELETE RESTRICT;
ALTER TABLE sites ADD FOREIGN KEY (travel_zone_id) REFERENCES travel_zones(id) ON DELETE RESTRICT;
ALTER TABLE buildings ADD FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE RESTRICT;
ALTER TABLE floors ADD FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE RESTRICT;
ALTER TABLE rooms ADD FOREIGN KEY (floor_id) REFERENCES floors(id) ON DELETE RESTRICT;
ALTER TABLE rooms ADD FOREIGN KEY (room_type_id) REFERENCES room_types(id) ON DELETE RESTRICT;
ALTER TABLE rooms ADD FOREIGN KEY (travel_zone_id) REFERENCES travel_zones(id) ON DELETE RESTRICT;
ALTER TABLE room_equipment ADD FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE;
ALTER TABLE room_equipment ADD FOREIGN KEY (equipment_id) REFERENCES equipment_types(id) ON DELETE RESTRICT;
ALTER TABLE room_node_priorities ADD FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE;
ALTER TABLE room_node_priorities ADD FOREIGN KEY (node_id) REFERENCES organization_nodes(id) ON DELETE RESTRICT;
ALTER TABLE travel_times ADD FOREIGN KEY (from_zone_id) REFERENCES travel_zones(id) ON DELETE RESTRICT;
ALTER TABLE travel_times ADD FOREIGN KEY (to_zone_id) REFERENCES travel_zones(id) ON DELETE RESTRICT;
ALTER TABLE schedulable_resources ADD FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE RESTRICT;
ALTER TABLE schedulable_resources ADD FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE RESTRICT;
ALTER TABLE schedulable_resources ADD FOREIGN KEY (atomic_group_id) REFERENCES atomic_groups(id) ON DELETE RESTRICT;
ALTER TABLE resource_blocks ADD FOREIGN KEY (resource_id) REFERENCES schedulable_resources(id) ON DELETE RESTRICT;
ALTER TABLE calendar_policies ADD FOREIGN KEY (scope_node_id) REFERENCES organization_nodes(id) ON DELETE RESTRICT;
ALTER TABLE calendar_policies ADD FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE RESTRICT;
ALTER TABLE calendar_time_slots ADD FOREIGN KEY (policy_id) REFERENCES calendar_policies(id) ON DELETE CASCADE;
ALTER TABLE calendar_policy_programs ADD FOREIGN KEY (policy_id) REFERENCES calendar_policies(id) ON DELETE CASCADE;
ALTER TABLE calendar_policy_programs ADD FOREIGN KEY (program_id) REFERENCES programs(id) ON DELETE CASCADE;
ALTER TABLE calendar_time_slot_modalities ADD FOREIGN KEY (slot_id) REFERENCES calendar_time_slots(id) ON DELETE CASCADE;
ALTER TABLE calendar_time_slot_modalities ADD FOREIGN KEY (modality_id) REFERENCES teaching_modalities(id) ON DELETE CASCADE;
ALTER TABLE calendar_exceptions ADD FOREIGN KEY (policy_id) REFERENCES calendar_policies(id) ON DELETE CASCADE;
ALTER TABLE planning_phases ADD FOREIGN KEY (period_id) REFERENCES planning_periods(id) ON DELETE CASCADE;
ALTER TABLE planning_campaigns ADD FOREIGN KEY (period_id) REFERENCES planning_periods(id) ON DELETE RESTRICT;
ALTER TABLE planning_campaigns ADD FOREIGN KEY (owner_node_id) REFERENCES organization_nodes(id) ON DELETE RESTRICT;
ALTER TABLE planning_scopes ADD FOREIGN KEY (campaign_id) REFERENCES planning_campaigns(id) ON DELETE CASCADE;
ALTER TABLE planning_scopes ADD FOREIGN KEY (node_id) REFERENCES organization_nodes(id) ON DELETE RESTRICT;
ALTER TABLE planning_scopes ADD FOREIGN KEY (program_id) REFERENCES programs(id) ON DELETE RESTRICT;
ALTER TABLE planning_scopes ADD FOREIGN KEY (cohort_id) REFERENCES cohorts(id) ON DELETE RESTRICT;
ALTER TABLE planning_scopes ADD FOREIGN KEY (teaching_group_id) REFERENCES teaching_groups(id) ON DELETE RESTRICT;
ALTER TABLE planning_campaign_groups ADD FOREIGN KEY (campaign_id) REFERENCES planning_campaigns(id) ON DELETE CASCADE;
ALTER TABLE planning_campaign_groups ADD FOREIGN KEY (atomic_group_id) REFERENCES atomic_groups(id) ON DELETE RESTRICT;
ALTER TABLE campaign_constraint_settings ADD FOREIGN KEY (campaign_id) REFERENCES planning_campaigns(id) ON DELETE CASCADE;
ALTER TABLE campaign_constraint_settings ADD FOREIGN KEY (constraint_id) REFERENCES constraint_definitions(id) ON DELETE RESTRICT;
ALTER TABLE planning_runs ADD FOREIGN KEY (campaign_id) REFERENCES planning_campaigns(id) ON DELETE RESTRICT;
ALTER TABLE timetable_versions ADD FOREIGN KEY (campaign_id) REFERENCES planning_campaigns(id) ON DELETE RESTRICT;
ALTER TABLE timetable_versions ADD FOREIGN KEY (run_id) REFERENCES planning_runs(id) ON DELETE RESTRICT;
ALTER TABLE timetable_versions ADD FOREIGN KEY (based_on_version_id) REFERENCES timetable_versions(id) ON DELETE RESTRICT;
ALTER TABLE session_series ADD FOREIGN KEY (version_id) REFERENCES timetable_versions(id) ON DELETE CASCADE;
ALTER TABLE session_series ADD FOREIGN KEY (demand_id) REFERENCES teaching_demands(id) ON DELETE RESTRICT;
ALTER TABLE series_groups ADD FOREIGN KEY (series_id) REFERENCES session_series(id) ON DELETE CASCADE;
ALTER TABLE series_groups ADD FOREIGN KEY (teaching_group_id) REFERENCES teaching_groups(id) ON DELETE RESTRICT;
ALTER TABLE series_resources ADD FOREIGN KEY (series_id) REFERENCES session_series(id) ON DELETE CASCADE;
ALTER TABLE series_resources ADD FOREIGN KEY (resource_id) REFERENCES schedulable_resources(id) ON DELETE RESTRICT;
ALTER TABLE session_identities ADD FOREIGN KEY (campaign_id) REFERENCES planning_campaigns(id) ON DELETE RESTRICT;
ALTER TABLE session_identities ADD FOREIGN KEY (demand_id) REFERENCES teaching_demands(id) ON DELETE RESTRICT;
ALTER TABLE session_identities ADD FOREIGN KEY (replaces_session_id) REFERENCES session_identities(id) ON DELETE RESTRICT;
ALTER TABLE course_occurrences ADD FOREIGN KEY (version_id) REFERENCES timetable_versions(id) ON DELETE CASCADE;
ALTER TABLE course_occurrences ADD FOREIGN KEY (session_id) REFERENCES session_identities(id) ON DELETE RESTRICT;
ALTER TABLE course_occurrences ADD FOREIGN KEY (series_id) REFERENCES session_series(id) ON DELETE RESTRICT;
ALTER TABLE occurrence_groups ADD FOREIGN KEY (occurrence_id) REFERENCES course_occurrences(id) ON DELETE CASCADE;
ALTER TABLE occurrence_groups ADD FOREIGN KEY (teaching_group_id) REFERENCES teaching_groups(id) ON DELETE RESTRICT;
ALTER TABLE occurrence_resources ADD FOREIGN KEY (occurrence_id) REFERENCES course_occurrences(id) ON DELETE CASCADE;
ALTER TABLE occurrence_resources ADD FOREIGN KEY (resource_id) REFERENCES schedulable_resources(id) ON DELETE RESTRICT;
ALTER TABLE active_resource_reservations ADD FOREIGN KEY (resource_id) REFERENCES schedulable_resources(id) ON DELETE RESTRICT;
ALTER TABLE active_resource_reservations ADD FOREIGN KEY (session_id) REFERENCES session_identities(id) ON DELETE RESTRICT;
ALTER TABLE active_resource_reservations ADD FOREIGN KEY (block_id) REFERENCES resource_blocks(id) ON DELETE RESTRICT;
ALTER TABLE planning_conflicts ADD FOREIGN KEY (version_id) REFERENCES timetable_versions(id) ON DELETE CASCADE;
ALTER TABLE planning_conflicts ADD FOREIGN KEY (run_id) REFERENCES planning_runs(id) ON DELETE RESTRICT;
ALTER TABLE planning_conflicts ADD FOREIGN KEY (occurrence_id) REFERENCES course_occurrences(id) ON DELETE CASCADE;
ALTER TABLE planning_conflicts ADD FOREIGN KEY (demand_id) REFERENCES teaching_demands(id) ON DELETE RESTRICT;
ALTER TABLE planning_conflicts ADD FOREIGN KEY (constraint_code) REFERENCES constraint_definitions(code) ON DELETE RESTRICT;
ALTER TABLE change_requests ADD FOREIGN KEY (session_id) REFERENCES session_identities(id) ON DELETE RESTRICT;
ALTER TABLE change_requests ADD FOREIGN KEY (demand_id) REFERENCES teaching_demands(id) ON DELETE RESTRICT;
ALTER TABLE change_requests ADD FOREIGN KEY (result_version_id) REFERENCES timetable_versions(id) ON DELETE RESTRICT;
ALTER TABLE change_requests ADD FOREIGN KEY (draft_version_id) REFERENCES timetable_versions(id) ON DELETE RESTRICT;
ALTER TABLE approval_steps ADD FOREIGN KEY (change_request_id) REFERENCES change_requests(id) ON DELETE CASCADE;
ALTER TABLE approval_steps ADD FOREIGN KEY (version_id) REFERENCES timetable_versions(id) ON DELETE CASCADE;
ALTER TABLE approval_steps ADD FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE RESTRICT;
ALTER TABLE publication_events ADD FOREIGN KEY (version_id) REFERENCES timetable_versions(id) ON DELETE RESTRICT;
ALTER TABLE publication_events ADD FOREIGN KEY (previous_version_id) REFERENCES timetable_versions(id) ON DELETE RESTRICT;
ALTER TABLE import_job_rows ADD FOREIGN KEY (job_id) REFERENCES import_jobs(id) ON DELETE CASCADE;
ALTER TABLE student_enrollments ADD FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE RESTRICT;
ALTER TABLE student_enrollments ADD FOREIGN KEY (atomic_group_id) REFERENCES atomic_groups(id) ON DELETE RESTRICT;
ALTER TABLE attendance_records ADD FOREIGN KEY (occurrence_id) REFERENCES course_occurrences(id) ON DELETE RESTRICT;
ALTER TABLE attendance_records ADD FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE RESTRICT;
ALTER TABLE lesson_logs ADD FOREIGN KEY (session_id) REFERENCES session_identities(id) ON DELETE RESTRICT;
ALTER TABLE conversation_members ADD FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE;
ALTER TABLE conversation_messages ADD FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE;

ALTER TABLE curriculum_term_offerings ADD FOREIGN KEY (cohort_id, program_version_id, level_id) REFERENCES cohorts(id, program_version_id, level_id) ON DELETE RESTRICT;
ALTER TABLE curriculum_term_offerings ADD FOREIGN KEY (curriculum_semester_id, program_version_id, level_id) REFERENCES curriculum_semesters(id, program_version_id, level_id) ON DELETE RESTRICT;
ALTER TABLE curriculum_term_offerings ADD FOREIGN KEY (cohort_id, academic_year_id) REFERENCES cohorts(id, academic_year_id) ON DELETE RESTRICT;
ALTER TABLE curriculum_term_offerings ADD FOREIGN KEY (academic_term_id, academic_year_id) REFERENCES academic_terms(id, academic_year_id) ON DELETE RESTRICT;
ALTER TABLE teaching_demands ADD FOREIGN KEY (phase_id, planning_period_id) REFERENCES planning_phases(id, period_id) ON DELETE RESTRICT;
ALTER TABLE active_resource_reservations ADD FOREIGN KEY (source_occurrence_id, session_id) REFERENCES course_occurrences(id, session_id) ON DELETE RESTRICT;

ALTER TABLE active_resource_reservations ADD EXCLUDE USING gist (resource_id WITH =, occupied_range WITH &&) WHERE (status='active');

CREATE INDEX ON organization_nodes (parent_id);
CREATE INDEX ON organization_nodes (node_type_id);
CREATE INDEX ON node_capabilities (capability_code);
CREATE INDEX ON organization_type_rules (child_type_id);
CREATE INDEX ON organization_node_events (node_id, occurred_at DESC);
CREATE INDEX ON role_permissions (permission_code);
CREATE INDEX ON user_role_assignments (role_id);
CREATE INDEX ON user_role_assignments (scope_node_id);
CREATE INDEX ON tenant_audit_events (subject_type, subject_id, occurred_at DESC);
CREATE INDEX ON tenant_outbox_events (created_at) WHERE published_at IS NULL;
CREATE INDEX ON notification_deliveries (recipient_user_id, created_at DESC);
CREATE INDEX ON push_devices (user_id);
CREATE INDEX ON programs (owner_node_id);
CREATE INDEX ON curriculum_semesters (level_id);
CREATE INDEX ON curriculum_courses (course_id);
CREATE INDEX ON course_requirements (modality_id);
CREATE INDEX ON requirement_room_types (room_type_id);
CREATE INDEX ON requirement_equipment (equipment_id);
CREATE INDEX ON cohorts (owner_node_id);
CREATE INDEX ON cohorts (program_version_id);
CREATE INDEX ON cohorts (level_id);
CREATE INDEX ON curriculum_term_offerings (curriculum_semester_id);
CREATE INDEX ON curriculum_term_offerings (academic_term_id);
CREATE INDEX ON teaching_group_members (atomic_group_id);
CREATE INDEX ON student_group_access (atomic_group_id);
CREATE INDEX ON teaching_demands (planning_period_id, status);
CREATE INDEX ON teaching_demands (course_id);
CREATE INDEX ON teaching_demands (modality_id);
CREATE INDEX ON teaching_demands (phase_id);
CREATE INDEX ON demand_room_types (room_type_id);
CREATE INDEX ON demand_coverages (offering_id);
CREATE INDEX ON demand_coverages (course_requirement_id);
CREATE INDEX ON teaching_demand_groups (teaching_group_id);
CREATE INDEX ON teachers (last_name, first_name);
CREATE INDEX ON teacher_availability (teacher_id, weekday);
CREATE INDEX ON teacher_preferences (teacher_id);
CREATE INDEX ON teacher_qualifications (course_id);
CREATE INDEX ON teacher_affiliations (node_id);
CREATE INDEX ON teaching_assignments (teacher_id, status);
CREATE INDEX ON teaching_assignments (demand_id);
CREATE INDEX ON sites (node_id);
CREATE INDEX ON sites (travel_zone_id);
CREATE INDEX ON rooms (room_type_id, capacity) WHERE status='active';
CREATE INDEX ON rooms (room_type_id);
CREATE INDEX ON rooms (travel_zone_id);
CREATE INDEX ON room_equipment (equipment_id);
CREATE INDEX ON room_node_priorities (node_id);
CREATE INDEX ON travel_times (to_zone_id);
CREATE INDEX ON resource_blocks USING gist (resource_id, occupied_range);
CREATE INDEX ON calendar_policies (scope_node_id);
CREATE INDEX ON calendar_policies (site_id);
CREATE INDEX ON calendar_policy_programs (program_id);
CREATE INDEX ON calendar_time_slot_modalities (modality_id);
CREATE INDEX ON calendar_exceptions (policy_id, starts_at);
CREATE INDEX ON planning_phases (period_id);
CREATE INDEX ON planning_campaigns (period_id);
CREATE INDEX ON planning_campaigns (owner_node_id);
CREATE INDEX ON planning_scopes (campaign_id);
CREATE INDEX ON planning_scopes (node_id);
CREATE INDEX ON planning_scopes (program_id);
CREATE INDEX ON planning_scopes (cohort_id);
CREATE INDEX ON planning_scopes (teaching_group_id);
CREATE INDEX ON planning_campaign_groups (atomic_group_id);
CREATE INDEX ON campaign_constraint_settings (constraint_id);
CREATE INDEX ON timetable_versions (run_id);
CREATE INDEX ON timetable_versions (based_on_version_id);
CREATE INDEX ON session_series (version_id);
CREATE INDEX ON session_series (demand_id);
CREATE INDEX ON series_groups (teaching_group_id);
CREATE INDEX ON series_resources (resource_id);
CREATE INDEX ON session_identities (campaign_id);
CREATE INDEX ON session_identities (demand_id);
CREATE INDEX ON session_identities (replaces_session_id);
CREATE INDEX ON course_occurrences (version_id, starts_at);
CREATE INDEX ON course_occurrences (session_id);
CREATE INDEX ON course_occurrences (series_id);
CREATE INDEX ON occurrence_groups (teaching_group_id);
CREATE INDEX ON occurrence_resources (resource_id);
CREATE INDEX ON active_resource_reservations (session_id) WHERE status='active';
CREATE INDEX ON active_resource_reservations (block_id) WHERE status='active';
CREATE INDEX ON active_resource_reservations (resource_id);
CREATE INDEX ON active_resource_reservations (session_id);
CREATE INDEX ON active_resource_reservations (block_id);
CREATE INDEX ON active_resource_reservations (source_occurrence_id);
CREATE INDEX ON planning_conflicts (version_id, severity) WHERE resolved_at IS NULL;
CREATE INDEX ON planning_conflicts (version_id);
CREATE INDEX ON planning_conflicts (run_id);
CREATE INDEX ON planning_conflicts (occurrence_id);
CREATE INDEX ON planning_conflicts (demand_id);
CREATE INDEX ON planning_conflicts (constraint_code);
CREATE INDEX ON change_requests (status, submitted_at);
CREATE INDEX ON change_requests (session_id);
CREATE INDEX ON change_requests (demand_id);
CREATE INDEX ON change_requests (result_version_id);
CREATE INDEX ON change_requests (draft_version_id);
CREATE INDEX ON approval_steps (change_request_id);
CREATE INDEX ON approval_steps (version_id);
CREATE INDEX ON approval_steps (role_id);
CREATE INDEX ON publication_events (version_id);
CREATE INDEX ON publication_events (previous_version_id);
CREATE INDEX ON student_enrollments (atomic_group_id, valid_from, valid_to);
CREATE INDEX ON attendance_records (occurrence_id);
CREATE INDEX ON attendance_records (student_id);
CREATE INDEX ON conversations (last_message_at);
CREATE INDEX ON conversation_members (user_id);
CREATE INDEX ON conversation_messages (conversation_id, sent_at);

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


COMMIT;
