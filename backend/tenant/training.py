"""Assistant « Nouvelle formation » : quelques réponses simples, toute la chaîne créée d'un coup ou pas du tout."""
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response

from control.errors import Problem

from . import models as M
from .base import TenantView, audit, locked
from .curriculum import generate
from .text import norm, short_code


class CourseIn(serializers.Serializer):
    name = serializers.CharField(max_length=220)
    unit = serializers.CharField(max_length=200, allow_blank=True, default="")
    # modalité → minutes sur le semestre
    minutes = serializers.DictField(child=serializers.IntegerField(min_value=1, max_value=60000), allow_empty=False)


class SemesterIn(serializers.Serializer):
    term = serializers.PrimaryKeyRelatedField(queryset=M.AcademicTerm.objects.all())
    courses = CourseIn(many=True, allow_empty=False, max_length=100)


class ModalityIn(serializers.Serializer):
    modality = serializers.PrimaryKeyRelatedField(queryset=M.TeachingModality.objects.all())
    whole = serializers.BooleanField(default=False)
    room_types = serializers.PrimaryKeyRelatedField(queryset=M.RoomType.objects.all(), many=True, default=list)


class TrainingIn(serializers.Serializer):
    # promotion à compléter d'un semestre : elle fixe la formation, le niveau, l'année et les groupes
    cohort = serializers.PrimaryKeyRelatedField(queryset=M.Cohort.objects.all(), allow_null=True, default=None)
    name = serializers.CharField(max_length=220, required=False)
    code = serializers.CharField(max_length=40, allow_blank=True, default="")
    # formation déjà connue : on lui ajoute une version pour ce niveau
    program = serializers.PrimaryKeyRelatedField(queryset=M.Program.objects.all(), allow_null=True, default=None)
    owner_node = serializers.PrimaryKeyRelatedField(queryset=M.OrganizationNode.objects.filter(archived_at=None), required=False)
    level = serializers.PrimaryKeyRelatedField(queryset=M.AcademicLevel.objects.all(), required=False)
    academic_year = serializers.PrimaryKeyRelatedField(queryset=M.AcademicYear.objects.all(), required=False)
    semesters = SemesterIn(many=True, allow_empty=False, max_length=6)
    modalities = ModalityIn(many=True, default=list, max_length=30)
    students = serializers.IntegerField(min_value=1, max_value=20000, required=False)
    groups = serializers.IntegerField(min_value=1, max_value=60, required=False)
    min_session = serializers.IntegerField(min_value=15, max_value=600, default=60)
    max_session = serializers.IntegerField(min_value=15, max_value=600, default=120)
    # faux : la maquette reste un brouillon, à compléter d'un autre semestre
    publish = serializers.BooleanField(default=True)

    def validate(self, d):
        if d["max_session"] < d["min_session"]:
            raise serializers.ValidationError("La durée maximale d'une séance doit dépasser la durée minimale.")
        if d["cohort"]:
            d["academic_year"] = d["cohort"].academic_year
        elif lack := [k for k in ("name", "owner_node", "level", "academic_year", "students", "groups") if k not in d]:
            raise serializers.ValidationError(f"Champs attendus : {', '.join(lack)}.")
        elif d["groups"] > d["students"]:
            raise serializers.ValidationError("Il y a plus de groupes que d'étudiants.")
        terms = [s["term"].id for s in d["semesters"]]
        if len(set(terms)) != len(terms) or any(s["term"].academic_year_id != d["academic_year"].id for s in d["semesters"]):
            raise serializers.ValidationError("Chaque semestre doit appartenir à l'année choisie, une seule fois.")
        return d


def period_for(term: M.AcademicTerm, may_create: bool) -> M.PlanningPeriod | None:
    """Période de planification qui couvre le mieux ce semestre ; créée aux mêmes dates si aucune ne le touche."""
    found = M.PlanningPeriod.objects.filter(starts_on__lte=term.ends_on, ends_on__gte=term.starts_on)
    best = max(found, key=lambda p: (min(p.ends_on, term.ends_on) - max(p.starts_on, term.starts_on), -(p.ends_on - p.starts_on)), default=None)
    if best is None and may_create:
        best = M.PlanningPeriod.objects.create(name=f"{term.label} {term.academic_year.code}"[:120], starts_on=term.starts_on, ends_on=term.ends_on)
    return best


def catalog(access, semesters: list[dict]) -> tuple[dict[str, M.Course], int]:
    """Matières du catalogue par nom ; celles qui manquent y sont ajoutées."""
    wanted: dict[str, str] = {}
    for sem in semesters:
        names = [norm(c["name"]) for c in sem["courses"]]
        if "" in names:
            raise Problem(422, "invalid", "Une matière n'a pas de nom.")
        twice = next((c["name"] for c, n in zip(sem["courses"], names) if names.count(n) > 1), None)
        if twice:
            raise Problem(422, "invalid", f"« {twice} » figure deux fois au même semestre.")
        wanted |= {n: wanted.get(n) or " ".join(c["name"].split()) for c, n in zip(sem["courses"], names)}
    known = {norm(c.name): c for c in M.Course.objects.order_by("is_active")}
    new = [n for n in wanted if n not in known]
    if new and not access.has("academics.manage"):
        raise Problem(403, "forbidden", "Le catalogue des matières est commun à l'établissement : demandez à un administrateur d'y ajouter " + ", ".join(wanted[n] for n in new) + ".")
    taken = {c.lower() for c in M.Course.objects.values_list("code", flat=True)}
    for n in new:
        known[n] = M.Course.objects.create(code=short_code(wanted[n], taken, "MAT"), name=wanted[n], is_active=True)
    return {n: known[n] for n in wanted}, len(new)


def new_cohort(access, d: dict) -> M.Cohort:
    """Formation (nouvelle ou connue), version, promotion et groupes."""
    prog, name = d["program"], " ".join(d["name"].split())
    if prog:
        access.require("academics.manage", prog.owner_node_id)
    else:
        if any(norm(n) == norm(name) for n in M.Program.objects.values_list("name", flat=True)):
            raise Problem(409, "duplicate", f"La formation « {name} » existe déjà.")
        codes = {c.lower() for c in M.Program.objects.values_list("code", flat=True)}
        code = d["code"].strip().upper()
        if code and code.lower() in codes:
            raise Problem(409, "duplicate", f"Le sigle « {code} » est déjà utilisé.")
        prog = M.Program.objects.create(owner_node=d["owner_node"], code=code or short_code(name, codes, "FORM"), name=name, status="active")
    last = M.ProgramVersion.objects.filter(program=prog).order_by("-version_no").values_list("version_no", flat=True).first() or 0
    version = M.ProgramVersion.objects.create(program=prog, version_no=last + 1)
    base = f"{prog.code}-{d['level'].code}"[:50]
    codes = {c.lower() for c in M.Cohort.objects.filter(academic_year=d["academic_year"]).values_list("code", flat=True)}
    code, n = base, 2
    while code.lower() in codes:
        code, n = f"{base}-{n}", n + 1
    cohort = M.Cohort.objects.create(owner_node=d["owner_node"], academic_year=d["academic_year"], program_version=version, level=d["level"], code=code, label=f"{prog.name} — {d['level'].label}"[:150], estimated_size=d["students"])
    each, more = divmod(d["students"], d["groups"])
    for i in range(d["groups"]):
        M.AtomicGroup.objects.create(cohort=cohort, code=f"{code}-{i + 1}", size_estimate=each + (i < more))
    return cohort


class TrainingSetup(TenantView):
    def post(self, request):
        s = TrainingIn(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        cohort = d["cohort"]
        self.access.require("academics.manage", cohort.owner_node_id if cohort else d["owner_node"].id)
        modes = {str(m["modality"].id): m for m in d["modalities"]}
        mods = {str(m.id): m for m in M.TeachingModality.objects.all()}
        if any(k not in mods for sem in d["semesters"] for c in sem["courses"] for k in c["minutes"]):
            raise Problem(422, "invalid", "Type de séance inconnu.")
        if cohort and M.ProgramVersion.objects.get(id=cohort.program_version_id).status != "draft":
            raise Problem(409, "state", "Le programme de cette promotion est figé : créez-en une nouvelle version.")
        courses, created = catalog(self.access, d["semesters"])
        cohort = cohort or new_cohort(self.access, d)
        version = locked(M.ProgramVersion, cohort.program_version_id, "Maquette")

        order = list(M.AcademicTerm.objects.filter(academic_year=d["academic_year"]).order_by("starts_on", "code").values_list("id", flat=True))
        whole = {m["modality"].id for m in d["modalities"] if m["whole"]}
        demands, periods, missing = 0, [], []
        for sem in sorted(d["semesters"], key=lambda x: x["term"].starts_on):
            term = sem["term"]
            no = order.index(term.id) + 1
            if M.CurriculumSemester.objects.filter(program_version=version, semester_no=no).exists():
                raise Problem(409, "duplicate", f"« {term.label} » est déjà rempli pour cette promotion.")
            cs = M.CurriculumSemester.objects.create(program_version=version, semester_no=no, label=term.label[:80], level_id=cohort.level_id)
            units: dict = {}
            for c in sem["courses"]:
                title = " ".join(c["unit"].split()) or "Enseignements"
                if norm(title) not in units:
                    units[norm(title)] = M.CurriculumUnit.objects.create(curriculum_semester=cs, code=f"UE{len(units) + 1}", title=title, order_no=len(units) + 1)
                cc = M.CurriculumCourse.objects.create(unit=units[norm(title)], course=courses[norm(c["name"])])
                for k, minutes in c["minutes"].items():
                    q = M.CourseRequirement.objects.create(curriculum_course=cc, modality=mods[k], required_minutes=minutes)
                    M.RequirementRoomType.objects.bulk_create([M.RequirementRoomType(course_requirement=q, room_type=t) for t in modes.get(k, {}).get("room_types", [])])
            o = M.CurriculumTermOffering.objects.create(cohort_id=cohort.id, curriculum_semester_id=cs.id, academic_term_id=term.id, program_version_id=version.id, level_id=cohort.level_id, academic_year_id=cohort.academic_year_id)
            period = period_for(term, self.access.has("planning.manage"))
            if period is None:
                missing.append(term.label)
                continue
            demands += generate(o, cohort, period, whole, d["min_session"], d["max_session"])[0]
            periods.append(period.name)
        if d["publish"]:
            version.status, version.published_at = "published", timezone.now()
            version.save()
        audit(request, "complete" if d["cohort"] else "setup", "cohorts", cohort.id, demands=demands)
        return Response({"program": version.program_id, "code": version.program.code, "version": version.id, "status": version.status, "cohort": cohort.id, "cohort_label": cohort.label,
                         "groups": list(M.AtomicGroup.objects.filter(cohort=cohort).order_by("code").values_list("code", flat=True)),
                         "courses": len(courses), "new_courses": created, "demands": demands, "periods": periods, "without_period": missing}, status=201)


class TermIn(serializers.Serializer):
    label = serializers.CharField(max_length=100)
    starts_on = serializers.DateField()
    ends_on = serializers.DateField()


class YearIn(serializers.Serializer):
    # année déjà créée, à découper ; sinon elle est créée avec ces dates
    year = serializers.PrimaryKeyRelatedField(queryset=M.AcademicYear.objects.all(), allow_null=True, default=None)
    starts_on = serializers.DateField(required=False)
    ends_on = serializers.DateField(required=False)
    terms = TermIn(many=True, allow_empty=False, max_length=6)

    def validate(self, d):
        a, b = (d["year"].starts_on, d["year"].ends_on) if d["year"] else (d.get("starts_on"), d.get("ends_on"))
        if not a or not b or b <= a:
            raise serializers.ValidationError("La fin de l'année doit suivre son début.")
        last = None
        for t in d["terms"]:
            if t["ends_on"] <= t["starts_on"]:
                raise serializers.ValidationError(f"« {t['label']} » : la fin doit suivre le début.")
            if t["starts_on"] < a or t["ends_on"] > b:
                raise serializers.ValidationError(f"« {t['label']} » sort de l'année scolaire.")
            if last and t["starts_on"] <= last:
                raise serializers.ValidationError(f"« {t['label']} » commence avant la fin du précédent.")
            last = t["ends_on"]
        if len({norm(t["label"]) for t in d["terms"]}) != len(d["terms"]):
            raise serializers.ValidationError("Deux périodes portent le même nom.")
        return d | {"starts_on": a, "ends_on": b}


class YearSetup(TenantView):
    """Année scolaire, son découpage et les périodes de planification correspondantes, d'un coup."""

    def post(self, request):
        self.access.require("academics.manage")
        s = YearIn(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        year = d["year"]
        if year is None:
            a, b = d["starts_on"].year, d["ends_on"].year
            code = str(a) if a == b else f"{a}-{b}"
            if M.AcademicYear.objects.filter(code=code).exists():
                raise Problem(409, "duplicate", f"L'année {code} existe déjà.")
            year = M.AcademicYear.objects.create(code=code, starts_on=d["starts_on"], ends_on=d["ends_on"])
        elif M.AcademicTerm.objects.filter(academic_year=year).exists():
            raise Problem(409, "duplicate", f"L'année {year.code} est déjà découpée.")
        may = self.access.has("planning.manage")
        for i, t in enumerate(d["terms"], 1):
            term = M.AcademicTerm.objects.create(academic_year=year, code=f"{norm(t['label'])[:1].upper() or 'P'}{i}", label=t["label"].strip(), starts_on=t["starts_on"], ends_on=t["ends_on"])
            period_for(term, may)
        audit(request, "setup", "academic-years", year.id, terms=len(d["terms"]))
        return Response({"id": year.id, "code": year.code}, status=201)
