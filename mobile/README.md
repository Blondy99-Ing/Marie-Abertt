# EduPlan Mobile

Application Flutter destinée aux enseignants EduPlan. Elle consomme directement
l’API REST Django et conserve les jetons d’accès dans le stockage sécurisé de
l’appareil.

## Fonctionnalités

- connexion par courriel ou matricule ;
- **Accueil** : uniquement les cours du jour, avec le nombre de cours prévus et faits (aujourd’hui et ce mois) et l’appel à portée de main ;
- **Détail du cours** : horaire, salle, rang de la séance, accès à l'appel ;
- **Appel de présence** : recherche, filtre, sélection groupée, brouillon gardé sur le téléphone, validation confirmée par le serveur ;
- **Demandes de changement** : depuis le détail d'un cours, déplacer, annuler, changer de salle ou rattraper, sur les horaires libres donnés par le serveur ; suivi et retrait dans Planning › Mes demandes ;
- **Absences** : déclarer une période avec son motif, voir tout de suite les cours touchés, suivre la prise en compte, annuler tant que la scolarité n'a pas traité ;
- **Notifications** : cours déplacé, annulé ou changé de salle, demande acceptée ou refusée, absence prise en compte ;
- **Messagerie** avec la scolarité et les collègues, avec « Lu » et compteur de non-lus ;
- **Mes heures** : par matière, faites, programmées, à programmer (sans rémunération) ;
- **Cahier de texte** : ce qui a été fait et le travail à faire, proposé après l'appel, avec rappel du cours précédent ;
- **Hors réseau** : le dernier planning lu (un mois en arrière, quatre à venir) reste consultable ; il est chiffré sur le téléphone et effacé à la déconnexion ;
- onglets Planning (par semaine), Cours, Présences et Profil (dont les disponibilités).

Le délai pour valider l'appel est réglé par l'établissement (Configuration › Établissement ; au départ, de 15 minutes avant le cours à 2 heures après sa fin). Avant, on peut préparer un brouillon.

La session se renouvelle toute seule tant que l'application sert. Après 30 minutes sans l'utiliser, il faut se reconnecter : c'est la durée d'inactivité fixée dans Keycloak (`ssoSessionIdleTimeout`), avec 12 h au plus.

Messages et notifications sont relus régulièrement (toutes les 4 s dans une conversation ouverte, toutes les 20 s ailleurs) tant que l'application est ouverte. Application fermée, le serveur prévient par Firebase : voir `infrastructure/firebase/README.md`. Sans cette configuration, rien ne sonne et tout le reste fonctionne. Le téléphone s'inscrit après une connexion avec « Se souvenir de moi » et l'accord d'Android ; « Se déconnecter » le retire, une session expirée non. Ressources, évaluations et supports de cours ne sont pas encore gérés par EduPlan. Les heures affichées suivent le fuseau du téléphone.

## Sur un téléphone, par le Wi-Fi (PC serveur)

```bash
flutter build apk --release --target-platform android-arm,android-arm64 --dart-define=EDUPLAN_API_URL=http://<IP-du-PC>:8088/api/v1
# copier mobile/build/app/outputs/flutter-apk/app-release.apk dans dist/mobile/eduplan.apk
docker compose --profile wifi up -d --build --wait
```

Compte d'essai : `python backend/tools/demo_teacher.py` crée `enseignant@eduplan.local`, relié à une fiche enseignant (mot de passe de démonstration, voir `backend/tools/demo.py`).

Sur le téléphone (même Wi-Fi), ouvrir `http://<IP-du-PC>:8088` pour télécharger l'application. La passerelle ne relaie que l'API d'un établissement (`EDUPLAN_MOBILE_TENANT_HOST`) : ni console, ni Keycloak, ni base. HTTP non chiffré et comptes de démonstration : réseau de confiance uniquement.

## Lancement

```bash
flutter pub get
flutter run
```

Pour l’aperçu Web :

```bash
flutter run -d web-server --web-port 3400
```

L’URL API par défaut est
`http://marie-albert.localhost:3200/api/v1`. Sur un émulateur Android,
utiliser l’adresse de la machine hôte ou une API HTTPS accessible depuis
l’émulateur. Le trafic HTTP Android est autorisé uniquement pour faciliter le
développement local ; la production doit utiliser HTTPS.
