# EduPlan — Référentiel UX, processus métier et recette (V1)
Statut : proposition de conception à valider sur prototype. Périmètre : démonstration entièrement simulée, sans backend de production.
Source : audit du prototype et de la PR #3, issue #2. Ce document prévaut sur le stepper de 12 écrans pour l'organisation des parcours ; il ne remet pas en cause l'arbre existant.

## 1. Principes de produit
- Le produit n'est pas un assistant de configuration permanent : il sépare **administration occasionnelle**, **planification périodique**, **exploitation quotidienne**.
- Une action courante doit être accessible en 1–3 interactions depuis le tableau de bord ou une recherche globale.
- Les assistants sont réservés aux opérations rares/complexes ; les modifications ordinaires se font dans des fiches, tableaux et panneaux latéraux.
- Les informations saisies une fois sont réutilisées. Toute campagne reprend la structure, les affectations et disponibilités existantes.
- Toujours montrer : contexte (établissement/campus/période), état (brouillon, en attente...), propriétaire de l'action, prochaine action, erreurs corrigeables.
- Une simulation ne doit jamais prétendre avoir envoyé un message réel, authentifié une identité, ni optimisé mathématiquement un planning.

## 2. Profils, objectifs et accès
| Profil | Objectif quotidien | Écran d'arrivée | Actions |
|---|---|---|---|
| Admin organisation | paramétrer et superviser | vue multi-établissements | configuration, comptes, rapports |
| Direction | contrôler et approuver | validations en attente | consulter, approuver/rejeter |
| Coordonnateur | préparer et ajuster | campagnes et alertes | affectations, génération, corrections |
| Chef de département | gérer son périmètre | groupes/cours concernés | vérifier ressources, proposer |
| Enseignant | communiquer disponibilités, consulter | mon planning | disponibilité, signalement |
| Étudiant/apprenant | consulter cours | mon emploi du temps | consultation uniquement |
Les rôles et périmètres sont simulés, mais **doivent être effectivement appliqués aux menus, actions, listes et données**. Un changement de campus ne doit pas laisser les données du précédent campus accessibles dans les vues filtrées. Les ressources partagées sont visibles uniquement selon autorisations explicites.

## 3. Navigation cible
1. **Accueil** : priorités, alertes, raccourcis, activité récente, état de préparation.
2. **Organisation** : établissements, arborescence existante, années/périodes, paramètres et héritage.
3. **Ressources pédagogiques** : enseignants, matières/modules, classes/groupes, salles/équipements, affectations, disponibilités.
4. **Planification** : campagnes, préparation, propositions, calendrier, contrôles, versions et publication.
5. **Exploitation** : changements ponctuels, remplacements, annulations, rattrapages, demandes/validations, journal.
6. **Administration** : utilisateurs/permissions simulées, préférences, archivage, import/export, paramètres de démonstration.
Navigation secondaire contextuelle plutôt que 12 étapes dans la navigation principale. Fil d'Ariane, sélecteur d'établissement et d'année académique persistants. Recherche globale avec résultats catégorisés.

## 4. Parcours P0 : première mise en service
Déclencheur : connexion administrateur dans établissement non configuré.
- Afficher un tableau de bord « Mise en service » avec 6 tâches indépendantes : informations, structure, calendrier/périodes, groupes/classes, ressources, affectations/disponibilités.
- L'utilisateur peut **ignorer, reprendre ou terminer** chaque tâche ; les tâches complètes sont marquées et restent modifiables.
- Réutiliser l'arborescence existante ; ne pas la redessiner. Ajouter une fiche contextuelle et des raccourcis « ajouter sous-groupe », « affecter enseignant », « configurer horaires ».
- Indiquer clairement le minimum requis pour créer une campagne ; les informations optionnelles ne bloquent pas.
- Confirmation finale : « Votre établissement est prêt pour une première planification » avec action « Créer une campagne ».
Critères : aucun retour obligé à l'étape 1 après une correction ; état conservé après actualisation ; erreurs sur champs précis.

## 5. Parcours P0 : création d'une campagne
Déclencheur : coordonnateur clique « Nouvelle campagne ».
1. Choisir année, période, périmètre (nœuds de l'arbre), objectif et nom. Valeurs préremplies.
2. **Diagnostic de préparation** : classes sans cours, matières sans enseignant, volumes manquants, salles indisponibles, conflits de disponibilités. Grouper en bloquant / avertissement / information. Chaque problème mène à sa correction et retour au diagnostic.
3. Règles : obligatoires (aucun double booking, disponibilités, capacités, créneaux) et préférences (jours préférés, équilibre, pauses). Afficher origine des règles héritées.
4. Générer une ou plusieurs propositions **simulées** avec progression crédible ; montrer les séances placées/non placées, couverture des heures et conflits, jamais « succès total » si heures manquantes.
5. Ouvrir l'atelier planning : vues classe/enseignant/salle, filtre de périmètre, édition de séance, déplacement, verrouillage, annulation, undo, détection immédiate de conflit.
6. Soumettre pour validation, puis publier une version.
La campagne est un objet persistant avec état, périmètre, période, version, auteur, date, diagnostic, propositions et historique. Une campagne existante s'ouvre directement à son étape utile, sans recommencer l'assistant.

## 6. Machine à états de publication
- **Brouillon** : modifiable ; peut être soumis.
- **En validation** : lecture seule pour auteur ; valideur peut approuver ou demander corrections avec commentaire.
- **Validé** : publication autorisée au rôle habilité ; modification nécessite créer nouvelle révision.
- **Publié** : version visible en lecture seule ; modifications via nouvelle version brouillon (ex. v2), comparaison des différences, approbation puis remplacement explicite de la version publiée.
- **Archivé** : historique consultable, restauration selon règles, jamais suppression silencieuse.
Garde-fous : refus de publication si conflits bloquants ou volumes obligatoires non couverts, sauf dérogation explicite traçable par rôle habilité. Aucune notification réelle dans la démo ; afficher journal de notification simulée.

## 7. Parcours P1 : exploitation quotidienne
- **Enseignant absent** : ouvrir séance publiée → « Signaler absence » → sélectionner remplacement, report ou annulation → vérifier conflits → soumettre/valider selon droits → créer nouvelle version/avenant → journal et notification simulée.
- **Salle indisponible** : ouvrir salle → plages concernées → alternatives compatibles → sélectionner → validation → historique.
- **Rattrapage** : sélectionner heures non effectuées → proposer créneaux compatibles → confirmer → impact sur quotas.
- **Consultation** : un enseignant ou apprenant voit directement son emploi du temps filtré, pas le backoffice entier.
Pour la maquette statique, ces parcours peuvent être simulés mais toutes les actions visibles doivent être fonctionnelles et cohérentes.

## 8. Contrats d'écran et composants
Chaque liste : titre, contexte, CTA principal, recherche, filtres persistants, tri, pagination, sélection multiple si utile, état vide, état chargement, état erreur, archivage/restauration, détail et actions contextuelles.
Chaque formulaire : labels explicites, aide ciblée, valeurs par défaut, validation en ligne, brouillon non perdu, annuler, confirmation, erreurs corrigeables.
Chaque action destructive : confirmation avec portée (enfants, dépendances, campagnes), préférer archivage à suppression définitive.
Chaque écran : responsive, navigation clavier, focus visible, contrastes WCAG AA, reduced motion, icônes Lucide homogènes, skeletons, toasts non bloquants.
Design system : s'appuyer sur les maquettes dans MAQUETTE/ et le dossier design-system existant ; utiliser le skill UX-UI-Pro-Max si disponible et documenter la méthode réellement suivie. Tokens de couleur, espacement, typographie, tailles, états et composants. Éviter surcharge de couleurs et boutons purement décoratifs.

## 9. Modèle de données simulé
Entités : tenant, établissement, campus, nœud organisationnel, année, période, groupe, enseignant, matière, affectation, disponibilité, salle, équipement, campagne, règle, séance, proposition, version, demande de changement, approbation, activité, notification simulée.
Toutes portent identifiant stable, périmètre tenant, dates, état et références valides. Le stockage doit permettre plusieurs établissements isolés ; pas un snapshot global unique utilisé comme séparation des tenants. Les données de démonstration doivent être reproductibles (seed/reset), exportables/importables avec validation. Les rôles ne doivent pas être seulement cosmétiques.

## 10. Scénarios de recette prioritaires
A. Nouvel admin : connexion → choix établissement → configuration partielle → quitter → reprendre → compléter → campagne.
B. Coordonnateur : créer campagne depuis données existantes → détecter matière sans enseignant → corriger → relancer diagnostic → générer → ajuster → soumettre.
C. Direction : voir demande → refuser avec motif → correction → approuver → publication.
D. Après publication : absence enseignant → remplacement → conflits → version 2 → validation → historique v1/v2.
E. Enseignant : se connecter → consulter uniquement son planning → saisir disponibilités autorisées ; aucun accès à la configuration globale.
F. Multi-établissement : modifier Campus A → basculer Campus B → aucune fuite de données ; revenir A → modifications intactes.
G. Arbre profond : conserver l'explorateur actuel, vérifier que la navigation contextuelle, les règles héritées et la portée fonctionnent.
H. Résilience : recharger navigateur, importer JSON invalide, annuler une édition, archiver/restaurer, recherche sans résultat.
Les tests E2E doivent vérifier le résultat métier, pas seulement la présence de boutons ou la navigation.

## 11. Plan de livraison
**Phase 0 — audit** : cartographie des écrans et actions actuelles, matrice parcours/écrans/états, écarts P0/P1, captures.
**Phase 1 — architecture UX** : navigation par activité, dashboard par rôle, mise en service guidée non bloquante, composants.
**Phase 2 — simulation fiable** : isolation tenant, données liées, permissions appliquées, import/export et archivage.
**Phase 3 — campagne** : diagnostic, propositions, atelier calendrier, états et validation/publication versionnée.
**Phase 4 — exploitation** : changements ponctuels, remplacement, rattrapage, journal.
**Phase 5 — qualité** : tests utilisateurs novice, accessibilité, mobile, tests E2E, documentation.
Commencer par la Phase 0 et fournir captures + liste des écarts avant de lancer une refonte massive. Les PR doivent être petites et vérifiables.

## 12. Définition de « terminé »
- Un utilisateur novice réussit les scénarios A, B et C sans explication externe.
- Aucune action affichée ne se termine en impasse silencieuse.
- Les données sont persistantes, cohérentes et isolées par établissement.
- Une campagne peut être reprise, corrigée et publiée sans recommencer la configuration.
- Une version publiée n'est jamais modifiée directement.
- Les tests typecheck, build, unitaires et E2E sont verts ; résultats et captures fournis.
- Les limites de la simulation sont affichées clairement.
