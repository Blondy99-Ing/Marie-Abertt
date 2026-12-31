"""Messagerie interne : échanges à deux ou en groupe entre membres de l'établissement."""
from datetime import timedelta

from django.utils import timezone
from rest_framework.response import Response

from control.errors import Problem
from control.models import TenantMembership
from control.tenancy import current

from .base import TenantView, audit
from .models import Conversation, ConversationMember, ConversationMessage, PushDevice
from .perms import rows
from .push import alert
from .timetable import uuid_of

LIMIT, PAGE, MEMBERS = 4000, 60, 500


def people(ids=None) -> dict:
    """Annuaire {utilisateur: nom, rôle}. Sans « ids » : les seuls membres actifs qui peuvent utiliser la messagerie."""
    known = TenantMembership.objects.select_related("user").filter(tenant_id=current().id)
    known = known.filter(user_id__in=ids) if ids is not None else known.filter(status="active")
    mails = {m.user_id: m.user.email_normalized for m in known}
    if ids is None:
        ids = [r["u"] for r in rows("""SELECT DISTINCT a.global_user_id AS u FROM user_role_assignments a JOIN role_permissions p USING (role_id)
            WHERE p.permission_code = 'messages.use' AND a.valid_from <= now() AND (a.valid_until IS NULL OR a.valid_until > now())""") if r["u"] in mails]
    info = {r["u"]: r for r in rows("""SELECT u, (SELECT concat_ws(' ', t.title, t.last_name, t.first_name) FROM teachers t WHERE t.global_user_id = u) AS name,
          (SELECT string_agg(DISTINCT r.label, ', ') FROM user_role_assignments a JOIN roles r ON r.id = a.role_id WHERE a.global_user_id = u AND a.valid_from <= now() AND (a.valid_until IS NULL OR a.valid_until > now())) AS role
        FROM unnest(%(ids)s::uuid[]) u""", {"ids": list(ids)})}
    return {u: {"id": u, "name": info[u]["name"] or mails.get(u, "Ancien membre"), "role": info[u]["role"] or ""} for u in ids}


class Messaging(TenantView):
    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if request.user:
            self.access.require_any("messages.use")

    def mine(self, request, pk) -> Conversation:
        c = Conversation.objects.filter(pk=pk, id__in=ConversationMember.objects.filter(user_id=request.user.id).values("conversation_id")).first()
        if c is None:
            raise Problem(404, "not_found", "Conversation inconnue.")
        return c


class Contacts(Messaging):
    """À qui l'on peut écrire."""

    def get(self, request):
        found = [p for u, p in people().items() if u != request.user.id]
        return Response({"broadcast": self.access.nodes("messages.broadcast") is not False, "people": sorted(found, key=lambda p: p["name"].casefold())})


def body_of(data) -> str:
    text = str(data.get("body") or "").strip()
    if not 1 <= len(text) <= LIMIT:
        raise Problem(422, "invalid", f"Écrivez un message de {LIMIT} caractères au plus.")
    return text


def post(request, c: Conversation, text: str) -> ConversationMessage:
    now = timezone.now()
    m = ConversationMessage.objects.create(conversation=c, sender_user_id=request.user.id, body=text, sent_at=now)
    Conversation.objects.filter(pk=c.id).update(last_message_at=now, updated_at=now)
    ConversationMember.objects.filter(conversation_id=c.id, user_id=request.user.id).update(last_read_at=now)
    others = set(ConversationMember.objects.filter(conversation_id=c.id).exclude(user_id=request.user.id).values_list("user_id", flat=True))
    if PushDevice.objects.filter(user_id__in=others).exists():
        writers = people()  # qui a perdu la messagerie n'est plus prévenu
        me = writers.get(request.user.id, {}).get("name", "")
        # un seul avis par conversation : le suivant remplace le précédent
        alert(others & set(writers), f"Message de {me}" if c.kind == "direct" else c.subject, "Ouvrez EduPlan pour le lire." if c.kind == "direct" else f"Nouveau message de {me}", tag=str(c.id), screen="messages", conversation=c.id)
    return m


def summaries(user, only=None) -> list[dict]:
    found = rows("""SELECT c.id, c.kind, c.subject, c.last_message_at, m.body, m.sender_user_id AS sender,
          (SELECT array_agg(k.user_id) FROM conversation_members k WHERE k.conversation_id = c.id) AS members,
          (SELECT max(k.last_read_at) FROM conversation_members k WHERE k.conversation_id = c.id AND k.user_id <> %(u)s) AS seen_at,
          (SELECT count(*) FROM conversation_messages n WHERE n.conversation_id = c.id AND n.sender_user_id <> %(u)s AND n.sent_at > coalesce(me.last_read_at, '-infinity')) AS unread
        FROM conversations c JOIN conversation_members me ON me.conversation_id = c.id AND me.user_id = %(u)s
        CROSS JOIN LATERAL (SELECT body, sender_user_id FROM conversation_messages WHERE conversation_id = c.id ORDER BY sent_at DESC, id LIMIT 1) m
        WHERE %(c)s::uuid IS NULL OR c.id = %(c)s::uuid ORDER BY c.last_message_at DESC LIMIT 200""", {"u": user, "c": only})
    who = people({u for r in found for u in r["members"]})
    out = []
    for r in found:
        others = [who[u] for u in r["members"] if u != user]
        direct = r["kind"] == "direct"
        out.append({"id": r["id"], "kind": r["kind"], "title": others[0]["name"] if direct and others else r["subject"], "role": others[0]["role"] if direct and others else f"{len(r['members'])} participants",
                    "members": sorted(others, key=lambda p: p["name"].casefold()), "at": r["last_message_at"], "last": r["body"][:160], "last_mine": r["sender"] == user, "last_by": who[r["sender"]]["name"] if r["sender"] in who else "Ancien membre",
                    "unread": r["unread"], "seen_at": r["seen_at"] if direct else None})
    return out


class Conversations(Messaging):
    def get(self, request):
        return Response(summaries(request.user.id))

    def post(self, request):
        """{members: […], body, subject?} : à une personne sans objet, l'échange existant reprend ; sinon un groupe."""
        d, me = request.data if isinstance(request.data, dict) else {}, request.user.id
        given = d.get("members")
        if not isinstance(given, list) or not given:
            raise Problem(422, "invalid", "Choisissez au moins un destinataire.")
        to, text, subject = {uuid_of(x) for x in given} - {me}, body_of(d), str(d.get("subject") or "").strip()
        if not to or len(to) > MEMBERS:
            raise Problem(422, "invalid", f"Choisissez de 1 à {MEMBERS} destinataires.")
        if to - set(people()):
            raise Problem(422, "invalid", "Un destinataire n'utilise pas la messagerie.")
        now = timezone.now()
        if len(to) == 1 and not subject:
            c, new = Conversation.objects.get_or_create(direct_key=":".join(sorted(map(str, (me, *to)))), defaults={"kind": "direct", "created_by": me, "last_message_at": now})
        else:
            self.access.require_any("messages.broadcast")
            if not subject:
                raise Problem(422, "subject", "Indiquez l'objet du groupe.")
            c, new = Conversation.objects.create(kind="group", subject=subject[:160], created_by=me, last_message_at=now), True
            audit(request, "create", "conversations", c.id, members=len(to) + 1)
        if new:
            ConversationMember.objects.bulk_create([ConversationMember(conversation_id=c.id, user_id=u) for u in (me, *to)])
        post(request, c, text)
        return Response(summaries(me, c.id)[0], status=201)


class Thread(Messaging):
    """Un fil : les derniers messages, ceux d'avant (?before=id) ou les nouveaux (?after=id)."""

    def get(self, request, pk):
        c, q = self.mine(request, pk), request.query_params
        found = ConversationMessage.objects.filter(conversation_id=c.id)
        if q.get("after") or q.get("before"):
            ref = found.filter(pk=uuid_of(q.get("after") or q.get("before"))).first()
            if ref is None:
                raise Problem(404, "not_found", "Message inconnu.")
            # recouvrement : un message validé un peu après un plus récent n'est jamais manqué ; l'application écarte les doublons
            found = found.filter(sent_at__gte=ref.sent_at - timedelta(seconds=15)) if q.get("after") else found.filter(sent_at__lt=ref.sent_at)
        got = list(found.order_by("-sent_at", "id")[:PAGE + 1])
        head = summaries(request.user.id, c.id)[0]
        names = {p["id"]: p["name"] for p in head["members"]}
        return Response({**head, "more": len(got) > PAGE, "messages": [message(m, request.user.id, names) for m in reversed(got[:PAGE])]})

    def post(self, request, pk):
        c = self.mine(request, pk)
        m = post(request, c, body_of(request.data if isinstance(request.data, dict) else {}))
        return Response(message(m, request.user.id, {}), status=201)


def message(m: ConversationMessage, me, names: dict) -> dict:
    return {"id": m.id, "mine": m.sender_user_id == me, "by": names.get(m.sender_user_id, ""), "body": m.body, "at": m.sent_at}


class Read(Messaging):
    """Lu jusqu'au message indiqué : un message arrivé entre-temps reste non lu."""

    def post(self, request, pk):
        c = self.mine(request, pk)
        m = ConversationMessage.objects.filter(conversation_id=c.id, pk=uuid_of(request.data.get("message") if isinstance(request.data, dict) else None)).first()
        if m is None:
            raise Problem(404, "not_found", "Message inconnu.")
        me = ConversationMember.objects.filter(conversation_id=c.id, user_id=request.user.id)
        me.filter(last_read_at=None).update(last_read_at=m.sent_at)
        me.filter(last_read_at__lt=m.sent_at).update(last_read_at=m.sent_at)
        return Response(status=204)
