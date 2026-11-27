# Identité EduPlan avec Keycloak

Le realm `eduplan` est importé automatiquement au premier démarrage. L'inscription publique est désactivée et le client web utilise Authorization Code + PKCE.

## Choix configurables

| Variable | Valeur conseillée | Effet |
|---|---|---|
| `EDUPLAN_AUTH_MODE` | `hybrid` pendant la migration | Accepte les anciens JWT et les jetons Keycloak |
| `EDUPLAN_KEYCLOAK_REQUIRE_ORGANIZATION` | `1` | Refuse un jeton qui ne porte pas l'organisation du tenant |
| `EDUPLAN_KEYCLOAK_REQUIRE_VERIFIED_EMAIL` | `1` | Refuse une adresse non vérifiée |
| `KEYCLOAK_ADMIN_PASSWORD` | secret local fort | Compte d'administration initial |
| `KEYCLOAK_DB_PASSWORD` | secret local fort | Base dédiée Keycloak |

Pour la production, remplacer `start-dev` par `start`, définir `KC_HOSTNAME=https://auth.eduplan.cm`, terminer TLS au proxy et placer les secrets dans un coffre.

## Organisations

Créer une organisation Keycloak par établissement, avec un alias identique au `slug` EduPlan (`marie-albert`, par exemple). Les utilisateurs doivent également avoir une adhésion active dans la base centrale EduPlan : Keycloak prouve l'identité, Django conserve l'autorisation métier.

Le parcours de connexion doit demander le scope `organization` et le paramètre `organization=<slug>`. Le backend vérifie ensuite le claim `organization` et l'adhésion locale.

## Migration

1. Démarrer en `hybrid`.
2. Créer ou importer les utilisateurs dans Keycloak et confirmer leurs emails.
3. Ajouter chaque utilisateur à son organisation.
4. Tester les rôles et les accès par établissement.
5. Basculer sur `keycloak` lorsque tous les comptes ont migré.

Le mode `local` reste disponible comme retour arrière contrôlé tant que la migration n'est pas terminée.
