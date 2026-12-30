"""Cursus : copie d'une version publiée, génération des besoins d'enseignement d'une ouverture."""
from django.db import transaction
from rest_framework import serializers
from rest_framework.response import Response

from control.errors import Problem

from . import models as M
from .base import TenantView, audit, locked


class VersionCopy(TenantView):
    """Nouvelle version en brouillon, copie complète de la maquette (une version publiée ne se modifie plus)."""

    def post(self, request, pk):
        src = locked(M.ProgramVersion, pk, "Maquette")
        self.access.require("academics.manage", src.program.owner_node_id)
        no = (M.ProgramVersion.objects.filter(program=src.program).order_by("-version_no").values_list("version_no", flat=True).first() or 0) + 1
        with transaction.atomic(using=src._state.db):
            v = M.ProgramVersion.objects.create(program=src.program, version_no=no)
            for s in M.CurriculumSemester.objects.filter(program_version=src):
                s2 = M.CurriculumSemester.objects.create(program_version=v, semester_no=s.semester_no, label=s.label, level=s.level)
                for u in M.CurriculumUnit.objects.filter(curriculum_semester=s):
                    u2 = M.CurriculumUnit.objects.create(curriculum_semester=s2, code=u.code, title=u.title, credits=u.credits, order_no=u.order_no)
                    for c in M.CurriculumCourse.objects.filter(unit=u):
                        c2 = M.CurriculumCourse.objects.create(unit=u2, course=c.course, coefficient=c.coefficient)
                        for q in M.CourseRequirement.objects.filter(curriculum_course=c):
                            q2 = M.CourseRequirement.objects.create(curriculum_course=c2, modality=q.modality, required_minutes=q.required_minutes)
                            M.RequirementRoomType.objects.bulk_create([M.RequirementRoomType(course_requirement=q2, room_type_id=x.room_type_id) for x in M.RequirementRoomType.objects.filter(course_requirement=q)])
                            M.RequirementEquipment.objects.bulk_create([M.RequirementEquipment(course_requirement=q2, equipment_id=x.equipment_id, min_quantity=x.min_quantity) for x in M.RequirementEquipment.objects.filter(course_requirement=q)])
        audit(request, "copy", "program-versions", v.id, source=str(src.id))
        return Response({"id": v.id, "version_no": v.version_no, "status": v.status}, status=201)


class GenerateIn(serializers.Serializer):
    period = serializers.UUIDField()
    # modalités suivies par la promotion entière ; les autres le sont groupe par groupe
    whole_cohort = serializers.ListField(child=serializers.UUIDField(), default=list)
    min_session = serializers.IntegerField(min_value=15, max_value=600, default=60)
    max_session = serializers.IntegerField(min_value=15, max_value=600, default=120)

    def validate(self, d):
        if d["max_session"] < d["min_session"]:
            raise serializers.ValidationError("La durée maximale d'une séance doit dépasser la durée minimale.")
        return d


def teaching_group(cohort: M.Cohort, members: list[M.AtomicGroup]) -> M.TeachingGroup:
    """Groupe de cours réunissant exactement ces groupes ; créé s'il n'existe pas."""
    want = {g.id for g in members}
    for tg in M.TeachingGroup.objects.filter(id__in=M.TeachingGroupMember.objects.filter(atomic_group_id__in=want).values("teaching_group_id")):
        if set(M.TeachingGroupMember.objects.filter(teaching_group=tg).values_list("atomic_group_id", flat=True)) == want:
            return tg
    base = cohort.code if len(members) > 1 else members[0].code
    code, n = base, 2
    while M.TeachingGroup.objects.filter(code=code).exists():
        code, n = f"{base}-{n}", n + 1
    tg = M.TeachingGroup.objects.create(code=code, label=code if len(members) == 1 else f"{cohort.label} (promotion entière)")
    M.TeachingGroupMember.objects.bulk_create([M.TeachingGroupMember(teaching_group=tg, atomic_group=g) for g in members])
    return tg


def generate(o: M.CurriculumTermOffering, cohort: M.Cohort, period: M.PlanningPeriod, whole: set, lo: int, hi: int) -> tuple[int, int]:
    """Besoins créés et besoins déjà présents. `whole` : modalités suivies par la promotion entière."""
    groups = list(M.AtomicGroup.objects.filter(cohort=cohort).order_by("code"))
    if not groups:
        raise Problem(422, "no_groups", "Cette promotion n'a aucun groupe : répartissez-la d'abord en groupes.")
    reqs = list(M.CourseRequirement.objects.filter(curriculum_course__unit__curriculum_semester_id=o.curriculum_semester_id).select_related("curriculum_course", "modality"))
    if not reqs:
        raise Problem(422, "empty", "Ce semestre du cursus n'a encore aucun volume d'enseignement.")
    made = skipped = 0
    for q in reqs:
        sets = [groups] if q.modality_id in whole else [[g] for g in groups]
        for members in sets:
            tg = teaching_group(cohort, members)
            exists = M.TeachingDemand.objects.filter(planning_period=period, id__in=M.DemandCoverage.objects.filter(offering=o, course_requirement=q).values("demand_id"),
                                                     ).filter(id__in=M.TeachingDemandGroup.objects.filter(teaching_group=tg).values("demand_id")).exists()
            if exists:
                skipped += 1
                continue
            longest = min(hi, q.required_minutes)
            dm = M.TeachingDemand.objects.create(planning_period=period, course_id=q.curriculum_course.course_id, modality=q.modality, required_minutes=q.required_minutes,
                                                 min_session_minutes=min(lo, longest), max_session_minutes=longest, status="ready")
            M.TeachingDemandGroup.objects.create(demand=dm, teaching_group=tg)
            M.DemandCoverage.objects.create(demand=dm, offering=o, course_requirement=q)
            made += 1
    return made, skipped


class OfferingDemands(TenantView):
    """Besoins d'enseignement d'une ouverture (promotion × semestre de cursus) sur une période. Rejouable sans doublon."""

    def post(self, request, pk):
        o = locked(M.CurriculumTermOffering, pk, "Ouverture")
        cohort = M.Cohort.objects.get(id=o.cohort_id)
        self.access.require("academics.manage", cohort.owner_node_id)
        s = GenerateIn(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        period = M.PlanningPeriod.objects.filter(id=d["period"]).first()
        if period is None:
            raise Problem(404, "not_found", "Période inconnue.")
        made, skipped = generate(o, cohort, period, set(d["whole_cohort"]), d["min_session"], d["max_session"])
        audit(request, "generate", "offerings", o.id, created=made)
        return Response({"created": made, "skipped": skipped})
