# EduPlan, backend

API Django et solveur CP-SAT, sur le schéma 4.1 de [`docs/conception`](../docs/conception).

## Démarrer

Prérequis : Docker. Depuis la racine du dépôt :

```bash
docker compose up -d --build --wait api worker
python backend/tools/demo.py
```

La démonstration crée un client, quatre comptes, charge un jeu fictif, calcule trois propositions, fait approuver et publier la première. Elle demande une base neuve (`docker compose down -v` efface la base de développement).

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

1. **Première publication en cours de semestre.** RG-20 interdit d'ajouter une séance passée : un établissement qui démarre au milieu d'une période ne peut pas publier une campagne qui la couvre entièrement. Il faut une date d'effet par campagne, à partir de laquelle calculer et compter le volume restant.
2. **Dérogation de volume.** Une séance annulée sans rattrapage bloque la soumission tant que l'approbateur n'a pas accordé de dérogation motivée. Elle vaut ensuite pour les versions suivantes, à manque identique.
3. **Étapes d'approbation** : deux pour une version, une pour un changement, dans `APPROVAL_ROLES`. Le réglage par client n'a pas de table.

## Limites

- Aucune donnée réelle ; le front n'est pas encore relié.
- Courriels non branchés : le jeton d'invitation est rendu une fois à son auteur. Les événements sortants sont écrits mais pas diffusés.
- Double authentification, export PDF, imports autres qu'enseignants et salles : à faire.
- Solveur : un seul calendrier (racine) ; ni absences datées, ni séances verrouillées d'une version existante, ni stabilité.
- Les conflits recalculés couvrent collisions, indisponibilités, capacité et volume ; pas les trajets, équipements, plafonds ni le calendrier après un déplacement manuel.
- Les référentiels sans nœud responsable (salles, enseignants, matières, besoins) ne se modifient qu'avec un droit sur tout le client.
- Description OpenAPI complète pour les référentiels, sommaire pour les actions.
- Coffre de secrets par fichiers : développement seulement.
