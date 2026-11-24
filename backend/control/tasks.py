from celery import shared_task

from . import provisioning


@shared_task
def provision(job_id: str) -> None:
    provisioning.run_job(job_id)
