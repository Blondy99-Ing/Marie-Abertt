#!/usr/bin/env bash
# Développement seulement : crée les comptes de démonstration d'EduPlan dans Keycloak
# (mêmes adresses que backend/tools/demo.py) et les rattache aux organisations données.
#   docker compose run --rm --entrypoint bash -e EDUPLAN_DEMO_PASSWORD=... keycloak-bootstrap /config/demo-users.sh marie-albert atelier
set -euo pipefail
: "${EDUPLAN_DEMO_PASSWORD:?mot de passe de démonstration requis}"
KCADM=/opt/keycloak/bin/kcadm.sh
R="$KEYCLOAK_REALM"
"$KCADM" config credentials --server "$KEYCLOAK_URL" --realm master --user "$KEYCLOAK_ADMIN" --password "$KEYCLOAK_ADMIN_PASSWORD" >/dev/null

# Super Admin de la plateforme (console) : rôle platform_admin, sans organisation
email="super@eduplan.local"
uid=$("$KCADM" get users -r "$R" -q "email=$email" -q exact=true --fields id --format csv --noquotes | head -1)
if [ -z "$uid" ]; then
  "$KCADM" create users -r "$R" -s "username=$email" -s "email=$email" -s emailVerified=true -s enabled=true -s firstName=Super -s "lastName=Admin" >/dev/null
  uid=$("$KCADM" get users -r "$R" -q "email=$email" -q exact=true --fields id --format csv --noquotes | head -1)
fi
"$KCADM" set-password -r "$R" --userid "$uid" --new-password "$EDUPLAN_DEMO_PASSWORD"
"$KCADM" add-roles -r "$R" --uusername "$email" --rolename platform_admin
echo "$email : prêt (console)"

for role in admin planificateur responsable direction; do
  email="$role@eduplan.local"
  uid=$("$KCADM" get users -r "$R" -q "email=$email" -q exact=true --fields id --format csv --noquotes | head -1)
  if [ -z "$uid" ]; then
    "$KCADM" create users -r "$R" -s "username=$email" -s "email=$email" -s emailVerified=true -s enabled=true -s "firstName=${role^}" -s "lastName=Démo" >/dev/null
    uid=$("$KCADM" get users -r "$R" -q "email=$email" -q exact=true --fields id --format csv --noquotes | head -1)
  fi
  "$KCADM" set-password -r "$R" --userid "$uid" --new-password "$EDUPLAN_DEMO_PASSWORD"
  for alias in "$@"; do
    oid=""
    while IFS=, read -r i a; do [ "$a" = "$alias" ] && oid="$i"; done <<<"$("$KCADM" get organizations -r "$R" -q "search=$alias" --fields id,alias --format csv --noquotes)"
    [ -n "$oid" ] || { echo "organisation inconnue : $alias" >&2; exit 1; }
    "$KCADM" create "organizations/$oid/members" -r "$R" -b "\"$uid\"" >/dev/null 2>&1 || true
  done
  echo "$email : prêt (${*:-aucune organisation})"
done
