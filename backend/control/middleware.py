from django.conf import settings
from django.http import HttpResponse, JsonResponse

from . import tenancy


class CorsMiddleware:
    """Origines explicitement autorisées seulement ; jamais de cookie, l'API n'utilise que des jetons."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        origin = request.headers.get("Origin")
        ok = origin in settings.CORS_ORIGINS
        if ok and request.method == "OPTIONS":
            response = HttpResponse(status=204)
        else:
            response = self.get_response(request)
        if ok:
            response["Access-Control-Allow-Origin"] = origin
            response["Access-Control-Allow-Headers"] = "Authorization, Content-Type"
            response["Access-Control-Allow-Methods"] = "GET, POST, PATCH, PUT, DELETE"
            response["Vary"] = "Origin"
        return response


class TenantMiddleware:
    """L'hôte désigne un client candidat. L'autorisation vient ensuite du jeton, de l'adhésion et des droits locaux."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        request.tenant = None
        if request.path == "/healthz":
            return self.get_response(request)
        host = request.get_host().rsplit(":", 1)[0].lower().rstrip(".")
        if host in settings.CONTROL_HOSTS:
            request.urlconf = "eduplan_api.urls_control"
            return self.get_response(request)
        tenant = tenancy.resolve_host(host)
        if tenant is None or tenant.status in ("pending", "provisioning", "closed"):
            return JsonResponse({"code": "unknown_host", "message": "Espace inconnu."}, status=404)
        if tenant.status != "ready":
            return JsonResponse({"code": "suspended", "message": "Cet espace est suspendu."}, status=403)
        request.urlconf = "eduplan_api.urls_tenant"
        with tenancy.use(tenancy.context_for(tenant)) as ctx:
            request.tenant = ctx
            return self.get_response(request)
