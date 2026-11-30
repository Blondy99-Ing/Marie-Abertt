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

# Compte de service de la console EduPlan : crée organisations, adresses et comptes invités
if [ -n "${EDUPLAN_KEYCLOAK_CONTROL_CLIENT_SECRET:-}" ]; then
  cid=$("$KCADM" get clients -r "$KEYCLOAK_REALM" -q clientId=eduplan-control --fields id --format csv --noquotes)
  if [ -z "$cid" ]; then
    "$KCADM" create clients -r "$KEYCLOAK_REALM" -s clientId=eduplan-control -s name="EduPlan console" -s enabled=true -s publicClient=false \
      -s serviceAccountsEnabled=true -s standardFlowEnabled=false -s directAccessGrantsEnabled=false -s "secret=$EDUPLAN_KEYCLOAK_CONTROL_CLIENT_SECRET" >/dev/null
    echo "Compte de service créé : eduplan-control"
    cid=$("$KCADM" get clients -r "$KEYCLOAK_REALM" -q clientId=eduplan-control --fields id --format csv --noquotes)
  else
    "$KCADM" update "clients/$cid" -r "$KEYCLOAK_REALM" -s "secret=$EDUPLAN_KEYCLOAK_CONTROL_CLIENT_SECRET"
  fi
  "$KCADM" add-roles -r "$KEYCLOAK_REALM" --uusername service-account-eduplan-control --cclientid realm-management \
    --rolename manage-realm --rolename view-realm --rolename manage-clients --rolename view-clients --rolename manage-users --rolename view-users
  # Keycloak 26.8 n'ouvre l'API d'administration qu'aux jetons portant le scope kc-admin-api
  # (il ajoute aussi le destinataire …/admin/realms/<realm>) ; les rôles seuls ne suffisent plus
  sid=$("$KCADM" get client-scopes -r "$KEYCLOAK_REALM" --fields id,name --format csv --noquotes | grep ",kc-admin-api$" | cut -d, -f1)
  if [ -n "$sid" ]; then
    "$KCADM" update "clients/$cid/default-client-scopes/$sid" -r "$KEYCLOAK_REALM"
  else
    echo "Scope kc-admin-api absent : version de Keycloak antérieure à 26.8 ?" >&2
  fi
fi

# Adresses autorisées du client web : une par établissement (le navigateur revient sur l'adresse de son établissement).
# On complète la liste sans rien retirer : la console y ajoute l'adresse de chaque établissement créé.
if [ -n "${EDUPLAN_WEB_URLS:-}" ]; then
  id=$("$KCADM" get clients -r "$KEYCLOAK_REALM" -q clientId=eduplan-web --fields id --format csv --noquotes)
  # Le formulaire EduPlan et Postman utilisent le grant password sur ce client public.
  # Aucun secret applicatif n'est donc distribué au navigateur.
  "$KCADM" update "clients/$id" -r "$KEYCLOAK_REALM" -s directAccessGrantsEnabled=true
  current=$("$KCADM" get "clients/$id" -r "$KEYCLOAK_REALM" --fields redirectUris | grep -o '"[^"]*"' | grep -v '^"redirectUris"$' || true)
  uris="$current"
  IFS=',' read -ra urls <<<"$EDUPLAN_WEB_URLS"
  for u in "${urls[@]}"; do
    want="\"${u%/}/*\""
    grep -qxF "$want" <<<"$uris" || uris="$uris"$'\n'"$want"
  done
  list=$(grep -v '^$' <<<"$uris" | paste -sd, -)
  "$KCADM" update "clients/$id" -r "$KEYCLOAK_REALM" -s "redirectUris=[$list]" -s 'webOrigins=["+"]' -s 'attributes."post.logout.redirect.uris"=+'
  echo "Adresses du client web : $(grep -c . <<<"$uris") autorisées"
fi
