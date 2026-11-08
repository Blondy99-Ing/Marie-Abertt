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
