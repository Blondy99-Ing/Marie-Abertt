/**
 * Le parcours EduPlan, dans l'ordre où un établissement le traverse.
 * Chaque écran référence les maquettes d'origine (slugs → /maquettes/<slug>.webp).
 */

export type PhaseId = "configuration" | "ressources" | "planification" | "exploitation";

export interface Phase {
  id: PhaseId;
  label: string;
  description: string;
}

export const PHASES: Phase[] = [
  {
    id: "configuration",
    label: "Configuration",
    description:
      "Mise en service de l'établissement : identité, organisation, pédagogie, infrastructures, règles.",
  },
  {
    id: "ressources",
    label: "Ressources pédagogiques",
    description: "Matières, enseignants, disponibilités et affectations.",
  },
  {
    id: "planification",
    label: "Planification",
    description: "Campagne, diagnostic, propositions d'emplois du temps, validation et publication.",
  },
  {
    id: "exploitation",
    label: "Exploitation quotidienne",
    description: "Suivi des cours, absences, rattrapages et présences.",
  },
];

export interface Mockup {
  slug: string;
  title: string;
  /** Nom du fichier PNG d'origine dans MAQUETTE/. */
  source: string;
}

export interface Screen {
  href: string;
  title: string;
  phase: PhaseId;
  summary: string;
  mockups: Mockup[];
  /** Écran absent des maquettes, ajouté pour garder le parcours continu. */
  inferred?: boolean;
}

export const SCREENS: Screen[] = [
  {
    href: "/configuration/identite/",
    title: "Identité de l'établissement",
    phase: "configuration",
    summary: "Étape 1 : nom, code, pays, fuseau horaire et année académique de départ.",
    mockups: [],
    inferred: true,
  },
  {
    href: "/configuration/organisation/",
    title: "Organisation (arborescence)",
    phase: "configuration",
    summary:
      "Étape 2 : construire la structure en arbre — groupe, campus, facultés, départements, filières — ajouter, déplacer, archiver.",
    mockups: [
      { slug: "organisation-arbre", title: "Arborescence et détails de l'entité", source: "Configuration de l’organisation EduPlan.png" },
      { slug: "organisation-types", title: "Menu « Ajouter un sous-groupe »", source: "Configuration académique EduPlan en français.png" },
      { slug: "organisation-ajout", title: "Fenêtre d'ajout d'un sous-groupe", source: "Interface EduPlan _ ajout d’un sous-groupe.png" },
      { slug: "organisation-deplacer", title: "Déplacer une filière", source: "Déplacer une filière dans EduPlan.png" },
    ],
  },
  {
    href: "/configuration/pedagogie/",
    title: "Organisation pédagogique",
    phase: "configuration",
    summary: "Étape 3 : années académiques, niveaux, classes et groupes TD/TP d'une filière.",
    mockups: [
      { slug: "pedagogie", title: "Organisation pédagogique d'une filière", source: "Configuration pédagogique EduPlan en français.png" },
    ],
  },
  {
    href: "/configuration/infrastructures/",
    title: "Infrastructures : étages et salles",
    phase: "configuration",
    summary: "Étape 4 : campus, bâtiments, étages, salles, équipements et plan de l'étage.",
    mockups: [
      { slug: "infrastructures-etage", title: "Vue d'un étage et de ses salles", source: "Configuration des infrastructures EduPlan.png" },
    ],
  },
  {
    href: "/configuration/infrastructures/salles-en-lot/",
    title: "Création de salles en lot",
    phase: "configuration",
    summary: "Créer une série de salles (A101 à A120) en quelques clics, ou depuis un fichier.",
    mockups: [
      { slug: "salles-lot", title: "Création de plusieurs salles", source: "Configuration des salles EduPlan.png" },
    ],
  },
  {
    href: "/configuration/infrastructures/salle/?salle=A101",
    title: "Ajouter / modifier une salle",
    phase: "configuration",
    summary: "Fiche d'une salle : type, capacité, équipements, règles d'utilisation, aperçu de l'étage.",
    mockups: [
      { slug: "salle-formulaire", title: "Formulaire d'une salle", source: "Tableau de bord EduPlan des infrastructures.png" },
    ],
  },
  {
    href: "/configuration/regles/",
    title: "Règles de fonctionnement et validation",
    phase: "configuration",
    summary: "Étape 5 : jours, créneaux horaires, pauses, puis vérification que tout est prêt à planifier.",
    mockups: [
      { slug: "regles-validation", title: "Horaires et vérification de la configuration", source: "Configuration EduPlan prête à planifier.png" },
    ],
  },
  {
    href: "/ressources/matieres/",
    title: "Matières et affectations",
    phase: "ressources",
    summary: "Catalogue des matières et assistant « Affecter une matière » en quatre étapes.",
    mockups: [
      { slug: "matieres", title: "Matières et affectations", source: "Tableau de bord EduPlan académique.png" },
    ],
  },
  {
    href: "/ressources/enseignants/",
    title: "Gestion des enseignants",
    phase: "ressources",
    summary: "Répertoire, indicateurs, filtres et fiche détaillée d'un enseignant.",
    mockups: [
      { slug: "enseignants", title: "Répertoire des enseignants", source: "Gestion des enseignants EduPlan.png" },
    ],
  },
  {
    href: "/ressources/enseignants/nouveau/",
    title: "Ajouter un enseignant",
    phase: "ressources",
    summary: "Assistant en quatre étapes : informations, spécialités, grille de disponibilités, récapitulatif.",
    mockups: [
      { slug: "enseignant-nouveau", title: "Étape 1 : informations", source: "Ajout d’un enseignant dans EduPlan.png" },
      { slug: "enseignant-disponibilites", title: "Étape 3 : disponibilités", source: "Grille des disponibilités d’un enseignant.png" },
    ],
  },
  {
    href: "/ressources/affectations/",
    title: "Affectations pédagogiques",
    phase: "ressources",
    summary: "Programme d'un niveau : volumes CM/TD/TP, groupes et enseignants affectés à chaque matière.",
    mockups: [
      { slug: "affectations", title: "Affectations pédagogiques", source: "Tableau EduPlan _ affectations pédagogiques.png" },
    ],
  },
  {
    href: "/planification/campagne/",
    title: "Campagne de planification",
    phase: "planification",
    summary: "Étape 1 : nom, période, périmètre, règles principales et objectifs d'optimisation.",
    mockups: [
      { slug: "campagne", title: "Paramètres de la campagne", source: "Planification des emplois du temps.png" },
    ],
  },
  {
    href: "/planification/diagnostic/",
    title: "Diagnostic de la campagne",
    phase: "planification",
    summary: "Étape 2 : problèmes bloquants, à compléter, à vérifier — et leur correction.",
    mockups: [
      { slug: "diagnostic", title: "Diagnostic de planification", source: "Diagnostic de planification EduPlan.png" },
    ],
  },
  {
    href: "/planification/propositions/",
    title: "Propositions d'emploi du temps",
    phase: "planification",
    summary: "Étape 3 : comparer trois propositions, ajuster le calendrier, repérer les conflits.",
    mockups: [
      { slug: "propositions", title: "Résultats de planification", source: "Tableau EduPlan – Emploi du temps optimisé.png" },
    ],
  },
  {
    href: "/planification/publication/",
    title: "Validation et publication",
    phase: "planification",
    summary: "Étape 4 : circuit de validation, versions, mode de publication et notifications simulées.",
    mockups: [
      { slug: "publication", title: "Validation et publication", source: "Validation et publication des emplois du temps.png" },
    ],
  },
  {
    href: "/exploitation/suivi/",
    title: "Suivi quotidien des cours",
    phase: "exploitation",
    summary: "Séances du jour, absences, remplacements, replanification et heures à rattraper.",
    mockups: [
      { slug: "suivi", title: "Gestion quotidienne des cours", source: "Suivi quotidien des cours EduPlan.png" },
    ],
  },
  {
    href: "/exploitation/presences/",
    title: "Gestion des présences",
    phase: "exploitation",
    summary: "Séance en cours, code et QR code de présence, liste des étudiants, anomalies.",
    mockups: [
      { slug: "presences", title: "Gestion des présences", source: "Tableau de bord des présences EduPlan.png" },
    ],
  },
];

export const ALL_MOCKUPS: Array<Mockup & { screen: Screen }> = SCREENS.flatMap((screen) =>
  screen.mockups.map((m) => ({ ...m, screen })),
);

/** Chemin d'un href sans paramètre de requête. */
export function pathOf(href: string): string {
  return href.split("?")[0];
}

export function normalizePath(path: string): string {
  return path.endsWith("/") ? path : path + "/";
}

export function findScreen(pathname: string): Screen | undefined {
  const p = normalizePath(pathname);
  return SCREENS.find((s) => normalizePath(pathOf(s.href)) === p);
}

export function screenIndex(pathname: string): number {
  const p = normalizePath(pathname);
  return SCREENS.findIndex((s) => normalizePath(pathOf(s.href)) === p);
}

export function screensOfPhase(phase: PhaseId): Screen[] {
  return SCREENS.filter((s) => s.phase === phase);
}
