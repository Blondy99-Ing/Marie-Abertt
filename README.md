# EduPlan — plateforme de gestion académique et administrative

> Projet SaaS en développement : partir de la planification des cours pour construire progressivement une gestion intégrée des établissements d'enseignement.
>
> **Établissement pilote prévu : Institut Universitaire Marie-Albert (IUMA)**, pour tester les parcours, recueillir les retours et consolider la solution. Cette phase n'est pas présentée comme un déploiement déjà réalisé.

**État du dépôt :** le code est actuellement réparti sur plusieurs branches de travail. La branche `main` sert de point d'entrée documentaire ; elle ne correspond pas encore à une version intégrée et déployable du produit.

## Problème traité

La construction manuelle des emplois du temps doit concilier enseignants, groupes d'étudiants, salles, volumes horaires, disponibilités et contraintes de calendrier. EduPlan explore une solution SaaS configurable pour plusieurs établissements.

## Vision produit et progression

La première phase porte sur la **gestion des emplois du temps** : structures académiques, enseignants, affectations, salles, contraintes, génération et validation des plannings. La feuille de route vise ensuite la **gestion des élèves et étudiants**, le **suivi des présences**, le **contrôle des cours effectivement assurés**, le **calcul des heures réalisées**, la **rémunération** et, progressivement, les **finances et autres processus administratifs**.

Ces domaines futurs ne doivent pas être confondus avec les fonctionnalités actuellement intégrées. L'ambition est de relier un cours prévu à sa réalisation vérifiée et, lorsque les règles seront validées, à ses conséquences pédagogiques et financières.

Le [Groupe Marie-Albert](https://groupemariealbert.com/) présente notamment l'Institut Universitaire Marie-Albert et plusieurs établissements scolaires. EduPlan est conçu pour être configurable et s'adapter à différentes structures.

## Composants existants

| Branche | Réalisation | État observable |
| --- | --- | --- |
| [`backend`](../../tree/backend) | API Django REST Framework, PostgreSQL, isolation par base et compte SQL, workflows de planification, solveur OR-Tools CP-SAT, Celery et Redis | Backend et tests métier présents ; certaines fonctionnalités restent limitées |
| [`front`](../../tree/front) | Next.js, parcours de configuration et de planification, mode de démonstration et écrans connectés à l'API | Plusieurs parcours connectés ; 12 écrans restent simulés d'après le README de la branche |
| [`codex/keycloak-authentication`](../../tree/codex/keycloak-authentication) | Travaux d'intégration Keycloak, organisations et authentification frontend | Branche de développement à valider et intégrer |
| [`feat/ux-navigation-by-workflow`](../../tree/feat/ux-navigation-by-workflow) | Prototype UX et scénarios Playwright | Démonstration de parcours, distincte de l'interface connectée |
| [`docs/ux-process-redesign`](../../tree/docs/ux-process-redesign) | Itérations de conception UX | Branche de conception |

Les autres branches sont des étapes intermédiaires. Ne pas confondre un prototype statique avec les fonctionnalités du backend effectivement intégrées.

## Architecture du backend

- **Control plane :** gestion des établissements, domaines, membres et provisionnement.
- **Tenant :** API métier isolée, sur une base PostgreSQL et un compte SQL dédiés par établissement.
- **Solveur CP-SAT :** affectation des séances sous contraintes de groupes, enseignants, salles, disponibilités, équipements et calendrier.
- **Traitements asynchrones :** exécution des calculs via Celery/Redis.
- **Processus de planification :** diagnostic, propositions, ajustement, soumission, approbation et publication.

## Qualité et limites

La branche `backend` comprend des tests d'isolation entre établissements, de cohérence du schéma SQL, de provisionnement et de contraintes de planification. Son README mentionne 293 tests ; ce nombre est **déclaratif ici**, non certifié par une exécution dans le présent document.

Limites explicitement documentées sur `backend` : aucun jeu de données réel ; courriels et MFA non intégrés ; coffre de secrets sur fichiers adapté seulement au développement ; contraintes de recalcul et d'édition manuelle encore incomplètes.

**Sécurité :** les identifiants et mots de passe de démonstration ne doivent jamais être utilisés en production. Un proxy TLS, un coffre de secrets et une revue des autorisations sont nécessaires avant tout déploiement.

## Documentation et démarrage

- [Backend : installation, fonctionnement, tests et limites](../../tree/backend/backend/README.md)
- [Frontend : modes de démonstration et connecté, parcours disponibles](../../tree/front/front/README.md)
- [Intégration Keycloak](../../tree/codex/keycloak-authentication/infrastructure/keycloak/README.md)
- [Maquettes de référence](docs/maquettes/README.md)

Pour exécuter une partie du système, consulter **les instructions de la branche concernée** : les branches ne constituent pas encore une unique version stabilisée.

## Présentation professionnelle

Ce dépôt montre des travaux de **conception d'architecture SaaS, développement d'API, modélisation métier, optimisation sous contraintes et tests**. Les fonctionnalités présentées sont décrites selon leur état réel d'implémentation.

> Aucun déploiement client, résultat opérationnel ou couverture de tests mesurée n'est affirmé sans preuve correspondante.
