# État de la refonte UX — PR #5

## Livré et vérifié

- Identité visuelle alignée sur les maquettes : bleu marine, bleu électrique, panneaux métier denses et états explicites.
- Navigation séparée en quatre espaces : établissement, pédagogie, ressources/affectations et planification.
- Connexion et sélection de contexte simulées, avec données persistantes dans le navigateur.
- Arborescence récursive : création, modification, déplacement contrôlé, duplication, archivage et suppression.
- Infrastructures : rattachement campus/bâtiment/étage et création unitaire ou en lot.
- Règles de fonctionnement : modèles, créneaux, pauses, héritage et règles bloquantes.
- Organisation pédagogique : niveaux, classes, création automatique de groupes TD/TP et programmes CM/TD/TP.
- Enseignants : répertoire, création, disponibilités tri-état, affectations et calcul des charges.
- Planification : tableau de bord, campagne, diagnostic, génération heuristique, calendrier ajustable et contrôle qualité.
- Workflow : brouillon → soumis → approuvé → publié, demandes de correction, versions immuables et changements après publication.
- Captures des principaux écrans dans `eduplan-nextjs/artifacts/screenshots/`.

## Vérifications exécutées

- `npm run typecheck` : réussi.
- `npm test` : 16 tests réussis.
- `npm run build` : réussi.
- Playwright desktop : parcours complet, arborescence et captures réussis.
- Playwright mobile : parcours complet et arborescence réussis.
- GitHub Actions : contrôles réussis sur la PR.

## Limites assumées de cette démonstration

- Les profils de connexion ne constituent pas un contrôle d’accès réel.
- Les données sont locales : aucune isolation multi-tenant serveur n’est garantie.
- Le générateur est heuristique et ne prétend pas remplacer un solveur d’optimisation.
- Les notifications, imports Excel/CSV et publications planifiées ne sont pas connectés à des services externes.
- La page principale reste volumineuse et devra être découpée en modules avant l’intégration d’un backend de production.

La refonte fonctionnelle du simulateur local est livrée ; ces limites concernent le passage à une architecture SaaS de production.
