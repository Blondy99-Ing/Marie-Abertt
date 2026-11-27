"""Génère le cahier des charges consolidé (HTML puis PDF) depuis schema.dsl et resultats.json."""
import html
import json
import os
import shutil
import subprocess
import tempfile
import time

from build_sql import HERE, load, main as build_sql

stats = build_sql()
DB = load()
RES = json.load(open(os.path.join(HERE, "..", "sql", "resultats.json"), encoding="utf-8"))
NT = {d: len(t) for d, t in DB.items()}
TOT = sum(NT.values())
NOK = sum(r["ok"] for r in RES["results"])
NR = len(RES["results"])
B = RES["bench"]
e = html.escape
out = []
toc = []


def w(s):
    out.append(s)


def h1(t):
    i = f"c{len(toc)}"
    toc.append((1, t, i))
    w(f'<h1 id="{i}">{e(t)}</h1>')


def h2(t):
    i = f"c{len(toc)}"
    toc.append((2, t, i))
    w(f'<h2 id="{i}">{e(t)}</h2>')


def h3(t):
    w(f"<h3>{e(t)}</h3>")


def p(t):
    w(f"<p>{t}</p>")


def ul(*a):
    w("<ul>" + "".join(f"<li>{x}</li>" for x in a) + "</ul>")


def ol(*a):
    w("<ol>" + "".join(f"<li>{x}</li>" for x in a) + "</ol>")


def table(head, rows, widths=None, cls=""):
    cg = "<colgroup>" + "".join(f'<col style="width:{x}%">' for x in widths) + "</colgroup>" if widths else ""
    w(f'<table class="{cls}">{cg}<thead><tr>' + "".join(f"<th>{x}</th>" for x in head) + "</tr></thead><tbody>" + "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows) + "</tbody></table>")


def note(t):
    w(f'<p class="note">{t}</p>')


def box(x, y, bw, bh, lines, fill="#eef3fd", stroke="#1d5ce0"):
    t = "".join(f'<text x="{x + bw / 2}" y="{y + bh / 2 + 4 + (i - (len(lines) - 1) / 2) * 14}" text-anchor="middle" font-size="{11.5 if i == 0 else 10}" font-weight="{600 if i == 0 else 400}" fill="#0f1b3d">{e(l)}</text>' for i, l in enumerate(lines))
    return f'<rect x="{x}" y="{y}" width="{bw}" height="{bh}" rx="6" fill="{fill}" stroke="{stroke}"/>{t}'


def arrow(x1, y1, x2, y2, label=""):
    t = f'<text x="{(x1 + x2) / 2}" y="{(y1 + y2) / 2 - 5}" text-anchor="middle" font-size="9.5" fill="#55627e">{e(label)}</text>' if label else ""
    return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="#0f1b3d" stroke-width="1.2" marker-end="url(#a)"/>{t}'


def fig(vh, body, cap):
    w(f'<figure><svg viewBox="0 0 720 {vh}" width="100%"><defs><marker id="a" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8z" fill="#0f1b3d"/></marker></defs>{body}</svg><figcaption>{e(cap)}</figcaption></figure>')


G, O, GS, OS = "#eaf7f0", "#fff6e6", "#15803d", "#b45309"

# ── Partie 0 ─────────────────────────────────────────────────────────
h1("1. Lire ce document")
p(f"Ce document est la <b>référence unique</b> d'EduPlan. Il réunit le cahier fonctionnel et le cahier technique, et <b>remplace</b> les versions V1 à V4.1. Le dictionnaire des données (partie B) est généré depuis le schéma SQL livré avec lui : {TOT} tables, dont {NT['control']} dans la base centrale et {NT['tenant']} dans chaque base cliente.")
table(["Affirmation", "Niveau de preuve"], [
    ["Le schéma se crée sans erreur", f"Exécuté sur PostgreSQL {e(RES['version'])}"],
    ["Contraintes, anti-collision, publication, droits SQL", f"{NOK} tests sur {NR} conformes (partie C)"],
    ["Volumétrie de la publication", "Mesurée sur un jeu fictif, sur un poste de développement"],
    ["Solveur CP-SAT", "Prototype testé sur jeux fictifs (branche <code>backend</code>) ; aucune donnée réelle"],
    ["Héritage des calendriers", "<b>Spécifié, non prouvé</b>"],
    ["Objectifs chiffrés (§9)", "<b>Proposés</b>, à valider avec le pilote"],
    ["Conformité juridique", "<b>À faire valider</b> par un juriste local"],
], [55, 45])
h2("1.1 Ce qui change par rapport à la V3.2")
table(["Problème relevé", "Correction"], [
    ["Anti-collision contournable : deux ressources pour un même enseignant, statut mal orthographié", "Unicité et CHECK sur <code>schedulable_resources</code> ; ressource créée automatiquement ; statuts fermés"],
    ["Trois tables d'indisponibilité non reliées", "Une seule table <code>resource_blocks</code>, reliée au registre officiel"],
    ["Republication complète coûteuse", "Publication différentielle : seules les réservations modifiées changent"],
    ["Aucune identité stable d'une séance", "<code>session_identities</code>, conservée entre les versions, référence des présences et de la paie"],
    ["« Réalisé » stocké dans une version pourtant figée", "Constat de réalisation porté par l'identité stable"],
    ["Séance publiée sans l'un de ses groupes", "Groupes élémentaires réservés automatiquement par la publication"],
    ["Réservation à un autre horaire que la séance", "Ressources sans horaire propre ; l'horaire vient du placement"],
    ["Base centrale : doublons de courriel, de base active, de clé d'idempotence", "Unicités ajoutées ; les FK faussement « inter-base » sont de vraies FK"],
    ["Cours mutualisé impossible entre deux filières", "<code>demand_coverages</code> : un besoin couvre plusieurs ouvertures"],
    ["Exigence, modalité, phase, semestre ou année incohérents", "FK composites et règles R4 à R6"],
    ["Deux versions officielles ; version publiée modifiable", "Unicité partielle et règles R7 et R8"],
    ["12 tables de liaison sans clé primaire, 3 index sur des colonnes absentes", "Toutes les tables ont une clé primaire ; index générés depuis le schéma"],
    ["Règle de récurrence partagée entre versions", "Récurrence intégrée à la série, donc figée avec sa version"],
    ["Conflit sans version ni besoin ; approbation sans auteur ; refus sans motif", "Colonnes et CHECK ajoutés"],
    ["Champs utilisés par les écrans mais absents", "Coordonnées et grade de l'enseignant, noms de campagne, de bâtiment et de salle, auteur et lignes d'import"],
    ["4.1 — un seul type de salle par exigence", "<code>requirement_room_types</code> et <code>demand_room_types</code>"],
    ["4.1 — plafond quotidien des groupes non stocké", "<code>cohorts.max_daily_minutes</code>"],
    ["4.1 — Super Admin non identifiable, invitation sans périmètre", "<code>users.is_platform_admin</code>, <code>tenant_invitations.scope_node_id</code>"],
    ["4.2 — première publication impossible en cours de période", "<code>planning_campaigns.effective_from</code> et <code>teaching_demands.delivered_before_minutes</code>"],
    ["Colonnes en double, <code>grouping_mode</code> contradictoire", "Supprimés"],
    ["Cahier fonctionnel en deux couches, cas d'utilisation en double", "Seize cas d'utilisation et une seule recette"],
], [46, 54], "sm")

# ── Partie A ─────────────────────────────────────────────────────────
w('<div class="part">Partie A<br><span>Cahier fonctionnel</span></div>')
h1("2. Contexte et objectif")
p("Les établissements coordonnent aujourd'hui programmes, enseignants, salles et emplois du temps avec des tableurs et des documents manuels. EduPlan est une plateforme SaaS destinée à plusieurs organisations d'enseignement. Le Groupe Marie-Albert en est le pilote ; son organisation n'est imposée à aucun autre client.")
p("<b>Objectif du MVP</b> : un cycle complet, de la création d'une organisation à la publication d'emplois du temps sans conflit, y compris sur des périodes libres, puis leur modification maîtrisée.")
h1("3. Acteurs")
table(["Acteur", "Peut", "Ne peut pas"], [
    ["Super Admin EduPlan", "Créer, suspendre, clôturer un client ; attribuer domaine et modules ; suivre le provisionnement", "Modifier les données pédagogiques d'un client"],
    ["Administrateur du client", "Configurer identité, arborescence, calendriers, utilisateurs et règles", "Sortir de son organisation ; supprimer ou déplacer la racine"],
    ["Responsable d'unité", "Gérer son sous-arbre : programmes, promotions, affectations", "Agir hors de son sous-arbre"],
    ["Planificateur", "Importer, préparer les campagnes, générer, ajuster, soumettre", "Publier sans les approbations requises"],
    ["Approbateur", "Approuver, refuser avec motif, publier s'il y est habilité", "Modifier directement un planning officiel"],
    ["Enseignant", "Déclarer disponibilités, préférences et absences ; consulter ; demander un changement", "Voir un brouillon ; modifier un planning"],
    ["Apprenant", "Consulter le planning publié de ses groupes", "Voir les autres groupes ou un brouillon"],
], [18, 46, 36])
h1("4. Périmètre")
table(["Inclus au MVP", "Après le MVP"], [
    ["Client, groupe racine, sous-domaine, logo et couleurs", "Domaines personnalisés, thèmes versionnés, facturation SaaS"],
    ["Arborescence libre, capacités, rôles et périmètres", "Authentification externe avancée"],
    ["Maquettes, promotions, groupes, cours mutualisés", "Gestion complète des étudiants, examens"],
    ["Enseignants, salles, équipements, indisponibilités, trajets", "Ressources humaines"],
    ["Calendriers hérités, périodes libres, semaines A/B", "Optimisation avancée multi-campus"],
    ["Import Excel, génération, édition, approbation, publication, exports PDF et CSV", "Connecteurs ERP et SIS"],
    ["Demandes de changement, rattrapages, constat de réalisation", "Feuilles de présence, paie, finances"],
], [50, 50])
note("Les écrans Présences et Rémunération des maquettes sont des démonstrations de la suite : ils n'engagent pas le MVP. Le constat « séance faite / non faite » est inclus, car il protège l'historique.")
h1("5. Règles métier")
table(["N°", "Règle", "Garantie par"], [
    ["RG-01", "Un client possède une seule racine, ni déplaçable, ni supprimable, ni archivable.", "SQL"],
    ["RG-02", "La hiérarchie n'impose aucun ordre. Programmes, lieux et groupes ne sont pas des nœuds.", "Modèle"],
    ["RG-03", "Un semestre de maquette est relatif ; une ouverture le relie à une promotion et à une période réelle.", "SQL"],
    ["RG-04", "Une maquette publiée est figée ; elle se réutilise l'année suivante sans copie.", "SQL"],
    ["RG-05", "Un besoin existe sans enseignant ; le diagnostic le signale.", "SQL et service"],
    ["RG-06", "Un besoin correspond à une même séance pour tous ses groupes. Deux TD distincts sont deux besoins.", "Modèle"],
    ["RG-07", "Un cours mutualisé couvre plusieurs ouvertures, avec des exigences de même matière et de même modalité.", "SQL"],
    ["RG-08", "Les groupes élémentaires d'une promotion sont disjoints. Un cours réserve tous ceux qu'il réunit.", "Service (disjonction), SQL (réservation)"],
    ["RG-09", "L'affectation fixe l'enseignant. Le solveur choisit le créneau et la salle.", "Solveur"],
    ["RG-10", "La capacité requise vient de l'effectif des groupes, jamais de la matière.", "Service et solveur"],
    ["RG-11", "Un enseignant, une salle ou un groupe élémentaire n'a jamais deux occupations officielles au même moment, même entre deux campagnes.", "SQL"],
    ["RG-12", "Une absence, une maintenance ou une fermeture est toujours enregistrable. Elle interdit toute nouvelle publication sur la plage et signale les séances déjà publiées.", "SQL et service"],
    ["RG-13", "Une indisponibilité ne devient effective qu'une fois les séances concernées déplacées ou annulées.", "SQL"],
    ["RG-14", "Règle de calendrier : le site prime, puis le nœud le plus proche, puis la racine. À portée égale, la priorité départage.", "Service"],
    ["RG-15", "Un cycle est hebdomadaire ou de n semaines, avec une semaine d'origine explicite. Les semaines fermées comptent dans l'alternance.", "SQL (dates)"],
    ["RG-16", "Une séance garde la même identité d'une version à l'autre.", "SQL"],
    ["RG-17", "Une version publiée est figée. Tout changement passe par une nouvelle version.", "SQL"],
    ["RG-18", "La publication exige toutes les approbations, aucun conflit bloquant, un enseignant, une salle (sauf cours à distance) et un groupe par séance.", "SQL"],
    ["RG-19", "Une version préparée sur une base remplacée entre-temps ne peut pas être publiée.", "SQL"],
    ["RG-20", "Une séance passée ou constatée n'est ni modifiée, ni retirée, ni ajoutée rétroactivement.", "SQL"],
    ["RG-21", "Un rattrapage peut exister sans séance d'origine ; il porte un besoin et suit les mêmes contrôles.", "SQL"],
    ["RG-22", "Un refus est motivé ; toute décision est signée et datée.", "SQL"],
    ["RG-23", "Un même fichier n'est appliqué qu'une fois ; chaque ligne rejetée est expliquée.", "SQL et service"],
    ["RG-25", "Rien n'est planifié avant la date d'effet d'une campagne. Le volume restant déduit ce qui a été assuré hors EduPlan et les séances officielles antérieures, qui sont reprises telles quelles. Si la période a commencé, la date d'effet doit être future.", "SQL et service"],
    ["RG-24", "Un utilisateur ne peut pas accorder un droit hors de son propre périmètre.", "Service"],
], [9, 66, 25])
h1("6. Parcours")
steps = [("Super Admin", "crée le client"), ("Partenaire", "structure, calendrier"), ("Pédagogie", "maquettes, groupes"), ("Ressources", "enseignants, salles"), ("Campagne", "diagnostic, calcul"), ("Approbation", "un ou deux niveaux"), ("Publication", "différentielle")]
fig(70, "".join(box(4 + i * 103, 12, 92, 46, list(s)) + (arrow(96 + i * 103, 35, 106 + i * 103, 35) if i < 6 else "") for i, s in enumerate(steps)), "Figure 1 — De la création du client à la publication")
h2("6.1 Vie d'une indisponibilité")
p("Un enseignant malade doit pouvoir le déclarer, même s'il a cours demain. L'absence passe donc par deux états :")
ol("<b>Déclarée</b> : enregistrée immédiatement. Aucune publication ne peut plus placer l'enseignant sur la plage ; les séances déjà publiées sont signalées.",
   "<b>Effective</b> : possible dès que ces séances ont été déplacées, confiées à un remplaçant ou annulées, puis republiées. La plage occupe alors le registre officiel.",
   "<b>Annulée</b> : la ressource redevient libre.")
h2("6.2 Vie d'un changement après publication")
ol("Demande motivée : déplacer, annuler, remplacer, rattraper ou ajouter.",
   "Approbation par les rôles prévus ; un refus clôt la demande avec son motif.",
   "Création d'une version de travail à partir de la version officielle.",
   "Ajustement, contrôle, approbation, puis publication différentielle.",
   "La demande passe à « appliquée » et garde le lien vers la version qui l'applique.")
h1("7. Cas d'utilisation")
UC = [
    ("UC-01", "Créer un client", "Super Admin", "Nom d'hôte disponible", "Saisir identité, sous-domaine, fuseau et premier administrateur ; créer la base, migrer, créer la racine ; contrôler ; inviter", "Nom d'hôte pris ; migration en échec ; reprise sur la même clé d'idempotence", "Client prêt, une seule base active, une seule racine"),
    ("UC-02", "Construire et réorganiser l'arborescence", "Administrateur", "Droit sur le sous-arbre", "Créer types et nœuds ; déplacer après simulation des impacts ; archiver", "Cycle ; code en double ; nœud racine ; version périmée", "Arbre à jour et historisé"),
    ("UC-03", "Gérer utilisateurs et droits", "Administrateur", "Compte actif", "Inviter ; attribuer rôle et sous-arbre ; visualiser la portée ; révoquer", "Droit hors de son périmètre ; invitation expirée", "Accès borné, audité, révocable"),
    ("UC-04", "Configurer les calendriers", "Administrateur, planificateur", "Entité ou site choisi", "Créer créneaux, pauses, jours fériés, vacances ; prévisualiser les jours ouverts et l'origine de chaque règle", "Plages qui se chevauchent ; règle sans jour ouvert", "Calendrier applicable"),
    ("UC-05", "Définir une maquette", "Responsable pédagogique", "Programme et niveaux existants", "Créer version, semestres, UE, matières et exigences ; publier", "Donnée manquante ; modification d'une version publiée", "Maquette figée et réutilisable"),
    ("UC-06", "Ouvrir une promotion et créer ses groupes", "Responsable pédagogique", "Maquette publiée", "Créer promotion, ouverture, groupes élémentaires et groupes de cours", "Niveau, année ou maquette incohérents", "Promotion planifiable"),
    ("UC-07", "Gérer enseignants et salles", "Gestionnaire", "Droit sur l'unité", "Saisir fiches, qualifications, charges, équipements, trajets", "Code ou matricule en double", "Ressources réservables"),
    ("UC-08", "Déclarer disponibilités et absences", "Enseignant, responsable", "Enseignant reconnu", "Saisir créneaux, préférences, absences ; suivre les séances touchées", "Dates invalides ; séances publiées sur la plage (absence enregistrée, traitement demandé)", "Indisponibilité prise en compte"),
    ("UC-09", "Importer un fichier Excel", "Gestionnaire", "Modèle choisi", "Téléverser, apparier, prévisualiser, corriger, appliquer en tout ou partie", "Doublon ; référence inconnue ; fichier déjà appliqué", "Import tracé ligne par ligne"),
    ("UC-10", "Créer une campagne", "Planificateur", "Période et ressources prêtes", "Choisir période, phases, périmètre, contraintes ; figer les groupes", "Aucun groupe ; période fermée", "Campagne et besoins prêts"),
    ("UC-11", "Diagnostiquer", "Planificateur", "Campagne créée", "Lister besoins sans enseignant, salles incompatibles, charges et trous", "Problème bloquant", "Liste d'actions ordonnée"),
    ("UC-12", "Générer des propositions", "Planificateur", "Diagnostic acceptable", "Lancer le calcul ; comparer les propositions", "Impossible ; délai atteint ; couverture partielle", "0 à n versions reliées au calcul"),
    ("UC-13", "Ajuster une version", "Planificateur", "Version en brouillon", "Déplacer, verrouiller, changer de salle ; recontrôler", "Conflit manuel ; surcharge", "Brouillon cohérent ou conflits listés"),
    ("UC-14", "Approuver et publier", "Approbateur", "Version soumise", "Décider par étape ; publier", "Refus ; approbation manquante ; version périmée ; conflit officiel", "Version officielle figée"),
    ("UC-15", "Modifier, rattraper, constater", "Enseignant, planificateur", "Version publiée", "Demander ; approuver ; appliquer ; constater la réalisation", "Conflit ; refus ; séance passée", "Nouvelle version ; historique intact"),
    ("UC-16", "Consulter et exporter", "Enseignant, apprenant", "Accès valide", "Choisir la période ; consulter ; exporter en PDF ou CSV", "Groupe non autorisé ; rien de publié", "Version officielle seule affichée"),
]
for c, t, a, pre, nom, alt, post in UC:
    w(f'<table class="uc"><colgroup><col style="width:24%"><col></colgroup><thead><tr><th colspan="2">{c} — {e(t)}</th></tr></thead><tbody>' + "".join(f"<tr><td>{k}</td><td>{e(v)}</td></tr>" for k, v in (("Acteur", a), ("Précondition", pre), ("Déroulé", nom), ("Échecs et alternatives", alt), ("Résultat", post))) + "</tbody></table>")
h1("8. Écrans du MVP")
table(["Espace", "Contenu", "Cas"], [
    ["Super Admin", "Clients, provisionnement, domaines, modules", "UC-01"],
    ["Établissement", "Identité, arborescence, utilisateurs, calendriers", "UC-02 à 04"],
    ["Pédagogie", "Maquettes, promotions, groupes, besoins", "UC-05, 06"],
    ["Ressources", "Enseignants, disponibilités, sites, bâtiments, étages, salles, imports", "UC-07 à 09"],
    ["Planification", "Campagne, diagnostic, propositions, calendrier, comparaison", "UC-10 à 13"],
    ["Validation", "File d'approbation, motifs, publication, historique", "UC-14"],
    ["Exploitation", "Suivi du jour, demandes, rattrapages, constats", "UC-15"],
    ["Lecture", "Planning publié, mobile, exports", "UC-16"],
], [20, 60, 20])
h1("9. Exigences non fonctionnelles")
note("Les valeurs ci-dessous sont des cibles <b>proposées</b>, à confirmer avec le pilote puis à mesurer.")
table(["Domaine", "Exigence", "Cible proposée"], [
    ["Performance", "Lecture d'une semaine de planning", "p95 inférieur à 500 ms"],
    ["Performance", "Publication d'un changement isolé", "Moins de 5 s pour 32 000 séances"],
    ["Solveur", "Campagne pilote", "Première solution en moins de 10 min"],
    ["Continuité", "Perte de données maximale (RPO) et durée de reprise (RTO)", "RPO 15 min ; RTO 4 h"],
    ["Disponibilité", "Heures ouvrées", "99,5 %"],
    ["Sécurité", "Isolation entre clients, contrôle serveur à chaque opération, double authentification des administrateurs", "Tests négatifs à chaque livraison"],
    ["Accessibilité", "Clavier, libellés, contrastes, erreurs explicites, mobile", "WCAG 2.2 niveau AA"],
    ["Langue et heure", "Français d'abord ; instants en UTC, affichage au fuseau du site", "—"],
    ["Données personnelles", "Accès minimal, durée de conservation, export, effacement", "Revue juridique avant production"],
], [18, 52, 30])

# ── Partie B ─────────────────────────────────────────────────────────
w('<div class="part">Partie B<br><span>Cahier technique</span></div>')
h1("10. Architecture")
fig(230, box(270, 6, 180, 40, ["Navigateur", "Next.js, TypeScript"]) + arrow(360, 46, 360, 72, "") + box(230, 74, 260, 46, ["API Django / DRF", "monolithe modulaire, contexte client vérifié"]) + arrow(230, 97, 170, 97) + box(10, 74, 160, 46, ["Base centrale", "clients, domaines, identités"], G, GS) + arrow(490, 97, 550, 97) + box(552, 74, 160, 46, ["Redis, Celery", "tâches, solveur CP-SAT"], O, OS) + arrow(310, 120, 200, 166) + arrow(360, 120, 360, 166) + arrow(632, 120, 520, 166) + box(110, 168, 180, 46, ["Base du client A", f"{NT['tenant']} tables"], G, GS) + box(310, 168, 180, 46, ["Base du client B", "même schéma"], G, GS) + box(510, 168, 180, 46, ["Stockage objet", "logos, imports, exports"], O, OS), "Figure 2 — Composants et bases")
ul("<b>Une base PostgreSQL par client</b>, une base centrale. Les FK n'existent qu'à l'intérieur d'une base ; les identités centrales sont des UUID contrôlés par l'application.",
   "<b>Isolation</b> : un rôle SQL par client, sans droit de connexion aux autres bases (test T14). Le nom d'hôte désigne un candidat, jamais une autorisation : session, adhésion active et droit local sont vérifiés à chaque requête et dans chaque tâche Celery.",
   "<b>Premiers clients créés par script.</b> Le choix d'une base partagée avec RLS reste ouvert au-delà de quelques dizaines de clients, après tests à 10, 50 et 100 bases.",
   "<b>Pas de microservices</b> au MVP. Le solveur tourne dans des workers séparés, bornés en durée et en mémoire.")
h1("11. Conventions")
table(["Marque", "Sens"], [
    ["PK, FK → table, NN", "Clé primaire ; clé étrangère et sa cible ; non nul"],
    ["Unique, Unique … si", "Unicité ; unicité partielle, sous condition"],
    ["Colonnes communes", "<code>created_at</code> et <code>updated_at</code> existent sur toutes les tables sauf celles à clé composite"],
    ["Suppression", "RESTRICT par défaut ; CASCADE signalé par « cascade », réservé aux lignes de composition"],
    ["Index des FK", "Chaque FK est indexée, sauf si une clé ou unicité commence déjà par elle"],
    ["Durées", "Minutes entières. Montants futurs en NUMERIC"],
    ["Temps", "Instants en <code>timestamptz</code> ; intervalles [début, fin) ; récurrences en heure locale avec fuseau IANA"],
    ["Identités centrales", "<code>global_user_id</code>, <code>created_by</code>… : UUID sans FK, vérifiés par l'application"],
], [26, 74])


def dico(db):
    sec = None
    for t in DB[db]:
        if t["sec"] != sec:
            sec = t["sec"]
            h2(sec)
        rows = []
        for c in t["cols"]:
            k = []
            if c["pk"]:
                k.append("PK")
            elif not c["null"]:
                k.append("NN")
            if c["fk"]:
                k.append(f"FK → {c['fk'][0]}" + (f".{c['fk'][1]}" if c["fk"][1] != "id" else "") + (" cascade" if c["cascade"] else ""))
            if c["default"] is not None and c["default"] != "now":
                k.append("défaut " + c["default"])
            elif c["default"] == "now":
                k.append("défaut now()")
            if c["check"]:
                k.append("CK " + c["check"])
            role = e(c["role"])
            if c["enum"]:
                role += f'<br><span class="enum">{e(" / ".join(c["enum"]))}</span>'
            rows.append([f"<code>{c['name']}</code>", e(c["type"]), e(" ; ".join(k)), role])
        w(f'<div class="tb"><h4>{t["name"]}</h4><p class="pp">{e(t["purpose"])}</p>')
        table(["Attribut", "Type", "Clé et contrainte", "Rôle"], rows, [23, 14, 30, 33], "dic")
        rules = [f"<code>{e(s)}</code> : {e(y)}" for s, y in t["checks"]]
        rules += [("<b>Unique</b> " if k == "u" else "Index " if k == "i" else "Index GiST ") + f"<code>({e(c)})</code>" + (f" si <code>{e(wh)}</code>" if wh else "") + f" : {e(y)}" for k, c, wh, y in t["idx"]]
        if rules:
            w('<ul class="rules">' + "".join(f"<li>{r}</li>" for r in rules) + "</ul>")
        w("</div>")


h1(f"12. Dictionnaire — base centrale ({NT['control']} tables)")
p("Elle porte les clients, les domaines, les identités, l'emplacement des bases et les droits commerciaux. Elle ne contient aucune donnée pédagogique.")
dico("control")
h1(f"13. Dictionnaire — base cliente ({NT['tenant']} tables)")
p("Ce schéma est identique pour tous les clients.")
dico("tenant")
h1("14. Règles exécutées par la base")
table(["Règle", "Ce qu'elle garantit", "Tests"], [
    ["R1", "Création automatique d'une ressource réservable par enseignant, salle et groupe élémentaire", "H01"],
    ["R2", "Arbre sans cycle ; racine ni déplacée ni supprimée", "T11"],
    ["R3", "Contenu d'une maquette publiée figé", "H22"],
    ["R4", "Besoin, exigence et ouverture : même matière, même modalité, même semestre", "H09, H10"],
    ["R5", "Besoin « prêt » : au moins une couverture et un groupe, tous dans les promotions couvertes", "H13, H14"],
    ["R6", "Phase incluse dans sa période", "T04b"],
    ["R7", "Contenu d'une version publiée ou remplacée figé (contrôle par lot)", "T23"],
    ["R8", "Transitions d'état d'une version ; publication réservée à la procédure", "T22, H28"],
    ["R9", "Placement, séance et série de la même campagne et de la même version", "H23"],
    ["R10", "Registre : horaire conforme, aucune indisponibilité, libération irréversible", "H05, H07, T07"],
    ["R11", "Une indisponibilité effective occupe le registre ; annulée, elle le libère", "T07"],
    ["R12", "Journaux en ajout seul", "H24"],
    ["R14", "Date d'effet dans la période de la campagne", "H34, H35"],
    ["R13", "Composition d'un groupe figée tant qu'une version officielle l'utilise", "H30"],
    ["D1", "Le rôle applicatif n'écrit ni le registre officiel ni les publications", "H27 à H29"],
    ["F1", "<code>expand_series</code> : dates d'une série, A/B ou n semaines, hors fermetures", "T03, T15"],
    ["F2", "<code>version_resources</code> : ressources voulues, groupes élémentaires compris", "H06, T17"],
    ["F3", "<code>publish_version</code> : publication différentielle et atomique", "T08, T18 à T21"],
    ["F4", "<code>fork_version</code> : version de travail, identités conservées", "T24"],
], [9, 72, 19])
h2("14.1 Ce que la base ne garantit pas")
p("Ces contrôles relèvent des services Django et du solveur, avec leurs propres tests :")
ul("disjonction réelle des groupes élémentaires, puisque les apprenants ne sont pas gérés au MVP ;",
   "capacité, type de salle, équipements, temps de trajet, charge maximale et disponibilités hebdomadaires ;",
   "résolution de l'héritage des calendriers et conversion des fermetures transmises à <code>expand_series</code> ;",
   "somme des minutes placées par rapport au besoin, et des besoins par rapport à la maquette ;",
   "droits par périmètre, capacités des nœuds, règles de types parent-enfant ;",
   "mise à jour de <code>updated_at</code>.")
h1("15. Cycle de vie et publication")
fig(110, box(8, 30, 96, 40, ["brouillon"]) + arrow(104, 50, 144, 50) + box(146, 30, 96, 40, ["soumise"]) + arrow(242, 50, 282, 50) + box(284, 30, 96, 40, ["approuvée"]) + arrow(380, 50, 440, 50, "publish") + box(442, 30, 96, 40, ["publiée"], G, GS) + arrow(538, 50, 598, 50) + box(600, 30, 106, 40, ["remplacée"], G, GS) + arrow(194, 70, 194, 84) + box(146, 84, 96, 24, ["refusée"], O, OS) + arrow(146, 96, 56, 72), "Figure 3 — États d'une version. Les états verts sont figés. Une version soumise ou approuvée peut aussi revenir en brouillon.")
h2("15.1 Déroulé de la publication")
ol("Verrouiller la campagne ; vérifier que la version est approuvée et fondée sur la version officielle actuelle.",
   "Vérifier les approbations, les conflits bloquants et la complétude de chaque séance.",
   "Calculer les réservations voulues, groupes élémentaires compris, et les comparer au registre.",
   "Refuser si une séance passée ou constatée est modifiée, retirée ou ajoutée.",
   "Libérer les réservations disparues, ajouter les nouvelles, <b>conserver les autres</b>.",
   "Si une réservation chevauche une occupation officielle, tout est annulé.",
   "Marquer l'ancienne version « remplacée », écrire le journal et l'événement sortant, valider.")
h2("15.2 Mesures")
table(["Opération (100 groupes, 32 000 séances, 96 000 réservations)", "Durée mesurée"], [
    ["Première publication, 96 000 réservations ajoutées", f"{B['PUB1']['timing'] / 1000:.1f} s".replace(".", ",")],
    ["Copie de la version officielle en version de travail", f"{B['FORK']['timing'] / 1000:.1f} s".replace(".", ",")],
    ["Publication d'un rattrapage : 96 000 conservées, 0 libérée, 3 ajoutées", "1 à 3 s selon les exécutions"],
    ["Recherche de conflit sur une ressource", "environ 1 ms"],
], [72, 28])
note("Mesures sur un poste de développement, jeu fictif, sans concurrence. La copie et la première publication se lancent en tâche asynchrone. Une version contient toutes ses séances : purger les brouillons abandonnés.")
h1("16. Solveur CP-SAT")
table(["Élément", "Contrat"], [
    ["Entrées", "Besoins prêts, groupes élémentaires, enseignants confirmés, salles compatibles, calendrier effectif, indisponibilités, charges, trajets, séances verrouillées, réservations officielles des autres campagnes, contraintes et poids"],
    ["Décisions", "Découpage du volume en séances entre durée minimale et maximale ; créneau ; salle. L'enseignant est fixé"],
    ["Contraintes fortes", "Aucun chevauchement d'enseignant, de salle ou de groupe ; calendrier ; capacité ; type et équipements ; charge maximale ; trajets ; verrous ; volume"],
    ["Contraintes souples", "Préférences, trous, équilibre, priorités de salle, stabilité par rapport à la version officielle"],
    ["Mode relâché", "Si tout placer est impossible : volume non placé, pénalisé et listé par besoin"],
    ["Sorties", "État optimal, feasible, infeasible ou unknown ; 0 à n versions ; couverture ; score ; conflits"],
    ["Explication", "Diagnostic préalable, puis hypothèses ciblées. Aucun noyau minimal n'est promis"],
    ["Reproductibilité", "Entrées figées, empreinte, version du modèle, limite de temps, clé d'idempotence"],
    ["Périodes longues", "Résoudre une semaine type par cycle, puis développer ; périodes libres par phases"],
], [20, 80])
p("<b>Prototype réalisé</b> : 80 groupes et 1 080 séances par cycle placés en 2 min 26 sur jeu fictif, sans violation ; 120 groupes incomplets en 7 minutes. Pas de 15 minutes, séances de 1 h à 2 h. Reste à mesurer sur des données pseudonymisées de Marie-Albert.")
h1("17. API")
table(["Action", "Route", "Contrôles"], [
    ["Créer un client", "POST /control/v1/tenants", "Super Admin, clé d'idempotence"],
    ["Arborescence", "POST, PATCH /api/v1/nodes", "Périmètre, capacité, verrou optimiste"],
    ["Invitations et droits", "POST /api/v1/invitations, /role-assignments", "Jamais au-delà de son périmètre"],
    ["Calendrier effectif", "GET /api/v1/calendars/effective", "Origine de chaque règle renvoyée"],
    ["Maquettes", "POST /api/v1/program-versions/{id}/publish", "Maquette complète"],
    ["Besoins", "POST /api/v1/demands, /demands/{id}/ready", "R4 et R5"],
    ["Indisponibilités", "POST /api/v1/resource-blocks", "Propriétaire ou responsable ; liste des séances touchées"],
    ["Imports", "POST /api/v1/imports, /imports/{id}/apply", "Prévisualisation obligatoire"],
    ["Diagnostic", "GET /api/v1/campaigns/{id}/diagnostic", "Périmètre"],
    ["Calcul", "POST /api/v1/campaigns/{id}/runs", "Asynchrone, plafonné, idempotent"],
    ["Versions", "POST /api/v1/versions/{id}/fork, /submit", "État et droits"],
    ["Décision", "POST /api/v1/approval-steps/{id}/decide", "Rôle attendu, motif si refus"],
    ["Publication", "POST /api/v1/versions/{id}/publish", "planning.publish sur le périmètre"],
    ["Changements", "POST /api/v1/change-requests", "Motif"],
    ["Constat", "POST /api/v1/sessions/{id}/execution", "Responsable ou enseignant concerné"],
    ["Lecture", "GET /api/v1/timetables", "Version publiée seule, groupes autorisés"],
], [22, 44, 34])
p("Erreurs : <code>409</code> pour un conflit de réservation (SQLSTATE 23P01) ou une version périmée, <code>422</code> pour une règle métier (P0001, 23514), <code>403</code> pour un droit. Aucune route n'accepte un identifiant de client comme preuve d'autorisation.")
h1("18. Exploitation")
ul("<b>Migrations</b> : un seul historique Django, appliqué base par base (pilote, lots, contrôle), selon le cycle Expand – Migrate – Contract. <code>schema_deployments</code> suit l'avancement ; <code>django_migrations</code> fait foi.",
   "<b>Triggers et exclusions</b> : posés par <code>RunSQL</code> ; un test vérifie que le schéma migré est identique au schéma de référence.",
   "<b>Sauvegardes</b> : WAL et restauration à un instant donné pour le serveur, export par client ; restauration testée régulièrement.",
   "<b>Connexions</b> : ouvertes à la demande ; PgBouncer après mesure.",
   "<b>Suivi</b> : p95 de l'API, durée des calculs, files, migrations en échec, erreurs 23P01, stockage par client.",
   "<b>Suppression d'un client</b> : archivage, export, délai, validation humaine ; jamais de DROP DATABASE automatique.")
h1("19. Extensions")
table(["Module", "S'appuie sur", "Ajoute"], [
    ["Étudiants", "Promotions, groupes élémentaires", "Dossiers, inscriptions ; remplace <code>student_group_access</code>"],
    ["Présences", "<code>session_identities</code>", "Feuilles, pointages, justificatifs"],
    ["Paie", "Séances constatées, heures approuvées", "Contrats, taux, clôtures"],
    ["Finances", "Étudiants, programmes", "Factures, paiements, écritures"],
    ["Examens", "Maquettes, promotions", "Évaluations, résultats"],
    ["RH", "Enseignants, rattachements", "Contrats"],
], [16, 42, 42])
p("Chaque module a ses tables, migrations et permissions. Il échange par événements versionnés (outbox, réception dédupliquée), sans FK entre bases ni écriture dans les tables d'un autre module.")

# ── Partie C ─────────────────────────────────────────────────────────
w('<div class="part">Partie C<br><span>Recette et décisions</span></div>')
h1("20. Recette exécutée")
p(f"Résultat : <b>{NOK} tests sur {NR} conformes</b> sur PostgreSQL {e(RES['version'])}. Un refus ne compte que s'il vient d'une contrainte ou d'une règle de la base ; une erreur de test est un échec. Commande : <code>python sql/run_tests.py --bench</code> (base jetable, supprimée à la fin).")
for pre, title in (("T", "20.1 Scénarios métier"), ("H", "20.2 Tentatives de contournement"), ("C", "20.3 Base centrale")):
    h2(title)
    table(["N°", "Scénario", "Attendu", "Obtenu"], [[r["code"], e(r["title"]), {"accepte": "Accepté", "refuse": "Refusé"}[r["expect"]], ("✔ " if r["ok"] else "✘ ") + {"accepte": "Accepté", "refuse": "Refusé"}.get(r["got"], r["got"])] for r in RES["results"] if r["code"][0] == pre], [9, 63, 14, 14])
h2("20.4 Recette restant à faire")
ul("Solveur : données réelles du pilote, explications jugées par un planificateur.",
   "Héritage des calendriers sur deux sites, avec exceptions.",
   "Isolation applicative : URL, jeton, cache, tâches ; deux clients réels.",
   "Provisionnement interrompu puis repris ; migration de 30 bases avec échec au milieu.",
   "Import Excel du pilote ; exports ; accessibilité ; restauration d'un client.",
   "Validation métier par un planificateur de Marie-Albert.")
h1("21. Décisions prises dans cette version")
note("Décisions prises pour lever les contradictions de la V3.2. Elles sont à confirmer ; en changer une demande de modifier le schéma et ses tests.")
table(["N°", "Décision", "Raison"], [
    ["D-01", "Document et dictionnaire générés depuis le schéma testé", "Le texte et le SQL ne divergent plus"],
    ["D-02", "Publication différentielle, version complète", "Coût limité au changement ; lecture simple d'une version"],
    ["D-03", "Identité stable séparée du placement", "Présences et paie survivent aux republications"],
    ["D-04", "Réalisation constatée sur l'identité, pas sur la version", "Une version publiée reste figée"],
    ["D-05", "Une seule table d'indisponibilité, à deux temps", "Une absence urgente doit toujours s'enregistrer"],
    ["D-06", "Groupes élémentaires réservés par la publication", "Aucun oubli possible"],
    ["D-07", "Un besoin vaut une séance commune ; mutualisation par couvertures", "Règle unique, sans mode à choisir"],
    ["D-08", "Récurrence portée par la série", "Figée avec la version"],
    ["D-09", "Accès apprenant par groupe élémentaire seulement", "Une seule table, un seul contrôle"],
    ["D-10", "Semaines fermées comptées dans l'alternance A/B", "L'alternance reste prévisible ; à confirmer avec le pilote"],
    ["D-12", "Date d'effet par campagne", "Démarrer ou recalculer en cours de semestre sans toucher au passé"],
    ["D-11", "Composition d'un groupe publié figée", "Le registre reste exact"],
], [9, 50, 41])
h1("22. Points à trancher avec le pilote")
table(["Question", "Défaut proposé", "Conséquence"], [
    ["Nombre de clients à 12 et 36 mois", "Quelques dizaines", "Au-delà : étudier la base partagée avec RLS"],
    ["Niveaux d'approbation", "Deux pour une publication, un pour un changement", "Paramétrage des étapes"],
    ["Durée et granularité des séances", "Pas de 30 min, de 1 h à 2 h", "Taille du calcul"],
    ["Alternance pendant les vacances", "Les semaines comptent", "Règle de F1"],
    ["Séances d'un enseignant absent", "Traitées par le planificateur", "Processus de remplacement"],
    ["Cours à plusieurs enseignants", "Un principal, des assistants", "Charge et paie futures"],
    ["Enseignant partagé entre deux clients", "Non géré", "Alerte externe à concevoir"],
    ["Invitation des apprenants", "Par courriel et groupe", "Qualité des listes"],
    ["Hébergement, conservation, protection des données", "Revue juridique", "Bloquant pour la production"],
], [36, 34, 30])
h1("23. Plan de réalisation")
table(["Étape", "Livrable", "Sortie"], [
    ["0. Solveur", "Prototype CP-SAT (fait sur jeux fictifs) puis données pseudonymisées", "Mesures et limites documentées"],
    ["1. Schéma", "Migrations Django fidèles au schéma de référence", f"{NR} tests verts sur le schéma migré"],
    ["2. Socle", "Client, domaine, base, racine, invitations, droits", "Deux clients isolés"],
    ["3. Configuration", "Arbre, calendriers, maquettes, ressources, imports", "Deux structures différentes sans code propre"],
    ["4. Planification", "Diagnostic, calcul, édition, approbation, publication", "Planning officiel sans collision"],
    ["5. Exploitation", "Absences, changements, rattrapages, constats, lecture", "Parcours UC-15 et UC-16 acceptés"],
    ["6. Pilote", "Restauration, charge, sécurité, formation", "Accord de Marie-Albert"],
], [18, 48, 34])
h1("24. Fichiers livrés")
table(["Fichier", "Contenu"], [
    ["<code>sql/01_control.sql</code>", "Base centrale"],
    ["<code>sql/02_tenant.sql</code>", "Base cliente : tables, contraintes, index, règles, fonctions, droits"],
    ["<code>sql/run_tests.py</code>", "Recette rejouable"],
    ["<code>sql/resultats.json</code>", "Résultats cités ici"],
    ["<code>source/schema.dsl</code>, <code>source/rules.sql</code>", "Sources à modifier"],
    ["<code>source/build_doc.py</code>", "Génère ce document"],
], [42, 58])
h1("25. Glossaire")
table(["Terme", "Définition"], [
    ["Client (tenant)", "Organisation isolée, avec sa base"],
    ["Groupe élémentaire", "Plus petit groupe indivisible ; unité de collision"],
    ["Groupe de cours", "Réunion de groupes élémentaires"],
    ["Ouverture", "Semestre de maquette ouvert pour une promotion sur une période"],
    ["Besoin", "Volume à placer, pour une séance commune à ses groupes"],
    ["Couverture", "Lien entre un besoin, une ouverture et une exigence"],
    ["Série", "Séance répétée dans une version"],
    ["Séance", "Identité stable"],
    ["Placement", "Date, heure et ressources d'une séance dans une version"],
    ["Registre officiel", "Occupations réelles, protégées par exclusion SQL"],
], [26, 74])

CSS = """
@page{size:A4;margin:17mm 15mm 16mm;@bottom-left{content:'EduPlan — Cahier des charges consolidé 4.2';font:8pt 'Segoe UI',sans-serif;color:#55627e}@bottom-right{content:counter(page) ' / ' counter(pages);font:8pt 'Segoe UI',sans-serif;color:#55627e}}
@page:first{@bottom-left{content:''}@bottom-right{content:''}}
*{box-sizing:border-box}body{font:9.6pt/1.45 'Segoe UI',Arial,sans-serif;color:#0f1b3d;margin:0}
.cover{height:255mm;display:flex;flex-direction:column;justify-content:center;page-break-after:always}
.cover b.brand{font-size:15pt;color:#1d5ce0;letter-spacing:.04em}.cover h1{font-size:30pt;line-height:1.15;margin:6mm 0 4mm;border:0;padding:0}.cover p{font-size:11.5pt;color:#33415f;max-width:150mm;margin:1.5mm 0}
.cover table{margin-top:14mm;width:140mm}
h1{font-size:16pt;color:#071534;margin:9mm 0 3mm;padding-bottom:1.5mm;border-bottom:1.5pt solid #1d5ce0;break-after:avoid}h2{font-size:12pt;margin:6mm 0 2mm;break-after:avoid}h3{font-size:10.5pt;margin:4mm 0 1mm;break-after:avoid}
p{margin:0 0 2.2mm}ul,ol{margin:0 0 3mm;padding-left:5.5mm}li{margin:.6mm 0}
table{width:100%;border-collapse:collapse;margin:1.5mm 0 4mm;table-layout:fixed;font-size:8.7pt}th{background:#071534;color:#fff;text-align:left;font-weight:600;padding:1.4mm 2mm}td{border-bottom:.5pt solid #d8e0ee;padding:1.2mm 2mm;vertical-align:top;overflow-wrap:anywhere}thead{display:table-header-group}tr{break-inside:avoid}tbody tr:nth-child(even) td{background:#f6f8fc}
code{font:8pt Consolas,monospace;background:#eef3fd;padding:0 .6mm;border-radius:1mm;overflow-wrap:anywhere}
.note{background:#fff6e6;border:.6pt solid #f0c987;border-radius:1.5mm;padding:2mm 3mm}
.part{page-break-before:always;break-after:avoid;background:#071534;color:#b9cffc;padding:9mm 8mm;border-radius:2mm;font-size:11pt}.part span{font-size:22pt;font-weight:700;color:#fff}
.tb{margin-bottom:5mm}h4{font:700 10.5pt Consolas,monospace;color:#1d4ab0;margin:4mm 0 0;break-after:avoid}.pp{margin:.3mm 0 1mm;color:#33415f;break-after:avoid}
.dic{font-size:8.1pt;margin-bottom:1mm}.dic th{background:#e4ecfb;color:#0f1b3d}.dic td:first-child code{background:none;padding:0;font-weight:600}.enum{color:#55627e;font-size:7.6pt}.rules{font-size:8pt;color:#33415f;margin:0}.rules code{font-size:7.5pt}
.sm{font-size:8.1pt}.sm td{padding:.85mm 2mm}.uc{break-inside:avoid}.uc td:first-child{width:34mm;font-weight:600}.uc th{background:#1d4ab0}
figure{margin:3mm 0 5mm;break-inside:avoid}figcaption{font-size:8.5pt;color:#55627e;text-align:center}
.toc{page-break-after:always}.toc a{display:block;color:#0f1b3d;text-decoration:none;padding:.65mm 0}.toc a.l2{padding-left:6mm;color:#55627e;font-size:8.8pt}
"""
toch = "".join(f'<a class="l{l}" href="#{i}">{e(t)}</a>' for l, t, i in toc if l == 1 or t[0].isdigit())
cover = f"""<div class="cover"><b class="brand">EduPlan</b><h1>Cahier des charges consolidé</h1><p>Fonctionnel et technique. Plateforme SaaS de gestion académique et de planification des emplois du temps.</p>
<table><tbody><tr><td>Version</td><td><b>4.2</b>, 24 novembre 2026</td></tr><tr><td>Remplace</td><td>V1 à V4.1</td></tr><tr><td>Statut</td><td>Proposé à validation</td></tr><tr><td>Partenaire pilote</td><td>Groupe Marie-Albert</td></tr><tr><td>Schéma</td><td>{TOT} tables, {NOK} tests sur {NR} conformes, PostgreSQL {e(RES['version'])}</td></tr></tbody></table></div>"""
doc = f'<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>EduPlan — Cahier des charges consolidé 4.2</title><style>{CSS}</style></head><body>{cover}<div class="toc"><h1 style="margin-top:0">Sommaire</h1>{toch}</div>{"".join(out)}</body></html>'
H = os.path.join(HERE, "document.html")
P = os.path.abspath(os.path.join(HERE, "..", "EduPlan_Cahier_des_charges_consolide_V4.2.pdf"))
open(H, "w", encoding="utf-8").write(doc)
edge = os.environ.get("EDGE", r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")
prof = tempfile.mkdtemp(prefix="eduplan_edge_")
subprocess.run([edge, f"--user-data-dir={prof}", "--no-first-run", "--headless=new", "--disable-gpu", "--no-pdf-header-footer", "--generate-pdf-document-outline", f"--print-to-pdf={P}", "file:///" + H.replace("\\", "/").replace(" ", "%20")], check=True, stderr=subprocess.DEVNULL, timeout=120)
for _ in range(60):
    if os.path.exists(P) and os.path.getsize(P):
        break
    time.sleep(1)
time.sleep(2)
shutil.rmtree(prof, ignore_errors=True)
os.remove(H)
print(P, os.path.getsize(P))
