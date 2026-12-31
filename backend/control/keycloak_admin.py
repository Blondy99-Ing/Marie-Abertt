"""Administration Keycloak depuis EduPlan : organisation par établissement, adresses autorisées, comptes invités.

Compte de service `eduplan-control` (client confidentiel, identifiants client). Sans secret configuré ou en
mode `local`, rien n'est fait : EduPlan reste utilisable avec ses mots de passe.
"""
import json
import logging
import time
import urllib.error
import urllib.parse
import urllib.request

from django.conf import settings

log = logging.getLogger(__name__)
_token: tuple[str, float] | None = None


class KeycloakError(Exception):
    pass


class KeycloakCredentialsError(KeycloakError):
    """Identifiants ou jeton de rafraîchissement refusés, sans divulguer le motif Keycloak."""


def password_tokens(email: str, password: str, organization: str | None = None) -> dict:
    """Échange direct des identifiants contre des jetons Keycloak.

    Le mot de passe traverse uniquement l'API EduPlan et n'est jamais conservé. Le client web
    reste public : aucun secret d'application n'est envoyé au navigateur ou à Postman.
    """
    scope = "openid profile email"
    if organization:
        # Keycloak Organizations sélectionne une organisation précise via ce scope dynamique.
        scope += f" organization:{organization}"
    form = {
        "grant_type": "password",
        "client_id": settings.KEYCLOAK_WEB_CLIENT_ID,
        "username": email,
        "password": password,
        "scope": scope,
    }
    if organization:
        form["organization"] = organization
    return _user_tokens(form)


def refresh_tokens(refresh_token: str) -> dict:
    return _user_tokens({
        "grant_type": "refresh_token",
        "client_id": settings.KEYCLOAK_WEB_CLIENT_ID,
        "refresh_token": refresh_token,
    })


def _user_tokens(form: dict) -> dict:
    public_host = urllib.parse.urlparse(settings.KEYCLOAK_PUBLIC_ISSUER).netloc
    status, body, _ = _http(
        "POST",
        f"{settings.KEYCLOAK_ISSUER}/protocol/openid-connect/token",
        form,
        {"Host": public_host} if public_host else None,
        form=True,
    )
    if status in (400, 401):
        raise KeycloakCredentialsError("Identifiants incorrects.")
    if status != 200 or not body:
        raise KeycloakError(f"échange de jeton refusé ({status})")
    # Alias courts conservés pour le frontend ; noms OAuth standards pratiques dans Postman.
    return {
        "access": body["access_token"],
        "refresh": body.get("refresh_token", ""),
        "access_token": body["access_token"],
        "refresh_token": body.get("refresh_token", ""),
        "token_type": body.get("token_type", "Bearer"),
        "expires_in": body.get("expires_in", 0),
        "refresh_expires_in": body.get("refresh_expires_in", 0),
        "scope": body.get("scope", ""),
    }


def enabled() -> bool:
    return settings.AUTH_MODE != "local" and bool(settings.KEYCLOAK_CONTROL_CLIENT_SECRET)


def _base() -> tuple[str, str]:
    """http://keycloak:8080/realms/eduplan -> (http://keycloak:8080, eduplan)"""
    root, realm = settings.KEYCLOAK_ISSUER.rsplit("/realms/", 1)
    return root, realm


def _http(method: str, url: str, body=None, headers=None, form: bool = False):
    data = None
    h = dict(headers or {})
    if body is not None:
        data = urllib.parse.urlencode(body).encode() if form else json.dumps(body).encode()
        h["Content-Type"] = "application/x-www-form-urlencoded" if form else "application/json"
    req = urllib.request.Request(url, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if raw and r.headers.get_content_type() == "application/json" else None), r.headers
    except urllib.error.HTTPError as e:
        return e.code, None, e.headers
    except (urllib.error.URLError, TimeoutError) as e:
        raise KeycloakError(f"Keycloak injoignable : {e}") from e


def _access() -> str:
    global _token
    if _token and _token[1] > time.time() + 30:
        return _token[0]
    root, realm = _base()
    status, body, _ = _http("POST", f"{root}/realms/{realm}/protocol/openid-connect/token",
                            {"grant_type": "client_credentials", "client_id": settings.KEYCLOAK_CONTROL_CLIENT_ID, "client_secret": settings.KEYCLOAK_CONTROL_CLIENT_SECRET}, form=True)
    if status != 200 or not body:
        raise KeycloakError(f"jeton du compte de service refusé ({status})")
    _token = (body["access_token"], time.time() + int(body.get("expires_in", 60)))
    return _token[0]


def _call(method: str, path: str, body=None, ok=(200, 201, 204)):
    root, realm = _base()
    status, data, headers = _http(method, f"{root}/admin/realms/{realm}/{path}", body, {"Authorization": f"Bearer {_access()}"})
    if status not in ok:
        raise KeycloakError(f"{method} {path.split('?')[0]} : {status}")
    return status, data, headers


def _organization(slug: str) -> dict | None:
    """La recherche de Keycloak porte sur le nom et le domaine, pas sur l'alias : on parcourt la liste."""
    first = 0
    while True:
        _, page, _ = _call("GET", f"organizations?{urllib.parse.urlencode({'first': first, 'max': 200, 'briefRepresentation': 'false'})}")
        found = next((o for o in page or [] if o.get("alias") == slug), None)
        if found or not page or len(page) < 200:
            return found
        first += 200


def ensure_organization(slug: str, name: str) -> str:
    """Crée l'organisation de l'établissement si besoin ; rend son identifiant. Rejouable."""
    org = _organization(slug)
    if org is None:
        _call("POST", "organizations", {"name": name, "alias": slug, "enabled": True})
        org = _organization(slug)
        if org is None:
            raise KeycloakError(f"organisation {slug} introuvable après création")
    return org["id"]


def set_organization_enabled(slug: str, enabled_: bool) -> None:
    org = _organization(slug)
    if org is None:
        return
    if org.get("enabled") != enabled_:
        _call("PUT", f"organizations/{org['id']}", {**org, "enabled": enabled_})


def web_url(host: str) -> str:
    return settings.KEYCLOAK_WEB_URL_TEMPLATE.format(host=host).rstrip("/")


def ensure_redirect(host: str) -> None:
    """Autorise le retour de connexion vers l'adresse de l'établissement."""
    _, clients, _ = _call("GET", f"clients?{urllib.parse.urlencode({'clientId': settings.KEYCLOAK_WEB_CLIENT_ID})}")
    if not clients:
        raise KeycloakError(f"client {settings.KEYCLOAK_WEB_CLIENT_ID} introuvable")
    c = clients[0]
    want = f"{web_url(host)}/*"
    if want not in (c.get("redirectUris") or []):
        c["redirectUris"] = [*(c.get("redirectUris") or []), want]
        _call("PUT", f"clients/{c['id']}", c)


def ensure_member(slug: str, email: str, password: str | None) -> None:
    """Compte Keycloak de la personne invitée, avec le mot de passe qu'elle vient de choisir, et rattachement à l'organisation.

    Un compte déjà présent garde son mot de passe : une invitation ne sert pas à le changer.
    """
    org_id = ensure_organization(slug, slug)
    q = urllib.parse.urlencode({"email": email, "exact": "true"})
    _, users, _ = _call("GET", f"users?{q}")
    if users:
        uid = users[0]["id"]
    else:
        # l'adresse est prouvée par le jeton d'invitation reçu
        body = {"username": email, "email": email, "emailVerified": True, "enabled": True, "firstName": email.split("@")[0], "lastName": "-",
                "credentials": [{"type": "password", "value": password, "temporary": False}] if password else []}
        _, _, headers = _call("POST", "users", body)
        uid = headers["Location"].rsplit("/", 1)[-1]
    _call("POST", f"organizations/{org_id}/members", uid, ok=(201, 204, 409))


def sync_tenant(slug: str, name: str, hosts: list[str]) -> None:
    ensure_organization(slug, name)
    for h in hosts:
        ensure_redirect(h)


def safely(what: str, fn, *args) -> bool:
    """Pour les actions où EduPlan reste juge (suspension…) : l'échec Keycloak est signalé, pas bloquant."""
    if not enabled():
        return True
    try:
        fn(*args)
        return True
    except KeycloakError:
        log.exception("Keycloak : %s", what)
        return False
