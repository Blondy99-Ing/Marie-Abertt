@control

## Clients, domaines et identité visuelle
# tenants : Organisation cliente contractuelle ; unité d'isolation.
id uuid pk : Identité stable
name varchar(200) : Nom affiché
slug varchar(100) : Identifiant de sous-domaine
legal_name varchar(250)? : Raison sociale
status varchar(24) {pending,provisioning,ready,suspended,closed} : Cycle de vie
timezone varchar(64) : Fuseau IANA par défaut
default_locale varchar(12) =fr : Langue initiale
u lower(slug) : un sous-domaine ne désigne qu'un client, sans distinction de casse
# tenant_domains : Noms d'hôte autorisés d'un client.
id uuid pk : Identité
tenant_id uuid ->tenants : Propriétaire
hostname varchar(253) : Nom DNS canonique, en minuscules
kind varchar(20) {platform,custom} : Sous-domaine EduPlan ou domaine du client
verification_state varchar(20) {pending,verified,failed} : Preuve de contrôle DNS
tls_state varchar(20) {pending,issued,failed} : État du certificat
is_primary boolean =false : Adresse principale
! CHECK (hostname = lower(hostname)) : forme canonique
! CHECK (NOT is_primary OR (verification_state='verified' AND tls_state='issued')) : jamais de domaine principal non vérifié
u hostname : résolution directe, pas d'usurpation
u tenant_id | is_primary : un seul domaine principal par client
# tenant_branding : Identité visuelle simple active (MVP).
tenant_id uuid pk ->tenants cascade : Client
display_name varchar(200) : Marque affichée
logo_asset_key varchar(512)? : Référence du média
login_background_asset_key varchar(512)? : Image de fond de la page de connexion
primary_color char(7)? : Couleur principale
accent_color char(7)? : Couleur secondaire
theme_version integer =1 : Invalidation du cache
! CHECK (primary_color ~ '^#[0-9A-Fa-f]{6}$' AND accent_color ~ '^#[0-9A-Fa-f]{6}$') : aucune valeur CSS libre

## Identités et accès
# users : Comptes d'authentification globaux.
id uuid pk : Identité globale
email_normalized varchar(254) : Courriel en minuscules
password_hash text? : Vide si connexion externe
is_active boolean =true : Activation
is_platform_admin boolean =false : Super Admin EduPlan
mfa_state varchar(16) =disabled {disabled,enabled,required} : Double authentification
last_login_at timestamptz? : Dernière connexion
! CHECK (email_normalized = lower(email_normalized)) : forme canonique
u email_normalized : un compte par courriel
# tenant_memberships : Adhésion d'un utilisateur à un client.
id uuid pk : Identité
tenant_id uuid ->tenants : Client
user_id uuid ->users : Utilisateur
status varchar(16) {invited,active,revoked} : Cycle de vie
joined_at timestamptz? : Date d'adhésion
u tenant_id, user_id : une adhésion par couple
# tenant_invitations : Invitation sécurisée, y compris celle du premier administrateur.
id uuid pk : Identité
tenant_id uuid ->tenants : Client
email_normalized varchar(254) : Destinataire
token_hash char(64) : Empreinte du jeton, jamais le jeton
role_code varchar(80) : Rôle local à attribuer à l'acceptation
scope_node_id uuid? : Sous-arbre du rôle (identifiant local) ; vide pour tout le client
invited_by uuid? ->users : Auteur ; vide pour l'invitation initiale
expires_at timestamptz : Expiration
accepted_at timestamptz? : Acceptation
u token_hash : un jeton n'ouvre qu'une invitation

## Infrastructure, modules et audit
# database_clusters : Serveurs PostgreSQL disponibles.
id uuid pk : Identité
name varchar(100) : Nom de gestion
endpoint_ref varchar(255) : Référence de configuration, jamais de secret
region varchar(80)? : Localisation
status varchar(16) {accepting,draining,offline} : État
u name : identification
# tenant_databases : Emplacement de la base d'un client, avec historique.
id uuid pk : Identité
tenant_id uuid ->tenants : Client
cluster_id uuid ->database_clusters : Serveur
database_name varchar(128) : Nom SQL
secret_ref varchar(512) : Référence du coffre de secrets
schema_release varchar(80) : Version de schéma en place
is_active boolean =true : Route active
u tenant_id | is_active : une seule base active par client
u cluster_id, database_name : pas de doublon sur un serveur
# module_catalog : Modules commercialisables.
code varchar(64) pk : Code stable
name varchar(120) : Libellé
api_version varchar(24) : Version du contrat
lifecycle varchar(16) {planned,beta,stable,deprecated} : Maturité
# tenant_module_entitlements : Droit d'un client sur un module.
tenant_id uuid ->tenants : Client
module_code varchar(64) ->module_catalog.code : Module
enabled boolean =false : Droit commercial
effective_at timestamptz? : Date d'effet
! PRIMARY KEY (tenant_id, module_code) : un état courant par couple
# provisioning_jobs : Opérations de création, suspension ou déplacement.
id uuid pk : Opération
tenant_id uuid ->tenants : Client
job_type varchar(20) {create,suspend,move,close} : Nature
idempotency_key varchar(120) : Clé antidoublon
state varchar(16) {queued,running,failed,retryable,done} : État
step varchar(60)? : Étape de reprise
attempts smallint =0 {>=0} : Essais
failure_detail text? : Diagnostic sans secret
started_at timestamptz? : Début
finished_at timestamptz? : Fin
u idempotency_key : relancer ne recrée rien
i state, tenant_id : reprise des opérations
# schema_deployments : Déploiement d'une version de schéma sur une base.
id uuid pk : Déploiement
tenant_database_id uuid ->tenant_databases : Base visée
release_tag varchar(80) : Version
state varchar(16) {queued,running,ok,failed} : État
attempt smallint =1 {>=1} : Essai
started_at timestamptz? : Début
finished_at timestamptz? : Fin
error_detail text? : Diagnostic
u tenant_database_id, release_tag, attempt : un essai identifié
# control_audit_events : Journal du Super Admin, en ajout seul.
id uuid pk : Événement
tenant_id uuid? ->tenants : Client concerné
actor_user_id uuid? ->users : Auteur
action varchar(90) : Action
details jsonb ={} : Détails sans secret
occurred_at timestamptz =now : Date
i tenant_id, occurred_at DESC : enquêtes par client

@tenant

## Organisation et sécurité
# tenant_settings : Ligne unique d'ancrage de la base.
tenant_id uuid pk : Copie de l'identifiant central
root_node_id uuid ->organization_nodes : Groupe parent unique
locale varchar(16) =fr : Langue
timezone varchar(64) : Fuseau
only_row boolean =true : Garantit l'unicité
attendance_opens_minutes integer =15 {between 0 and 1440} : L'appel s'ouvre tant de minutes avant le cours
attendance_closes_minutes integer =120 {between 0 and 43200} : L'enseignant peut le corriger tant de minutes après la fin
! CHECK (only_row) : valeur unique autorisée
u only_row : une seule ligne par base
u root_node_id : racine référencée une fois
# organization_node_types : Types d'entité définis par le client.
id uuid pk : Type
code varchar(80) : Code stable
label varchar(160) : Libellé
category varchar(20) {administrative,academic,mixed} : Nature
is_active boolean =true : Disponible
u lower(code) : code non ambigu
# organization_nodes : Arborescence libre ; une racine protégée.
id uuid pk : Nœud
parent_id uuid? ->organization_nodes : Parent ; vide pour la racine
node_type_id uuid ->organization_node_types : Type
code varchar(80) : Code local
name varchar(200) : Nom
description text? : Description
is_root boolean =false : Racine
row_version integer =1 : Verrou optimiste
archived_at timestamptz? : Archivage
! CHECK (is_root = (parent_id IS NULL)) : seule la racine n'a pas de parent
! CHECK (NOT is_root OR archived_at IS NULL) : racine jamais archivée
u is_root | is_root : une seule racine
u parent_id, lower(code) | archived_at IS NULL : pas de code en double entre frères actifs
# capability_definitions : Capacités métier connues du code.
code varchar(90) pk : Capacité
module_code varchar(64) : Module d'origine
description text? : Sens métier
# node_capabilities : Activation d'une capacité sur un nœud.
node_id uuid ->organization_nodes cascade : Nœud
capability_code varchar(90) ->capability_definitions.code : Capacité
effect varchar(8) {allow,deny} : Décision
inherit_to_children boolean =true : Propagation
! PRIMARY KEY (node_id, capability_code) : une décision locale
# organization_type_rules : Relations parent-enfant permises.
id uuid pk : Règle
parent_type_id uuid ->organization_node_types : Type parent
child_type_id uuid ->organization_node_types : Type enfant
allowed boolean =true : Autorisation
u parent_type_id, child_type_id : règle déterministe
# organization_node_events : Historique de l'arbre.
id uuid pk : Événement
node_id uuid ->organization_nodes : Nœud
actor_user_id uuid : Auteur (identité centrale)
event_type varchar(20) {create,move,rename,archive,capability} : Nature
payload jsonb : Avant et après
occurred_at timestamptz =now : Date
i node_id, occurred_at DESC : historique d'une fiche
# roles : Rôles locaux.
id uuid pk : Rôle
code varchar(80) : Code
label varchar(160) : Nom
is_system boolean =false : Prédéfini
u code : résolution stable
# permissions : Actions autorisables.
code varchar(90) pk : Action, par ex. planning.publish
module_code varchar(64) : Module
description varchar(250) : Sens métier
# role_permissions : Permissions d'un rôle.
role_id uuid ->roles cascade : Rôle
permission_code varchar(90) ->permissions.code : Permission
! PRIMARY KEY (role_id, permission_code) : sans doublon
# user_role_assignments : Rôle donné à un utilisateur sur un périmètre.
id uuid pk : Attribution
global_user_id uuid : Identité centrale
role_id uuid ->roles : Rôle
scope_node_id uuid ->organization_nodes : Sous-arbre ; la racine vaut tout le tenant
valid_from timestamptz =now : Début
valid_until timestamptz? : Fin
granted_by uuid : Auteur
! CHECK (valid_until IS NULL OR valid_until > valid_from) : période cohérente
u global_user_id, role_id, scope_node_id, valid_from : pas de doublon
# tenant_audit_events : Journal métier, en ajout seul.
id uuid pk : Événement
actor_user_id uuid? : Auteur ; vide pour un traitement automatique
action varchar(100) : Action
subject_type varchar(80) : Nature de la cible
subject_id uuid? : Cible
details jsonb ={} : Détails non sensibles
occurred_at timestamptz =now : Date
i subject_type, subject_id, occurred_at DESC : historique d'un objet
# tenant_outbox_events : Événements à diffuser après validation.
id uuid pk : Événement
event_type varchar(100) : Contrat versionné
aggregate_id uuid : Objet source
payload jsonb ={} : Message
published_at timestamptz? : Diffusion
attempts integer =0 {>=0} : Essais
i created_at | published_at IS NULL : messages en attente
# notification_deliveries : Envois de notification.
id uuid pk : Envoi
outbox_event_id uuid ->tenant_outbox_events : Événement
recipient_user_id uuid : Destinataire
channel varchar(16) {email,in_app} : Canal
status varchar(16) =pending {pending,sent,failed} : État
attempts integer =0 {>=0} : Essais
read_at timestamptz? : Lecture dans l'application
u outbox_event_id, recipient_user_id, channel : envoi idempotent
i recipient_user_id, created_at DESC : boîte d'une personne
# push_devices : Téléphones à prévenir quand l'application est fermée.
id uuid pk : Téléphone
user_id uuid : Personne connectée en dernier
installation varchar(64) : Identifiant Firebase de l'installation
last_seen_at timestamptz =now : Dernière ouverture de l'application
u installation : un téléphone, une seule personne
i user_id : téléphones d'une personne

## Pédagogie
# academic_years : Années académiques.
id uuid pk : Année
code varchar(30) : Par ex. 2026-2027
starts_on date : Début
ends_on date : Fin
! CHECK (ends_on > starts_on) : bornes cohérentes
u code : identification
# academic_terms : Périodes réelles d'une année.
id uuid pk : Période
academic_year_id uuid ->academic_years : Année
code varchar(40) : Par ex. S1
label varchar(100) : Libellé
starts_on date : Début
ends_on date : Fin
! CHECK (ends_on > starts_on) : bornes cohérentes
! UNIQUE (id, academic_year_id) : cible de FK composite
u academic_year_id, code : code unique dans l'année
# academic_levels : Niveaux pédagogiques.
id uuid pk : Niveau
code varchar(60) : L1, L2…
label varchar(120) : Libellé
sort_order integer : Ordre
u code : référence stable
# programs : Formations.
id uuid pk : Programme
owner_node_id uuid ->organization_nodes : Unité responsable (capacité manage_programs)
code varchar(80) : Référence
name varchar(220) : Nom
status varchar(16) =active {active,archived} : État
u lower(code) : référence unique du client
# program_versions : Maquette versionnée, figée à la publication.
id uuid pk : Version
program_id uuid ->programs : Programme
version_no integer {>0} : Numéro
status varchar(16) =draft {draft,published,retired} : État
published_at timestamptz? : Gel
u program_id, version_no : version identifiée
# curriculum_semesters : Semestre relatif, indépendant de toute année civile.
id uuid pk : Semestre
program_version_id uuid ->program_versions cascade : Maquette
semester_no smallint {between 1 and 20} : Rang
label varchar(80) : Nom
level_id uuid ->academic_levels : Niveau
! UNIQUE (id, program_version_id, level_id) : cible de FK composite
u program_version_id, semester_no : rang unique
# curriculum_units : Unités d'enseignement ; le niveau vient du semestre.
id uuid pk : UE
curriculum_semester_id uuid ->curriculum_semesters cascade : Semestre
code varchar(60) : Code
title varchar(200) : Intitulé
credits numeric(6,2)? {>=0} : Crédits
order_no smallint =1 : Ordre
u curriculum_semester_id, lower(code) : code unique dans le semestre
# courses : Catalogue des matières.
id uuid pk : Matière
code varchar(80) : Référence
name varchar(220) : Nom
is_active boolean =true : Disponible
u lower(code) : référence unique
# curriculum_courses : Matière d'une UE.
id uuid pk : Ligne
unit_id uuid ->curriculum_units cascade : UE
course_id uuid ->courses : Matière
coefficient numeric(8,3)? {>=0} : Pondération
u unit_id, course_id : pas de doublon dans l'UE
# teaching_modalities : CM, TD, TP ou autre.
id uuid pk : Modalité
code varchar(30) : Code
name varchar(120) : Libellé
requires_room boolean =true : Faux pour un cours à distance
u code : référence stable
# course_requirements : Exigence de maquette : volume et type de salle.
id uuid pk : Exigence
curriculum_course_id uuid ->curriculum_courses cascade : Matière de maquette
modality_id uuid ->teaching_modalities : Modalité
required_minutes integer {>0} : Volume par groupe
u curriculum_course_id, modality_id : un quota par modalité
# requirement_room_types : Types de salle acceptés par une exigence ; aucun = tous.
course_requirement_id uuid ->course_requirements cascade : Exigence
room_type_id uuid ->room_types : Type accepté
! PRIMARY KEY (course_requirement_id, room_type_id) : sans doublon
# requirement_equipment : Équipements exigés.
course_requirement_id uuid ->course_requirements cascade : Exigence
equipment_id uuid ->equipment_types : Équipement
min_quantity integer =1 {>0} : Quantité
! PRIMARY KEY (course_requirement_id, equipment_id) : sans doublon
# cohorts : Promotion d'une année, d'une maquette et d'un niveau.
id uuid pk : Promotion
owner_node_id uuid ->organization_nodes : Unité responsable
academic_year_id uuid ->academic_years : Année
program_version_id uuid ->program_versions : Maquette
level_id uuid ->academic_levels : Niveau
code varchar(60) : Code
label varchar(150) : Nom
estimated_size integer =0 {>=0} : Effectif prévu
max_daily_minutes integer =480 {between 60 and 1440} : Plafond quotidien de cours
! UNIQUE (id, program_version_id, level_id) : cible de FK composite
! UNIQUE (id, academic_year_id) : cible de FK composite
u academic_year_id, program_version_id, level_id, lower(code) : promotion identifiée
# curriculum_term_offerings : Ouverture d'un semestre pour une promotion, sur une période réelle.
id uuid pk : Ouverture
cohort_id uuid : Promotion
curriculum_semester_id uuid : Semestre relatif
academic_term_id uuid : Période réelle
program_version_id uuid : Porté pour les FK composites
level_id uuid : Porté pour les FK composites
academic_year_id uuid : Porté pour les FK composites
status varchar(16) =planned {planned,open,closed} : État
! FOREIGN KEY (cohort_id, program_version_id, level_id) REFERENCES cohorts(id, program_version_id, level_id) : promotion, maquette et niveau concordent
! FOREIGN KEY (curriculum_semester_id, program_version_id, level_id) REFERENCES curriculum_semesters(id, program_version_id, level_id) : semestre de la même maquette et du même niveau
! FOREIGN KEY (cohort_id, academic_year_id) REFERENCES cohorts(id, academic_year_id) : même année que la promotion
! FOREIGN KEY (academic_term_id, academic_year_id) REFERENCES academic_terms(id, academic_year_id) : même année que la période
u cohort_id, curriculum_semester_id, academic_term_id : ouverture unique
# atomic_groups : Groupes élémentaires disjoints ; unité de collision.
id uuid pk : Groupe
cohort_id uuid ->cohorts : Promotion
code varchar(60) : Code
size_estimate integer {>=0} : Effectif
u cohort_id, lower(code) : code unique
# teaching_groups : Groupe de cours, composé de groupes élémentaires.
id uuid pk : Groupe
code varchar(80) : Code
label varchar(150) : Nom
u lower(code) : référence unique
# teaching_group_members : Composition d'un groupe de cours.
teaching_group_id uuid ->teaching_groups cascade : Groupe de cours
atomic_group_id uuid ->atomic_groups : Groupe élémentaire
! PRIMARY KEY (teaching_group_id, atomic_group_id) : sans doublon
# student_group_access : Lecture du planning par un apprenant, sans module Étudiants.
id uuid pk : Accès
global_user_id uuid : Identité centrale
atomic_group_id uuid ->atomic_groups : Groupe élémentaire
valid_from date : Début
valid_to date? : Fin
! CHECK (valid_to IS NULL OR valid_to >= valid_from) : période cohérente
u global_user_id, atomic_group_id, valid_from : pas de doublon
# teaching_demands : Besoin à planifier : une même séance pour tous ses groupes.
id uuid pk : Besoin
planning_period_id uuid ->planning_periods : Période
phase_id uuid? : Phase facultative
course_id uuid ->courses : Matière
modality_id uuid ->teaching_modalities : Modalité
required_minutes integer {>0} : Volume de la période
delivered_before_minutes integer =0 {>=0} : Volume déjà assuré hors EduPlan, avant la date d'effet
min_session_minutes integer {>0} : Durée minimale d'une séance
max_session_minutes integer : Durée maximale d'une séance
status varchar(16) =pending {pending,ready,blocked,completed} : État
! CHECK (min_session_minutes <= max_session_minutes AND max_session_minutes <= required_minutes) : bornes cohérentes
! CHECK (delivered_before_minutes <= required_minutes) : jamais plus que le volume
! FOREIGN KEY (phase_id, planning_period_id) REFERENCES planning_phases(id, period_id) : la phase appartient à la période
i planning_period_id, status : diagnostic
# demand_room_types : Types de salle propres à un besoin ; remplacent ceux de la maquette.
demand_id uuid ->teaching_demands cascade : Besoin
room_type_id uuid ->room_types : Type accepté
! PRIMARY KEY (demand_id, room_type_id) : sans doublon
# demand_coverages : Ouvertures et exigences couvertes ; plusieurs pour un cours mutualisé.
demand_id uuid ->teaching_demands cascade : Besoin
offering_id uuid ->curriculum_term_offerings : Ouverture
course_requirement_id uuid ->course_requirements : Exigence
! PRIMARY KEY (demand_id, offering_id, course_requirement_id) : sans doublon
# teaching_demand_groups : Groupes réunis par le besoin.
demand_id uuid ->teaching_demands cascade : Besoin
teaching_group_id uuid ->teaching_groups : Groupe de cours
! PRIMARY KEY (demand_id, teaching_group_id) : sans doublon

## Enseignants, lieux et ressources
# teachers : Enseignants.
id uuid pk : Enseignant
global_user_id uuid? : Compte éventuel
employee_code varchar(80)? : Matricule
title varchar(20)? : Civilité ou titre
first_name varchar(120) : Prénom
last_name varchar(120) : Nom
grade varchar(80)? : Grade
email varchar(254)? : Courriel
phone varchar(35)? : Téléphone
status varchar(16) =active {pending,active,inactive} : État
availability_note varchar(500)? : Précision de l'enseignant sur ses disponibilités
u employee_code | employee_code IS NOT NULL : matricule unique
u global_user_id | global_user_id IS NOT NULL : un compte, un enseignant
i last_name, first_name : répertoire
# teacher_availability : Disponibilités hebdomadaires.
id uuid pk : Règle
teacher_id uuid ->teachers cascade : Enseignant
weekday smallint {between 1 and 7} : Jour ISO
time_start time : Début
time_end time : Fin
effect varchar(16) {available,unavailable} : Effet
valid_from date : Début de validité
valid_to date? : Fin de validité
! CHECK (time_end > time_start) : plage cohérente
i teacher_id, weekday : lecture d'une semaine
# teacher_preferences : Préférences souples.
id uuid pk : Préférence
teacher_id uuid ->teachers cascade : Enseignant
weekday smallint {between 1 and 7} : Jour ISO
time_start time : Début
time_end time : Fin
weight smallint {between -10 and 10} : Négatif pour éviter, positif pour préférer
! CHECK (time_end > time_start) : plage cohérente
# teacher_workload_policies : Charge maximale.
id uuid pk : Règle
teacher_id uuid ->teachers cascade : Enseignant
max_weekly_minutes integer {>0} : Plafond par semaine
max_daily_minutes integer {>0} : Plafond par jour
valid_from date : Début
valid_to date? : Fin
! CHECK (max_daily_minutes <= max_weekly_minutes) : plafonds cohérents
u teacher_id, valid_from : une règle par date d'effet
# teacher_qualifications : Matières maîtrisées.
teacher_id uuid ->teachers cascade : Enseignant
course_id uuid ->courses : Matière
valid_from date? : Début
valid_to date? : Fin
! PRIMARY KEY (teacher_id, course_id) : sans doublon
# teacher_affiliations : Rattachements.
id uuid pk : Rattachement
teacher_id uuid ->teachers cascade : Enseignant
node_id uuid ->organization_nodes : Unité
valid_from date : Début
valid_to date? : Fin
u teacher_id, node_id, valid_from : pas de doublon
# teaching_assignments : Enseignant confirmé d'un besoin ; fixe pour le solveur.
id uuid pk : Affectation
demand_id uuid ->teaching_demands : Besoin
teacher_id uuid ->teachers : Enseignant
role varchar(16) =lead {lead,assistant} : Rôle
assigned_minutes integer {>0} : Charge
status varchar(16) =proposed {proposed,confirmed,replaced} : État
assigned_by uuid : Auteur
u demand_id, teacher_id | status <> 'replaced' : une affectation vivante par enseignant
i teacher_id, status : charge
# sites : Lieux physiques.
id uuid pk : Site
node_id uuid? ->organization_nodes : Unité liée
code varchar(60) : Code
name varchar(160) : Nom
address text? : Adresse
timezone varchar(64) : Fuseau
travel_zone_id uuid? ->travel_zones : Zone par défaut
u lower(code) : référence unique
# buildings : Bâtiments.
id uuid pk : Bâtiment
site_id uuid ->sites : Site
code varchar(40) : Code
name varchar(160) : Nom
u site_id, lower(code) : code unique
# floors : Étages.
id uuid pk : Étage
building_id uuid ->buildings : Bâtiment
label varchar(80) : Nom affiché
floor_number smallint : Niveau
u building_id, floor_number : niveau unique
# room_types : Types de salle.
id uuid pk : Type
code varchar(50) : Code
label varchar(120) : Libellé
u code : référence stable
# rooms : Salles.
id uuid pk : Salle
floor_id uuid ->floors : Étage
room_type_id uuid ->room_types : Type
code varchar(60) : Code
name varchar(120)? : Nom
capacity integer {>0} : Places
status varchar(16) =active {active,archived} : État ; la maintenance passe par resource_blocks
travel_zone_id uuid? ->travel_zones : Zone, si différente du site
u floor_id, lower(code) : code unique
i room_type_id, capacity | status='active' : salles compatibles
# equipment_types : Types d'équipement.
id uuid pk : Équipement
code varchar(60) : Code
label varchar(120) : Libellé
u code : référence stable
# room_equipment : Équipements d'une salle.
room_id uuid ->rooms cascade : Salle
equipment_id uuid ->equipment_types : Équipement
quantity integer {>=0} : Quantité
! PRIMARY KEY (room_id, equipment_id) : sans doublon
i equipment_id : salles équipées
# room_node_priorities : Priorité non exclusive d'une unité.
room_id uuid ->rooms cascade : Salle
node_id uuid ->organization_nodes : Unité
priority smallint {>=0} : Priorité
! PRIMARY KEY (room_id, node_id) : sans doublon
# travel_zones : Zones de déplacement.
id uuid pk : Zone
code varchar(50) : Code
name varchar(150) : Nom
u code : référence stable
# travel_times : Temps minimal entre deux zones, par sens.
id uuid pk : Trajet
from_zone_id uuid ->travel_zones : Départ
to_zone_id uuid ->travel_zones : Arrivée
transport_mode varchar(30) =default : Mode
minimum_minutes integer {>=0} : Durée minimale
u from_zone_id, to_zone_id, transport_mode : matrice sans doublon
# schedulable_resources : Identité réservable, créée automatiquement.
id uuid pk : Ressource
kind varchar(16) {teacher,room,atomic_group} : Nature
teacher_id uuid? ->teachers : Enseignant
room_id uuid? ->rooms : Salle
atomic_group_id uuid? ->atomic_groups : Groupe élémentaire
! CHECK (num_nonnulls(teacher_id, room_id, atomic_group_id) = 1) : exactement une cible
! CHECK ((kind='teacher') = (teacher_id IS NOT NULL) AND (kind='room') = (room_id IS NOT NULL) AND (kind='atomic_group') = (atomic_group_id IS NOT NULL)) : nature conforme à la cible
u teacher_id : une seule ressource par enseignant (anti-contournement)
u room_id : une seule ressource par salle
u atomic_group_id : une seule ressource par groupe
# resource_blocks : Toute indisponibilité datée : absence, maintenance, fermeture.
id uuid pk : Indisponibilité
resource_id uuid ->schedulable_resources : Ressource
block_kind varchar(16) {absence,maintenance,closure,other} : Nature
occupied_range tstzrange : Intervalle [début, fin)
reason text : Motif
state varchar(16) =declared {declared,active,cancelled} : Déclarée, effective ou annulée
created_by uuid : Auteur
! CHECK (NOT isempty(occupied_range) AND NOT lower_inf(occupied_range) AND NOT upper_inf(occupied_range)) : intervalle borné et non vide
g resource_id, occupied_range : recherche d'indisponibilité

## Calendrier, planification et publication
# calendar_policies : Règles horaires héritables. Priorité : site, puis nœud, puis racine.
id uuid pk : Règle
scope_node_id uuid? ->organization_nodes : Nœud visé
site_id uuid? ->sites : Site visé
name varchar(150) : Nom
valid_from date : Début
valid_to date? : Fin
timezone varchar(64) : Fuseau
priority integer =0 : Départage à portée égale
! CHECK (num_nonnulls(scope_node_id, site_id) = 1) : exactement une portée ; la racine pour tout le tenant
! CHECK (valid_to IS NULL OR valid_to >= valid_from) : période cohérente
# calendar_time_slots : Créneaux et pauses.
id uuid pk : Plage
policy_id uuid ->calendar_policies cascade : Règle
weekday smallint {between 1 and 7} : Jour ISO
start_time time : Début
end_time time : Fin
slot_kind varchar(16) {teaching,break,closed} : Nature
label varchar(80)? : Libellé
! CHECK (end_time > start_time) : plage dans la journée
u policy_id, weekday, start_time : plage identifiée
# calendar_policy_programs : Programmes utilisant un profil horaire réutilisable.
policy_id uuid ->calendar_policies cascade : Profil horaire
program_id uuid ->programs cascade : Programme concerné
! PRIMARY KEY (policy_id, program_id) : sans doublon
# calendar_time_slot_modalities : Modalités autorisées sur un créneau ; vide signifie toutes.
slot_id uuid ->calendar_time_slots cascade : Créneau
modality_id uuid ->teaching_modalities cascade : Modalité autorisée
! PRIMARY KEY (slot_id, modality_id) : sans doublon
# calendar_exceptions : Jours fériés, vacances, fermetures, ouvertures.
id uuid pk : Exception
policy_id uuid ->calendar_policies cascade : Règle
starts_at timestamptz : Début
ends_at timestamptz : Fin
kind varchar(16) {holiday,vacation,closure,opening} : Nature
reason text? : Motif
! CHECK (ends_at > starts_at) : intervalle cohérent
i policy_id, starts_at : exceptions d'une règle
# planning_periods : Fenêtre libre de planification.
id uuid pk : Période
name varchar(120) : Nom
starts_on date : Début
ends_on date : Fin
! CHECK (ends_on >= starts_on) : bornes cohérentes
# planning_phases : Découpage facultatif.
id uuid pk : Phase
period_id uuid ->planning_periods cascade : Période
name varchar(120) : Nom
starts_on date : Début
ends_on date : Fin
! CHECK (ends_on >= starts_on) : bornes cohérentes
! UNIQUE (id, period_id) : cible de FK composite
# planning_campaigns : Campagne de planification.
id uuid pk : Campagne
name varchar(180) : Nom
kind varchar(16) {term,month,custom} : Nature
period_id uuid ->planning_periods : Période
owner_node_id uuid ->organization_nodes : Unité responsable
status varchar(16) =draft {draft,running,review,closed} : État
effective_from date? : Date d'effet : rien n'est planifié avant elle ; vide = début de la période
created_by uuid : Auteur
# planning_scopes : Ciblage saisi par l'utilisateur.
id uuid pk : Ligne
campaign_id uuid ->planning_campaigns cascade : Campagne
node_id uuid? ->organization_nodes : Unité
program_id uuid? ->programs : Programme
cohort_id uuid? ->cohorts : Promotion
teaching_group_id uuid? ->teaching_groups : Groupe
scope_mode varchar(8) =include {include,exclude} : Inclure ou exclure
! CHECK (num_nonnulls(node_id, program_id, cohort_id, teaching_group_id) = 1) : exactement une cible
# planning_campaign_groups : Périmètre résolu et figé au lancement.
campaign_id uuid ->planning_campaigns cascade : Campagne
atomic_group_id uuid ->atomic_groups : Groupe élémentaire
resolved_at timestamptz =now : Date de résolution
! PRIMARY KEY (campaign_id, atomic_group_id) : sans doublon
i atomic_group_id : campagnes concurrentes
# constraint_definitions : Contraintes connues du moteur.
id uuid pk : Contrainte
code varchar(100) : Code
default_strength varchar(8) {hard,soft} : Force par défaut
is_safety boolean =false : Non modifiable par campagne
params_schema jsonb ={} : Schéma des paramètres
engine_version varchar(50) : Version compatible
u code : référence stable
# campaign_constraint_settings : Réglages d'une campagne.
id uuid pk : Réglage
campaign_id uuid ->planning_campaigns cascade : Campagne
constraint_id uuid ->constraint_definitions : Contrainte
strength varchar(8) {hard,soft} : Force
enabled boolean =true : Active
weight integer =1 {>=0} : Poids
parameters jsonb ={} : Paramètres
u campaign_id, constraint_id : un réglage par contrainte
# planning_runs : Calculs du solveur.
id uuid pk : Calcul
campaign_id uuid ->planning_campaigns : Campagne
idempotency_key varchar(100) : Clé antidoublon
input_snapshot jsonb : Entrées figées
input_hash char(64) : Empreinte des entrées
model_version varchar(50) : Version du modèle
status varchar(16) {queued,running,optimal,feasible,infeasible,unknown,error} : État
time_limit_seconds integer {>0} : Durée maximale
started_at timestamptz? : Début
finished_at timestamptz? : Fin
diagnostic jsonb? : Explication
requested_by uuid : Demandeur
u campaign_id, idempotency_key : un seul lancement
# timetable_versions : Versions d'emploi du temps ; figées après publication.
id uuid pk : Version
campaign_id uuid ->planning_campaigns : Campagne
version_no integer {>0} : Numéro
label varchar(150)? : Nom
state varchar(16) =draft {draft,submitted,approved,rejected,published,superseded} : État
run_id uuid? ->planning_runs : Calcul d'origine ; un calcul peut produire plusieurs versions
based_on_version_id uuid? ->timetable_versions : Version de départ
objective_value numeric? : Score
coverage jsonb? : Volumes placés et non placés
created_by uuid : Auteur
published_at timestamptz? : Publication
u campaign_id, version_no : version identifiée
u campaign_id | state='published' : une seule version officielle par campagne
# session_series : Séance répétée : jour, heure, cycle et durée.
id uuid pk : Série
version_id uuid ->timetable_versions cascade : Version
demand_id uuid ->teaching_demands : Besoin
frequency varchar(10) {weekly,one_time} : Répétition
week_interval smallint =1 {between 1 and 8} : 1 = chaque semaine, 2 = alternance A/B
anchor_date date : Semaine d'origine du cycle
weekday smallint {between 1 and 7} : Jour ISO
starts_on date : Début
ends_on date : Fin
local_start_time time : Heure locale
duration_minutes integer {>0} : Durée
timezone varchar(64) : Fuseau IANA
is_locked boolean =false : Non déplaçable par le solveur
! CHECK (ends_on >= starts_on) : bornes cohérentes
! CHECK (frequency <> 'one_time' OR starts_on = ends_on) : séance ponctuelle d'un jour
i version_id : affichage
# series_groups : Groupes d'une série.
series_id uuid ->session_series cascade : Série
teaching_group_id uuid ->teaching_groups : Groupe
! PRIMARY KEY (series_id, teaching_group_id) : sans doublon
# series_resources : Enseignants et salles d'une série.
series_id uuid ->session_series cascade : Série
resource_id uuid ->schedulable_resources : Ressource
role varchar(16) {lead,assistant,room} : Rôle
! PRIMARY KEY (series_id, resource_id) : une ressource, un rôle
# session_identities : Identité stable d'une séance, conservée entre les versions.
id uuid pk : Séance (référence des présences et de la paie)
campaign_id uuid ->planning_campaigns : Campagne
demand_id uuid ->teaching_demands : Besoin
origin varchar(16) {solver,manual,makeup,import} : Origine
replaces_session_id uuid? ->session_identities : Séance remplacée ; vide pour un rattrapage libre
execution_status varchar(16) =planned {planned,delivered,not_delivered} : Réalisation constatée
execution_recorded_by uuid? : Auteur du constat
execution_recorded_at timestamptz? : Date du constat
! CHECK (replaces_session_id IS NULL OR replaces_session_id <> id) : pas d'auto-remplacement
! CHECK ((execution_status='planned') = (execution_recorded_by IS NULL AND execution_recorded_at IS NULL)) : constat signé
i campaign_id : séances d'une campagne
# course_occurrences : Placement daté d'une séance dans une version.
id uuid pk : Placement
version_id uuid ->timetable_versions cascade : Version
session_id uuid ->session_identities : Séance stable
series_id uuid? ->session_series : Série éventuelle
starts_at timestamptz : Début
ends_at timestamptz : Fin
status varchar(12) =planned {planned,cancelled} : Maintenue ou annulée dans cette version
is_locked boolean =false : Non déplaçable
! CHECK (ends_at > starts_at) : intervalle cohérent
! UNIQUE (id, session_id) : cible de FK composite
u version_id, session_id : une séance apparaît une fois par version
i version_id, starts_at : calendrier
# occurrence_groups : Groupes d'un placement.
occurrence_id uuid ->course_occurrences cascade : Placement
teaching_group_id uuid ->teaching_groups : Groupe
! PRIMARY KEY (occurrence_id, teaching_group_id) : sans doublon
# occurrence_resources : Enseignants et salles d'un placement ; l'horaire vient du placement.
occurrence_id uuid ->course_occurrences cascade : Placement
resource_id uuid ->schedulable_resources : Ressource
role varchar(16) {lead,assistant,room} : Rôle
! PRIMARY KEY (occurrence_id, resource_id) : une ressource, un rôle
i resource_id : emploi du temps d'une ressource
# active_resource_reservations : Registre officiel unique, protégé par exclusion SQL.
id uuid pk : Réservation
resource_id uuid ->schedulable_resources : Ressource occupée
occupied_range tstzrange : Intervalle [début, fin)
session_id uuid? ->session_identities : Séance officielle
source_occurrence_id uuid? : Placement d'origine
block_id uuid? ->resource_blocks : Indisponibilité
status varchar(10) =active {active,released} : État
released_at timestamptz? : Libération
! CHECK (num_nonnulls(session_id, block_id) = 1) : une séance ou une indisponibilité
! CHECK ((session_id IS NULL) = (source_occurrence_id IS NULL)) : séance et placement vont ensemble
! CHECK ((status='released') = (released_at IS NOT NULL)) : libération datée
! CHECK (NOT isempty(occupied_range)) : intervalle non vide
! FOREIGN KEY (source_occurrence_id, session_id) REFERENCES course_occurrences(id, session_id) : le placement est bien celui de la séance
! EXCLUDE USING gist (resource_id WITH =, occupied_range WITH &&) WHERE (status='active') : aucun chevauchement officiel
i session_id | status='active' : comparaison différentielle
i block_id | status='active' : levée d'une indisponibilité
# planning_conflicts : Conflits et besoins non placés d'une version.
id uuid pk : Conflit
version_id uuid ->timetable_versions cascade : Version
run_id uuid? ->planning_runs : Calcul éventuel
occurrence_id uuid? ->course_occurrences cascade : Placement concerné
demand_id uuid? ->teaching_demands : Besoin concerné
constraint_code varchar(100) ->constraint_definitions.code : Contrainte
severity varchar(10) {error,warning} : Gravité
source varchar(16) {solver,manual,publication,validation} : Origine
details jsonb ={} : Explication
resolved_at timestamptz? : Résolution
i version_id, severity | resolved_at IS NULL : erreurs bloquantes
# change_requests : Demandes de modification.
id uuid pk : Demande
request_kind varchar(12) {move,cancel,replace,makeup,add} : Nature
session_id uuid? ->session_identities : Séance visée
demand_id uuid? ->teaching_demands : Besoin, pour un ajout ou un rattrapage
reason text : Motif
proposed_changes jsonb ={} : Horaire, salle ou enseignant proposés
status varchar(12) =draft {draft,submitted,approved,rejected,applied,withdrawn} : État
requested_by uuid : Demandeur
submitted_at timestamptz? : Dépôt
result_version_id uuid? ->timetable_versions : Version qui l'applique
draft_version_id uuid? ->timetable_versions : Version de travail qui la prépare
snapshot jsonb ={} : Séance et demandeur, tels qu'au dépôt
! CHECK (CASE WHEN request_kind IN ('makeup','add') THEN demand_id IS NOT NULL ELSE session_id IS NOT NULL END) : cible selon la nature
! CHECK ((status='applied') = (result_version_id IS NOT NULL)) : application tracée
i status, submitted_at : file de validation
# approval_steps : Étapes d'approbation.
id uuid pk : Étape
change_request_id uuid? ->change_requests cascade : Demande
version_id uuid? ->timetable_versions cascade : Version
step_order smallint {>0} : Ordre
role_id uuid ->roles : Rôle attendu
decision varchar(10) =pending {pending,approved,rejected} : Décision
decided_by uuid? : Décideur
decided_at timestamptz? : Date
comment text? : Commentaire
! CHECK (num_nonnulls(change_request_id, version_id) = 1) : une seule cible
! CHECK ((decision='pending') = (decided_by IS NULL) AND (decision='pending') = (decided_at IS NULL)) : décision signée et datée
! CHECK (decision <> 'rejected' OR length(trim(comment)) > 0 AND comment IS NOT NULL) : refus motivé
u change_request_id, step_order | change_request_id IS NOT NULL : ordre unique
u version_id, step_order | version_id IS NOT NULL : ordre unique
# publication_events : Journal des publications.
id uuid pk : Événement
version_id uuid ->timetable_versions : Version
previous_version_id uuid? ->timetable_versions : Version remplacée
actor_user_id uuid : Auteur
kept_count integer : Réservations inchangées
released_count integer : Réservations libérées
added_count integer : Réservations ajoutées
occurred_at timestamptz =now : Date
i version_id : historique
# import_jobs : Imports Excel.
id uuid pk : Import
import_type varchar(40) : Nature
template_version varchar(20) : Version du modèle
file_key varchar(512) : Fichier
file_hash char(64) : Empreinte
mode varchar(8) =atomic {atomic,partial} : Tout ou lignes valides
state varchar(12) {uploaded,validated,applied,cancelled,error} : État
requested_by uuid : Auteur
applied_at timestamptz? : Application
u import_type, file_hash | state='applied' : un fichier n'est appliqué qu'une fois
# import_job_rows : Résultat ligne par ligne.
id uuid pk : Ligne
job_id uuid ->import_jobs cascade : Import
row_no integer {>0} : Numéro
state varchar(10) {valid,rejected,applied} : Résultat
raw jsonb : Contenu lu
errors jsonb =[] : Erreurs
u job_id, row_no : une ligne, un résultat

## Étudiants et présences
# students : Étudiant connu de l'établissement, indépendamment de son compte de connexion.
id uuid pk : Étudiant
global_user_id uuid? : Compte lié, s'il existe
registration_number varchar(80) : Matricule
first_name varchar(120) : Prénom
last_name varchar(120) : Nom
email varchar(254)? : Courriel
status varchar(16) {active,inactive} =active : Situation
! UNIQUE (registration_number) : un matricule désigne un étudiant
# student_enrollments : Inscription datée d'un étudiant dans un groupe élémentaire.
id uuid pk : Inscription
student_id uuid ->students : Étudiant
atomic_group_id uuid ->atomic_groups : Groupe
valid_from date : Début
valid_to date? : Fin
! CHECK (valid_to IS NULL OR valid_to >= valid_from) : période cohérente
! UNIQUE (student_id, atomic_group_id, valid_from) : pas de doublon
i atomic_group_id, valid_from, valid_to : liste d'appel d'un groupe
# attendance_records : Présence relevée pour une séance.
id uuid pk : Relevé
occurrence_id uuid ->course_occurrences : Séance
student_id uuid ->students : Étudiant
status varchar(16) {present,absent} : Constat
marked_by uuid : Auteur du relevé
marked_at timestamptz =now : Moment du relevé
note varchar(250)? : Remarque
! UNIQUE (occurrence_id, student_id) : un constat par étudiant et par séance
i occurrence_id : relevés d'une séance
# lesson_logs : Cahier de texte : ce qui a été fait pendant une séance.
id uuid pk : Page
session_id uuid ->session_identities : Séance, conservée d'une version à l'autre
content text : Contenu traité
homework text? : Travail à faire
written_by uuid : Auteur
written_at timestamptz =now : Dernière écriture
u session_id : une page par séance

## Messagerie
# conversations : Échange entre membres d'un établissement.
id uuid pk : Conversation
kind varchar(10) {direct,group} : À deux ou en groupe
subject varchar(160)? : Objet d'un groupe
direct_key varchar(80)? : Les deux personnes, triées
created_by uuid : Auteur
last_message_at timestamptz =now : Dernier message
! CHECK ((kind='direct') = (direct_key IS NOT NULL)) : un échange à deux est identifié par ses deux personnes
! CHECK (kind='direct' OR subject IS NOT NULL) : un groupe a un objet
u direct_key | direct_key IS NOT NULL : un seul échange par paire
i last_message_at : tri par activité
# conversation_members : Participants et point de lecture.
conversation_id uuid ->conversations cascade : Conversation
user_id uuid : Participant
last_read_at timestamptz? : Lu jusqu'ici
! PRIMARY KEY (conversation_id, user_id) : une seule fois par conversation
i user_id : conversations d'une personne
# conversation_messages : Messages, en ajout seul.
id uuid pk : Message
conversation_id uuid ->conversations cascade : Conversation
sender_user_id uuid : Auteur
body text : Texte
sent_at timestamptz =now : Envoi
! CHECK (length(body) BETWEEN 1 AND 4000) : texte borné
i conversation_id, sent_at : fil d'une conversation
