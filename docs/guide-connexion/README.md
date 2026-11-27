# Se connecter à EduPlan

Deux portes d'entrée, une même vérification d'identité (Keycloak). Captures réelles de l'environnement de développement ; version illustrée autonome : `guide.html`.

## À retenir

- **Une adresse = un espace.** control.localhost : la console. marie-albert.localhost : l'établissement Marie-Albert. L'adresse décide de ce que vous voyez, pas le compte.
- **Keycloak est la porte commune.** La page sombre « Connectez-vous à votre compte » est la même partout : elle vérifie qui vous êtes, puis vous renvoie là où vous étiez.
- **Un compte n'ouvre que ses espaces.** Un proviseur ne peut pas entrer dans la console, ni dans un autre établissement : EduPlan refuse avec « Compte non provisionné pour cet espace ».
- **Une seule connexion par session.** Connecté à un établissement, vous ouvrez un autre établissement dont vous êtes membre sans retaper le mot de passe.
- **« Utiliser un mot de passe EduPlan »** Ce lien sert seulement aux anciens comptes, pendant la migration vers Keycloak. Utilisez « Se connecter ».
- **http://localhost:3200** Démonstration sans serveur ni connexion : données fictives, rien n'est enregistré.

## Adresses et comptes de démonstration

| Espace | Adresse | Comptes |
|---|---|---|
| Console | `http://control.localhost:3200` | super@eduplan.local |
| Groupe Marie-Albert | `http://marie-albert.localhost:3200` | admin@, planificateur@, responsable@, direction@eduplan.local |
| Atelier EduPlan (avec blocages) | `http://atelier.localhost:3200` | les mêmes comptes |

Mot de passe de démonstration : celui de `backend/tools/demo.py`.

## 1. Le Super Admin se connecte à la console

**Qui :** Vous, l'équipe EduPlan : vous gérez les établissements clients.  
**Où :** `http://control.localhost:3200`  
**Compte :** super@eduplan.local

1. Ouvrez l'adresse de la console et cliquez sur « Se connecter ».

   ![Ouvrez l'adresse de la console et cliquez sur « Se connecter ».](images/console-1-connexion.jpg)

2. Vous arrivez sur la page Keycloak (fond sombre) : c'est normal, c'est le service qui vérifie les identités. Saisissez le courriel, puis « Connexion ».

   ![Vous arrivez sur la page Keycloak (fond sombre) : c'est normal, c'est le service qui vérifie les identités. Saisissez le courriel, puis « Connexion ».](images/console-2-keycloak-courriel.jpg)

3. Keycloak demande ensuite le mot de passe. Validez.

   ![Keycloak demande ensuite le mot de passe. Validez.](images/console-3-keycloak-mot-de-passe.jpg)

4. Vous revenez automatiquement dans la console : la liste des établissements.

   ![Vous revenez automatiquement dans la console : la liste des établissements.](images/console-4-etablissements.jpg)

5. Cliquez sur un établissement pour voir son adresse, ses membres, ses invitations, et le suspendre si besoin.

   ![Cliquez sur un établissement pour voir son adresse, ses membres, ses invitations, et le suspendre si besoin.](images/console-5-fiche.jpg)


## 2. Le Super Admin crée un établissement et invite son administrateur

**Qui :** Une fois par nouveau client.  
**Où :** `Dans la console : bouton « Nouvel établissement »`

1. Saisissez le nom (l'identifiant et l'adresse se déduisent seuls), le fuseau et le courriel du futur administrateur. Cliquez sur « Créer ».

   ![Saisissez le nom (l'identifiant et l'adresse se déduisent seuls), le fuseau et le courriel du futur administrateur. Cliquez sur « Créer ».](images/console-6-creation.jpg)

2. Quelques secondes plus tard l'établissement est prêt. Copiez le lien d'invitation et envoyez-le vous-même à l'administrateur (courriel, WhatsApp…). Il ne s'affiche qu'une fois.

   ![Quelques secondes plus tard l'établissement est prêt. Copiez le lien d'invitation et envoyez-le vous-même à l'administrateur (courriel, WhatsApp…). Il ne s'affiche qu'une fois.](images/console-7-invitation.jpg)


## 3. L'administrateur invité se connecte pour la première fois

**Qui :** Le directeur ou le responsable de l'établissement, une seule fois.  
**Où :** `Le lien reçu, par exemple http://college-demo-du-guide.localhost:3200/invitation/#…`  
**Compte :** le courriel invité

1. Il ouvre le lien : le code est déjà rempli. Il choisit son mot de passe (10 caractères au moins) et clique sur « Rejoindre ».

   ![Il ouvre le lien : le code est déjà rempli. Il choisit son mot de passe (10 caractères au moins) et clique sur « Rejoindre ».](images/invitation-1-mot-de-passe.jpg)

2. Il arrive dans l'espace de son établissement. Son compte Keycloak a été créé avec ce mot de passe : les fois suivantes, il se connecte comme au parcours 4.

   ![Il arrive dans l'espace de son établissement. Son compte Keycloak a été créé avec ce mot de passe : les fois suivantes, il se connecte comme au parcours 4.](images/invitation-2-connecte.jpg)


## 4. Le personnel se connecte à son établissement (tous les jours)

**Qui :** Administrateur, planificateur, responsable pédagogique, direction, enseignant.  
**Où :** `L'adresse de l'établissement, par exemple http://marie-albert.localhost:3200`  
**Compte :** planificateur@eduplan.local (démonstration)

1. Ouvrez l'adresse de votre établissement : son nom s'affiche. Cliquez sur « Se connecter ».

   ![Ouvrez l'adresse de votre établissement : son nom s'affiche. Cliquez sur « Se connecter ».](images/etablissement-1-connexion.jpg)

2. Même page Keycloak que pour la console : le courriel…

   ![Même page Keycloak que pour la console : le courriel…](images/etablissement-2-keycloak-courriel.jpg)

3. …puis le mot de passe.

   ![…puis le mot de passe.](images/etablissement-3-keycloak-mot-de-passe.jpg)

4. Vous êtes dans votre établissement, avec vos données et vos droits.

   ![Vous êtes dans votre établissement, avec vos données et vos droits.](images/etablissement-4-accueil.jpg)

5. Chaque écran relié montre les vraies données (ici l'historique des publications).

   ![Chaque écran relié montre les vraies données (ici l'historique des publications).](images/etablissement-5-ecran.jpg)


Régénérer : `node docs/guide-connexion/capture.mjs && python docs/guide-connexion/build_guide.py` (pile démarrée).
