from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView

from control import views as control
from tenant import curriculum, imports, operations, planning, resources, timetable, users

from .urls_public import urlpatterns as public

api = [
    path("auth/config", control.AuthConfig.as_view()),
    path("auth/login", control.Login.as_view()),
    path("auth/refresh", control.Refresh.as_view()),
    path("auth/accept", users.AcceptInvitation.as_view()),
    path("me", users.Me.as_view()),
    path("settings", users.Settings.as_view()),
    path("settings/defaults", users.Defaults.as_view()),
    path("me/availability", operations.MyAvailability.as_view()),
    path("me/profile", operations.MyProfile.as_view()),
    path("branding", control.Branding.as_view()),
    path("branding/upload", users.BrandingUpload.as_view()),
    path("branding/assets/<str:kind>/<str:name>", users.BrandingAsset.as_view()),
    path("invitations", users.Invitations.as_view()),
    path("members", users.Members.as_view()),
    path("members/<uuid:user>/revoke", users.Revoke.as_view()),
    path("role-assignments", users.RoleAssignments.as_view()),
    path("role-assignments/<uuid:pk>", users.RoleAssignmentDetail.as_view()),
    path("nodes/<uuid:pk>/move", resources.NodeMove.as_view()),
    path("nodes/<uuid:pk>/archive", resources.NodeArchive.as_view()),
    path("program-versions/<uuid:pk>/publish", resources.ProgramPublish.as_view()),
    path("program-versions/<uuid:pk>/copy", curriculum.VersionCopy.as_view()),
    path("offerings/<uuid:pk>/demands", curriculum.OfferingDemands.as_view()),
    path("demands/<uuid:pk>/ready", resources.DemandReady.as_view()),
    path("campaigns/<uuid:pk>/freeze", planning.Freeze.as_view()),
    path("campaigns/<uuid:pk>/diagnostic", planning.DiagnosticView.as_view()),
    path("campaigns/<uuid:pk>/runs", planning.Runs.as_view()),
    path("runs/<uuid:pk>", planning.RunDetail.as_view()),
    path("versions/<uuid:pk>", planning.VersionDetail.as_view()),
    path("versions/<uuid:pk>/occurrences", planning.VersionOccurrences.as_view()),
    path("versions/<uuid:pk>/conflicts", planning.VersionConflicts.as_view()),
    path("versions/<uuid:pk>/<str:action>", planning.VersionAction.as_view()),
    path("occurrences/<uuid:pk>", planning.OccurrenceDetail.as_view()),
    path("conflicts/<uuid:pk>/waive", planning.ConflictWaive.as_view()),
    path("approval-steps", planning.ApprovalQueue.as_view()),
    path("approval-steps/<uuid:pk>/decide", planning.Decide.as_view()),
    path("resource-blocks", operations.Blocks.as_view()),
    path("resource-blocks/<uuid:pk>/<str:action>", operations.BlockAction.as_view()),
    path("change-requests", operations.Changes.as_view()),
    path("change-requests/<uuid:pk>/<str:action>", operations.ChangeAction.as_view()),
    path("sessions/<uuid:pk>/execution", operations.Execution.as_view()),
    path("occurrences/<uuid:pk>/attendance", operations.Attendance.as_view()),
    path("timetable", timetable.Timetable.as_view()),
    path("timetable.csv", timetable.TimetableCsv.as_view()),
    path("imports", imports.Imports.as_view()),
    path("imports/<uuid:pk>", imports.ImportDetail.as_view()),
    path("imports/<uuid:pk>/apply", imports.ImportApply.as_view()),
    path("schema", SpectacularAPIView.as_view(urlconf="eduplan_api.urls_tenant")),
    *resources.urlpatterns,
]
urlpatterns = [*public, path("api/v1/", include(api))]
