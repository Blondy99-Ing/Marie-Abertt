"""Construit le guide de connexion illustré (guide.html autonome, images intégrées) et README.md.

Les images viennent de capture.mjs (vrais écrans). Relancer les deux après un changement d'interface :
    node docs/guide-connexion/capture.mjs && python docs/guide-connexion/build_guide.py
"""
import base64
import html
from pathlib import Path

HERE = Path(__file__).parent
IMG = HERE / "images"

PARCOURS = [
    {
        "id": "console",
        "titre": "1. Le Super Admin se connecte à la console",
        "qui": "Vous, l'équipe EduPlan : vous gérez les établissements clients.",
        "adresse": "http://control.localhost:3200",
        "compte": "super@eduplan.local",
        "etapes": [
            ("console-1-connexion", "Ouvrez l'adresse de la console et cliquez sur « Se connecter »."),
            ("console-2-keycloak-courriel", "Vous arrivez sur la page Keycloak (fond sombre) : c'est normal, c'est le service qui vérifie les identités. Saisissez le courriel, puis « Connexion »."),
            ("console-3-keycloak-mot-de-passe", "Keycloak demande ensuite le mot de passe. Validez."),
            ("console-4-etablissements", "Vous revenez automatiquement dans la console : la liste des établissements."),
            ("console-5-fiche", "Cliquez sur un établissement pour voir son adresse, ses membres, ses invitations, et le suspendre si besoin."),
        ],
    },
    {
        "id": "creation",
        "titre": "2. Le Super Admin crée un établissement et invite son administrateur",
        "qui": "Une fois par nouveau client.",
        "adresse": "Dans la console : bouton « Nouvel établissement »",
        "compte": None,
        "etapes": [
            ("console-6-creation", "Saisissez le nom (l'identifiant et l'adresse se déduisent seuls), le fuseau et le courriel du futur administrateur. Cliquez sur « Créer »."),
            ("console-7-invitation", "Quelques secondes plus tard l'établissement est prêt. Copiez le lien d'invitation et envoyez-le vous-même à l'administrateur (courriel, WhatsApp…). Il ne s'affiche qu'une fois."),
        ],
    },
    {
        "id": "invitation",
        "titre": "3. L'administrateur invité se connecte pour la première fois",
        "qui": "Le directeur ou le responsable de l'établissement, une seule fois.",
        "adresse": "Le lien reçu, par exemple http://college-demo-du-guide.localhost:3200/invitation/#…",
        "compte": "le courriel invité",
        "etapes": [
            ("invitation-1-mot-de-passe", "Il ouvre le lien : le code est déjà rempli. Il choisit son mot de passe (10 caractères au moins) et clique sur « Rejoindre »."),
            ("invitation-2-connecte", "Il arrive dans l'espace de son établissement. Son compte Keycloak a été créé avec ce mot de passe : les fois suivantes, il se connecte comme au parcours 4."),
        ],
    },
    {
        "id": "etablissement",
        "titre": "4. Le personnel se connecte à son établissement (tous les jours)",
        "qui": "Administrateur, planificateur, responsable pédagogique, direction, enseignant.",
        "adresse": "L'adresse de l'établissement, par exemple http://marie-albert.localhost:3200",
        "compte": "planificateur@eduplan.local (démonstration)",
        "etapes": [
            ("etablissement-1-connexion", "Ouvrez l'adresse de votre établissement : son nom s'affiche. Cliquez sur « Se connecter »."),
            ("etablissement-2-keycloak-courriel", "Même page Keycloak que pour la console : le courriel…"),
            ("etablissement-3-keycloak-mot-de-passe", "…puis le mot de passe."),
            ("etablissement-4-accueil", "Vous êtes dans votre établissement, avec vos données et vos droits."),
            ("etablissement-5-ecran", "Chaque écran relié montre les vraies données (ici l'historique des publications)."),
        ],
    },
]

A_RETENIR = [
    ("Une adresse = un espace.", "control.localhost : la console. marie-albert.localhost : l'établissement Marie-Albert. L'adresse décide de ce que vous voyez, pas le compte."),
    ("Keycloak est la porte commune.", "La page sombre « Connectez-vous à votre compte » est la même partout : elle vérifie qui vous êtes, puis vous renvoie là où vous étiez."),
    ("Un compte n'ouvre que ses espaces.", "Un proviseur ne peut pas entrer dans la console, ni dans un autre établissement : EduPlan refuse avec « Compte non provisionné pour cet espace »."),
    ("Une seule connexion par session.", "Connecté à un établissement, vous ouvrez un autre établissement dont vous êtes membre sans retaper le mot de passe."),
    ("« Utiliser un mot de passe EduPlan »", "Ce lien sert seulement aux anciens comptes, pendant la migration vers Keycloak. Utilisez « Se connecter »."),
    ("http://localhost:3200", "Démonstration sans serveur ni connexion : données fictives, rien n'est enregistré."),
]

COMPTES = [
    ("Console", "http://control.localhost:3200", "super@eduplan.local"),
    ("Groupe Marie-Albert", "http://marie-albert.localhost:3200", "admin@, planificateur@, responsable@, direction@eduplan.local"),
    ("Atelier EduPlan (avec blocages)", "http://atelier.localhost:3200", "les mêmes comptes"),
]


def img64(name: str) -> str:
    return "data:image/jpeg;base64," + base64.b64encode((IMG / f"{name}.jpg").read_bytes()).decode()


def build_html() -> str:
    e = html.escape
    nav = "".join(f'<a href="#{p["id"]}">{e(p["titre"])}</a>' for p in PARCOURS)
    retenir = "".join(f"<li><b>{e(t)}</b> {e(d)}</li>" for t, d in A_RETENIR)
    comptes = "".join(f"<tr><td>{e(n)}</td><td><code>{e(a)}</code></td><td>{e(c)}</td></tr>" for n, a, c in COMPTES)
    parcours = []
    for p in PARCOURS:
        steps = "".join(
            f'<li class="step"><p><span class="n">{i}</span>{e(txt)}</p><img loading="lazy" src="{img64(name)}" alt="{e(txt)}"></li>'
            for i, (name, txt) in enumerate(p["etapes"], 1))
        meta = f'<p class="meta"><b>Qui :</b> {e(p["qui"])}<br><b>Où :</b> <code>{e(p["adresse"])}</code>'
        meta += f'<br><b>Compte :</b> {e(p["compte"])}</p>' if p["compte"] else "</p>"
        parcours.append(f'<section id="{p["id"]}"><h2>{e(p["titre"])}</h2>{meta}<ol class="steps">{steps}</ol></section>')
    flux = """
<svg viewBox="0 0 900 230" role="img" aria-labelledby="ft">
  <title id="ft">Chaque adresse passe par Keycloak puis revient à son espace</title>
  <g font-family="Inter, Segoe UI, sans-serif" font-size="15">
    <rect x="10" y="20" width="230" height="58" rx="10" class="box"/><text x="125" y="46" text-anchor="middle" class="t">control.localhost</text><text x="125" y="66" text-anchor="middle" class="s">Super Admin</text>
    <rect x="10" y="150" width="230" height="58" rx="10" class="box"/><text x="125" y="176" text-anchor="middle" class="t">marie-albert.localhost</text><text x="125" y="196" text-anchor="middle" class="s">Personnel de l'établissement</text>
    <rect x="335" y="80" width="230" height="70" rx="10" class="kc"/><text x="450" y="110" text-anchor="middle" class="tk">Keycloak</text><text x="450" y="132" text-anchor="middle" class="sk">courriel, puis mot de passe</text>
    <rect x="660" y="20" width="230" height="58" rx="10" class="ok"/><text x="775" y="46" text-anchor="middle" class="t">Console</text><text x="775" y="66" text-anchor="middle" class="s">établissements</text>
    <rect x="660" y="150" width="230" height="58" rx="10" class="ok"/><text x="775" y="176" text-anchor="middle" class="t">Espace Marie-Albert</text><text x="775" y="196" text-anchor="middle" class="s">planning, publication…</text>
    <path d="M240 49 L335 100" class="ar"/><path d="M240 179 L335 130" class="ar"/>
    <path d="M565 100 L660 49" class="ar"/><path d="M565 130 L660 179" class="ar"/>
  </g>
</svg>"""
    return f"""<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Se connecter à EduPlan</title>
<style>
:root {{ --ink:#0f1b3d; --muted:#5b6785; --line:#e2e8f3; --bg:#f4f7fc; --card:#fff; --brand:#1d5ce5; --soft:#eaf1ff; --ok:#e7f6ee; --kc:#262a33; }}
@media (prefers-color-scheme: dark) {{ :root:not([data-theme="light"]) {{ --ink:#e8edf8; --muted:#a3aec6; --line:#2a3550; --bg:#0d1426; --card:#141d33; --brand:#6d9bff; --soft:#18264a; --ok:#163326; }} }}
* {{ box-sizing:border-box; }}
body {{ margin:0; background:var(--bg); color:var(--ink); font:16px/1.55 Inter, "Segoe UI", system-ui, sans-serif; }}
html, body {{ overflow-x:hidden; }} main {{ max-width:1040px; min-width:0; margin:0 auto; padding:32px 16px 64px; }}
h1 {{ font-size:2rem; margin:0 0 6px; }} h2 {{ font-size:1.35rem; margin:0 0 8px; }}
.lead {{ color:var(--muted); margin:0 0 24px; max-width:70ch; }}
.card, section {{ min-width:0; overflow-x:auto; background:var(--card); border:1px solid var(--line); border-radius:14px; padding:20px; margin:0 0 20px; }}
nav {{ display:flex; flex-wrap:wrap; gap:8px; margin:0 0 20px; }}
nav a {{ background:var(--soft); color:var(--brand); padding:6px 12px; border-radius:999px; text-decoration:none; font-weight:600; font-size:.9rem; }}
ul.retenir {{ margin:0; padding-left:20px; }} ul.retenir li {{ margin:6px 0; }}
table {{ width:100%; border-collapse:collapse; font-size:.95rem; }} td, th {{ text-align:left; padding:8px; border-top:1px solid var(--line); vertical-align:top; }}
code {{ background:var(--soft); padding:1px 6px; border-radius:6px; font-size:.88em; word-break:break-all; }}
.meta {{ color:var(--muted); margin:0 0 16px; }}
ol.steps {{ list-style:none; margin:0; padding:0; display:grid; gap:22px; }}
.step p {{ margin:0 0 8px; display:flex; gap:10px; align-items:flex-start; }}
.n {{ flex:none; width:28px; height:28px; border-radius:50%; background:var(--brand); color:#fff; display:inline-grid; place-items:center; font-weight:700; font-size:.9rem; }}
.step img {{ width:100%; height:auto; border:1px solid var(--line); border-radius:10px; display:block; }}
svg {{ width:100%; height:auto; }} .box {{ fill:var(--soft); stroke:var(--brand); }} .ok {{ fill:var(--ok); stroke:#2f9e6a; }} .kc {{ fill:var(--kc); }}
.t {{ fill:var(--ink); font-weight:700; }} .s {{ fill:var(--muted); font-size:13px; }} .tk {{ fill:#fff; font-weight:700; }} .sk {{ fill:#c9d1e4; font-size:13px; }}
.ar {{ stroke:var(--muted); stroke-width:2; fill:none; marker-end:url(#m); }}
.note {{ font-size:.85rem; color:var(--muted); }}
</style></head>
<body><main>
<h1>Se connecter à EduPlan</h1>
<p class="lead">Deux portes d'entrée, une même vérification d'identité. Les captures ci-dessous sont les vrais écrans de l'environnement de développement.</p>
<div class="card"><svg width="0" height="0" style="position:absolute"><defs><marker id="m" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10z" fill="#5b6785"/></marker></defs></svg>{flux}</div>
<div class="card"><h2>À retenir</h2><ul class="retenir">{retenir}</ul></div>
<div class="card"><h2>Adresses et comptes de démonstration</h2><table><thead><tr><th>Espace</th><th>Adresse</th><th>Comptes</th></tr></thead><tbody>{comptes}</tbody></table>
<p class="note">Mot de passe de démonstration : celui de <code>backend/tools/demo.py</code>. Prérequis : la pile Docker démarrée (<code>docker compose up -d</code>).</p></div>
<nav aria-label="Parcours">{nav}</nav>
{''.join(parcours)}
<p class="note">Captures réalisées dans Chrome sans interface (1440 × 900) avec <code>docs/guide-connexion/capture.mjs</code>.</p>
</main></body></html>"""


def build_md() -> str:
    out = ["# Se connecter à EduPlan", "", "Deux portes d'entrée, une même vérification d'identité (Keycloak). Captures réelles de l'environnement de développement ; version illustrée autonome : `guide.html`.", "", "## À retenir", ""]
    out += [f"- **{t}** {d}" for t, d in A_RETENIR]
    out += ["", "## Adresses et comptes de démonstration", "", "| Espace | Adresse | Comptes |", "|---|---|---|"]
    out += [f"| {n} | `{a}` | {c} |" for n, a, c in COMPTES]
    out += ["", "Mot de passe de démonstration : celui de `backend/tools/demo.py`."]
    for p in PARCOURS:
        out += ["", f"## {p['titre']}", "", f"**Qui :** {p['qui']}  ", f"**Où :** `{p['adresse']}`" + (f"  \n**Compte :** {p['compte']}" if p["compte"] else ""), ""]
        for i, (name, txt) in enumerate(p["etapes"], 1):
            out += [f"{i}. {txt}", "", f"   ![{txt}](images/{name}.jpg)", ""]
    out += ["", "Régénérer : `node docs/guide-connexion/capture.mjs && python docs/guide-connexion/build_guide.py` (pile démarrée)."]
    return "\n".join(out) + "\n"


(HERE / "guide.html").write_text(build_html(), encoding="utf-8")
(HERE / "README.md").write_text(build_md(), encoding="utf-8")
print("guide.html", round((HERE / "guide.html").stat().st_size / 1e6, 2), "Mo ; README.md")
