# EduPlan, backend

API Django et solveur CP-SAT, sur le schéma 4.2 de [`docs/conception`](../docs/conception).

## Démarrer

Prérequis : Docker. Depuis la racine du dépôt :

```bash
docker compose up -d --build --wait api worker
python backend/tools/demo.py
```

Interface et connexion : `docker compose up -d --build --wait` démarre aussi le front et Keycloak ; voir [`infrastructure/keycloak/README.md`](../infrastructure/keycloak/README.md), puis `http://marie-albert.localhost:3200`. `python backend/tools/demo.py --brute` crée en plus le client `atelier`, avec cinq blocages à corriger à l'écran.

La démonstration crée un client, quatre comptes, charge un jeu fictif, calcule trois propositions, fait approuver et publier la première. Le client ne doit pas exister (`docker compose down -v` efface la base de développement).

| Adresse | Usage |
|---|---|
| `http://marie-albert.localhost:8000/api/v1/` | API d'un client ; description OpenAPI sur `/api/v1/schema` |
| `http://control.localhost:8000/control/v1/` | API du Super Admin |
| `http://127.0.0.1:8000/healthz` | Santé |

Comptes de démonstration : `admin@`, `planificateur@`, `responsable@`, `direction@eduplan.local`. Le mot de passe par défaut est dans `tools/demo.py` et ne sert qu'au développement.

```bash
docker compose run --rm tests                                      # 293 tests, environ 4 min
docker compose exec api python manage.py create_platform_admin vous@exemple.org
docker compose run --rm solver solve demo --time 30 --group GL2-1   # solveur seul
```

Avant tout déploiement : définir `POSTGRES_PASSWORD` et `EDUPLAN_SECRET_KEY`, remplacer `control/secrets.py` par un vrai coffre, mettre un proxy TLS devant l'API.

## Organisation

| Dossier | Rôle |
|---|---|
| `eduplan_api/` | Réglages, routes, Celery |
| `control/` | Clients, hôtes, jetons, provisionnement |
| `tenant/` | API d'un client : référentiels, droits, planification, absences, imports, lecture |
| `eduplan_solver/` | Solveur, sans dépendance à Django |
| `tools/gen_models.py` | Génère les modèles Django depuis `schema.dsl` |

### Isolation

- Identité : jeton EduPlan (mot de passe) ou Keycloak selon `EDUPLAN_AUTH_MODE` (`local`, `hybrid`, `keycloak`). Un jeton Keycloak doit porter l'organisation de l'établissement visité, une adresse vérifiée et une adhésion active dans EduPlan.

- L'hôte désigne un client candidat. Il faut ensuite un jeton émis **pour ce client**, une adhésion active et un droit local.
- Chaque client a sa base et son compte SQL, qui ne peut ouvrir ni une autre base cliente, ni la base centrale, ni écrire le registre officiel.
- Retirer un membre coupe aussitôt ses jetons.

### Modèles et schéma

La base est l'autorité. Les modèles Django ne sont pas gérés (`managed = False`) et sont générés. Un test vérifie que les colonnes migrées, les modèles et la référence SQL coïncident. Le SQL des migrations est une copie figée : une évolution s'écrit dans une nouvelle migration.

### Erreurs

Réponse `{code, message, details}` : `401` connexion, `403` droit, `404` inconnu, `409` conflit ou version périmée, `422` règle métier.

## Circuit

1. `POST campaigns/{id}/freeze`, `GET diagnostic`, `POST runs` : le calcul tourne dans le worker, depuis une entrée figée. Si le contrôle indépendant trouve une violation, rien n'est enregistré.
2. `PATCH occurrences/{id}` ajuste un brouillon et renvoie les conflits.
3. `POST versions/{id}/submit`, `approval-steps/{id}/decide`, `versions/{id}/publish`.
4. Après publication : `resource-blocks`, `change-requests`, `sessions/{id}/execution`.

### Recalcul en cours d'année

Un calcul part d'une version de base (`base_version`, par défaut la version publiée ; `fresh: true` pour tout recalculer). Ses séances verrouillées (la série, ou une occurrence à venir) restent en place. L'optimisation est lexicographique : (1) maximiser le volume placé, (2) minimiser strictement les déplacements, puis (3) améliorer trous, préférences, salles et créneaux tardifs sans dégrader les deux premiers résultats. Une amélioration de confort ne peut donc plus provoquer une cascade de déplacements. Chaque proposition indique `coverage.soft.moved`, le nombre de séances déplacées.

Le solveur amorce aussi la recherche par un appariement entre les séances antérieures et les nouvelles demandes compatibles. `coverage.optimality` expose le statut CP-SAT, la valeur de l'objectif, sa meilleure borne et l'écart relatif. `optimal` signifie que les trois niveaux sont mathématiquement prouvés ; `feasible` signifie que le planning est valide et que la recherche peut encore améliorer le confort dans la limite de temps.

Absences, maintenances et fermetures déjà déclarées (`resource-blocks`) : la semaine type ne peut pas les éviter, donc chaque séance datée qui tombe dessus est déplacée dans sa semaine, au créneau libre le plus proche pour toutes ses ressources. Sans créneau, elle reste et le conflit la signale. Bilan dans `coverage.absences` (`moved`, `unresolved`).

### Date d'effet

`campaigns.effective_from` (RG-25) fixe le premier jour planifié ; elle doit être future et dans la période, obligatoire si la période a commencé. Le volume à placer est `required_minutes`, moins `delivered_before_minutes` (cours donnés avant EduPlan), moins les séances publiées avant cette date. Celles-ci sont recopiées à l'identique, verrouillées, avec les mêmes identités.

## Mesures du solveur

Jeux fictifs, 4 threads, machine de développement partagée. Indicatif, voir l'historique pour le détail.

| Groupes | Salles | Séances placées par cycle | Volume placé en | Violations |
|---|---|---|---|---|
| 6 (démonstration) | 9 | 83 sur 83 | 1 s | 0 |
| 20 | 16 | 270 sur 270 | 9 s | 0 |
| 40 | 33 | 540 sur 540 | 61 s | 0 |
| 80, 2 campus | 66 | 1 080 sur 1 080 | 146 s | 0 |
| 120, 3 campus | 99 | 1 497 sur 1 620 | incomplet en 430 s | 0 |

## Points à trancher

1. **Dérogation de volume.** Une séance annulée sans rattrapage bloque la soumission tant que l'approbateur n'a pas accordé de dérogation motivée. Elle vaut ensuite pour les versions suivantes, à manque identique.
2. **Étapes d'approbation** : deux pour une version, une pour un changement, dans `APPROVAL_ROLES`. Le réglage par client n'a pas de table.

## Limites

- Aucune donnée réelle ; l'écran Présences du front n'est pas encore relié.
- Console : pas de domaine personnalisé par établissement, ni de fermeture définitive, ni de courriel d'invitation.
- Courriels non branchés : le jeton d'invitation est rendu une fois à son auteur. Les événements sortants sont écrits mais pas diffusés.
- Double authentification, export PDF, imports autres qu'enseignants et salles : à faire.
- Solveur : un seul calendrier (racine) ; ni absences datées, les absences ponctuelles sont évitées par déplacement dans la semaine, sans revérifier les plafonds quotidiens ; une absence déclarée après publication reste à traiter par une demande de changement.
- Les conflits recalculés couvrent collisions, indisponibilités, capacité et volume ; pas les trajets, équipements, plafonds ni le calendrier après un déplacement manuel.
- Les référentiels sans nœud responsable (salles, enseignants, matières, besoins) ne se modifient qu'avec un droit sur tout le client.
- Description OpenAPI complète pour les référentiels, sommaire pour les actions.
- Coffre de secrets par fichiers : développement seulement.
