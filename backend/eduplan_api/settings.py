import os
from datetime import timedelta

from django.core.exceptions import ImproperlyConfigured

DEBUG = os.environ.get("EDUPLAN_DEBUG") == "1"
SECRET_KEY = os.environ.get("EDUPLAN_SECRET_KEY", "")
if len(SECRET_KEY) < 32:
    raise ImproperlyConfigured("EDUPLAN_SECRET_KEY doit contenir au moins 32 caractères")

# Tout hôte est accepté ici, puis confronté à tenant_domains par TenantMiddleware.
ALLOWED_HOSTS = ["*"]
USE_X_FORWARDED_HOST = False
CONTROL_HOSTS = os.environ.get("EDUPLAN_CONTROL_HOSTS", "control.localhost").lower().split(",")
BASE_DOMAIN = os.environ.get("EDUPLAN_BASE_DOMAIN", "localhost")

INSTALLED_APPS = ["django.contrib.postgres", "rest_framework", "drf_spectacular", "control", "tenant"]
MIDDLEWARE = ["django.middleware.security.SecurityMiddleware", "control.middleware.CorsMiddleware", "control.middleware.TenantMiddleware", "django.middleware.common.CommonMiddleware"]
ROOT_URLCONF = "eduplan_api.urls_public"
WSGI_APPLICATION = "eduplan_api.wsgi.application"
CORS_ORIGINS = [x for x in os.environ.get("EDUPLAN_CORS_ORIGINS", "").split(",") if x]

AUTH_MODE = os.environ.get("EDUPLAN_AUTH_MODE", "local").lower()
if AUTH_MODE not in {"local", "hybrid", "keycloak"}:
    raise ImproperlyConfigured("EDUPLAN_AUTH_MODE doit être local, hybrid ou keycloak")
KEYCLOAK_ISSUER = os.environ.get("EDUPLAN_KEYCLOAK_ISSUER", "http://keycloak:8080/realms/eduplan").rstrip("/")
# L'issuer contenu dans un jeton émis au navigateur peut différer de l'URL réseau Docker utilisée pour lire les clés.
KEYCLOAK_PUBLIC_ISSUER = os.environ.get("EDUPLAN_KEYCLOAK_PUBLIC_ISSUER", KEYCLOAK_ISSUER).rstrip("/")
KEYCLOAK_JWKS_URL = os.environ.get("EDUPLAN_KEYCLOAK_JWKS_URL", f"{KEYCLOAK_ISSUER}/protocol/openid-connect/certs")
KEYCLOAK_AUDIENCE = os.environ.get("EDUPLAN_KEYCLOAK_AUDIENCE", "eduplan-api")
KEYCLOAK_WEB_CLIENT_ID = os.environ.get("EDUPLAN_KEYCLOAK_WEB_CLIENT_ID", "eduplan-web")
KEYCLOAK_REQUIRE_ORGANIZATION = os.environ.get("EDUPLAN_KEYCLOAK_REQUIRE_ORGANIZATION", "1") == "1"
KEYCLOAK_REQUIRE_VERIFIED_EMAIL = os.environ.get("EDUPLAN_KEYCLOAK_REQUIRE_VERIFIED_EMAIL", "1") == "1"
# compte de service de la console : organisations, adresses et comptes invités
KEYCLOAK_CONTROL_CLIENT_ID = os.environ.get("EDUPLAN_KEYCLOAK_CONTROL_CLIENT_ID", "eduplan-control")
KEYCLOAK_CONTROL_CLIENT_SECRET = os.environ.get("EDUPLAN_KEYCLOAK_CONTROL_CLIENT_SECRET", "")
# adresse du front d'un établissement, pour les retours de connexion autorisés
KEYCLOAK_WEB_URL_TEMPLATE = os.environ.get("EDUPLAN_WEB_URL_TEMPLATE", "https://{host}")

# Compte propriétaire : crée les bases et applique les migrations. Jamais utilisé pour servir un client.
DB = {"ENGINE": "django.db.backends.postgresql", "HOST": os.environ.get("POSTGRES_HOST", "db"), "PORT": os.environ.get("POSTGRES_PORT", "5432"),
      "USER": os.environ.get("POSTGRES_USER", "eduplan"), "PASSWORD": os.environ.get("POSTGRES_PASSWORD", "")}
DATABASES = {"default": {**DB, "NAME": os.environ.get("POSTGRES_DB", "eduplan_control"), "CONN_MAX_AGE": 0}}
DATABASE_ROUTERS = ["control.tenancy.TenantRouter"]
TENANT_DB_PREFIX = os.environ.get("EDUPLAN_TENANT_DB_PREFIX", "eduplan_t_")
SECRETS_DIR = os.environ.get("EDUPLAN_SECRETS_DIR", "/secrets")
BRANDING_MEDIA_ROOT = os.environ.get("EDUPLAN_BRANDING_MEDIA_ROOT", "/media/branding")
SCHEMA_RELEASE = "4.2"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["control.auth.TokenAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["control.auth.IsAuthenticated"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser", "rest_framework.parsers.MultiPartParser"],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "EXCEPTION_HANDLER": "control.errors.handler",
    "UNAUTHENTICATED_USER": None,
    "DEFAULT_THROTTLE_RATES": {"login": os.environ.get("EDUPLAN_LOGIN_RATE", "10/min"), "login_ip": os.environ.get("EDUPLAN_LOGIN_IP_RATE", "60/min")},
    "NUM_PROXIES": int(os.environ.get("EDUPLAN_NUM_PROXIES", "0")),
}
SPECTACULAR_SETTINGS = {"TITLE": "EduPlan", "VERSION": "1", "SERVE_PERMISSIONS": ["rest_framework.permissions.AllowAny"], "SERVE_AUTHENTICATION": []}
ACCESS_TTL = timedelta(minutes=30)
REFRESH_TTL = timedelta(hours=12)
INVITATION_TTL = timedelta(days=7)

PASSWORD_HASHERS = ["django.contrib.auth.hashers.ScryptPasswordHasher"]
AUTH_PASSWORD_VALIDATORS = [{"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 10}},
                            {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"}, {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"}]
APPROVAL_ROLES = {"version": ["responsable", "direction"], "change": ["responsable"]}
RUN_MAX_SECONDS = 900

REDIS = os.environ.get("REDIS_URL", "redis://redis:6379/0")
CACHES = {"default": {"BACKEND": "django.core.cache.backends.redis.RedisCache", "LOCATION": REDIS, "KEY_PREFIX": "eduplan"}} if os.environ.get("EDUPLAN_TEST") != "1" else {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
CELERY_BROKER_URL = REDIS
CELERY_TASK_IGNORE_RESULT = True
CELERY_TASK_ACKS_LATE = True
CELERY_WORKER_PREFETCH_MULTIPLIER = 1
CELERY_TASK_TIME_LIMIT = RUN_MAX_SECONDS * 4
CELERY_TASK_ALWAYS_EAGER = os.environ.get("EDUPLAN_TEST") == "1"
CELERY_TASK_EAGER_PROPAGATES = False

LANGUAGE_CODE = "fr"
USE_TZ = True
TIME_ZONE = "UTC"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
DATA_UPLOAD_MAX_MEMORY_SIZE = 5 * 1024 * 1024
IMPORT_MAX_BYTES = 5 * 1024 * 1024
IMPORT_MAX_ROWS = 5000
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https") if os.environ.get("EDUPLAN_BEHIND_TLS") == "1" else None
LOGGING = {"version": 1, "disable_existing_loggers": False, "handlers": {"c": {"class": "logging.StreamHandler"}}, "root": {"handlers": ["c"], "level": "INFO"}}
