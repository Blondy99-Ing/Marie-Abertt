# EduPlan Studio — Prototype interactif Next.js

Projet de démonstration de la plateforme SaaS EduPlan, reprenant le langage visuel des maquettes (sidebar bleu nuit, accents violets, cartes, assistant en quatre étapes et calendrier).

## Installation

Prérequis : Node.js 20.9+ (recommandé : Node.js 22).

```bash
npm install
npm run dev
```

Ouvrir http://localhost:3000.

## Fonctionnalités disponibles

- Assistant de création d'établissement (4 étapes : informations, paramètres académiques, règles et confirmation).
- Arborescence récursive sans limite de profondeur fixée dans l'interface : groupe, établissement, campus, département, filière, niveau, classe et autres.
- Ajout, édition, déplacement et suppression des entités (suppression récursive avec confirmation).
- Gestion des enseignants, salles, matières et affectations.
- Disponibilités et préférences des enseignants.
- Création d'une campagne et paramétrage d'objectifs de planification.
- Simulateur de génération heuristique avec contrôle des conflits de ressources et de la disponibilité par jour.
- Calendrier hebdomadaire, déplacement manuel de séances, verrouillage.
- Contrôles de conflits et publication simulée.
- Studio visuel : nom, couleurs, police, arrondis et densité d'affichage.
- Sauvegarde automatique dans localStorage, export et import JSON.
- Données de démonstration préchargées.

## Limites explicites

Ce projet est un **prototype frontend autonome**. Il n'inclut pas Django, PostgreSQL, Redis, Celery, OR-Tools, authentification réelle, backend multi-tenant ou notifications réelles. Le générateur local place **une séance de deux heures par affectation**, et n'assure pas encore la couverture intégrale des quotas horaires. Les réglages avancés (temps de pause, limites consécutives, filtrage multi-campus, héritage de configuration) sont présentés pour préparer la future intégration backend mais ne sont pas tous appliqués par le simulateur. Le calcul heuristique n'est pas une preuve d'optimalité.

La fidélité graphique est une **reproduction du langage visuel** des maquettes, et non une conversion pixel-par-pixel de leurs images.

## Architecture

- `src/app/page.tsx` : écrans et parcours de simulation.
- `src/app/globals.css` : design system, responsive et impression.
- `src/lib/store.ts` : types, données de démonstration, store Zustand persistant, générateur et contrôle des conflits.

## Suite recommandée pour la production

1. Remplacer les données locales par des API Django REST Framework.
2. Introduire des permissions serveur et une isolation tenant stricte.
3. Faire exécuter les campagnes de planification dans des tâches Celery.
4. Remplacer le simulateur heuristique par OR-Tools CP-SAT avec quotas, durées, ressources, déplacements, contraintes fortes et optimisation multicritère.
5. Ajouter validation, tests d'intégration, audit et versionnement des emplois du temps.

## Personnalisation

Le studio visuel est accessible depuis le menu **Studio visuel**. Toutes les modifications sont stockées dans le navigateur et peuvent être transférées par export/import JSON.

## Connexion et profils de démonstration

Aucun mot de passe n'est demandé : cette connexion est une simulation locale et ne doit pas être utilisée comme mécanisme de sécurité. Les profils disponibles sont administrateur organisation, directeur de campus, coordonnateur pédagogique et enseignant. Le contexte peut ensuite être limité à l'Institut Marie-Albert, au campus Douala ou au campus Yaoundé.

## Parcours guidé

1. Choisir un profil et un périmètre fictifs.
2. Ouvrir **Structure académique**, sélectionner un nœud et créer autant de sous-groupes que nécessaire.
3. Vérifier les enseignants, salles, matières et disponibilités préchargés.
4. Configurer la campagne et ses contraintes.
5. Lancer la génération, explicitement simulée et non optimale.
6. Ajuster ou verrouiller une séance, contrôler les conflits puis publier localement.

## Architecture de la simulation

- `src/components/auth-gate.tsx` : connexion, profils et sélection du périmètre.
- `src/lib/schemas.ts` : validation Zod des imports et entités.
- `src/lib/mock-db.ts` : interface de repository et stockage relationnel IndexedDB via Dexie.
- `src/lib/tree-rules.ts` : chemins, descendants, prévention des cycles et codes dupliqués.
- `src/lib/store.ts` : état UI et fixtures Zustand persistantes.
- `e2e/` : scénarios Playwright desktop/mobile et génération des captures.
- `design-system/eduplan-studio/MASTER.md` : décisions UX/UI issues de UX-UI-Pro-Max et adaptées aux maquettes.

Le repository mock est volontairement isolé derrière une interface remplaçable par une API Django REST. La compatibilité historique avec le prototype est conservée grâce au store local existant ; IndexedDB accueille les snapshots validés et le journal d'activité au fur et à mesure de la migration des domaines.

## Tests

```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```

Les règles unitaires couvrent la profondeur arbitraire, les descendants, les parents absents, les cycles et les doublons de codes. Playwright vérifie la connexion, la création d'une branche, la génération, le calendrier, les contrôles et la publication sur desktop et mobile.
