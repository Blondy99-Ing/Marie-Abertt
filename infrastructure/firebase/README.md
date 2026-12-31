# Alertes application fermée (Firebase)

Deux fichiers, à déposer dans ce dossier. Ils ne partent jamais sur GitHub (`.gitignore`).

| Fichier | Où le trouver dans la console Firebase | Sert à |
|---|---|---|
| `google-services.json` | Paramètres du projet › Général › Vos applications › application Android `cm.eduplan.eduplan_mobile` | construire l'application |
| `service-account.json` | Paramètres du projet › Comptes de service › Générer une nouvelle clé privée (à renommer) | envoyer depuis le serveur |

Le second est un secret : qui l'a peut envoyer des alertes au nom d'EduPlan. S'il fuit, supprimez la clé dans la console Google Cloud.

Ensuite :

1. copier `google-services.json` dans `mobile/android/app/`, puis reconstruire l'application ;
2. `docker compose --profile wifi up -d --force-recreate notifier`.

Sans ces fichiers, EduPlan fonctionne à l'identique, sans alertes.

## Ce qui passe par Google

Le titre de l'alerte et, pour l'emploi du temps et les absences, les cours, dates et salles. Jamais le texte d'un message, ni un motif de refus : l'alerte invite alors à ouvrir EduPlan.
