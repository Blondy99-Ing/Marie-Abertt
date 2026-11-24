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
        u = user_from(h[7:], audience(request), "access")
        return Principal(u.id, u.email_normalized, u.is_platform_admin), None

    def authenticate_header(self, request):
        return "Bearer"


class IsAuthenticated(permissions.BasePermission):
    def has_permission(self, request, view):
        return bool(request.user)


class IsPlatformAdmin(permissions.BasePermission):
    def has_permission(self, request, view):
        return bool(request.user and request.tenant is None and request.user.is_platform_admin)
