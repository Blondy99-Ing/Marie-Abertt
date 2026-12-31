"""Notifications dans l'application : qui prévenir, avec quels mots, et la boîte de chacun."""
from collections import defaultdict
from zoneinfo import ZoneInfo

from django.utils import timezone
from rest_framework.response import Response

from control.errors import Problem
from control.tenancy import current

from .base import TenantView
from .models import NotificationDelivery, TenantOutboxEvent
from .perms import rows
from .push import alert
from .timetable import uuid_of

DAYS = ("lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim.")
MONTHS = ("janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc.")


def day(at) -> str:
    d = at.astimezone(ZoneInfo(current().timezone))
    return f"{DAYS[d.weekday()]} {d.day} {MONTHS[d.month - 1]}"


def midnight(at) -> bool:
    d = at.astimezone(ZoneInfo(current().timezone))
    return d.hour == d.minute == 0


def when(at) -> str:
    return f"{day(at)} à {at.astimezone(ZoneInfo(current().timezone)):%H:%M}"


def send(users, kind: str, subject, title: str, body: str, screen: str, actor=None, **link) -> None:
    """Dépose une notification chez chaque personne, sauf chez l'auteur de l'action. Annulée avec la transaction."""
    to = {u for u in users if u} - {actor}
    if not to:
        return
    e = TenantOutboxEvent.objects.create(event_type=kind, aggregate_id=subject, published_at=timezone.now(), payload={"title": title, "body": body, "screen": screen, **link})
    NotificationDelivery.objects.bulk_create([NotificationDelivery(outbox_event=e, recipient_user_id=u, channel="in_app", status="sent") for u in to])
    # un motif ou un commentaire reste dans l'application ; dates et salles suffisent sur l'écran verrouillé
    plain = kind.startswith(("timetable.", "absence.")) or kind == "change.applied"
    alert(to, title, body if plain else "Ouvrez EduPlan pour voir le détail.", screen=screen, date=link.get("date"))


def holders(node, perm: str, role=None) -> set:
    """Personnes qui ont ce droit (et ce rôle, s'il est précisé) sur le nœud ou l'un de ses ancêtres ; node=None : la racine."""
    return {r["u"] for r in rows("""WITH RECURSIVE up AS (
          SELECT id, parent_id FROM organization_nodes WHERE CASE WHEN %(n)s::uuid IS NULL THEN is_root ELSE id = %(n)s::uuid END
          UNION SELECT n.id, n.parent_id FROM organization_nodes n JOIN up ON n.id = up.parent_id)
        SELECT DISTINCT a.global_user_id AS u FROM user_role_assignments a JOIN up ON up.id = a.scope_node_id JOIN role_permissions p ON p.role_id = a.role_id AND p.permission_code = %(p)s
        WHERE a.valid_from <= now() AND (a.valid_until IS NULL OR a.valid_until > now()) AND (%(r)s::uuid IS NULL OR a.role_id = %(r)s::uuid)""", {"n": node, "p": perm, "r": role})}


# ── emploi du temps publié ───────────────────────────────────────
SESSIONS = """
SELECT o.session_id, o.starts_at, o.ends_at, o.status, c.name AS course, t.global_user_id AS u,
  (SELECT string_agg(q.code, ', ' ORDER BY q.code) FROM occurrence_resources r2 JOIN schedulable_resources x2 ON x2.id = r2.resource_id JOIN rooms q ON q.id = x2.room_id WHERE r2.occurrence_id = o.id) AS room
FROM course_occurrences o JOIN session_identities s ON s.id = o.session_id JOIN teaching_demands d ON d.id = s.demand_id JOIN courses c ON c.id = d.course_id
JOIN occurrence_resources r ON r.occurrence_id = o.id JOIN schedulable_resources x ON x.id = r.resource_id JOIN teachers t ON t.id = x.teacher_id
WHERE o.version_id = %(v)s AND o.ends_at > now() AND t.global_user_id IS NOT NULL"""


def differs(a: dict | None, b: dict | None) -> str | None:
    """Ce qui change pour un enseignant entre l'ancienne et la nouvelle séance ; None si rien."""
    on = lambda x: x is not None and x["status"] == "planned"
    if on(a) and not on(b):
        return f"{a['course']} du {when(a['starts_at'])} : " + ("annulé" if b else "retiré de votre planning")
    if on(b) and not on(a):
        return f"{b['course']} : ajouté le {when(b['starts_at'])}" + (f", salle {b['room']}" if b["room"] else "")
    if not on(a):
        return None
    if a["starts_at"] != b["starts_at"] or a["ends_at"] != b["ends_at"]:
        return f"{b['course']} du {when(a['starts_at'])} : déplacé au {when(b['starts_at'])}" + (f", salle {b['room']}" if b["room"] and b["room"] != a["room"] else "")
    if a["room"] != b["room"]:
        return f"{b['course']} du {when(b['starts_at'])} : salle {b['room'] or 'à confirmer'}"
    return None


def published(version, previous, actor) -> set:
    """Prévient chaque enseignant de ce qui change pour lui. Rend les personnes prévenues."""
    old, new = defaultdict(dict), defaultdict(dict)
    for target, v in ((old, previous), (new, version)):
        for r in rows(SESSIONS, {"v": v}) if v else ():
            target[r["u"]][r["session_id"]] = r
    told = set()
    for u in {*old, *new}:
        if not previous:
            coming = sorted((s for s in new[u].values() if s["status"] == "planned"), key=lambda s: s["starts_at"])
            if coming:
                n = len(coming)
                send([u], "timetable.published", version, "Votre emploi du temps est publié", f"{n} séance{'s' if n > 1 else ''}, à partir du {when(coming[0]['starts_at'])}.", "planning", actor, date=coming[0]["starts_at"].isoformat())
                told.add(u)
            continue
        found = []
        for s in {*old[u], *new[u]}:
            a, b = old[u].get(s), new[u].get(s)
            if text := differs(a, b):
                found.append(((b or a)["starts_at"], text))
        if found:
            found.sort()
            n = len(found)
            more = f"\nEt {n - 3} autre{'s' if n > 4 else ''} séance{'s' if n > 4 else ''}." if n > 3 else ""
            send([u], "timetable.changed", version, "Votre emploi du temps a changé", "\n".join(t for _, t in found[:3]) + more, "planning", actor, date=found[0][0].isoformat())
            told.add(u)
    return told


# ── boîte ────────────────────────────────────────────────────────
class Inbox(TenantView):
    """Compteurs des pastilles : interrogé souvent, donc léger."""

    def get(self, request):
        r = rows("""SELECT (SELECT count(*) FROM notification_deliveries WHERE recipient_user_id = %(u)s AND channel = 'in_app' AND read_at IS NULL) AS notifications,
            (SELECT count(*) FROM conversation_members k JOIN conversation_messages m ON m.conversation_id = k.conversation_id AND m.sender_user_id <> k.user_id AND m.sent_at > coalesce(k.last_read_at, '-infinity')
             WHERE k.user_id = %(u)s) AS messages""", {"u": request.user.id})[0]
        if self.access.nodes("messages.use") is False:
            r["messages"] = 0
        return Response(r)


class Notifications(TenantView):
    def get(self, request):
        found = NotificationDelivery.objects.select_related("outbox_event").filter(recipient_user_id=request.user.id, channel="in_app").order_by("-created_at")[:100]
        return Response([{"id": n.id, "kind": n.outbox_event.event_type, **{k: n.outbox_event.payload.get(k) for k in ("title", "body", "screen", "date")}, "at": n.created_at, "read": n.read_at is not None} for n in found])

    def post(self, request):
        """Marque comme lues les notifications indiquées ({ids: […]}), ou toutes."""
        ids = request.data.get("ids") if isinstance(request.data, dict) else None
        if ids is not None and not isinstance(ids, list):
            raise Problem(422, "invalid", "« ids » doit être une liste.")
        qs = NotificationDelivery.objects.filter(recipient_user_id=request.user.id, read_at=None)
        if ids is not None:
            qs = qs.filter(id__in=[uuid_of(x) for x in ids[:500]])
        return Response({"read": qs.update(read_at=timezone.now(), updated_at=timezone.now())})
