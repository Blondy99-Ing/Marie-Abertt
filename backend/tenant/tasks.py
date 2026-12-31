import logging
from dataclasses import asdict

from celery import shared_task
from django.db import connections, transaction
from django.utils import timezone

from control.tenancy import tenant_context
from eduplan_solver import pipeline
from eduplan_solver.diagnose import diagnose
from eduplan_solver.model import from_json
from eduplan_solver.solver import proposals
from eduplan_solver.verify import verify

from . import push
from .models import PlanningCampaign, PlanningRun, PushDevice

log = logging.getLogger(__name__)
WORKERS = 4


@shared_task
def solve_run(tenant_id: str, run_id: str, profiles: list[str], seconds: int) -> None:
    """Calcule depuis l'entrée figée. Rien n'est enregistré si le contrôle indépendant trouve une violation."""
    with tenant_context(tenant_id) as ctx:
        if not PlanningRun.objects.filter(id=run_id, status="queued").update(status="running", started_at=timezone.now()):
            return  # déjà pris : une redélivrance ne relance pas le calcul
        run = PlanningRun.objects.get(id=run_id)
        try:
            inst = from_json(run.input_snapshot)
            found = [asdict(d) for d in diagnose(inst)]
            props = proposals(inst, max(5, seconds / len(profiles)), WORKERS, profiles)
            bad = [x for p in props for x in verify(inst, p)]
            if bad:
                raise RuntimeError(f"{len(bad)} violation(s) : {bad[0]}")
            with transaction.atomic(using=ctx.alias), connections[ctx.alias].cursor() as cur:
                pipeline.store(cur, inst, run.campaign_id, props, run.id, run.requested_by)
                pipeline.finish_run(cur, run.id, props, found)
                PlanningCampaign.objects.filter(id=run.campaign_id, status="running").update(status="review")
        except Exception as exc:  # noqa: BLE001 : le calcul ne doit jamais rester « en cours »
            log.exception("calcul %s", run_id)
            PlanningRun.objects.filter(id=run_id).update(status="error", finished_at=timezone.now(), diagnostic={"error": type(exc).__name__})
            PlanningCampaign.objects.filter(id=run.campaign_id, status="running").update(status="draft")


@shared_task(bind=True, queue="push", max_retries=4)
def push_alert(self, tenant_id: str, devices: list[str], message: dict) -> None:
    """Prévient des téléphones ; seuls ceux qui n'ont pas pu l'être sont repris, de plus en plus tard."""
    sa = push.account()
    if sa is None:
        return
    with tenant_context(tenant_id):
        late = []
        for d in PushDevice.objects.filter(id__in=devices):
            try:
                push.deliver(sa, d, message)
            except push.Later as e:
                log.warning("alerte à reprendre : %s", e)
                late.append(str(d.id))
    if late:
        raise self.retry(args=[tenant_id, late, message], countdown=15 * 4 ** self.request.retries)
