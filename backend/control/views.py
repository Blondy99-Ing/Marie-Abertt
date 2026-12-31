import re

from django.conf import settings
from django.db import transaction
from rest_framework import permissions, serializers
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from . import auth, keycloak_admin, provisioning, tenancy
from .errors import Problem
from .models import ControlAuditEvent, ProvisioningJob, Tenant, TenantBranding, TenantDomain, TenantInvitation, TenantMembership, User


class LoginThrottle(SimpleRateThrottle):
    """Par adresse et par courriel : ralentit l'essai de mots de passe sans bloquer tout un établissement."""
    scope = "login"

    def get_cache_key(self, request, view):
        return f"login:{self.get_ident(request)}:{str(request.data.get('email', '')).strip().lower()[:254]}"


class LoginIpThrottle(SimpleRateThrottle):
    """Freine l'essai d'un même mot de passe sur beaucoup de comptes."""
    scope = "login_ip"

    def get_cache_key(self, request, view):
        return f"login_ip:{self.get_ident(request)}"


def email_of(request, identifier: str) -> str:
    """« Email ou matricule » : dans un établissement, un matricule d'enseignant désigne le courriel de son compte.
    Un matricule inconnu ou ambigu est laissé tel quel : la connexion échoue comme pour un courriel inconnu."""
    if "@" in identifier or not request.tenant:
        return identifier
    from tenant.models import Teacher
    with tenancy.use(tenancy.context_for(Tenant.objects.get(id=request.tenant.id))):
        ids = list(Teacher.objects.filter(employee_code__iexact=identifier, global_user_id__isnull=False).values_list("global_user_id", flat=True)[:2])
    user = User.objects.filter(id=ids[0]).first() if len(ids) == 1 else None
    return user.email_normalized if user else identifier


class Credentials(serializers.Serializer):
    email = serializers.CharField(max_length=254)  # courriel, ou matricule dans un établissement
    password = serializers.CharField(max_length=200, trim_whitespace=False)


class Login(APIView):
    authentication_classes, permission_classes, throttle_classes = [], [permissions.AllowAny], [LoginThrottle, LoginIpThrottle]

    def post(self, request):
        s = Credentials(data=request.data)
        s.is_valid(raise_exception=True)
        email = email_of(request, s.validated_data["email"].strip())
        if settings.AUTH_MODE in {"hybrid", "keycloak"}:
            try:
                return Response(keycloak_admin.password_tokens(
                    email, s.validated_data["password"],
                    request.tenant.slug if request.tenant else None,
                ))
            except keycloak_admin.KeycloakCredentialsError:
                if settings.AUTH_MODE == "keycloak":
                    raise Problem(401, "authentication_failed", "Identifiants incorrects.")
                # Migration : les comptes encore locaux continuent de fonctionner en mode hybride.
            except keycloak_admin.KeycloakError as e:
                raise Problem(503, "identity_unavailable", "Le service d'identité est temporairement indisponible.") from e
        aud = auth.audience(request)
        return Response(auth.tokens(auth.login(email, s.validated_data["password"], aud), aud))


class Refresh(APIView):
    authentication_classes, permission_classes = [], [permissions.AllowAny]

    def post(self, request):
        refresh = str(request.data.get("refresh") or request.data.get("refresh_token") or "")
        if settings.AUTH_MODE in {"hybrid", "keycloak"}:
            try:
                return Response(keycloak_admin.refresh_tokens(refresh))
            except keycloak_admin.KeycloakCredentialsError:
                if settings.AUTH_MODE == "keycloak":
                    raise Problem(401, "authentication_failed", "Jeton invalide ou expiré.")
            except keycloak_admin.KeycloakError as e:
                raise Problem(503, "identity_unavailable", "Le service d'identité est temporairement indisponible.") from e
        aud = auth.audience(request)
        return Response(auth.tokens(auth.user_from(refresh, aud, "refresh"), aud))


class AuthConfig(APIView):
    authentication_classes, permission_classes = [], [permissions.AllowAny]

    def get(self, request):
        return Response({
            "mode": settings.AUTH_MODE,
            "issuer": settings.KEYCLOAK_PUBLIC_ISSUER if settings.AUTH_MODE in {"hybrid", "keycloak"} else None,
            "client_id": settings.KEYCLOAK_WEB_CLIENT_ID if settings.AUTH_MODE in {"hybrid", "keycloak"} else None,
            "organization": request.tenant.slug if request.tenant else None,
        })


class Branding(APIView):
    """Public et minimal : ce qu'il faut pour afficher la page de connexion."""
    authentication_classes, permission_classes = [], [permissions.AllowAny]

    def get(self, request):
        b = TenantBranding.objects.filter(tenant_id=request.tenant.id).first()
        return Response({"name": b.display_name if b else request.tenant.name, "primary_color": b and b.primary_color,
                         "accent_color": b and b.accent_color, "logo": b and b.logo_asset_key,
                         "login_background": b and b.login_background_asset_key, "version": b.theme_version if b else 0})


class NewTenant(serializers.Serializer):
    name = serializers.CharField(max_length=200)
    slug = serializers.CharField(max_length=63)
    timezone = serializers.CharField(max_length=64, default="Africa/Douala")
    admin_email = serializers.EmailField()
    idempotency_key = serializers.CharField(max_length=120)

    def validate_slug(self, v):
        if not re.fullmatch(r"[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?", v) or v in ("control", "www", "api", "admin"):
            raise serializers.ValidationError("Lettres minuscules, chiffres et tirets ; certains noms sont réservés.")
        return v

    def validate_timezone(self, v):
        from zoneinfo import available_timezones
        if v not in available_timezones():
            raise serializers.ValidationError("Fuseau inconnu.")
        return v


def view_of(t: Tenant) -> dict:
    j = ProvisioningJob.objects.filter(tenant=t).order_by("-created_at").first()
    return {"id": t.id, "name": t.name, "slug": t.slug, "status": t.status, "timezone": t.timezone, "created_at": t.created_at, "hosts": list(TenantDomain.objects.filter(tenant=t).values_list("hostname", flat=True)),
            "job": j and {"id": j.id, "state": j.state, "step": j.step, "attempts": j.attempts, "failure": j.failure_detail},
            "members": TenantMembership.objects.filter(tenant=t, status="active").count(),
            "invitations": [{"email": i.email_normalized, "role": i.role_code, "expires_at": i.expires_at, "accepted_at": i.accepted_at}
                            for i in TenantInvitation.objects.filter(tenant=t).order_by("-created_at")[:20]]}


def audit(request, action, tenant=None, **details):
    ControlAuditEvent.objects.create(tenant=tenant, actor_user_id=request.user.id, action=action, details=details)


class Tenants(APIView):
    permission_classes = [auth.IsPlatformAdmin]

    def get(self, request):
        return Response([view_of(t) for t in Tenant.objects.order_by("name")])

    def post(self, request):
        from .tasks import provision
        s = NewTenant(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        with transaction.atomic():
            t, job, created, token = provisioning.request_tenant(name=d["name"], slug=d["slug"], timezone_name=d["timezone"], admin_email=d["admin_email"], key=d["idempotency_key"])
            if created:
                audit(request, "tenant.create", t, slug=t.slug)
                transaction.on_commit(lambda: provision.delay(str(job.id)))
            elif t.slug != d["slug"]:
                raise Problem(409, "idempotency", "Cette clé a déjà servi pour un autre client.")
        t.refresh_from_db()
        out = view_of(t)
        if token:
            out["admin_invitation"] = {"email": d["admin_email"].strip().lower(), "token": token, "expires_in_days": settings.INVITATION_TTL.days}
        return Response(out, status=202 if created else 200)


class TenantDetail(APIView):
    permission_classes = [auth.IsPlatformAdmin]

    def get(self, request, pk):
        return Response(view_of(_get(pk)))


def _get(pk) -> Tenant:
    t = Tenant.objects.filter(id=pk).first()
    if t is None:
        raise Problem(404, "not_found", "Client inconnu.")
    return t


class TenantRetry(APIView):
    permission_classes = [auth.IsPlatformAdmin]

    def post(self, request, pk):
        from .tasks import provision
        t = _get(pk)
        job = ProvisioningJob.objects.filter(tenant=t, state__in=["retryable", "failed", "queued"]).first()
        if job is None:
            raise Problem(409, "nothing_to_retry", "Aucune opération à reprendre.")
        provision.delay(str(job.id))
        return Response(view_of(t), status=202)


class TenantAction(APIView):
    """suspend, resume, invite-admin, sync-identity, apply-defaults. La fermeture définitive n'est pas exposée : elle suit une procédure humaine."""
    permission_classes = [auth.IsPlatformAdmin]

    def post(self, request, pk, action):
        t = _get(pk)
        if action == "invite-admin":
            s = serializers.EmailField().run_validation(request.data.get("email"))
            token = provisioning.invite(t, s, "admin", None, request.user.id)
            audit(request, "tenant.invite_admin", t)
            return Response({"email": s.strip().lower(), "token": token, "expires_in_days": settings.INVITATION_TTL.days}, status=201)
        if action == "apply-defaults":
            from tenant.templates import apply_classic
            if t.status != "ready":
                raise Problem(409, "state", "L'établissement n'est pas prêt.")
            with tenancy.use(tenancy.context_for(t)) as ctx, transaction.atomic(using=ctx.alias):
                made = apply_classic()
            audit(request, "tenant.apply_defaults", t, created=made)
            return Response({**view_of(t), "created": made})
        if action == "sync-identity":
            # établissement créé avant Keycloak, ou réglage perdu : organisation et adresse recréées si besoin
            if not keycloak_admin.enabled():
                raise Problem(409, "identity_disabled", "Keycloak n'est pas configuré sur ce serveur.")
            try:
                keycloak_admin.sync_tenant(t.slug, t.name, list(TenantDomain.objects.filter(tenant=t).values_list("hostname", flat=True)))
                keycloak_admin.set_organization_enabled(t.slug, t.status == "ready")
            except keycloak_admin.KeycloakError as e:
                raise Problem(502, "identity", "Keycloak n'a pas accepté la synchronisation. Réessayez plus tard.") from e
            audit(request, "tenant.sync_identity", t)
            return Response({**view_of(t), "identity_synced": True})
        move = {"suspend": ("ready", "suspended"), "resume": ("suspended", "ready")}.get(action)
        if move is None:
            raise Problem(404, "not_found", "Action inconnue.")
        if not Tenant.objects.filter(id=pk, status=move[0]).update(status=move[1]):
            raise Problem(409, "state", "Action impossible dans cet état.")
        audit(request, f"tenant.{action}", t)
        # EduPlan refuse déjà l'espace suspendu ; Keycloak suit, sans bloquer s'il est indisponible
        synced = keycloak_admin.safely(action, keycloak_admin.set_organization_enabled, t.slug, action == "resume")
        return Response({**view_of(_get(pk)), "identity_synced": synced})


class ControlMe(APIView):
    permission_classes = [auth.IsPlatformAdmin]

    def get(self, request):
        return Response({"id": request.user.id, "email": request.user.email, "platform_admin": True})
