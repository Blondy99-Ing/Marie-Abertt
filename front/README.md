# EduPlan — parcours des maquettes

Prototype **statique et cliquable** d'EduPlan, reconstruit écran par écran à partir des maquettes du dossier `MAQUETTE/`.
Il déroule tout le parcours : création et configuration de l'établissement, ressources pédagogiques, planification des
emplois du temps, puis exploitation quotidienne.

`npm run build` produit un site statique (dossier `out/`, ~6 Mo), servi par `scripts/serve.mjs`, qui relaie aussi `/api/v1/` vers le backend.

## Deux modes, selon l'adresse

| Adresse | Mode |
|---|---|
| http://localhost:3200 | **Démonstration** : tout est simulé dans le navigateur, sans serveur |
| http://control.localhost:3200 | **Console** de la plateforme : établissements (création, suivi, invitation, suspension) |
| http://marie-albert.localhost:3200 | **Connecté** : données et droits de l'API, formulaire direct adossé à Keycloak (ou mot de passe EduPlan en repli `hybrid`) |

Au chargement, l'application demande `/api/v1/branding`, puis `/api/v1/auth/config` pour le mode de connexion (voir `infrastructure/keycloak/README.md`). Hôte connu : connecté. Hôte inconnu : démonstration. API muette (panne) : message d'indisponibilité, jamais de données fictives.

Le mandataire garde l'hôte d'origine, qui désigne le client ; il ne relaie pas `/control/`. `API_ORIGIN` change l'adresse du backend (vide : démonstration seule). Les comptes de démonstration sont dans `backend/tools/demo.py`, branche `backend`.

Écrans reliés : connexion, invitation (`/invitation/#jeton`), accueil, campagne (date d'effet, création), diagnostic (affecter, disponibilités, calcul), propositions (déplacer, salle, verrou, annulation, conflits, soumission), validation et publication, suivi (planning officiel, constats, absences, CSV), enseignants (fiche, charge maximale, grille de disponibilités, création), matières (catalogue, besoins), affectations (besoins sans enseignant, affectation, confirmation, charge par enseignant), établissement (nom, couleurs), organisation (arborescence, création, déplacement, archivage), pédagogie (promotions, groupes, groupes de cours, formations, niveaux), infrastructures (sites, bâtiments, étages, salles, types, salles en lot, fiche salle), règles (semaine type, exceptions du calendrier).
Le dernier écran (Présences) reste simulé, et un bandeau le dit en mode connecté.

Limites : jetons en `sessionStorage` (onglet) plutôt qu'en cookie ; Keycloak sur `localhost:8080` sans TLS ; textes d'interface seulement en français ; demandes de modification, affichage par enseignant ou par salle et déplacement à la souris non reliés ; pas de tests automatisés d'interface. Sans en-tête d'adresse relayé, la limite de tentatives de connexion par adresse s'applique à tous les utilisateurs du mandataire.

## Démarrer avec Docker

Depuis la racine du dépôt :

```bash
docker compose up -d --build
```

Le prototype est alors sur http://localhost:3200 (`FRONT_PORT` pour changer de port).

## Démarrer sans Docker

Prérequis : Node.js 20.9 ou plus.

```bash
npm ci             # si node_modules est absent
npm run dev        # développement : http://localhost:3000
npm run build      # export statique dans out/
npm start          # sert out/ sur http://localhost:3100 (serveur Node sans dépendance)
```

## Le parcours (17 écrans)

| # | Écran | Route | Maquette(s) d'origine |
|---|---|---|---|
| 1 | Identité de l'établissement | `/configuration/identite/` | — *(écran déduit)* |
| 2 | Organisation (arborescence) | `/configuration/organisation/` | Configuration de l'organisation, Configuration académique, Ajout d'un sous-groupe, Déplacer une filière |
| 3 | Organisation pédagogique | `/configuration/pedagogie/` | Configuration pédagogique |
| 4 | Infrastructures : étage et salles | `/configuration/infrastructures/` | Configuration des infrastructures |
| 5 | Création de salles en lot | `/configuration/infrastructures/salles-en-lot/` | Configuration des salles |
| 6 | Ajouter / modifier une salle | `/configuration/infrastructures/salle/` | Tableau de bord des infrastructures |
| 7 | Règles et validation | `/configuration/regles/` | Configuration prête à planifier |
| 8 | Matières et affectations | `/ressources/matieres/` | Tableau de bord académique |
| 9 | Gestion des enseignants | `/ressources/enseignants/` | Gestion des enseignants |
| 10 | Ajouter un enseignant | `/ressources/enseignants/nouveau/` | Ajout d'un enseignant, Grille des disponibilités |
| 11 | Affectations pédagogiques | `/ressources/affectations/` | Affectations pédagogiques |
| 12 | Campagne de planification | `/planification/campagne/` | Planification des emplois du temps |
| 13 | Diagnostic | `/planification/diagnostic/` | Diagnostic de planification |
| 14 | Propositions | `/planification/propositions/` | Emploi du temps optimisé |
| 15 | Validation et publication | `/planification/publication/` | Validation et publication |
| 16 | Suivi quotidien | `/exploitation/suivi/` | Suivi quotidien des cours |
| 17 | Présences | `/exploitation/presences/` | Tableau de bord des présences |

S'y ajoutent l'accueil (`/`, présentation du parcours) et la galerie des maquettes (`/maquettes/`).
Sur chaque écran, le bouton **« Voir la maquette »** ouvre l'image d'origine. Les flèches de la barre supérieure passent
à l'écran précédent ou suivant, et **Ctrl + K** ouvre la recherche d'écran.

## Ce qui est interactif

L'état de la démonstration est partagé entre les écrans pendant la visite (`lib/store.ts`) :

- une filière ajoutée dans l'arborescence apparaît dans la pédagogie et dans la vérification de l'étape 5 ;
- les salles créées en lot apparaissent sur le plan de l'étage ;
- chaque correction du diagnostic modifie réellement les autres écrans (disponibilités de M. Mbelek, création de
  « Labo 3 », affectations d'Anglais technique et de Réseaux) ;
- le calendrier des propositions accepte déplacements, réaffectations et verrouillages ;
- la publication suit un circuit à états (soumis → responsable pédagogique → direction académique → publié), avec
  demande de corrections commentée et journal des notifications **simulées** ;
- le suivi quotidien et les présences partagent les mêmes séances et les mêmes heures à rattraper.

## Une simulation enregistrée

La simulation est **enregistrée automatiquement dans le navigateur** (`localStorage`, clé `eduplan-simulation-v1`) :
on peut recharger la page, taper une adresse, fermer l'onglet et reprendre plus tard. Sont conservés les données
métier (organisation, salles, enseignants, affectations, campagne, diagnostic, versions, publication, suivi) et les
saisies d'écran (identité, règles et créneaux, années académiques, paramètres de filière, notes, renommages d'étages,
ajustements du calendrier, justificatifs et anomalies, brouillon d'enseignant).

- **Progression.** Quatorze jalons suivent ce qui a réellement été fait (identité enregistrée, configuration validée,
  campagne lancée, bloquants corrigés, publication, appel clôturé…). Ils s'affichent sur l'accueil, avec
  « Reprendre » (dernier écran visité) et « Étape suivante », et en résumé dans la barre latérale.
- **Menu sous le nom de l'utilisateur.** Exporter la simulation en JSON, l'importer sur un autre poste, ou la
  réinitialiser (avec confirmation).
- **Écrans reliés.** Les règles (jours, créneaux, pause) et l'année académique se retrouvent dans l'onglet
  « Paramètres hérités » de l'organisation ; le suivi quotidien indique si un emploi du temps est publié et quelle
  version est en vigueur.

## Choix et écarts par rapport aux maquettes

- **Écrans déduits.** L'étape 1 (identité) et quatre sections des règles n'existent pas dans les maquettes. Ils sont
  signalés par un badge « déduit ».
- **Navigation et stepper unifiés.** Les maquettes utilisent trois menus latéraux et trois steppers de planification
  différents. Le prototype en garde un seul de chaque. Les entrées « Utilisateurs », « Paramètres » et « Rémunération »
  apparaissent désactivées, faute d'écran dessiné.
- **Cohérence des données avant fidélité des chiffres.** Les compteurs sont calculés sur le jeu de données
  (24 matières au lieu de 126, par exemple). Quand deux maquettes se contredisent, les données priment : le diagnostic
  reprend ainsi les matières « à compléter » de l'écran des affectations, et les présences suivent la séance réellement
  en cours dans le suivi quotidien.
- **Avatars en initiales.** Les photos des maquettes ne sont pas reprises.
- **Fichiers non repris.** « Assistant de configuration académique structurée.png » contient du texte illisible.
  « Configuration pédagogique EduPlan en français (1).png » est un doublon exact.

## Architecture

```
app/                  une route par écran (page.tsx minimale + métadonnées)
components/ui.tsx     composants partagés (boutons, cartes, champs, onglets, modales, stepper, jauges…)
components/shell/     barre latérale, barre supérieure, panneau maquette, recherche Ctrl + K, notifications
components/screens/   un composant client par écran
lib/data.ts           jeu de données de démonstration (Institut Marie-Albert)
lib/store.ts          état partagé, enregistrement navigateur, export / import, actions
lib/progress.ts       jalons de la simulation
lib/defaults.ts       valeurs de départ des réglages partagés entre écrans
lib/journey.ts        ordre du parcours et correspondance écran ↔ maquettes
public/maquettes/     les 20 maquettes, converties en WebP (2,4 Mo)
scripts/serve.mjs     serveur statique pour out/
```

## Hébergement de `out/`

N'importe quel hébergement de fichiers statiques convient. Un point à savoir : le client Next.js demande les segments
de préchargement sous un nom « à plat » (`__next.ressources.enseignants.__PAGE__.txt`), alors que l'export les range
en dossiers (`__next.ressources/enseignants/__PAGE__.txt`). Sans réécriture, ces requêtes renvoient 404 et Next.js
recharge la page complète : la navigation fonctionne, mais un peu moins vite. `scripts/serve.mjs` fait cette
traduction. Pour un autre hébergeur, ajoutez une règle de réécriture équivalente.

## Limites

Prototype frontend uniquement : pas d'authentification, de base de données ni de moteur d'optimisation. La génération
des emplois du temps est simulée (propositions préparées à l'avance), et aucune notification réelle n'est envoyée.
