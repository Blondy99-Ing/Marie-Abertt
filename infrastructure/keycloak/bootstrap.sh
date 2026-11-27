#!/usr/bin/env bash
# Réglages rejoués à chaque démarrage : l'import du realm, lui, n'a lieu qu'une fois.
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

# Pages de connexion en français (aussi pour un realm importé avant ce réglage)
"$KCADM" update "realms/$KEYCLOAK_REALM" -s internationalizationEnabled=true -s 'supportedLocales=["fr","en"]' -s defaultLocale=fr

# Une organisation par établissement, alias = slug EduPlan. Liste « alias:Nom,alias:Nom ».
ORGS="${EDUPLAN_ORGANIZATIONS:-$EDUPLAN_ORGANIZATION_ALIAS:$EDUPLAN_ORGANIZATION_NAME}"
IFS=',' read -ra entries <<<"$ORGS"
for entry in "${entries[@]}"; do
  alias="${entry%%:*}"; name="${entry#*:}"
  found=$("$KCADM" get organizations -r "$KEYCLOAK_REALM" -q "search=$alias")
  if grep -q "\"alias\"[[:space:]]*:[[:space:]]*\"$alias\"" <<<"$found"; then
    echo "Organisation Keycloak déjà présente : $alias"
  else
    "$KCADM" create organizations -r "$KEYCLOAK_REALM" -s "name=$name" -s "alias=$alias" -s enabled=true >/dev/null
    echo "Organisation Keycloak créée : $alias"
  fi
done

# Adresses autorisées du client web : une par établissement (le navigateur revient sur l'adresse de son établissement).
if [ -n "${EDUPLAN_WEB_URLS:-}" ]; then
  id=$("$KCADM" get clients -r "$KEYCLOAK_REALM" -q clientId=eduplan-web --fields id --format csv --noquotes)
  uris=""
  IFS=',' read -ra urls <<<"$EDUPLAN_WEB_URLS"
  for u in "${urls[@]}"; do uris="$uris\"${u%/}/*\","; done
  "$KCADM" update "clients/$id" -r "$KEYCLOAK_REALM" -s "redirectUris=[${uris%,}]" -s 'webOrigins=["+"]' -s 'attributes."post.logout.redirect.uris"=+'
  echo "Adresses du client web : $EDUPLAN_WEB_URLS"
fi
