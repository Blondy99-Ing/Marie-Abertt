from django.urls import path
from drf_spectacular.views import SpectacularAPIView

from control import views

from .urls_public import urlpatterns as public

urlpatterns = [
    *public,
    path("control/v1/auth/login", views.Login.as_view()),
    path("control/v1/auth/refresh", views.Refresh.as_view()),
    path("control/v1/auth/config", views.AuthConfig.as_view()),
    path("control/v1/me", views.ControlMe.as_view()),
    path("control/v1/tenants", views.Tenants.as_view()),
    path("control/v1/tenants/<uuid:pk>", views.TenantDetail.as_view()),
    path("control/v1/tenants/<uuid:pk>/retry", views.TenantRetry.as_view()),
    path("control/v1/tenants/<uuid:pk>/<str:action>", views.TenantAction.as_view()),
    path("control/v1/schema", SpectacularAPIView.as_view(urlconf="eduplan_api.urls_control")),
]
