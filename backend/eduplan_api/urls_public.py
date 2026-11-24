from django.http import JsonResponse
from django.urls import path

urlpatterns = [path("healthz", lambda r: JsonResponse({"status": "ok"}))]
