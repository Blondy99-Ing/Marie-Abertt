# État de la refonte UX — PR #5

## Implémenté sur cette branche
- Navigation regroupée par activité et suppression du stepper global de douze étapes.
- Accueil : configuration progressive reprenable, raccourcis et état de planification.
- Génération : filtrage des matières par périmètre, plusieurs séances selon volume, respect de la disponibilité et du maximum hebdomadaire enseignant, indication des heures impossibles à placer.
- Contrôle de publication : couverture des heures par matière, conflits et périmètre non vide.
- Workflow simulé : brouillon → en validation → approuvé → publié ; demande de corrections ; copies immuables des versions publiées et historique.
- Tests unitaires ajoutés pour la planification, le circuit de publication et les changements.
- Espace Exploitation : signalement d'absence, demande de salle, report ou annulation ; approbation/rejet simulés avec contrôles de compatibilité et de conflits.
- Migration par défaut des nouvelles propriétés de workflow pour les sauvegardes Zustand existantes.
- Workflow GitHub Actions ajouté pour typecheck, tests et build (exécution non encore confirmée).

## Non terminé — à ne pas présenter comme livré
1. Exécuter localement `npm install && npm run typecheck && npm test && npm run build && npm run test:e2e`. Aucune exécution n'a été réalisée par ce contributeur via le connecteur GitHub.
2. Les profils de connexion sont des sélections locales sans contrôle d'accès effectif. Ne pas utiliser comme mécanisme de sécurité.
3. L'isolation multi-tenant n'est pas garantie : le stockage de l'application utilise encore des données partagées. Ne pas prétendre à une séparation réelle des établissements.
4. Le moteur reste heuristique : séances fixes de 2 h, gestion incomplète des quotas impairs, capacités, campus des salles et préférences avancées.
5. Les demandes de changement de salle, report et annulation sont simulées ; remplacement par un autre enseignant, rattrapages et avenants formalisés restent à développer.
6. Le circuit de validation est simulé sans séparation effective des rôles ni notification réelle.
7. Une migration par défaut existe pour les anciens états persistés ; les importations JSON et données IndexedDB anciennes demandent encore une recette de compatibilité.
8. La page principale demeure monolithique et la revue d'accessibilité / responsive n'est pas terminée.

## Prochaines étapes indispensables
- Vérifier et corriger la compilation/tests sur un environnement Node disposant des dépendances.
- Normaliser le modèle de données par établissement, lier les ressources à leur campus, filtrer toutes les pages et appliquer les permissions.
- Construire un calendrier de changements avec demandes, validation et versionnement.
- Refactoriser les écrans en modules et réaliser une recette novice sur les scénarios du référentiel `docs/UX-PROCESS-PLAYBOOK.md`.

Cette PR est une **évolution fonctionnelle partielle**, pas la refonte complète validée.
