"""Règles par défaut « classiques » d'un établissement.

Point de départ seulement : tout est modifiable ou supprimable ensuite depuis les écrans de configuration.
Rejouable : n'ajoute que ce qui manque, ne modifie ni ne supprime rien d'existant. Un élément existe déjà si son
code ou son libellé correspond (sans tenir compte de la casse) : sinon « pc » et « PC » coexisteraient, et un cours
pourrait exiger l'exemplaire qu'aucune salle ne possède.
"""
from datetime import date

from django.db.models import Q

from .models import (
    AcademicLevel, AcademicTerm, AcademicYear, CalendarPolicy, CalendarTimeSlot, EquipmentType, OrganizationNode,
    OrganizationNodeType, OrganizationTypeRule, PlanningPeriod, RoomType, TeachingModality, TenantSettings,
)

NODE_TYPES = [
    ("campus", "Campus", "administrative"),
    ("ecole", "École", "mixed"),
    ("faculte", "Faculté", "mixed"),
    ("institut", "Institut", "mixed"),
    ("departement", "Département", "academic"),
    ("filiere", "Filière", "academic"),
    ("centre", "Centre", "mixed"),
]
# L'arbre est volontairement libre. Une interdiction ciblée peut être ajoutée dans l'interface.
NODE_RULES: dict[str, list[str]] = {}
MODALITIES = [("CM", "Cours magistral", True), ("TD", "Travaux dirigés", True), ("TP", "Travaux pratiques", True)]
ROOM_TYPES = [("AMPHI", "Amphithéâtre"), ("SALLE", "Salle de cours"), ("LABO", "Laboratoire"), ("INFO", "Salle informatique")]
EQUIPMENT = [("VIDEO", "Vidéoprojecteur"), ("PC", "Postes informatiques"), ("TABLEAU", "Tableau numérique")]
LEVELS = [("L1", "Licence 1"), ("L2", "Licence 2"), ("L3", "Licence 3"), ("M1", "Master 1"), ("M2", "Master 2")]
# journée classique : quatre créneaux de deux heures, pause déjeuner
SLOTS = [("08:00", "10:00", "teaching", "Créneau 1"), ("10:00", "10:15", "break", "Pause"), ("10:15", "12:15", "teaching", "Créneau 2"),
         ("12:15", "13:30", "break", "Déjeuner"), ("13:30", "15:30", "teaching", "Créneau 3"), ("15:30", "15:45", "break", "Pause"),
         ("15:45", "17:45", "teaching", "Créneau 4")]


def school_year(today: date) -> tuple[date, date]:
    """Année scolaire en cours : septembre à juillet."""
    y = today.year if today.month >= 8 else today.year - 1
    return date(y, 9, 1), date(y + 1, 7, 31)


def apply_classic(today: date | None = None) -> dict[str, int]:
    """Ajoute les règles par défaut manquantes ; renvoie le nombre d'éléments créés par catégorie."""
    today = today or date.today()
    made: dict[str, int] = {}

    def count(key: str, created: bool) -> None:
        if created:
            made[key] = made.get(key, 0) + 1

    def add(key: str, model, code: str, field: str, label: str, **extra):
        found = model.objects.filter(Q(code__iexact=code) | Q(**{f"{field}__iexact": label})).first()
        if found:
            return found
        count(key, True)
        return model.objects.create(code=code, **{field: label}, **extra)

    types = {code: add("types d'entités", OrganizationNodeType, code, "label", label, category=cat) for code, label, cat in NODE_TYPES}
    root_type = OrganizationNode.objects.get(is_root=True).node_type
    types[root_type.code] = root_type
    for parent, children in NODE_RULES.items():
        p = types.get(parent) or (root_type if parent == "groupe" else None)
        for child in children:
            if p and not OrganizationTypeRule.objects.filter(parent_type=p, child_type=types[child]).exists():
                OrganizationTypeRule.objects.create(parent_type=p, child_type=types[child], allowed=True)
                count("règles d'imbrication", True)
    for code, name, room in MODALITIES:
        add("modalités", TeachingModality, code, "name", name, requires_room=room)
    for code, label in ROOM_TYPES:
        add("types de salle", RoomType, code, "label", label)
    for code, label in EQUIPMENT:
        add("équipements", EquipmentType, code, "label", label)
    for i, (code, label) in enumerate(LEVELS, 1):
        add("niveaux", AcademicLevel, code, "label", label, sort_order=i)

    start, end = school_year(today)
    code = f"{start.year}-{end.year}"
    if not AcademicYear.objects.exists():
        year = AcademicYear.objects.create(code=code, starts_on=start, ends_on=end)
        count("années", True)
        s1_end, s2_start = date(start.year + 1, 1, 31), date(start.year + 1, 2, 1)
        for c_, label, a, b in (("S1", "Semestre 1", start, s1_end), ("S2", "Semestre 2", s2_start, end)):
            AcademicTerm.objects.create(academic_year=year, code=c_, label=label, starts_on=a, ends_on=b)
            count("semestres", True)
            if not PlanningPeriod.objects.filter(starts_on=a, ends_on=b).exists():
                PlanningPeriod.objects.create(name=f"{label} {code}", starts_on=a, ends_on=b)
                count("périodes de planification", True)

    if not CalendarPolicy.objects.exists():
        s = TenantSettings.objects.get()
        pol = CalendarPolicy.objects.create(scope_node=s.root_node, name="Calendrier général", valid_from=start, timezone=s.timezone, priority=0)
        CalendarTimeSlot.objects.bulk_create([CalendarTimeSlot(policy=pol, weekday=d, start_time=a, end_time=b, slot_kind=k, label=l) for d in range(1, 6) for a, b, k, l in SLOTS])
        count("calendriers", True)
    return made
