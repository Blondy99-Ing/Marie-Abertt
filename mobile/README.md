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
- onglets Planning (par semaine), Cours, Présences et Profil (dont les disponibilités).

L'appel se valide de 15 minutes avant le cours à 2 heures après sa fin (règle du serveur). Avant, on peut préparer un brouillon. Ressources, évaluations, supports de cours et notifications ne sont pas encore gérés par EduPlan. Les heures affichées suivent le fuseau du téléphone.

## Sur un téléphone, par le Wi-Fi (PC serveur)

```bash
flutter build apk --release --dart-define=EDUPLAN_API_URL=http://<IP-du-PC>:8088/api/v1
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
