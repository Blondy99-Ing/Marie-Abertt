"""Invitations, adhésions, droits. Personne n'accorde plus que ce qu'il détient."""
import hashlib

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from django.utils import timezone
from rest_framework import permissions, serializers
from rest_framework.response import Response

from control import auth, keycloak_admin, provisioning
from control.errors import Problem
from control.models import Tenant, TenantInvitation, TenantMembership, User
from control.tenancy import current
from control.views import LoginThrottle

from .base import TenantView, audit, get
from .models import OrganizationNode, TenantSettings, Role, RolePermission, Teacher, UserRoleAssignment
from .perms import rows


def check_grant(access, role: Role, node) -> None:
    access.require("users.manage", node)
    for p in RolePermission.objects.filter(role=role).values_list("permission_id", flat=True):
        if not access.has(p, node):
            raise Problem(403, "escalation", "Vous ne pouvez pas accorder un droit que vous n'avez pas sur ce périmètre.")


def role_and_node(data) -> tuple[Role, OrganizationNode]:
    role = Role.objects.filter(code=data.get("role")).first()
    if role is None:
        raise Problem(422, "invalid", "Rôle inconnu.")
    node = get(OrganizationNode, data["node"], "Nœud") if data.get("node") else OrganizationNode.objects.get(is_root=True)
    return role, node


class Me(TenantView):
    def get(self, request):
        t = Teacher.objects.filter(global_user_id=request.user.id).first()
        perms: dict = {}
        for r in self.access.permissions():
            perms.setdefault(r["permission_code"], []).append(r["scope_node_id"])
        return Response({"id": request.user.id, "email": request.user.email, "tenant": current().slug, "tenant_name": current().name, "timezone": current().timezone, "teacher": t and t.id, "permissions": perms})


class SettingsIn(serializers.Serializer):
    name = serializers.CharField(max_length=200, required=False)
    logo = serializers.CharField(max_length=512, required=False, allow_null=True, allow_blank=True)
    login_background = serializers.CharField(max_length=512, required=False, allow_null=True, allow_blank=True)
    primary_color = serializers.RegexField(r"^#[0-9A-Fa-f]{6}$", required=False, allow_null=True)
    accent_color = serializers.RegexField(r"^#[0-9A-Fa-f]{6}$", required=False, allow_null=True)


class Settings(TenantView):
    """Identité de l'établissement : nom affiché et couleurs ; fuseau et langue en lecture."""

    def out(self):
        from control.models import TenantBranding
        t, b = current(), TenantBranding.objects.filter(tenant_id=current().id).first()
        s = TenantSettings.objects.first()
        return {"slug": t.slug, "name": b.display_name if b else t.name, "logo": b and b.logo_asset_key,
                "login_background": b and b.login_background_asset_key,
                "primary_color": b and b.primary_color, "accent_color": b and b.accent_color,
                "timezone": s.timezone if s else t.timezone, "locale": s.locale if s else "fr"}

    def get(self, request):
        self.access.require_any("organization.read")
        return Response(self.out())

    def patch(self, request):
        from control.models import Tenant, TenantBranding
        self.access.require("organization.manage")
        s = SettingsIn(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        b, _ = TenantBranding.objects.get_or_create(tenant_id=current().id, defaults={"display_name": current().name})
        for k in ("primary_color", "accent_color"):
            if k in d:
                setattr(b, k, d[k].lower() if d[k] else None)
        if "logo" in d:
            b.logo_asset_key = d["logo"].strip() or None
        if "login_background" in d:
            b.login_background_asset_key = d["login_background"].strip() or None
        if d.get("name", "").strip():
            b.display_name = d["name"].strip()
            # même nom dans la console de la plateforme
            Tenant.objects.filter(id=current().id).update(name=b.display_name)
        b.theme_version += 1
        b.save()
        audit(request, "update", "settings", None, fields=sorted(d))
        return Response(self.out())


class Defaults(TenantView):
    """Règles par défaut classiques : n'ajoute que ce qui manque, rien n'est écrasé."""

    def post(self, request):
        from zoneinfo import ZoneInfo
        from django.utils import timezone as dj_tz
        from .templates import apply_classic
        self.access.require("organization.manage")
        made = apply_classic(dj_tz.now().astimezone(ZoneInfo(current().timezone)).date())
        audit(request, "defaults", "settings", None, created=made)
        return Response({"created": made})


class Invitations(TenantView):
    def get(self, request):
        self.access.require_any("users.manage")
        return Response([{"id": i.id, "email": i.email_normalized, "role": i.role_code, "node": i.scope_node_id, "expires_at": i.expires_at, "accepted_at": i.accepted_at} for i in TenantInvitation.objects.filter(tenant_id=current().id).order_by("-created_at")[:200]])

    def post(self, request):
        email = serializers.EmailField().run_validation(request.data.get("email"))
        role, node = role_and_node(request.data)
        check_grant(self.access, role, node.id)
        # l'envoi du courriel n'est pas branché : le jeton est rendu une seule fois à l'auteur
        token = provisioning.invite(Tenant.objects.get(id=current().id), email, role.code, None if node.is_root else node.id, request.user.id)
        audit(request, "invite", "users", None, role=role.code)
        return Response({"token": token, "expires_in_days": 7}, status=201)


class AcceptInvitation(TenantView):
    authentication_classes, permission_classes, throttle_classes = [], [permissions.AllowAny], [LoginThrottle]

    def post(self, request):
        h = hashlib.sha256(str(request.data.get("token", "")).encode()).hexdigest()
        password = str(request.data.get("password", ""))
        with transaction.atomic():
            inv = TenantInvitation.objects.select_for_update().filter(token_hash=h, tenant_id=current().id, accepted_at=None, expires_at__gt=timezone.now()).first()
            if inv is None:
                raise Problem(422, "invitation", "Invitation inconnue, expirée ou déjà utilisée.")
            user = User.objects.filter(email_normalized=inv.email_normalized).first()
            if user and user.password_hash:
                # compte existant : l'invitation ne permet pas d'en changer le mot de passe
                if not user.is_active or not check_password(password, user.password_hash):
                    raise Problem(403, "password", "Ce courriel a déjà un compte : saisissez son mot de passe.")
            else:
                validate_password(password)
                user = user or User(email_normalized=inv.email_normalized)
                user.password_hash = make_password(password)
                user.save()
            TenantMembership.objects.update_or_create(tenant_id=current().id, user=user, defaults={"status": "active", "joined_at": timezone.now()})
            role = Role.objects.get(code=inv.role_code)
            node = OrganizationNode.objects.get(id=inv.scope_node_id) if inv.scope_node_id else OrganizationNode.objects.get(is_root=True)
            if not UserRoleAssignment.objects.filter(global_user_id=user.id, role=role, scope_node=node, valid_until=None).exists():
                UserRoleAssignment.objects.create(global_user_id=user.id, role=role, scope_node=node, granted_by=inv.invited_by_id or user.id)
            inv.accepted_at = timezone.now()
            inv.save()
        # même identité côté Keycloak : la personne se connecte ensuite par l'un ou l'autre selon le mode
        identity = keycloak_admin.safely("invitation", keycloak_admin.ensure_member, current().slug, user.email_normalized, password)
        aud = auth.audience(request)
        if settings.AUTH_MODE == "keycloak":
            if not identity:
                raise Problem(503, "identity_unavailable", "Le compte est créé, mais le service d'identité n'a pas terminé sa synchronisation.")
            try:
                return Response({**keycloak_admin.password_tokens(user.email_normalized, password, current().slug),
                                 "identity_synced": True, "auth_mode": settings.AUTH_MODE}, status=201)
            except keycloak_admin.KeycloakError as e:
                raise Problem(503, "identity_unavailable", "Le compte est créé, mais la connexion n'est pas encore disponible.") from e
        return Response({**auth.tokens(user, aud), "identity_synced": identity, "auth_mode": settings.AUTH_MODE}, status=201)


class Members(TenantView):
    def get(self, request):
        self.access.require("users.manage")
        roles: dict = {}
        for r in rows("SELECT a.id, a.global_user_id u, r.code, a.scope_node_id n FROM user_role_assignments a JOIN roles r ON r.id = a.role_id WHERE a.valid_until IS NULL OR a.valid_until > now()"):
            roles.setdefault(r["u"], []).append({"id": r["id"], "role": r["code"], "node": r["n"]})
        return Response([{"user": m.user_id, "email": m.user.email_normalized, "status": m.status, "roles": roles.get(m.user_id, [])} for m in TenantMembership.objects.select_related("user").filter(tenant_id=current().id).order_by("user__email_normalized")])


class Revoke(TenantView):
    """Retire l'adhésion : les jetons déjà émis cessent aussitôt de fonctionner."""

    def post(self, request, user):
        self.access.require("users.manage")
        if user == request.user.id:
            raise Problem(422, "self", "Vous ne pouvez pas vous retirer vous-même.")
        if not TenantMembership.objects.filter(tenant_id=current().id, user_id=user, status="active").update(status="revoked"):
            raise Problem(404, "not_found", "Membre inconnu.")
        UserRoleAssignment.objects.filter(global_user_id=user, valid_until=None).update(valid_until=timezone.now())
        audit(request, "revoke", "users", user)
        return Response(status=204)


class RoleAssignments(TenantView):
    def post(self, request):
        role, node = role_and_node(request.data)
        check_grant(self.access, role, node.id)
        try:
            ok = TenantMembership.objects.filter(tenant_id=current().id, user_id=request.data.get("user"), status="active").exists()
        except (ValueError, Exception) as exc:  # noqa: B014 : identifiant mal formé
            if exc.__class__.__name__ not in ("ValidationError", "ValueError"):
                raise
            ok = False
        if not ok:
            raise Problem(422, "invalid", "Cet utilisateur n'est pas membre.")
        a = UserRoleAssignment.objects.create(global_user_id=request.data["user"], role=role, scope_node=node, granted_by=request.user.id)
        audit(request, "grant", "role-assignments", a.id, role=role.code)
        return Response({"id": a.id}, status=201)


class RoleAssignmentDetail(TenantView):
    def delete(self, request, pk):
        a = get(UserRoleAssignment, pk, "Attribution")
        check_grant(self.access, a.role, a.scope_node_id)
        a.valid_until = timezone.now()
        a.save()
        audit(request, "ungrant", "role-assignments", a.id)
        return Response(status=204)
