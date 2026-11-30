# Identité EduPlan avec Keycloak

Le realm `eduplan` est importé automatiquement au premier démarrage. L'inscription publique est désactivée. Le formulaire EduPlan utilise l'accès direct Keycloak derrière l'API : aucune redirection vers l'interface Keycloak et aucun secret client dans le navigateur.

## Choix configurables

| Variable | Valeur conseillée | Effet |
|---|---|---|
| `EDUPLAN_AUTH_MODE` | `hybrid` pendant la migration | Accepte les anciens JWT et les jetons Keycloak |
| `EDUPLAN_KEYCLOAK_REQUIRE_ORGANIZATION` | `1` | Refuse un jeton qui ne porte pas l'organisation du tenant |
| `EDUPLAN_KEYCLOAK_REQUIRE_VERIFIED_EMAIL` | `1` | Refuse une adresse non vérifiée |
| `KEYCLOAK_ADMIN_PASSWORD` | secret local fort | Compte d'administration initial |
| `KEYCLOAK_DB_PASSWORD` | secret local fort | Base dédiée Keycloak |

## Démarrage local

```bash
docker compose up -d --build --wait
python backend/tools/demo.py              # établissement marie-albert, planning publié
python backend/tools/demo.py --brute      # établissement atelier, avec blocages
EDUPLAN_ORGANIZATIONS="marie-albert:Groupe Marie-Albert,atelier:Atelier EduPlan" docker compose run --rm keycloak-bootstrap
docker compose run --rm --entrypoint bash -e EDUPLAN_DEMO_PASSWORD=... keycloak-bootstrap /config/demo-users.sh marie-albert atelier
```

Puis http://marie-albert.localhost:3200 ou http://atelier.localhost:3200, bouton « Se connecter ». Les comptes de démonstration ont les adresses de `backend/tools/demo.py`, avec le mot de passe passé à `demo-users.sh`. Sous Git Bash, préfixer la dernière commande par `MSYS_NO_PATHCONV=1`.

`bootstrap.sh` est rejoué à chaque démarrage : organisations (`EDUPLAN_ORGANIZATIONS`), adresses autorisées du client web (`EDUPLAN_WEB_URLS`, une par établissement) et langue. L'import du realm, lui, n'a lieu qu'une fois.

## Console de la plateforme (établissements)

http://control.localhost:3200, compte `super@eduplan.local` (rôle Keycloak `platform_admin`, et Super Admin dans EduPlan).

- **Créer** un établissement : base de données dédiée, adresse `<identifiant>.<domaine>`, organisation Keycloak et adresse de retour autorisée, en une opération rejouable. Le lien d'invitation de l'administrateur s'affiche une seule fois.
- **Suivre** la création étape par étape, et la **reprendre** si elle a été interrompue (l'étape `identity` échoue tant que Keycloak est injoignable).
- **Inviter** un administrateur : lien à transmettre soi-même (pas de courriel pour l'instant). En l'acceptant, la personne choisit son mot de passe ; son compte Keycloak est créé avec ce mot de passe, adresse vérifiée, membre de l'organisation.
- **Suspendre / rétablir** : EduPlan ferme l'espace et Keycloak désactive l'organisation. Si Keycloak ne répond pas, la suspension EduPlan s'applique quand même et la console le signale.
- **Resynchroniser Keycloak** : recrée organisation et adresse si besoin (établissements créés avant Keycloak).

Le compte de service `eduplan-control` (client confidentiel) fait ces opérations. `bootstrap.sh` le crée avec `EDUPLAN_KEYCLOAK_CONTROL_CLIENT_SECRET`, lui donne les rôles `realm-management` nécessaires et le scope `kc-admin-api` : depuis Keycloak 26.8, l'API d'administration refuse un jeton qui ne le porte pas, même avec les bons rôles. Le même secret doit être donné à l'API. `EDUPLAN_WEB_URL_TEMPLATE` (`https://{host}` en production) fixe l'adresse autorisée de chaque établissement.

## Comment le front s'en sert

- Le front lit `GET /api/v1/auth/config` (mode, émetteur, client, organisation de l'adresse) : un seul export statique sert tous les établissements, sans variable de construction.
- Le formulaire envoie le courriel et le mot de passe à `POST /api/v1/auth/login`. L'API les échange immédiatement contre des jetons Keycloak avec le scope `organization:<slug>` de l'adresse visitée ; elle ne les enregistre pas.
- Jeton gardé dans l'onglet (`sessionStorage`) et renouvelé par le jeton de rafraîchissement quand l'API répond 401.
- Déconnexion : les jetons de l'onglet sont supprimés.
- `hybrid` tente Keycloak, puis le mot de passe EduPlan pour un compte pas encore migré. `keycloak` accepte uniquement Keycloak. `local` conserve les jetons EduPlan.
- Le navigateur ne parle qu'au front ; `/api/v1` est relayé vers l'API en gardant l'hôte. Plus de CORS.

## Tester avec Postman

Connexion à l'établissement Marie-Albert :

```http
POST http://marie-albert.localhost:8000/api/v1/auth/login
Content-Type: application/json

{"email":"admin@eduplan.local","password":"<mot-de-passe>"}
```

La réponse contient les noms OAuth standards `access_token`, `refresh_token`, `token_type`, `expires_in`, ainsi que les alias `access` et `refresh` utilisés par le front. Pour appeler une API, choisir **Bearer Token** dans Postman et coller `access_token` :

```http
GET http://marie-albert.localhost:8000/api/v1/me
Authorization: Bearer <access_token>
```

Renouvellement :

```http
POST http://marie-albert.localhost:8000/api/v1/auth/refresh
Content-Type: application/json

{"refresh_token":"<refresh_token>"}
```

La console utilise les mêmes routes sous `http://control.localhost:8000/control/v1/`. Ne jamais placer un mot de passe réel dans une collection Postman versionnée : utiliser les variables d'environnement Postman.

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

## Limites

- Le grant mot de passe répond au besoin d'une connexion sans redirection et simplifie Postman, mais ne permet pas les parcours Keycloak interactifs tels que l'authentification multifacteur ou une fédération nécessitant une page externe. Une évolution vers un BFF avec cookie HttpOnly sera préférable avant d'activer ces fonctions.
- Aucune synchronisation des comptes : l'adhésion et les droits restent dans EduPlan, l'identité dans Keycloak, reliées par l'adresse vérifiée.
- `start-dev` et HTTP : développement seulement.
- La fermeture définitive d'un établissement n'est pas dans la console : elle suit une procédure humaine (export, conservation légale).
