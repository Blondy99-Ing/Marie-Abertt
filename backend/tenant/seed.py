"""Données initiales d'un client : racine, rôles, permissions, contraintes. Rejouable."""
from .models import ConstraintDefinition, OrganizationNode, OrganizationNodeType, Permission, Role, RolePermission, TenantSettings

PERMISSIONS = {
    "organization.read": "Voir l'organisation", "organization.manage": "Modifier l'organisation", "users.manage": "Gérer utilisateurs et droits",
    "calendar.manage": "Gérer les calendriers", "academics.read": "Voir la pédagogie", "academics.manage": "Modifier la pédagogie", "assignments.manage": "Affecter les enseignants aux cours",
    "resources.read": "Voir enseignants et salles", "resources.manage": "Modifier enseignants et salles", "availability.self": "Déclarer ses disponibilités",
    "imports.manage": "Importer des fichiers", "planning.read": "Voir les campagnes", "planning.manage": "Préparer et ajuster les plannings",
    "planning.approve": "Approuver", "planning.publish": "Publier", "operations.manage": "Gérer absences, rattrapages et constats",
    "changes.request": "Demander un changement", "timetable.read": "Voir tous les plannings publiés", "timetable.self": "Voir son planning publié", "attendance.self": "Faire l'appel de ses cours", "audit.read": "Voir le journal",
    "messages.use": "Utiliser la messagerie", "messages.broadcast": "Écrire à un groupe de personnes",
}
ROLES = {
    "admin": ("Administrateur", list(PERMISSIONS)),
    "responsable_unite": ("Responsable d'unité", ["organization.read", "academics.read", "academics.manage", "assignments.manage", "resources.read", "resources.manage", "planning.read", "operations.manage", "changes.request", "timetable.read", "messages.use", "messages.broadcast"]),
    "planificateur": ("Planificateur", ["organization.read", "academics.read", "assignments.manage", "resources.read", "resources.manage", "calendar.manage", "imports.manage", "planning.read", "planning.manage", "operations.manage", "changes.request", "timetable.read", "messages.use", "messages.broadcast"]),
    "responsable": ("Responsable pédagogique", ["organization.read", "academics.read", "resources.read", "planning.read", "planning.approve", "timetable.read", "messages.use", "messages.broadcast"]),
    "direction": ("Direction académique", ["organization.read", "academics.read", "resources.read", "planning.read", "planning.approve", "planning.publish", "timetable.read", "messages.use", "messages.broadcast"]),
    "enseignant": ("Enseignant", ["availability.self", "changes.request", "timetable.self", "attendance.self", "messages.use"]),
    "apprenant": ("Apprenant", ["timetable.self"]),
}
CONSTRAINTS = {"demand_unplaced": "hard", "resource_overlap": "hard", "official_overlap": "hard", "resource_blocked": "hard", "room_capacity": "hard"}


def seed(tenant) -> None:
    nt, _ = OrganizationNodeType.objects.get_or_create(code="groupe", defaults={"label": "Groupe", "category": "mixed"})
    root, _ = OrganizationNode.objects.get_or_create(is_root=True, defaults={"node_type": nt, "code": "RACINE", "name": tenant.name})
    TenantSettings.objects.get_or_create(tenant_id=tenant.id, defaults={"root_node": root, "timezone": tenant.timezone})
    for code, label in PERMISSIONS.items():
        Permission.objects.get_or_create(code=code, defaults={"module_code": code.split(".")[0], "description": label})
    for code, (label, perms) in ROLES.items():
        r, _ = Role.objects.get_or_create(code=code, defaults={"label": label, "is_system": True})
        have = set(RolePermission.objects.filter(role=r).values_list("permission_id", flat=True))
        RolePermission.objects.bulk_create([RolePermission(role=r, permission_id=p) for p in perms if p not in have])
    for code, s in CONSTRAINTS.items():
        ConstraintDefinition.objects.get_or_create(code=code, defaults={"default_strength": s, "is_safety": True, "engine_version": "1"})
