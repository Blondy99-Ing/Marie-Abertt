#!/usr/bin/env bash
set -euo pipefail

KCADM=/opt/keycloak/bin/kcadm.sh
for attempt in $(seq 1 60); do
  if "$KCADM" config credentials --server "$KEYCLOAK_URL" --realm master --user "$KEYCLOAK_ADMIN" --password "$KEYCLOAK_ADMIN_PASSWORD" >/dev/null 2>&1; then
    break
  fi
  if [ "$attempt" = 60 ]; then
    echo "Keycloak n'est pas prêt après 120 secondes" >&2
    exit 1
  fi
  sleep 2
done

organizations=$("$KCADM" get organizations -r "$KEYCLOAK_REALM" -q "search=$EDUPLAN_ORGANIZATION_ALIAS")
if ! grep -q "\"alias\"[[:space:]]*:[[:space:]]*\"$EDUPLAN_ORGANIZATION_ALIAS\"" <<<"$organizations"; then
  "$KCADM" create organizations -r "$KEYCLOAK_REALM" \
    -s "name=$EDUPLAN_ORGANIZATION_NAME" \
    -s "alias=$EDUPLAN_ORGANIZATION_ALIAS" \
    -s enabled=true >/dev/null
  echo "Organisation Keycloak créée : $EDUPLAN_ORGANIZATION_ALIAS"
else
  echo "Organisation Keycloak déjà présente : $EDUPLAN_ORGANIZATION_ALIAS"
fi
