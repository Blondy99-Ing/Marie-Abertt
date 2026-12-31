"""Jetons signés, liés à un client. Un jeton du client A ne vaut rien sur l'hôte du client B."""
from __future__ import annotations

from dataclasses import dataclass
from uuid import UUID, uuid4

import jwt
from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.utils import timezone
from rest_framework import authentication, exceptions, permissions

from .models import TenantMembership, User

CONTROL = "control"
_DUMMY = None


@dataclass(frozen=True)
class Principal:
    id: UUID
    email: str
    is_platform_admin: bool
    is_authenticated: bool = True


def audience(request) -> str:
    return str(request.tenant.id) if request.tenant else CONTROL


def tokens(user: User, aud: str) -> dict:
    now = timezone.now()

    def make(kind, ttl):
        return jwt.encode({"sub": str(user.id), "aud": aud, "typ": kind, "iat": now, "exp": now + ttl, "jti": uuid4().hex}, settings.SECRET_KEY, algorithm="HS256")

    return {"access": make("access", settings.ACCESS_TTL), "refresh": make("refresh", settings.REFRESH_TTL), "expires_in": int(settings.ACCESS_TTL.total_seconds())}


def allowed(user: User, aud: str) -> bool:
    if not user.is_active:
        return False
    if aud == CONTROL:
        return user.is_platform_admin
    return TenantMembership.objects.filter(user=user, tenant_id=aud, status="active").exists()


def user_from(token: str, aud: str, kind: str) -> User:
    try:
        c = jwt.decode(token, settings.SECRET_KEY, algorithms=["HS256"], audience=aud, options={"require": ["exp", "sub", "aud", "typ"]})
    except jwt.PyJWTError:
        raise exceptions.AuthenticationFailed("Jeton invalide ou expiré.")
    user = User.objects.filter(id=c["sub"]).first() if c["typ"] == kind else None
    if user is None or not allowed(user, aud):
        raise exceptions.AuthenticationFailed("Jeton invalide ou expiré.")
    return user


def _organization_aliases(claim) -> set[str]:
    """Normalise les formes de claim Organization émises par les versions récentes de Keycloak."""
    if isinstance(claim, dict):
        return {str(k) for k in claim}
    if isinstance(claim, list):
        # forme par défaut de Keycloak 26 : ["alias"] ; forme détaillée : [{"alias": …}]
        return {str(x.get("alias") or x.get("name")) if isinstance(x, dict) else str(x) for x in claim}
    if isinstance(claim, str):
        return {claim}
    return set()


def keycloak_user(claims: dict, aud: str) -> User:
    email = str(claims.get("email", "")).strip().lower()
    if not email or (settings.KEYCLOAK_REQUIRE_VERIFIED_EMAIL and claims.get("email_verified") is not True):
        raise exceptions.AuthenticationFailed("Adresse email Keycloak absente ou non vérifiée.")
    if aud != CONTROL and settings.KEYCLOAK_REQUIRE_ORGANIZATION:
        aliases = _organization_aliases(claims.get("organization"))
        if request_slug := claims.get("eduplan_tenant"):
            aliases.add(str(request_slug))
        tenant_slug = TenantMembership.objects.filter(user__email_normalized=email, tenant_id=aud, status="active").values_list("tenant__slug", flat=True).first()
        if tenant_slug not in aliases:
            raise exceptions.AuthenticationFailed("Le jeton n'appartient pas à cette organisation.")
    user = User.objects.filter(email_normalized=email).first()
    if user is None or not allowed(user, aud):
        raise exceptions.AuthenticationFailed("Compte EduPlan non provisionné pour cet espace.")
    if aud == CONTROL:
        roles = set((claims.get("realm_access") or {}).get("roles") or [])
        if "platform_admin" not in roles:
            raise exceptions.AuthenticationFailed("Rôle plateforme requis.")
    User.objects.filter(id=user.id).update(last_login_at=timezone.now())
    return user


_JWKS: jwt.PyJWKClient | None = None


def jwks() -> jwt.PyJWKClient:
    """Un client par processus : les clés restent en cache 5 min, et une clé inconnue (rotation) déclenche une relecture."""
    global _JWKS
    if _JWKS is None or _JWKS.uri != settings.KEYCLOAK_JWKS_URL:
        _JWKS = jwt.PyJWKClient(settings.KEYCLOAK_JWKS_URL, cache_jwk_set=True, lifespan=300, timeout=5)
    return _JWKS


def user_from_keycloak(token: str, aud: str) -> User:
    try:
        key = jwks().get_signing_key_from_jwt(token).key
        claims = jwt.decode(
            token,
            key,
            algorithms=["RS256", "RS384", "RS512", "ES256", "ES384", "ES512"],
            audience=settings.KEYCLOAK_AUDIENCE,
            issuer=settings.KEYCLOAK_PUBLIC_ISSUER,
            options={"require": ["exp", "iat", "iss", "sub", "aud"]},
        )
    except (jwt.PyJWTError, jwt.exceptions.PyJWKClientError, ValueError):
        raise exceptions.AuthenticationFailed("Jeton Keycloak invalide ou expiré.")
    return keycloak_user(claims, aud)


def login(email: str, password: str, aud: str) -> User:
    global _DUMMY
    user = User.objects.filter(email_normalized=email.strip().lower()).first()
    if user is None or not user.password_hash:
        _DUMMY = _DUMMY or make_password("x")
        check_password(password, _DUMMY)  # durée comparable que le compte existe ou non
        raise exceptions.AuthenticationFailed("Identifiants incorrects.")
    if not check_password(password, user.password_hash) or not allowed(user, aud):
        raise exceptions.AuthenticationFailed("Identifiants incorrects.")
    User.objects.filter(id=user.id).update(last_login_at=timezone.now())
    return user


class TokenAuthentication(authentication.BaseAuthentication):
    def authenticate(self, request):
        h = request.headers.get("Authorization", "")
        if not h.startswith("Bearer "):
            return None
        token, aud = h[7:], audience(request)
        try:
            algorithm = jwt.get_unverified_header(token).get("alg")
        except jwt.PyJWTError:
            raise exceptions.AuthenticationFailed("Jeton invalide ou expiré.")
        if settings.AUTH_MODE == "local":
            u = user_from(token, aud, "access")
        elif settings.AUTH_MODE == "keycloak":
            u = user_from_keycloak(token, aud)
        elif algorithm == "HS256":
            u = user_from(token, aud, "access")
        else:
            u = user_from_keycloak(token, aud)
        return Principal(u.id, u.email_normalized, u.is_platform_admin), None

    def authenticate_header(self, request):
        return "Bearer"


class IsAuthenticated(permissions.BasePermission):
    def has_permission(self, request, view):
        return bool(request.user)


class IsPlatformAdmin(permissions.BasePermission):
    def has_permission(self, request, view):
        return bool(request.user and request.tenant is None and request.user.is_platform_admin)
