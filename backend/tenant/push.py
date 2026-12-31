"""Alertes sur le téléphone, application fermée : relayées par Firebase Cloud Messaging (HTTP v1).

Sans fichier de compte de service, rien n'est envoyé et le reste d'EduPlan fonctionne à l'identique.
Le texte passe par Google : ni contenu de message, ni motif, seulement de quoi savoir s'il faut ouvrir l'application."""
import json
import logging
import os
import re
import threading
import time
import urllib.error
import urllib.request
from datetime import timedelta

import jwt
from django.db import transaction
from django.utils import timezone
from rest_framework.response import Response

from control.errors import Problem
from control.models import TenantMembership
from control.tenancy import current

from .base import TenantView
from .models import PushDevice

log = logging.getLogger(__name__)
CREDENTIALS = os.environ.get("EDUPLAN_FCM_CREDENTIALS", "")
FCM = "https://fcm.googleapis.com"
SCOPE = "https://www.googleapis.com/auth/firebase.messaging"
FORGET = timedelta(days=60)  # sans ouvrir l'application, le téléphone n'est plus prévenu
PHONES = 10
TITLE, BODY = 120, 400
_token = {"value": "", "until": 0.0}
_lock = threading.Lock()


class Later(Exception):
    """Firebase ne répond pas ou demande d'attendre : à réessayer."""


def alert(users, title: str, body: str, tag: str | None = None, **data) -> None:
    """Prévient les téléphones de ces personnes une fois la transaction validée. Une panne n'annule jamais l'action."""
    active = TenantMembership.objects.filter(tenant_id=current().id, status="active", user_id__in=list(users)).values_list("user_id", flat=True)
    found = [str(x) for x in PushDevice.objects.filter(user_id__in=list(active), last_seen_at__gt=timezone.now() - FORGET).values_list("id", flat=True)]
    if not found:
        return
    from .tasks import push_alert
    args = str(current().id), found, {"title": title[:TITLE], "body": body[:BODY], "tag": tag, "data": {k: str(v) for k, v in data.items() if v is not None}}
    transaction.on_commit(lambda: push_alert.apply_async(args, expires=86400), using=current().alias, robust=True)


# ── envoi, dans le service « notifier » ──────────────────────────
def account() -> dict | None:
    try:
        with open(CREDENTIALS, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return None


def call(url: str, data: bytes, headers: dict) -> tuple[int, dict]:
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data, headers), timeout=10) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.load(e)
        except ValueError:
            return e.code, {}
    except (OSError, ValueError) as e:
        raise Later(type(e).__name__) from None


def bearer(sa: dict) -> str:
    """Jeton Google d'une heure, gardé en mémoire."""
    with _lock:
        now = time.time()
        if _token["until"] < now:
            claims = {"iss": sa["client_email"], "scope": SCOPE, "aud": sa["token_uri"], "iat": int(now), "exp": int(now) + 3600}
            signed = jwt.encode(claims, sa["private_key"], "RS256", headers={"kid": sa.get("private_key_id")})
            status, got = call(sa["token_uri"], f"grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion={signed}".encode(), {"Content-Type": "application/x-www-form-urlencoded"})
            if status != 200:
                log.error("Firebase refuse le compte de service : %s %s", status, got.get("error"))
                raise Later("jeton")
            _token.update(value=got["access_token"], until=now + got.get("expires_in", 3600) - 120)
        return _token["value"]


def deliver(sa: dict, device: PushDevice, message: dict) -> None:
    """Un téléphone. Oublié s'il a désinstallé l'application ; Later si l'envoi est à refaire."""
    body = {"message": {"fid": device.installation, "notification": {"title": message["title"], "body": message["body"]}, "data": {**message["data"], "user": str(device.user_id)},
                        "android": {"priority": "HIGH", "ttl": "86400s", "notification": {"channel_id": "alertes", "visibility": "PRIVATE", **({"tag": message["tag"]} if message["tag"] else {})}}}}
    status, got = call(f"{FCM}/v1/projects/{sa['project_id']}/messages:send", json.dumps(body).encode(), {"Authorization": f"Bearer {bearer(sa)}", "Content-Type": "application/json"})
    if status == 200:
        return
    error = got.get("error") if isinstance(got.get("error"), dict) else {}
    code = next((d["errorCode"] for d in error.get("details", ()) if "errorCode" in d), error.get("status", ""))
    if code in ("UNREGISTERED", "SENDER_ID_MISMATCH"):
        PushDevice.objects.filter(pk=device.pk, installation=device.installation).delete()
        return
    if status == 401:
        _token["until"] = 0.0
    if status in (401, 429) or status >= 500:
        raise Later(code or str(status))
    log.error("alerte refusée par Firebase : %s %s", status, code)


# ── téléphones de la personne ────────────────────────────────────
class MyDevices(TenantView):
    """L'application y inscrit son téléphone à chaque ouverture, et l'en retire à la déconnexion."""

    def put(self, request, installation):
        if not re.fullmatch(r"[\w-]{10,64}", installation, re.ASCII):
            raise Problem(422, "invalid", "Identifiant de téléphone invalide.")
        now, me = timezone.now(), request.user.id
        # le même téléphone passe d'une personne à l'autre : il ne reçoit plus que les alertes de la dernière
        d, _ = PushDevice.objects.update_or_create(installation=installation, defaults={"user_id": me, "last_seen_at": now, "updated_at": now})
        mine = PushDevice.objects.filter(user_id=me)
        mine.exclude(id__in=list(mine.order_by("-last_seen_at").values_list("id", flat=True)[:PHONES])).delete()
        return Response(status=204)

    def delete(self, request, installation):
        PushDevice.objects.filter(user_id=request.user.id, installation=installation).delete()
        return Response(status=204)
