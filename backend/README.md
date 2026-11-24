# EduPlan, backend : prototype du solveur

Prototype CP-SAT (OR-Tools) branché sur le schéma 4.0 de [`docs/conception`](../docs/conception). Il répond à l'étape 0 du plan de réalisation. Ce n'est pas encore l'API Django.

## Démarrer

Prérequis : Docker. Depuis la racine du dépôt :

```bash
docker compose up -d --wait db
docker compose run --rm solver pipeline --time 20
```

`pipeline` charge un jeu fictif (Marie-Albert, 4 promotions), le relit depuis PostgreSQL, calcule trois propositions, les enregistre en versions, fait approuver et publier la première, puis contrôle le résultat en SQL. Il ne s'exécute que sur une base vide : `docker compose down -v` efface la base de développement.

```bash
docker compose run --rm solver diagnose demo-brute                     # les blocages de l'écran Diagnostic
docker compose run --rm solver solve demo --time 30 --group GL2-1       # semaine type d'un groupe
docker compose run --rm solver solve demo --profile all                 # trois propositions
docker compose run --rm solver bench --time 120 --cases demo synth:40   # mesures
docker compose run --rm tests                                           # tests
```

La base écoute sur `127.0.0.1:5434` (`POSTGRES_PORT`). Le mot de passe par défaut ne sert qu'au développement.

## Fonctionnement

| Fichier | Rôle |
|---|---|
| `model.py` | Entrée et sortie, contrôle des références |
| `split.py` | Découpe un volume en séances hebdomadaires et A/B |
| `diagnose.py` | Blocages et tensions avant calcul |
| `solver.py` | Modèle CP-SAT |
| `verify.py` | Contrôle indépendant : relit les règles sans le modèle |
| `pipeline.py` | Lecture et écriture dans la base cliente |
| `datasets.py` | Jeux fictifs |

1. **Amorce** : les salles sont comptées par famille, puis attribuées. Sans elle, 40 groupes ne placent que 238 séances sur 540.
2. **Volume** : le modèle complet maximise les minutes placées. Un besoin impossible reste non placé, avec une explication.
3. **Confort** : trous, préférences, fins de journée, taille des salles, selon trois profils, sans perdre de volume.

L'enseignant est fixé par l'affectation. Le solveur choisit créneau, salle et parité A/B.

## Mesures

Jeux fictifs, 4 threads, conteneur limité à 3,5 ou 4 Go, machine de développement à 8 processeurs partagée. Indicatif.

| Cas | Groupes | Salles | Séances placées par cycle | Volume placé en | Mémoire | Violations |
|---|---|---|---|---|---|---|
| Démonstration | 6 | 9 | 83 sur 83 | 1 s | 0,3 Go | 0 |
| Synthétique | 20 | 16 | 270 sur 270 | 9 s | 0,5 Go | 0 |
| Synthétique | 40 | 33 | 540 sur 540 | 61 s | 1,0 Go | 0 |
| Synthétique, 2 campus | 80 | 66 | 1 080 sur 1 080 | 146 s | 1,9 Go | 0 |
| Synthétique, 3 campus | 120 | 99 | 1 497 sur 1 620 | incomplet en 430 s | 2,8 Go | 0 |

Le cas à 120 groupes a tourné pendant une autre construction Docker : à remesurer. Démonstration et 8 groupes mesurés avant l'ajout de l'amorce, sans effet attendu à cette taille. Les besoins synthétiques restent dans un seul campus, donc les trajets y pèsent peu.

## Limites

- **Aucune donnée réelle** de Marie-Albert. C'est la prochaine mesure utile.
- Le confort n'est jamais prouvé optimal dans le temps donné ; le volume l'est jusqu'à 80 groupes.
- Les trous comptent aussi les pauses obligatoires : comparer des propositions entre elles, pas la valeur absolue.
- Les explications sont des pistes, pas un noyau minimal d'infaisabilité.
- Lecture de la base : un seul calendrier (racine), donc ni héritage par site ni exceptions d'ouverture. Les indisponibilités datées et les séances verrouillées d'une version existante ne sont pas encore relues.
- Une absence ponctuelle n'est pas optimisée : la base refuse la publication, il faut un rattrapage.
- Équilibre de charge et stabilité par rapport à la version officielle : non modélisés.

## Constats pour la conception

1. **Type de salle unique** : le schéma 4.0 n'accepte qu'un type par exigence. Un TD autorisé en salle de TD ou de CM demande une table de types alternatifs.
2. **Deux plafonds groupe** : la charge quotidienne d'un groupe (8 h ici) n'a pas de colonne.
3. **Propositions concurrentes** : publier l'une périme les autres, comme prévu par RG-19. L'écran doit l'annoncer.
4. **Découpage** : 14 semaines utiles, pas de 15 min et séances de 1 h à 2 h couvrent tous les volumes de démonstration avec l'alternance A/B.
