"""Modèles de la base tenant. Fichier généré par tools/gen_models.py : ne pas modifier à la main."""
import uuid

from django.contrib.postgres.fields import DateTimeRangeField
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone


class TenantSettings(models.Model):
    """Ligne unique d'ancrage de la base."""
    tenant_id = models.UUIDField(primary_key=True)
    root_node = models.ForeignKey("OrganizationNode", models.DO_NOTHING, db_column='root_node_id', related_name='+')
    locale = models.CharField(max_length=16, default='fr')
    timezone = models.CharField(max_length=64)
    only_row = models.BooleanField(default=True)
    attendance_opens_minutes = models.IntegerField(default=15, validators=[MinValueValidator(0), MaxValueValidator(1440)])
    attendance_closes_minutes = models.IntegerField(default=120, validators=[MinValueValidator(0), MaxValueValidator(43200)])
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "tenant_settings"


class OrganizationNodeType(models.Model):
    """Types d'entité définis par le client."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    code = models.CharField(max_length=80)
    label = models.CharField(max_length=160)
    category = models.CharField(max_length=20, choices=[('administrative', 'administrative'), ('academic', 'academic'), ('mixed', 'mixed')])
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "organization_node_types"


class OrganizationNode(models.Model):
    """Arborescence libre ; une racine protégée."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    parent = models.ForeignKey("OrganizationNode", models.DO_NOTHING, db_column='parent_id', related_name='+', null=True, blank=True)
    node_type = models.ForeignKey("OrganizationNodeType", models.DO_NOTHING, db_column='node_type_id', related_name='+')
    code = models.CharField(max_length=80)
    name = models.CharField(max_length=200)
    description = models.TextField(null=True, blank=True)
    is_root = models.BooleanField(default=False)
    row_version = models.IntegerField(default=1)
    archived_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "organization_nodes"


class CapabilityDefinition(models.Model):
    """Capacités métier connues du code."""
    code = models.CharField(max_length=90, primary_key=True)
    module_code = models.CharField(max_length=64)
    description = models.TextField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "capability_definitions"


class NodeCapability(models.Model):
    """Activation d'une capacité sur un nœud."""
    pk = models.CompositePrimaryKey('node_id', 'capability_id')
    node = models.ForeignKey("OrganizationNode", models.DO_NOTHING, db_column='node_id', related_name='+')
    capability = models.ForeignKey("CapabilityDefinition", models.DO_NOTHING, db_column='capability_code', related_name='+')
    effect = models.CharField(max_length=8, choices=[('allow', 'allow'), ('deny', 'deny')])
    inherit_to_children = models.BooleanField(default=True)

    class Meta:
        managed = False
        db_table = "node_capabilities"


class OrganizationTypeRule(models.Model):
    """Relations parent-enfant permises."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    parent_type = models.ForeignKey("OrganizationNodeType", models.DO_NOTHING, db_column='parent_type_id', related_name='+')
    child_type = models.ForeignKey("OrganizationNodeType", models.DO_NOTHING, db_column='child_type_id', related_name='+')
    allowed = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "organization_type_rules"


class OrganizationNodeEvent(models.Model):
    """Historique de l'arbre."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    node = models.ForeignKey("OrganizationNode", models.DO_NOTHING, db_column='node_id', related_name='+')
    actor_user_id = models.UUIDField()
    event_type = models.CharField(max_length=20, choices=[('create', 'create'), ('move', 'move'), ('rename', 'rename'), ('archive', 'archive'), ('capability', 'capability')])
    payload = models.JSONField()
    occurred_at = models.DateTimeField(default=timezone.now)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "organization_node_events"


class Role(models.Model):
    """Rôles locaux."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    code = models.CharField(max_length=80)
    label = models.CharField(max_length=160)
    is_system = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "roles"


class Permission(models.Model):
    """Actions autorisables."""
    code = models.CharField(max_length=90, primary_key=True)
    module_code = models.CharField(max_length=64)
    description = models.CharField(max_length=250)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "permissions"


class RolePermission(models.Model):
    """Permissions d'un rôle."""
    pk = models.CompositePrimaryKey('role_id', 'permission_id')
    role = models.ForeignKey("Role", models.DO_NOTHING, db_column='role_id', related_name='+')
    permission = models.ForeignKey("Permission", models.DO_NOTHING, db_column='permission_code', related_name='+')

    class Meta:
        managed = False
        db_table = "role_permissions"


class UserRoleAssignment(models.Model):
    """Rôle donné à un utilisateur sur un périmètre."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    global_user_id = models.UUIDField()
    role = models.ForeignKey("Role", models.DO_NOTHING, db_column='role_id', related_name='+')
    scope_node = models.ForeignKey("OrganizationNode", models.DO_NOTHING, db_column='scope_node_id', related_name='+')
    valid_from = models.DateTimeField(default=timezone.now)
    valid_until = models.DateTimeField(null=True, blank=True)
    granted_by = models.UUIDField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "user_role_assignments"


class TenantAuditEvent(models.Model):
    """Journal métier, en ajout seul."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    actor_user_id = models.UUIDField(null=True, blank=True)
    action = models.CharField(max_length=100)
    subject_type = models.CharField(max_length=80)
    subject_id = models.UUIDField(null=True, blank=True)
    details = models.JSONField(default=dict)
    occurred_at = models.DateTimeField(default=timezone.now)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "tenant_audit_events"


class TenantOutboxEvent(models.Model):
    """Événements à diffuser après validation."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    event_type = models.CharField(max_length=100)
    aggregate_id = models.UUIDField()
    payload = models.JSONField(default=dict)
    published_at = models.DateTimeField(null=True, blank=True)
    attempts = models.IntegerField(default=0, validators=[MinValueValidator(0)])
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "tenant_outbox_events"


class NotificationDelivery(models.Model):
    """Envois de notification."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    outbox_event = models.ForeignKey("TenantOutboxEvent", models.DO_NOTHING, db_column='outbox_event_id', related_name='+')
    recipient_user_id = models.UUIDField()
    channel = models.CharField(max_length=16, choices=[('email', 'email'), ('in_app', 'in_app')])
    status = models.CharField(max_length=16, default='pending', choices=[('pending', 'pending'), ('sent', 'sent'), ('failed', 'failed')])
    attempts = models.IntegerField(default=0, validators=[MinValueValidator(0)])
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "notification_deliveries"


class PushDevice(models.Model):
    """Téléphones à prévenir quand l'application est fermée."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    user_id = models.UUIDField()
    installation = models.CharField(max_length=64)
    last_seen_at = models.DateTimeField(default=timezone.now)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "push_devices"


class AcademicYear(models.Model):
    """Années académiques."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    code = models.CharField(max_length=30)
    starts_on = models.DateField()
    ends_on = models.DateField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "academic_years"


class AcademicTerm(models.Model):
    """Périodes réelles d'une année."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    academic_year = models.ForeignKey("AcademicYear", models.DO_NOTHING, db_column='academic_year_id', related_name='+')
    code = models.CharField(max_length=40)
    label = models.CharField(max_length=100)
    starts_on = models.DateField()
    ends_on = models.DateField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "academic_terms"


class AcademicLevel(models.Model):
    """Niveaux pédagogiques."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    code = models.CharField(max_length=60)
    label = models.CharField(max_length=120)
    sort_order = models.IntegerField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "academic_levels"


class Program(models.Model):
    """Formations."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    owner_node = models.ForeignKey("OrganizationNode", models.DO_NOTHING, db_column='owner_node_id', related_name='+')
    code = models.CharField(max_length=80)
    name = models.CharField(max_length=220)
    status = models.CharField(max_length=16, default='active', choices=[('active', 'active'), ('archived', 'archived')])
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "programs"


class ProgramVersion(models.Model):
    """Maquette versionnée, figée à la publication."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    program = models.ForeignKey("Program", models.DO_NOTHING, db_column='program_id', related_name='+')
    version_no = models.IntegerField(validators=[MinValueValidator(1)])
    status = models.CharField(max_length=16, default='draft', choices=[('draft', 'draft'), ('published', 'published'), ('retired', 'retired')])
    published_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "program_versions"


class CurriculumSemester(models.Model):
    """Semestre relatif, indépendant de toute année civile."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    program_version = models.ForeignKey("ProgramVersion", models.DO_NOTHING, db_column='program_version_id', related_name='+')
    semester_no = models.SmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(20)])
    label = models.CharField(max_length=80)
    level = models.ForeignKey("AcademicLevel", models.DO_NOTHING, db_column='level_id', related_name='+')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "curriculum_semesters"


class CurriculumUnit(models.Model):
    """Unités d'enseignement ; le niveau vient du semestre."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    curriculum_semester = models.ForeignKey("CurriculumSemester", models.DO_NOTHING, db_column='curriculum_semester_id', related_name='+')
    code = models.CharField(max_length=60)
    title = models.CharField(max_length=200)
    credits = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True, validators=[MinValueValidator(0)])
    order_no = models.SmallIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "curriculum_units"


class Course(models.Model):
    """Catalogue des matières."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    code = models.CharField(max_length=80)
    name = models.CharField(max_length=220)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "courses"


class CurriculumCourse(models.Model):
    """Matière d'une UE."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    unit = models.ForeignKey("CurriculumUnit", models.DO_NOTHING, db_column='unit_id', related_name='+')
    course = models.ForeignKey("Course", models.DO_NOTHING, db_column='course_id', related_name='+')
    coefficient = models.DecimalField(max_digits=8, decimal_places=3, null=True, blank=True, validators=[MinValueValidator(0)])
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "curriculum_courses"


class TeachingModality(models.Model):
    """CM, TD, TP ou autre."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    code = models.CharField(max_length=30)
    name = models.CharField(max_length=120)
    requires_room = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "teaching_modalities"


class CourseRequirement(models.Model):
    """Exigence de maquette : volume et type de salle."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    curriculum_course = models.ForeignKey("CurriculumCourse", models.DO_NOTHING, db_column='curriculum_course_id', related_name='+')
    modality = models.ForeignKey("TeachingModality", models.DO_NOTHING, db_column='modality_id', related_name='+')
    required_minutes = models.IntegerField(validators=[MinValueValidator(1)])
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "course_requirements"


class RequirementRoomType(models.Model):
    """Types de salle acceptés par une exigence ; aucun = tous."""
    pk = models.CompositePrimaryKey('course_requirement_id', 'room_type_id')
    course_requirement = models.ForeignKey("CourseRequirement", models.DO_NOTHING, db_column='course_requirement_id', related_name='+')
    room_type = models.ForeignKey("RoomType", models.DO_NOTHING, db_column='room_type_id', related_name='+')

    class Meta:
        managed = False
        db_table = "requirement_room_types"


class RequirementEquipment(models.Model):
    """Équipements exigés."""
    pk = models.CompositePrimaryKey('course_requirement_id', 'equipment_id')
    course_requirement = models.ForeignKey("CourseRequirement", models.DO_NOTHING, db_column='course_requirement_id', related_name='+')
    equipment = models.ForeignKey("EquipmentType", models.DO_NOTHING, db_column='equipment_id', related_name='+')
    min_quantity = models.IntegerField(default=1, validators=[MinValueValidator(1)])

    class Meta:
        managed = False
        db_table = "requirement_equipment"


class Cohort(models.Model):
    """Promotion d'une année, d'une maquette et d'un niveau."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    owner_node = models.ForeignKey("OrganizationNode", models.DO_NOTHING, db_column='owner_node_id', related_name='+')
    academic_year = models.ForeignKey("AcademicYear", models.DO_NOTHING, db_column='academic_year_id', related_name='+')
    program_version = models.ForeignKey("ProgramVersion", models.DO_NOTHING, db_column='program_version_id', related_name='+')
    level = models.ForeignKey("AcademicLevel", models.DO_NOTHING, db_column='level_id', related_name='+')
    code = models.CharField(max_length=60)
    label = models.CharField(max_length=150)
    estimated_size = models.IntegerField(default=0, validators=[MinValueValidator(0)])
    max_daily_minutes = models.IntegerField(default=480, validators=[MinValueValidator(60), MaxValueValidator(1440)])
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "cohorts"


class CurriculumTermOffering(models.Model):
    """Ouverture d'un semestre pour une promotion, sur une période réelle."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    cohort_id = models.UUIDField()
    curriculum_semester_id = models.UUIDField()
    academic_term_id = models.UUIDField()
    program_version_id = models.UUIDField()
    level_id = models.UUIDField()
    academic_year_id = models.UUIDField()
    status = models.CharField(max_length=16, default='planned', choices=[('planned', 'planned'), ('open', 'open'), ('closed', 'closed')])
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "curriculum_term_offerings"


class AtomicGroup(models.Model):
    """Groupes élémentaires disjoints ; unité de collision."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    cohort = models.ForeignKey("Cohort", models.DO_NOTHING, db_column='cohort_id', related_name='+')
    code = models.CharField(max_length=60)
    size_estimate = models.IntegerField(validators=[MinValueValidator(0)])
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "atomic_groups"


class TeachingGroup(models.Model):
    """Groupe de cours, composé de groupes élémentaires."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    code = models.CharField(max_length=80)
    label = models.CharField(max_length=150)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "teaching_groups"


class TeachingGroupMember(models.Model):
    """Composition d'un groupe de cours."""
    pk = models.CompositePrimaryKey('teaching_group_id', 'atomic_group_id')
    teaching_group = models.ForeignKey("TeachingGroup", models.DO_NOTHING, db_column='teaching_group_id', related_name='+')
    atomic_group = models.ForeignKey("AtomicGroup", models.DO_NOTHING, db_column='atomic_group_id', related_name='+')

    class Meta:
        managed = False
        db_table = "teaching_group_members"


class StudentGroupAccess(models.Model):
    """Lecture du planning par un apprenant, sans module Étudiants."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    global_user_id = models.UUIDField()
    atomic_group = models.ForeignKey("AtomicGroup", models.DO_NOTHING, db_column='atomic_group_id', related_name='+')
    valid_from = models.DateField()
    valid_to = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "student_group_access"


class TeachingDemand(models.Model):
    """Besoin à planifier : une même séance pour tous ses groupes."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    planning_period = models.ForeignKey("PlanningPeriod", models.DO_NOTHING, db_column='planning_period_id', related_name='+')
    phase_id = models.UUIDField(null=True, blank=True)
    course = models.ForeignKey("Course", models.DO_NOTHING, db_column='course_id', related_name='+')
    modality = models.ForeignKey("TeachingModality", models.DO_NOTHING, db_column='modality_id', related_name='+')
    required_minutes = models.IntegerField(validators=[MinValueValidator(1)])
    delivered_before_minutes = models.IntegerField(default=0, validators=[MinValueValidator(0)])
    min_session_minutes = models.IntegerField(validators=[MinValueValidator(1)])
    max_session_minutes = models.IntegerField()
    status = models.CharField(max_length=16, default='pending', choices=[('pending', 'pending'), ('ready', 'ready'), ('blocked', 'blocked'), ('completed', 'completed')])
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "teaching_demands"


class DemandRoomType(models.Model):
    """Types de salle propres à un besoin ; remplacent ceux de la maquette."""
    pk = models.CompositePrimaryKey('demand_id', 'room_type_id')
    demand = models.ForeignKey("TeachingDemand", models.DO_NOTHING, db_column='demand_id', related_name='+')
    room_type = models.ForeignKey("RoomType", models.DO_NOTHING, db_column='room_type_id', related_name='+')

    class Meta:
        managed = False
        db_table = "demand_room_types"


class DemandCoverage(models.Model):
    """Ouvertures et exigences couvertes ; plusieurs pour un cours mutualisé."""
    pk = models.CompositePrimaryKey('demand_id', 'offering_id', 'course_requirement_id')
    demand = models.ForeignKey("TeachingDemand", models.DO_NOTHING, db_column='demand_id', related_name='+')
    offering = models.ForeignKey("CurriculumTermOffering", models.DO_NOTHING, db_column='offering_id', related_name='+')
    course_requirement = models.ForeignKey("CourseRequirement", models.DO_NOTHING, db_column='course_requirement_id', related_name='+')

    class Meta:
        managed = False
        db_table = "demand_coverages"


class TeachingDemandGroup(models.Model):
    """Groupes réunis par le besoin."""
    pk = models.CompositePrimaryKey('demand_id', 'teaching_group_id')
    demand = models.ForeignKey("TeachingDemand", models.DO_NOTHING, db_column='demand_id', related_name='+')
    teaching_group = models.ForeignKey("TeachingGroup", models.DO_NOTHING, db_column='teaching_group_id', related_name='+')

    class Meta:
        managed = False
        db_table = "teaching_demand_groups"


class Teacher(models.Model):
    """Enseignants."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    global_user_id = models.UUIDField(null=True, blank=True)
    employee_code = models.CharField(max_length=80, null=True, blank=True)
    title = models.CharField(max_length=20, null=True, blank=True)
    first_name = models.CharField(max_length=120)
    last_name = models.CharField(max_length=120)
    grade = models.CharField(max_length=80, null=True, blank=True)
    email = models.CharField(max_length=254, null=True, blank=True)
    phone = models.CharField(max_length=35, null=True, blank=True)
    status = models.CharField(max_length=16, default='active', choices=[('pending', 'pending'), ('active', 'active'), ('inactive', 'inactive')])
    availability_note = models.CharField(max_length=500, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "teachers"


class TeacherAvailability(models.Model):
    """Disponibilités hebdomadaires."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    teacher = models.ForeignKey("Teacher", models.DO_NOTHING, db_column='teacher_id', related_name='+')
    weekday = models.SmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(7)])
    time_start = models.TimeField()
    time_end = models.TimeField()
    effect = models.CharField(max_length=16, choices=[('available', 'available'), ('unavailable', 'unavailable')])
    valid_from = models.DateField()
    valid_to = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "teacher_availability"


class TeacherPreference(models.Model):
    """Préférences souples."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    teacher = models.ForeignKey("Teacher", models.DO_NOTHING, db_column='teacher_id', related_name='+')
    weekday = models.SmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(7)])
    time_start = models.TimeField()
    time_end = models.TimeField()
    weight = models.SmallIntegerField(validators=[MinValueValidator(-10), MaxValueValidator(10)])
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "teacher_preferences"


class TeacherWorkloadPolicy(models.Model):
    """Charge maximale."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    teacher = models.ForeignKey("Teacher", models.DO_NOTHING, db_column='teacher_id', related_name='+')
    max_weekly_minutes = models.IntegerField(validators=[MinValueValidator(1)])
    max_daily_minutes = models.IntegerField(validators=[MinValueValidator(1)])
    valid_from = models.DateField()
    valid_to = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "teacher_workload_policies"


class TeacherQualification(models.Model):
    """Matières maîtrisées."""
    pk = models.CompositePrimaryKey('teacher_id', 'course_id')
    teacher = models.ForeignKey("Teacher", models.DO_NOTHING, db_column='teacher_id', related_name='+')
    course = models.ForeignKey("Course", models.DO_NOTHING, db_column='course_id', related_name='+')
    valid_from = models.DateField(null=True, blank=True)
    valid_to = models.DateField(null=True, blank=True)

    class Meta:
        managed = False
        db_table = "teacher_qualifications"


class TeacherAffiliation(models.Model):
    """Rattachements."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    teacher = models.ForeignKey("Teacher", models.DO_NOTHING, db_column='teacher_id', related_name='+')
    node = models.ForeignKey("OrganizationNode", models.DO_NOTHING, db_column='node_id', related_name='+')
    valid_from = models.DateField()
    valid_to = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "teacher_affiliations"


class TeachingAssignment(models.Model):
    """Enseignant confirmé d'un besoin ; fixe pour le solveur."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    demand = models.ForeignKey("TeachingDemand", models.DO_NOTHING, db_column='demand_id', related_name='+')
    teacher = models.ForeignKey("Teacher", models.DO_NOTHING, db_column='teacher_id', related_name='+')
    role = models.CharField(max_length=16, default='lead', choices=[('lead', 'lead'), ('assistant', 'assistant')])
    assigned_minutes = models.IntegerField(validators=[MinValueValidator(1)])
    status = models.CharField(max_length=16, default='proposed', choices=[('proposed', 'proposed'), ('confirmed', 'confirmed'), ('replaced', 'replaced')])
    assigned_by = models.UUIDField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "teaching_assignments"


class Site(models.Model):
    """Lieux physiques."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    node = models.ForeignKey("OrganizationNode", models.DO_NOTHING, db_column='node_id', related_name='+', null=True, blank=True)
    code = models.CharField(max_length=60)
    name = models.CharField(max_length=160)
    address = models.TextField(null=True, blank=True)
    timezone = models.CharField(max_length=64)
    travel_zone = models.ForeignKey("TravelZone", models.DO_NOTHING, db_column='travel_zone_id', related_name='+', null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "sites"


class Building(models.Model):
    """Bâtiments."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    site = models.ForeignKey("Site", models.DO_NOTHING, db_column='site_id', related_name='+')
    code = models.CharField(max_length=40)
    name = models.CharField(max_length=160)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "buildings"


class Floor(models.Model):
    """Étages."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    building = models.ForeignKey("Building", models.DO_NOTHING, db_column='building_id', related_name='+')
    label = models.CharField(max_length=80)
    floor_number = models.SmallIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "floors"


class RoomType(models.Model):
    """Types de salle."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    code = models.CharField(max_length=50)
    label = models.CharField(max_length=120)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "room_types"


class Room(models.Model):
    """Salles."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    floor = models.ForeignKey("Floor", models.DO_NOTHING, db_column='floor_id', related_name='+')
    room_type = models.ForeignKey("RoomType", models.DO_NOTHING, db_column='room_type_id', related_name='+')
    code = models.CharField(max_length=60)
    name = models.CharField(max_length=120, null=True, blank=True)
    capacity = models.IntegerField(validators=[MinValueValidator(1)])
    status = models.CharField(max_length=16, default='active', choices=[('active', 'active'), ('archived', 'archived')])
    travel_zone = models.ForeignKey("TravelZone", models.DO_NOTHING, db_column='travel_zone_id', related_name='+', null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "rooms"


class EquipmentType(models.Model):
    """Types d'équipement."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    code = models.CharField(max_length=60)
    label = models.CharField(max_length=120)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "equipment_types"


class RoomEquipment(models.Model):
    """Équipements d'une salle."""
    pk = models.CompositePrimaryKey('room_id', 'equipment_id')
    room = models.ForeignKey("Room", models.DO_NOTHING, db_column='room_id', related_name='+')
    equipment = models.ForeignKey("EquipmentType", models.DO_NOTHING, db_column='equipment_id', related_name='+')
    quantity = models.IntegerField(validators=[MinValueValidator(0)])

    class Meta:
        managed = False
        db_table = "room_equipment"


class RoomNodePriority(models.Model):
    """Priorité non exclusive d'une unité."""
    pk = models.CompositePrimaryKey('room_id', 'node_id')
    room = models.ForeignKey("Room", models.DO_NOTHING, db_column='room_id', related_name='+')
    node = models.ForeignKey("OrganizationNode", models.DO_NOTHING, db_column='node_id', related_name='+')
    priority = models.SmallIntegerField(validators=[MinValueValidator(0)])

    class Meta:
        managed = False
        db_table = "room_node_priorities"


class TravelZone(models.Model):
    """Zones de déplacement."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    code = models.CharField(max_length=50)
    name = models.CharField(max_length=150)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "travel_zones"


class TravelTime(models.Model):
    """Temps minimal entre deux zones, par sens."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    from_zone = models.ForeignKey("TravelZone", models.DO_NOTHING, db_column='from_zone_id', related_name='+')
    to_zone = models.ForeignKey("TravelZone", models.DO_NOTHING, db_column='to_zone_id', related_name='+')
    transport_mode = models.CharField(max_length=30, default='default')
    minimum_minutes = models.IntegerField(validators=[MinValueValidator(0)])
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "travel_times"


class SchedulableResource(models.Model):
    """Identité réservable, créée automatiquement."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    kind = models.CharField(max_length=16, choices=[('teacher', 'teacher'), ('room', 'room'), ('atomic_group', 'atomic_group')])
    teacher = models.ForeignKey("Teacher", models.DO_NOTHING, db_column='teacher_id', related_name='+', null=True, blank=True)
    room = models.ForeignKey("Room", models.DO_NOTHING, db_column='room_id', related_name='+', null=True, blank=True)
    atomic_group = models.ForeignKey("AtomicGroup", models.DO_NOTHING, db_column='atomic_group_id', related_name='+', null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "schedulable_resources"


class ResourceBlock(models.Model):
    """Toute indisponibilité datée : absence, maintenance, fermeture."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    resource = models.ForeignKey("SchedulableResource", models.DO_NOTHING, db_column='resource_id', related_name='+')
    block_kind = models.CharField(max_length=16, choices=[('absence', 'absence'), ('maintenance', 'maintenance'), ('closure', 'closure'), ('other', 'other')])
    occupied_range = DateTimeRangeField()
    reason = models.TextField()
    state = models.CharField(max_length=16, default='declared', choices=[('declared', 'declared'), ('active', 'active'), ('cancelled', 'cancelled')])
    created_by = models.UUIDField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "resource_blocks"


class CalendarPolicy(models.Model):
    """Règles horaires héritables. Priorité : site, puis nœud, puis racine."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    scope_node = models.ForeignKey("OrganizationNode", models.DO_NOTHING, db_column='scope_node_id', related_name='+', null=True, blank=True)
    site = models.ForeignKey("Site", models.DO_NOTHING, db_column='site_id', related_name='+', null=True, blank=True)
    name = models.CharField(max_length=150)
    valid_from = models.DateField()
    valid_to = models.DateField(null=True, blank=True)
    timezone = models.CharField(max_length=64)
    priority = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "calendar_policies"


class CalendarTimeSlot(models.Model):
    """Créneaux et pauses."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    policy = models.ForeignKey("CalendarPolicy", models.DO_NOTHING, db_column='policy_id', related_name='+')
    weekday = models.SmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(7)])
    start_time = models.TimeField()
    end_time = models.TimeField()
    slot_kind = models.CharField(max_length=16, choices=[('teaching', 'teaching'), ('break', 'break'), ('closed', 'closed')])
    label = models.CharField(max_length=80, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "calendar_time_slots"


class CalendarPolicyProgram(models.Model):
    """Programmes utilisant un profil horaire réutilisable."""
    pk = models.CompositePrimaryKey('policy_id', 'program_id')
    policy = models.ForeignKey("CalendarPolicy", models.DO_NOTHING, db_column='policy_id', related_name='+')
    program = models.ForeignKey("Program", models.DO_NOTHING, db_column='program_id', related_name='+')

    class Meta:
        managed = False
        db_table = "calendar_policy_programs"


class CalendarTimeSlotModality(models.Model):
    """Modalités autorisées sur un créneau ; vide signifie toutes."""
    pk = models.CompositePrimaryKey('slot_id', 'modality_id')
    slot = models.ForeignKey("CalendarTimeSlot", models.DO_NOTHING, db_column='slot_id', related_name='+')
    modality = models.ForeignKey("TeachingModality", models.DO_NOTHING, db_column='modality_id', related_name='+')

    class Meta:
        managed = False
        db_table = "calendar_time_slot_modalities"


class CalendarException(models.Model):
    """Jours fériés, vacances, fermetures, ouvertures."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    policy = models.ForeignKey("CalendarPolicy", models.DO_NOTHING, db_column='policy_id', related_name='+')
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    kind = models.CharField(max_length=16, choices=[('holiday', 'holiday'), ('vacation', 'vacation'), ('closure', 'closure'), ('opening', 'opening')])
    reason = models.TextField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "calendar_exceptions"


class PlanningPeriod(models.Model):
    """Fenêtre libre de planification."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    name = models.CharField(max_length=120)
    starts_on = models.DateField()
    ends_on = models.DateField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "planning_periods"


class PlanningPhase(models.Model):
    """Découpage facultatif."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    period = models.ForeignKey("PlanningPeriod", models.DO_NOTHING, db_column='period_id', related_name='+')
    name = models.CharField(max_length=120)
    starts_on = models.DateField()
    ends_on = models.DateField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "planning_phases"


class PlanningCampaign(models.Model):
    """Campagne de planification."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    name = models.CharField(max_length=180)
    kind = models.CharField(max_length=16, choices=[('term', 'term'), ('month', 'month'), ('custom', 'custom')])
    period = models.ForeignKey("PlanningPeriod", models.DO_NOTHING, db_column='period_id', related_name='+')
    owner_node = models.ForeignKey("OrganizationNode", models.DO_NOTHING, db_column='owner_node_id', related_name='+')
    status = models.CharField(max_length=16, default='draft', choices=[('draft', 'draft'), ('running', 'running'), ('review', 'review'), ('closed', 'closed')])
    effective_from = models.DateField(null=True, blank=True)
    created_by = models.UUIDField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "planning_campaigns"


class PlanningScope(models.Model):
    """Ciblage saisi par l'utilisateur."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    campaign = models.ForeignKey("PlanningCampaign", models.DO_NOTHING, db_column='campaign_id', related_name='+')
    node = models.ForeignKey("OrganizationNode", models.DO_NOTHING, db_column='node_id', related_name='+', null=True, blank=True)
    program = models.ForeignKey("Program", models.DO_NOTHING, db_column='program_id', related_name='+', null=True, blank=True)
    cohort = models.ForeignKey("Cohort", models.DO_NOTHING, db_column='cohort_id', related_name='+', null=True, blank=True)
    teaching_group = models.ForeignKey("TeachingGroup", models.DO_NOTHING, db_column='teaching_group_id', related_name='+', null=True, blank=True)
    scope_mode = models.CharField(max_length=8, default='include', choices=[('include', 'include'), ('exclude', 'exclude')])
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "planning_scopes"


class PlanningCampaignGroup(models.Model):
    """Périmètre résolu et figé au lancement."""
    pk = models.CompositePrimaryKey('campaign_id', 'atomic_group_id')
    campaign = models.ForeignKey("PlanningCampaign", models.DO_NOTHING, db_column='campaign_id', related_name='+')
    atomic_group = models.ForeignKey("AtomicGroup", models.DO_NOTHING, db_column='atomic_group_id', related_name='+')
    resolved_at = models.DateTimeField(default=timezone.now)

    class Meta:
        managed = False
        db_table = "planning_campaign_groups"


class ConstraintDefinition(models.Model):
    """Contraintes connues du moteur."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    code = models.CharField(max_length=100, unique=True)
    default_strength = models.CharField(max_length=8, choices=[('hard', 'hard'), ('soft', 'soft')])
    is_safety = models.BooleanField(default=False)
    params_schema = models.JSONField(default=dict)
    engine_version = models.CharField(max_length=50)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "constraint_definitions"


class CampaignConstraintSettings(models.Model):
    """Réglages d'une campagne."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    campaign = models.ForeignKey("PlanningCampaign", models.DO_NOTHING, db_column='campaign_id', related_name='+')
    constraint = models.ForeignKey("ConstraintDefinition", models.DO_NOTHING, db_column='constraint_id', related_name='+')
    strength = models.CharField(max_length=8, choices=[('hard', 'hard'), ('soft', 'soft')])
    enabled = models.BooleanField(default=True)
    weight = models.IntegerField(default=1, validators=[MinValueValidator(0)])
    parameters = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "campaign_constraint_settings"


class PlanningRun(models.Model):
    """Calculs du solveur."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    campaign = models.ForeignKey("PlanningCampaign", models.DO_NOTHING, db_column='campaign_id', related_name='+')
    idempotency_key = models.CharField(max_length=100)
    input_snapshot = models.JSONField()
    input_hash = models.CharField(max_length=64)
    model_version = models.CharField(max_length=50)
    status = models.CharField(max_length=16, choices=[('queued', 'queued'), ('running', 'running'), ('optimal', 'optimal'), ('feasible', 'feasible'), ('infeasible', 'infeasible'), ('unknown', 'unknown'), ('error', 'error')])
    time_limit_seconds = models.IntegerField(validators=[MinValueValidator(1)])
    started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    diagnostic = models.JSONField(null=True, blank=True)
    requested_by = models.UUIDField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "planning_runs"


class TimetableVersion(models.Model):
    """Versions d'emploi du temps ; figées après publication."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    campaign = models.ForeignKey("PlanningCampaign", models.DO_NOTHING, db_column='campaign_id', related_name='+')
    version_no = models.IntegerField(validators=[MinValueValidator(1)])
    label = models.CharField(max_length=150, null=True, blank=True)
    state = models.CharField(max_length=16, default='draft', choices=[('draft', 'draft'), ('submitted', 'submitted'), ('approved', 'approved'), ('rejected', 'rejected'), ('published', 'published'), ('superseded', 'superseded')])
    run = models.ForeignKey("PlanningRun", models.DO_NOTHING, db_column='run_id', related_name='+', null=True, blank=True)
    based_on_version = models.ForeignKey("TimetableVersion", models.DO_NOTHING, db_column='based_on_version_id', related_name='+', null=True, blank=True)
    objective_value = models.FloatField(null=True, blank=True)
    coverage = models.JSONField(null=True, blank=True)
    created_by = models.UUIDField()
    published_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "timetable_versions"


class SessionSeries(models.Model):
    """Séance répétée : jour, heure, cycle et durée."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    version = models.ForeignKey("TimetableVersion", models.DO_NOTHING, db_column='version_id', related_name='+')
    demand = models.ForeignKey("TeachingDemand", models.DO_NOTHING, db_column='demand_id', related_name='+')
    frequency = models.CharField(max_length=10, choices=[('weekly', 'weekly'), ('one_time', 'one_time')])
    week_interval = models.SmallIntegerField(default=1, validators=[MinValueValidator(1), MaxValueValidator(8)])
    anchor_date = models.DateField()
    weekday = models.SmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(7)])
    starts_on = models.DateField()
    ends_on = models.DateField()
    local_start_time = models.TimeField()
    duration_minutes = models.IntegerField(validators=[MinValueValidator(1)])
    timezone = models.CharField(max_length=64)
    is_locked = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "session_series"


class SeriesGroup(models.Model):
    """Groupes d'une série."""
    pk = models.CompositePrimaryKey('series_id', 'teaching_group_id')
    series = models.ForeignKey("SessionSeries", models.DO_NOTHING, db_column='series_id', related_name='+')
    teaching_group = models.ForeignKey("TeachingGroup", models.DO_NOTHING, db_column='teaching_group_id', related_name='+')

    class Meta:
        managed = False
        db_table = "series_groups"


class SeriesResource(models.Model):
    """Enseignants et salles d'une série."""
    pk = models.CompositePrimaryKey('series_id', 'resource_id')
    series = models.ForeignKey("SessionSeries", models.DO_NOTHING, db_column='series_id', related_name='+')
    resource = models.ForeignKey("SchedulableResource", models.DO_NOTHING, db_column='resource_id', related_name='+')
    role = models.CharField(max_length=16, choices=[('lead', 'lead'), ('assistant', 'assistant'), ('room', 'room')])

    class Meta:
        managed = False
        db_table = "series_resources"


class SessionIdentity(models.Model):
    """Identité stable d'une séance, conservée entre les versions."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    campaign = models.ForeignKey("PlanningCampaign", models.DO_NOTHING, db_column='campaign_id', related_name='+')
    demand = models.ForeignKey("TeachingDemand", models.DO_NOTHING, db_column='demand_id', related_name='+')
    origin = models.CharField(max_length=16, choices=[('solver', 'solver'), ('manual', 'manual'), ('makeup', 'makeup'), ('import', 'import')])
    replaces_session = models.ForeignKey("SessionIdentity", models.DO_NOTHING, db_column='replaces_session_id', related_name='+', null=True, blank=True)
    execution_status = models.CharField(max_length=16, default='planned', choices=[('planned', 'planned'), ('delivered', 'delivered'), ('not_delivered', 'not_delivered')])
    execution_recorded_by = models.UUIDField(null=True, blank=True)
    execution_recorded_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "session_identities"


class CourseOccurrence(models.Model):
    """Placement daté d'une séance dans une version."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    version = models.ForeignKey("TimetableVersion", models.DO_NOTHING, db_column='version_id', related_name='+')
    session = models.ForeignKey("SessionIdentity", models.DO_NOTHING, db_column='session_id', related_name='+')
    series = models.ForeignKey("SessionSeries", models.DO_NOTHING, db_column='series_id', related_name='+', null=True, blank=True)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    status = models.CharField(max_length=12, default='planned', choices=[('planned', 'planned'), ('cancelled', 'cancelled')])
    is_locked = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "course_occurrences"


class OccurrenceGroup(models.Model):
    """Groupes d'un placement."""
    pk = models.CompositePrimaryKey('occurrence_id', 'teaching_group_id')
    occurrence = models.ForeignKey("CourseOccurrence", models.DO_NOTHING, db_column='occurrence_id', related_name='+')
    teaching_group = models.ForeignKey("TeachingGroup", models.DO_NOTHING, db_column='teaching_group_id', related_name='+')

    class Meta:
        managed = False
        db_table = "occurrence_groups"


class OccurrenceResource(models.Model):
    """Enseignants et salles d'un placement ; l'horaire vient du placement."""
    pk = models.CompositePrimaryKey('occurrence_id', 'resource_id')
    occurrence = models.ForeignKey("CourseOccurrence", models.DO_NOTHING, db_column='occurrence_id', related_name='+')
    resource = models.ForeignKey("SchedulableResource", models.DO_NOTHING, db_column='resource_id', related_name='+')
    role = models.CharField(max_length=16, choices=[('lead', 'lead'), ('assistant', 'assistant'), ('room', 'room')])

    class Meta:
        managed = False
        db_table = "occurrence_resources"


class ActiveResourceReservation(models.Model):
    """Registre officiel unique, protégé par exclusion SQL."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    resource = models.ForeignKey("SchedulableResource", models.DO_NOTHING, db_column='resource_id', related_name='+')
    occupied_range = DateTimeRangeField()
    session = models.ForeignKey("SessionIdentity", models.DO_NOTHING, db_column='session_id', related_name='+', null=True, blank=True)
    source_occurrence_id = models.UUIDField(null=True, blank=True)
    block = models.ForeignKey("ResourceBlock", models.DO_NOTHING, db_column='block_id', related_name='+', null=True, blank=True)
    status = models.CharField(max_length=10, default='active', choices=[('active', 'active'), ('released', 'released')])
    released_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "active_resource_reservations"


class PlanningConflict(models.Model):
    """Conflits et besoins non placés d'une version."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    version = models.ForeignKey("TimetableVersion", models.DO_NOTHING, db_column='version_id', related_name='+')
    run = models.ForeignKey("PlanningRun", models.DO_NOTHING, db_column='run_id', related_name='+', null=True, blank=True)
    occurrence = models.ForeignKey("CourseOccurrence", models.DO_NOTHING, db_column='occurrence_id', related_name='+', null=True, blank=True)
    demand = models.ForeignKey("TeachingDemand", models.DO_NOTHING, db_column='demand_id', related_name='+', null=True, blank=True)
    constraint = models.ForeignKey("ConstraintDefinition", models.DO_NOTHING, to_field="code", db_column='constraint_code', related_name='+')
    severity = models.CharField(max_length=10, choices=[('error', 'error'), ('warning', 'warning')])
    source = models.CharField(max_length=16, choices=[('solver', 'solver'), ('manual', 'manual'), ('publication', 'publication'), ('validation', 'validation')])
    details = models.JSONField(default=dict)
    resolved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "planning_conflicts"


class ChangeRequest(models.Model):
    """Demandes de modification."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    request_kind = models.CharField(max_length=12, choices=[('move', 'move'), ('cancel', 'cancel'), ('replace', 'replace'), ('makeup', 'makeup'), ('add', 'add')])
    session = models.ForeignKey("SessionIdentity", models.DO_NOTHING, db_column='session_id', related_name='+', null=True, blank=True)
    demand = models.ForeignKey("TeachingDemand", models.DO_NOTHING, db_column='demand_id', related_name='+', null=True, blank=True)
    reason = models.TextField()
    proposed_changes = models.JSONField(default=dict)
    status = models.CharField(max_length=12, default='draft', choices=[('draft', 'draft'), ('submitted', 'submitted'), ('approved', 'approved'), ('rejected', 'rejected'), ('applied', 'applied'), ('withdrawn', 'withdrawn')])
    requested_by = models.UUIDField()
    submitted_at = models.DateTimeField(null=True, blank=True)
    result_version = models.ForeignKey("TimetableVersion", models.DO_NOTHING, db_column='result_version_id', related_name='+', null=True, blank=True)
    draft_version = models.ForeignKey("TimetableVersion", models.DO_NOTHING, db_column='draft_version_id', related_name='+', null=True, blank=True)
    snapshot = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "change_requests"


class ApprovalStep(models.Model):
    """Étapes d'approbation."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    change_request = models.ForeignKey("ChangeRequest", models.DO_NOTHING, db_column='change_request_id', related_name='+', null=True, blank=True)
    version = models.ForeignKey("TimetableVersion", models.DO_NOTHING, db_column='version_id', related_name='+', null=True, blank=True)
    step_order = models.SmallIntegerField(validators=[MinValueValidator(1)])
    role = models.ForeignKey("Role", models.DO_NOTHING, db_column='role_id', related_name='+')
    decision = models.CharField(max_length=10, default='pending', choices=[('pending', 'pending'), ('approved', 'approved'), ('rejected', 'rejected')])
    decided_by = models.UUIDField(null=True, blank=True)
    decided_at = models.DateTimeField(null=True, blank=True)
    comment = models.TextField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "approval_steps"


class PublicationEvent(models.Model):
    """Journal des publications."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    version = models.ForeignKey("TimetableVersion", models.DO_NOTHING, db_column='version_id', related_name='+')
    previous_version = models.ForeignKey("TimetableVersion", models.DO_NOTHING, db_column='previous_version_id', related_name='+', null=True, blank=True)
    actor_user_id = models.UUIDField()
    kept_count = models.IntegerField()
    released_count = models.IntegerField()
    added_count = models.IntegerField()
    occurred_at = models.DateTimeField(default=timezone.now)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "publication_events"


class ImportJob(models.Model):
    """Imports Excel."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    import_type = models.CharField(max_length=40)
    template_version = models.CharField(max_length=20)
    file_key = models.CharField(max_length=512)
    file_hash = models.CharField(max_length=64)
    mode = models.CharField(max_length=8, default='atomic', choices=[('atomic', 'atomic'), ('partial', 'partial')])
    state = models.CharField(max_length=12, choices=[('uploaded', 'uploaded'), ('validated', 'validated'), ('applied', 'applied'), ('cancelled', 'cancelled'), ('error', 'error')])
    requested_by = models.UUIDField()
    applied_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "import_jobs"


class ImportJobRow(models.Model):
    """Résultat ligne par ligne."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    job = models.ForeignKey("ImportJob", models.DO_NOTHING, db_column='job_id', related_name='+')
    row_no = models.IntegerField(validators=[MinValueValidator(1)])
    state = models.CharField(max_length=10, choices=[('valid', 'valid'), ('rejected', 'rejected'), ('applied', 'applied')])
    raw = models.JSONField()
    errors = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "import_job_rows"


class Student(models.Model):
    """Étudiant connu de l'établissement, indépendamment de son compte de connexion."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    global_user_id = models.UUIDField(null=True, blank=True)
    registration_number = models.CharField(max_length=80)
    first_name = models.CharField(max_length=120)
    last_name = models.CharField(max_length=120)
    email = models.CharField(max_length=254, null=True, blank=True)
    status = models.CharField(max_length=16, default='active', choices=[('active', 'active'), ('inactive', 'inactive')])
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "students"


class StudentEnrollment(models.Model):
    """Inscription datée d'un étudiant dans un groupe élémentaire."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    student = models.ForeignKey("Student", models.DO_NOTHING, db_column='student_id', related_name='+')
    atomic_group = models.ForeignKey("AtomicGroup", models.DO_NOTHING, db_column='atomic_group_id', related_name='+')
    valid_from = models.DateField()
    valid_to = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "student_enrollments"


class AttendanceRecord(models.Model):
    """Présence relevée pour une séance."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    occurrence = models.ForeignKey("CourseOccurrence", models.DO_NOTHING, db_column='occurrence_id', related_name='+')
    student = models.ForeignKey("Student", models.DO_NOTHING, db_column='student_id', related_name='+')
    status = models.CharField(max_length=16, choices=[('present', 'present'), ('absent', 'absent')])
    marked_by = models.UUIDField()
    marked_at = models.DateTimeField(default=timezone.now)
    note = models.CharField(max_length=250, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "attendance_records"


class LessonLog(models.Model):
    """Cahier de texte : ce qui a été fait pendant une séance."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    session = models.ForeignKey("SessionIdentity", models.DO_NOTHING, db_column='session_id', related_name='+')
    content = models.TextField()
    homework = models.TextField(null=True, blank=True)
    written_by = models.UUIDField()
    written_at = models.DateTimeField(default=timezone.now)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "lesson_logs"


class Conversation(models.Model):
    """Échange entre membres d'un établissement."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    kind = models.CharField(max_length=10, choices=[('direct', 'direct'), ('group', 'group')])
    subject = models.CharField(max_length=160, null=True, blank=True)
    direct_key = models.CharField(max_length=80, null=True, blank=True)
    created_by = models.UUIDField()
    last_message_at = models.DateTimeField(default=timezone.now)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "conversations"


class ConversationMember(models.Model):
    """Participants et point de lecture."""
    pk = models.CompositePrimaryKey('conversation_id', 'user_id')
    conversation = models.ForeignKey("Conversation", models.DO_NOTHING, db_column='conversation_id', related_name='+')
    user_id = models.UUIDField()
    last_read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        managed = False
        db_table = "conversation_members"


class ConversationMessage(models.Model):
    """Messages, en ajout seul."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    conversation = models.ForeignKey("Conversation", models.DO_NOTHING, db_column='conversation_id', related_name='+')
    sender_user_id = models.UUIDField()
    body = models.TextField()
    sent_at = models.DateTimeField(default=timezone.now)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        managed = False
        db_table = "conversation_messages"
