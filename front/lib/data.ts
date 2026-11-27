/* Jeu de données de démonstration : Institut Marie-Albert (Cameroun).
   Toutes les valeurs affichées dans l'application en sont dérivées. */

import type {
  Assignment,
  AvailabilityGrid,
  AvailState,
  Building,
  CalendarSession,
  Campaign,
  Campus,
  DailySession,
  Equipment,
  FiliereData,
  Floor,
  OrgNode,
  OrgType,
  Room,
  Subject,
  Teacher,
} from "./types";

/* ═══ Organisation ═══════════════════════════════════════════ */

const CREATED = "2026-11-08";

function node(
  id: string,
  parentId: string | null,
  type: OrgType,
  name: string,
  code: string,
  description = "",
): OrgNode {
  return { id, parentId, type, name, code, description, status: "actif", createdAt: CREATED };
}

export const INITIAL_ORG: OrgNode[] = [
  {
    ...node(
      "gma",
      null,
      "Groupe",
      "Groupe Marie-Albert",
      "GMA",
      "Groupe éducatif Marie-Albert regroupant plusieurs campus et établissements d'enseignement supérieur.",
    ),
    responsable: "Patrick Bika",
  },

  node("cdla", "gma", "Campus", "Campus Douala", "CDLA", "Campus historique, capitale économique."),
  node("fsc", "cdla", "Faculté", "Faculté des Sciences", "FSC", "Sciences, informatique et mathématiques."),
  node("dinf", "fsc", "Département", "Département Informatique", "DEP-INF", "Département en charge des formations en informatique."),
  {
    ...node("fgl", "dinf", "Filière", "Filière Génie logiciel", "GL", "Formation en conception, développement et gestion de solutions logicielles."),
    responsable: "Pr. Jean Kameni",
  },
  node("gl1", "fgl", "Niveau", "Licence 1", "GL-L1"),
  node("gl2", "fgl", "Niveau", "Licence 2", "GL-L2"),
  node("gl2a", "gl2", "Classe", "Groupe A", "GL-L2-A"),
  node("gl2b", "gl2", "Classe", "Groupe B", "GL-L2-B"),
  node("gl3", "fgl", "Niveau", "Licence 3", "GL-L3"),
  node("frt", "dinf", "Filière", "Filière Réseaux & Télécoms", "RT", "Réseaux, systèmes et télécommunications."),
  node("rt1", "frt", "Niveau", "Licence 1", "RT-L1"),
  node("rt2", "frt", "Niveau", "Licence 2", "RT-L2"),
  node("rt3", "frt", "Niveau", "Licence 3", "RT-L3"),
  node("dmat", "fsc", "Département", "Département Mathématiques", "DEP-MAT"),
  node("fma", "dmat", "Filière", "Filière Mathématiques appliquées", "MA"),
  node("ma1", "fma", "Niveau", "Licence 1", "MA-L1"),
  node("ma2", "fma", "Niveau", "Licence 2", "MA-L2"),
  node("epo", "cdla", "École", "École Polytechnique", "EPO", "École d'ingénieurs du campus."),
  node("dgel", "epo", "Département", "Département Génie électrique", "DEP-GEL"),
  node("fei", "dgel", "Filière", "Filière Électricité industrielle", "EI"),

  node("cyde", "gma", "Campus", "Campus Yaoundé", "CYDE"),
  node("fges", "cyde", "Faculté", "Faculté de Gestion", "FGE"),
  node("dcpt", "fges", "Département", "Département Comptabilité", "DEP-CPT"),
  node("fcf", "dcpt", "Filière", "Filière Comptabilité et finance", "CF"),
  node("dmkt", "fges", "Département", "Département Marketing", "DEP-MKT"),
  node("fdr", "cyde", "Faculté", "Faculté de Droit", "FDR"),
  node("ddp", "fdr", "Département", "Département Droit privé", "DEP-DRP"),

  node("cbaf", "gma", "Campus", "Campus Bafoussam", "CBAF"),
  node("ein", "cbaf", "École", "École d'Ingénieurs", "EIN"),
  node("dtp", "ein", "Département", "Département Travaux publics", "DEP-TP"),
];

export const ORG_TYPES: OrgType[] = [
  "Campus",
  "Faculté",
  "École",
  "Département",
  "Filière",
  "Option / Série",
  "Groupe personnalisé",
];

export const ALL_ORG_TYPES: OrgType[] = ["Groupe", ...ORG_TYPES, "Niveau", "Classe"];

/* ═══ Pédagogie ══════════════════════════════════════════════ */

function defaultLevels(prefix: string): FiliereData["levels"] {
  return [
    { id: `${prefix}1`, name: "Licence 1 (L1)", cycle: "Licence", hours: 600, active: true },
    { id: `${prefix}2`, name: "Licence 2 (L2)", cycle: "Licence", hours: 600, active: true },
    { id: `${prefix}3`, name: "Licence 3 (L3)", cycle: "Licence", hours: 600, active: true },
  ];
}

export const INITIAL_PEDAGOGY: Record<string, FiliereData> = {
  fgl: {
    levels: defaultLevels("gl"),
    classes: [
      {
        id: "cl-gl2a",
        levelId: "gl2",
        name: "L2 – Groupe A",
        groups: [
          { id: "g1", label: "TD A1", kind: "TD", size: 20 },
          { id: "g2", label: "TP A1", kind: "TP", size: 10 },
        ],
      },
      {
        id: "cl-gl2b",
        levelId: "gl2",
        name: "L2 – Groupe B",
        groups: [
          { id: "g3", label: "TD B1", kind: "TD", size: 28 },
          { id: "g4", label: "TP B1", kind: "TP", size: 20 },
        ],
      },
      {
        id: "cl-gl1a",
        levelId: "gl1",
        name: "L1 – Groupe A",
        groups: [
          { id: "g5", label: "TD A1", kind: "TD", size: 36 },
          { id: "g6", label: "TP A1", kind: "TP", size: 18 },
        ],
      },
    ],
  },
  frt: { levels: defaultLevels("rt"), classes: [] },
  fma: {
    levels: [
      { id: "ma1", name: "Licence 1 (L1)", cycle: "Licence", hours: 540, active: true },
      { id: "ma2", name: "Licence 2 (L2)", cycle: "Licence", hours: 540, active: true },
    ],
    classes: [],
  },
};

export function emptyFiliere(prefix: string): FiliereData {
  return { levels: defaultLevels(prefix), classes: [] };
}

/* ═══ Infrastructures ════════════════════════════════════════ */

export const CAMPUSES: Campus[] = [
  { id: "cdla", name: "Campus Douala" },
  { id: "cyde", name: "Campus Yaoundé" },
  { id: "cbaf", name: "Campus Bafoussam" },
];

export const BUILDINGS: Building[] = [
  { id: "bA", campusId: "cdla", name: "Bâtiment A" },
  { id: "bB", campusId: "cdla", name: "Bâtiment B" },
  { id: "bC", campusId: "cdla", name: "Bâtiment C" },
  { id: "bD", campusId: "cyde", name: "Bâtiment D" },
  { id: "bE", campusId: "cyde", name: "Bâtiment E" },
  { id: "bF", campusId: "cyde", name: "Bâtiment F" },
  { id: "bG", campusId: "cbaf", name: "Bâtiment G" },
  { id: "bH", campusId: "cbaf", name: "Bâtiment H" },
];

export const FLOORS: Floor[] = [
  { id: "fA0", buildingId: "bA", name: "Rez-de-chaussée (RDC)" },
  { id: "fA1", buildingId: "bA", name: "1er étage" },
  { id: "fA2", buildingId: "bA", name: "2e étage" },
  { id: "fB0", buildingId: "bB", name: "Rez-de-chaussée (RDC)" },
  { id: "fB1", buildingId: "bB", name: "1er étage" },
  { id: "fC0", buildingId: "bC", name: "Rez-de-chaussée (RDC)" },
  { id: "fC1", buildingId: "bC", name: "1er étage" },
  { id: "fD0", buildingId: "bD", name: "Rez-de-chaussée (RDC)" },
  { id: "fD1", buildingId: "bD", name: "1er étage" },
  { id: "fE0", buildingId: "bE", name: "Rez-de-chaussée (RDC)" },
  { id: "fF0", buildingId: "bF", name: "Rez-de-chaussée (RDC)" },
  { id: "fG0", buildingId: "bG", name: "Rez-de-chaussée (RDC)" },
  { id: "fH0", buildingId: "bH", name: "Rez-de-chaussée (RDC)" },
];

export const EQUIPMENT_LABELS: Record<Equipment, string> = {
  videoprojecteur: "Vidéo-projecteur",
  wifi: "Wi-Fi",
  sono: "Sonorisation",
  clim: "Climatisation",
  ordinateurs: "Ordinateurs",
};

export const ROOM_TYPES = ["Cours magistral", "TD", "TP / Laboratoire", "Salle spécialisée"] as const;

function room(
  floorId: string,
  name: string,
  capacity: number,
  type: Room["type"],
  equipments: Equipment[],
): Room {
  return {
    id: `${floorId}-${name}`,
    floorId,
    name,
    capacity,
    type,
    equipments,
    status: "active",
    access: "Tout le campus",
    shared: true,
    priority: "Normale",
    hours: "07:00 – 20:00",
  };
}

export const INITIAL_ROOMS: Room[] = [
  room("fA0", "S101", 120, "Cours magistral", ["videoprojecteur", "wifi", "sono", "clim"]),
  room("fA0", "S102", 60, "TD", ["videoprojecteur", "wifi"]),
  room("fA0", "Labo 1", 30, "TP / Laboratoire", ["videoprojecteur", "wifi", "ordinateurs"]),
  room("fA0", "Labo 2", 30, "TP / Laboratoire", ["videoprojecteur", "wifi", "ordinateurs"]),
  room("fA1", "A101", 50, "Cours magistral", ["videoprojecteur", "wifi", "ordinateurs"]),
  room("fA1", "A102", 50, "Cours magistral", ["videoprojecteur", "wifi", "ordinateurs"]),
  room("fA1", "A103", 40, "TD", ["videoprojecteur", "wifi"]),
  room("fA1", "A104", 60, "Cours magistral", ["videoprojecteur", "wifi", "ordinateurs"]),
  room("fA2", "S203", 40, "TD", ["videoprojecteur", "wifi"]),
  room("fA2", "S204", 40, "TD", ["videoprojecteur", "wifi"]),
  room("fA2", "S205", 40, "TD", ["videoprojecteur", "wifi"]),
  room("fA2", "S206", 50, "TD", []),
  room("fB0", "B001", 80, "Cours magistral", ["videoprojecteur", "wifi", "sono"]),
  room("fB0", "B002", 40, "TD", ["videoprojecteur", "wifi"]),
  room("fB1", "B101", 40, "TD", ["videoprojecteur", "wifi"]),
  room("fB1", "B102", 40, "TD", ["videoprojecteur", "wifi"]),
];

/* ═══ Disponibilités ═════════════════════════════════════════ */

export const DAYS_SHORT = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"] as const;
export const DAYS_LONG = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"] as const;

/** Lignes horaires de la grille de disponibilités (sans la pause méridienne). */
export const AVAIL_ROWS = [
  "07:00 – 08:00",
  "08:00 – 09:00",
  "09:15 – 10:15",
  "10:15 – 11:15",
  "11:30 – 12:30",
  "13:30 – 14:30",
  "14:30 – 15:30",
  "15:45 – 16:45",
  "16:45 – 17:45",
  "18:00 – 20:00",
] as const;
/** La pause méridienne s'affiche après cette ligne. */
export const PAUSE_AFTER_ROW = 4;

const AVAIL_CODE: Record<string, AvailState> = { D: "dispo", X: "indispo", P: "pref", ".": "vide" };

export function parseGrid(rows: string[]): AvailabilityGrid {
  return rows.map((r) => r.split("").map((c) => AVAIL_CODE[c] ?? "vide"));
}

export const DEFAULT_GRID = parseGrid([
  "X.X..X",
  "XDXDDX",
  "DDXDD.",
  "DD.DD.",
  "DP.DP.",
  "D..DD.",
  "DP.DD.",
  ".D..D.",
  ".D....",
  "......",
]);

export function emptyGrid(): AvailabilityGrid {
  return AVAIL_ROWS.map(() => DAYS_SHORT.map(() => "vide" as AvailState));
}

export function gridCounts(grid: AvailabilityGrid | null) {
  const c = { dispo: 0, indispo: 0, pref: 0 };
  if (!grid) return c;
  for (const row of grid) for (const s of row) if (s !== "vide") c[s] += 1;
  return c;
}

/* ═══ Enseignants ════════════════════════════════════════════ */

const CURATED: Array<Omit<Teacher, "availability" | "city" | "grade"> & { grade?: string }> = [
  {
    id: "t1",
    title: "Dr.",
    first: "Jean",
    last: "Ndongo",
    grade: "Maître de conférences",
    status: "actif",
    email: "ndongo.jean@marie-albert.cm",
    phone: "+237 6 98 76 54 32",
    department: "Sciences exactes",
    subjects: ["Mathématiques", "Physique"],
    qualifications: [
      "Doctorat en Mathématiques appliquées (Université de Douala)",
      "Master en Mathématiques (ENSP Douala)",
      "Licence en Mathématiques (ENSP Douala)",
    ],
  },
  {
    id: "t2",
    title: "Mme.",
    first: "Claire",
    last: "Ayissi",
    grade: "Maître de conférences",
    status: "actif",
    email: "ayissi.claire@marie-albert.cm",
    phone: "+237 6 91 22 40 18",
    department: "Informatique",
    subjects: ["Informatique", "Algorithmique"],
    qualifications: ["Doctorat en Informatique (Université de Yaoundé I)", "Master en Génie logiciel (ENSP Yaoundé)"],
  },
  {
    id: "t3",
    title: "M.",
    first: "Lionel",
    last: "Tchinda",
    grade: "Chargé de cours",
    status: "actif",
    email: "tchinda.lionel@marie-albert.cm",
    phone: "+237 6 77 31 58 02",
    department: "Gestion",
    subjects: ["Comptabilité", "Finance"],
    qualifications: ["Master en Finance d'entreprise (ESSEC Douala)"],
  },
  {
    id: "t4",
    title: "Mme.",
    first: "Estelle",
    last: "Mvondo",
    grade: "Chargé de cours",
    status: "attente",
    email: "mvondo.estelle@marie-albert.cm",
    phone: "+237 6 95 14 77 63",
    department: "Droit",
    subjects: ["Droit", "Introduction au droit"],
    qualifications: ["Master en Droit privé (Université de Douala)"],
  },
  {
    id: "t5",
    title: "M.",
    first: "Francis",
    last: "Essomba",
    grade: "Chargé de cours",
    status: "actif",
    email: "essomba.francis@marie-albert.cm",
    phone: "+237 6 70 88 21 45",
    department: "Génie électrique",
    subjects: ["Électricité", "Électronique"],
    qualifications: ["Ingénieur en Génie électrique (ENSP Douala)"],
  },
  {
    id: "t6",
    title: "Dr.",
    first: "Rodrigue",
    last: "Nguimatsia",
    grade: "Maître de conférences",
    status: "actif",
    email: "nguimatsia.rodrigue@marie-albert.cm",
    phone: "+237 6 99 03 36 71",
    department: "Informatique",
    subjects: ["Réseaux", "Sécurité"],
    qualifications: ["Doctorat en Réseaux et télécommunications (Université de Douala)"],
  },
  {
    id: "t7",
    title: "Mme.",
    first: "Sandrine",
    last: "Fotsing",
    grade: "Chargé de cours",
    status: "actif",
    email: "fotsing.sandrine@marie-albert.cm",
    phone: "+237 6 76 52 09 84",
    department: "Lettres",
    subjects: ["Littérature", "Expression française"],
    qualifications: ["Master en Lettres modernes (Université de Yaoundé I)"],
  },
  {
    id: "t8",
    title: "M.",
    first: "Jean-Paul",
    last: "Mbelek",
    grade: "Chargé de cours",
    status: "actif",
    email: "mbelek.jeanpaul@marie-albert.cm",
    phone: "+237 6 93 47 18 25",
    department: "Gestion",
    subjects: ["Gestion de projet", "Management"],
    qualifications: ["MBA Management de projets (ESSEC Douala)"],
  },
];

const FIRST_F = ["Brigitte", "Danielle", "Flore", "Hélène", "Joëlle", "Mireille", "Odette", "Rosine", "Thérèse", "Valérie", "Yvonne", "Annette"];
const FIRST_M = ["Alain", "Christian", "Emmanuel", "Gilbert", "Ibrahim", "Landry", "Narcisse", "Pascal", "Serge", "Urbain", "Wilfried", "Zacharie"];
const LAST = [
  "Abega", "Bassong", "Chiadjeu", "Dongmo", "Etoundi", "Fokou", "Gouem", "Hiol", "Kamga", "Lontsi", "Mbarga", "Ngono",
  "Owona", "Pouth", "Sone", "Tamo", "Tsafack", "Vouffo", "Wandji", "Yemeli", "Zambo", "Atangana", "Bikoula", "Cheuyem",
];
const DEPT_POOL: Array<{ d: string; s: string[] }> = [
  { d: "Sciences exactes", s: ["Statistiques", "Algèbre"] },
  { d: "Informatique", s: ["Base de données", "Systèmes d'exploitation"] },
  { d: "Gestion", s: ["Marketing", "Économie"] },
  { d: "Droit", s: ["Droit des affaires", "Droit du travail"] },
  { d: "Génie électrique", s: ["Automatique", "Électronique de puissance"] },
  { d: "Lettres", s: ["Anglais technique", "Communication"] },
];
const GRADES = ["Chargé de cours", "Maître de conférences", "Assistant", "Professeur"];

const GENERATED: Teacher[] = Array.from({ length: 48 }, (_, i) => {
  const female = i % 2 === 0;
  const first = female ? FIRST_F[(i / 2) % FIRST_F.length] : FIRST_M[Math.floor(i / 2) % FIRST_M.length];
  const last = LAST[(i * 7 + 3) % LAST.length];
  const pool = DEPT_POOL[i % DEPT_POOL.length];
  const grade = GRADES[i % GRADES.length];
  const title = grade === "Professeur" ? "Pr." : grade === "Maître de conférences" ? "Dr." : female ? "Mme." : "M.";
  const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  return {
    id: `t${i + 9}`,
    title,
    first,
    last,
    grade,
    status: i === 16 || i === 30 || i === 44 ? "attente" : "actif",
    email: `${slug(last)}.${slug(first)}@marie-albert.cm`,
    phone: `+237 6 ${70 + (i % 29)} ${10 + ((i * 3) % 89)} ${10 + ((i * 7) % 89)} ${10 + ((i * 11) % 89)}`,
    city: i % 3 === 0 ? "Yaoundé" : i % 3 === 1 ? "Douala" : "Bafoussam",
    department: pool.d,
    subjects: pool.s,
    qualifications: [`Master en ${pool.d.toLowerCase()}`],
    availability: DEFAULT_GRID,
  };
});

export const INITIAL_TEACHERS: Teacher[] = [
  ...CURATED.map((t) => ({
    ...t,
    grade: t.grade ?? "Chargé de cours",
    city: "Douala",
    // M. Mbelek n'a pas encore renseigné ses disponibilités (bloquant du diagnostic).
    availability: t.id === "t8" ? null : DEFAULT_GRID,
  })),
  ...GENERATED,
];

export const DEPARTMENTS = ["Sciences exactes", "Informatique", "Gestion", "Droit", "Génie électrique", "Lettres"];

/* ═══ Matières et affectations ═══════════════════════════════ */

export const SUBJECTS: Subject[] = [
  { id: "s-inf210", code: "INF210", name: "Algorithmique", filiereId: "fgl", levelLabel: "Licence 2", cm: 30, td: 20, tp: 10 },
  { id: "s-inf220", code: "INF220", name: "Base de données", filiereId: "fgl", levelLabel: "Licence 2", cm: 20, td: 20, tp: 10 },
  { id: "s-inf330", code: "INF330", name: "Génie logiciel", filiereId: "fgl", levelLabel: "Licence 2", cm: 30, td: 15, tp: 0 },
  { id: "s-inf340", code: "INF340", name: "Réseaux informatiques", filiereId: "fgl", levelLabel: "Licence 2", cm: 20, td: 20, tp: 10 },
  { id: "s-inf350", code: "INF350", name: "Systèmes d'exploitation", filiereId: "fgl", levelLabel: "Licence 2", cm: 20, td: 15, tp: 15 },
  { id: "s-mat120", code: "MAT120", name: "Mathématiques appliquées", filiereId: "fgl", levelLabel: "Licence 2", cm: 20, td: 20, tp: 0 },
  { id: "s-ang210", code: "ANG210", name: "Anglais technique", filiereId: "fgl", levelLabel: "Licence 2", cm: 0, td: 30, tp: 0 },
  { id: "s-inf399", code: "INF399", name: "Projet informatique", filiereId: "fgl", levelLabel: "Licence 2", cm: 0, td: 0, tp: 20 },

  { id: "s-inf110", code: "INF110", name: "Initiation à la programmation", filiereId: "fgl", levelLabel: "Licence 1", cm: 30, td: 20, tp: 20 },
  { id: "s-inf120", code: "INF120", name: "Architecture des ordinateurs", filiereId: "fgl", levelLabel: "Licence 1", cm: 30, td: 20, tp: 10 },
  { id: "s-mat110", code: "MAT110", name: "Mathématiques discrètes", filiereId: "fgl", levelLabel: "Licence 1", cm: 30, td: 20, tp: 0 },
  { id: "s-mat115", code: "MAT115", name: "Algèbre linéaire", filiereId: "fgl", levelLabel: "Licence 1", cm: 20, td: 20, tp: 0 },
  { id: "s-ang110", code: "ANG110", name: "Anglais général", filiereId: "fgl", levelLabel: "Licence 1", cm: 0, td: 30, tp: 0 },
  { id: "s-inf130", code: "INF130", name: "Bureautique et web", filiereId: "fgl", levelLabel: "Licence 1", cm: 10, td: 10, tp: 20 },

  { id: "s-inf410", code: "INF410", name: "Intelligence artificielle", filiereId: "fgl", levelLabel: "Licence 3", cm: 30, td: 15, tp: 15 },
  { id: "s-inf420", code: "INF420", name: "Architecture logicielle", filiereId: "fgl", levelLabel: "Licence 3", cm: 30, td: 20, tp: 10 },
  { id: "s-inf430", code: "INF430", name: "Gestion de projet", filiereId: "fgl", levelLabel: "Licence 3", cm: 20, td: 20, tp: 0 },
  { id: "s-inf499", code: "INF499", name: "Stage et mémoire", filiereId: "fgl", levelLabel: "Licence 3", cm: 0, td: 0, tp: 40 },

  { id: "s-res210", code: "RES210", name: "Protocoles réseau", filiereId: "frt", levelLabel: "Licence 2", cm: 30, td: 20, tp: 10 },
  { id: "s-res220", code: "RES220", name: "Administration système", filiereId: "frt", levelLabel: "Licence 2", cm: 20, td: 10, tp: 30 },
  { id: "s-res230", code: "RES230", name: "Sécurité des réseaux", filiereId: "frt", levelLabel: "Licence 2", cm: 30, td: 15, tp: 15 },
  { id: "s-res240", code: "RES240", name: "Téléphonie IP", filiereId: "frt", levelLabel: "Licence 2", cm: 20, td: 10, tp: 20 },

  { id: "s-ma110", code: "MA110", name: "Analyse réelle", filiereId: "fma", levelLabel: "Licence 1", cm: 40, td: 30, tp: 0 },
  { id: "s-ma120", code: "MA120", name: "Probabilités", filiereId: "fma", levelLabel: "Licence 1", cm: 30, td: 30, tp: 0 },
];

export const FILIERE_NAMES: Record<string, string> = {
  fgl: "Génie logiciel",
  frt: "Réseaux & Télécoms",
  fma: "Mathématiques appliquées",
};

export function subjectTotal(s: Pick<Subject, "cm" | "td" | "tp">): number {
  return s.cm + s.td + s.tp;
}

export const INITIAL_ASSIGNMENTS: Assignment[] = [
  { subjectId: "s-inf210", volumes: { CM: 30, TD: 20, TP: 10 }, groups: { CM: 1, TD: 2, TP: 4 }, teachers: { CM: "t1", TD: "t2", TP: "t5" } },
  { subjectId: "s-inf220", volumes: { CM: 20, TD: 20, TP: 10 }, groups: { CM: 1, TD: 2, TP: 2 }, teachers: { CM: "t5", TD: "t5", TP: "t5" } },
  { subjectId: "s-inf330", volumes: { CM: 30, TD: 15, TP: 0 }, groups: { CM: 1, TD: 2, TP: 0 }, teachers: { CM: "t6", TD: "t6" } },
  { subjectId: "s-inf340", volumes: { CM: 20, TD: 20, TP: 10 }, groups: { CM: 1, TD: 2, TP: 2 }, teachers: { CM: "t7", TD: "t7" } },
  { subjectId: "s-inf350", volumes: { CM: 20, TD: 15, TP: 15 }, groups: { CM: 1, TD: 2, TP: 2 }, teachers: { CM: "t8", TD: "t8", TP: "t8" } },
  { subjectId: "s-mat120", volumes: { CM: 20, TD: 20, TP: 0 }, groups: { CM: 1, TD: 2, TP: 0 }, teachers: { CM: "t4", TD: "t4" } },
  { subjectId: "s-ang210", volumes: { CM: 0, TD: 30, TP: 0 }, groups: { CM: 0, TD: 2, TP: 0 }, teachers: {} },
  { subjectId: "s-inf399", volumes: { CM: 0, TD: 0, TP: 20 }, groups: { CM: 0, TD: 0, TP: 4 }, teachers: { TP: "team" }, teamLabel: "Équipe pédagogique" },
];

/* ═══ Planification ══════════════════════════════════════════ */

export const CAMPAIGN_TREE = [
  {
    id: "fgl",
    name: "Génie logiciel",
    levels: [
      { id: "gl1", label: "Licence 1", groups: 3 },
      { id: "gl2", label: "Licence 2", groups: 3 },
      { id: "gl3", label: "Licence 3", groups: 3 },
    ],
  },
  {
    id: "frt",
    name: "Réseaux informatiques",
    levels: [
      { id: "rt1", label: "Licence 1", groups: 2 },
      { id: "rt2", label: "Licence 2", groups: 2 },
      { id: "rt3", label: "Licence 3", groups: 2 },
    ],
  },
  {
    id: "fma",
    name: "Mathématiques appliquées",
    levels: [
      { id: "ma1", label: "Licence 1", groups: 2 },
      { id: "ma2", label: "Licence 2", groups: 2 },
    ],
  },
  { id: "fan", name: "Anglais technique", levels: [{ id: "an1", label: "Licence 1", groups: 1 }] },
];

export const INITIAL_CAMPAIGN: Campaign = {
  name: "Emplois du temps – Semestre 1 (2026-2027)",
  kind: "semestrielle",
  start: "2026-11-04",
  end: "2027-02-28",
  levelIds: ["gl1", "gl2"],
  groupIds: ["gl1-g1", "gl1-g2", "gl1-g3", "gl2-g1", "gl2-g2", "gl2-g3"],
  days: [true, true, true, true, true, false],
  dayStart: "07:00",
  dayEnd: "18:00",
  slot: "1h30",
  pause: true,
  pauseFrom: "12:30",
  pauseTo: "13:30",
  objectives: {
    prefs: true,
    rooms: true,
    load: true,
    group: false,
    holes: false,
  },
};

export const OBJECTIVE_LABELS: Record<string, string> = {
  prefs: "Respecter les préférences des enseignants",
  rooms: "Limiter les salles inutilisées",
  load: "Répartir équitablement la charge des enseignants",
  group: "Regrouper les cours d'une même matière",
  holes: "Limiter les créneaux isolés (trous)",
};

export const CAMPAIGN_KINDS: Array<{ id: Campaign["kind"]; label: string; start: string; end: string }> = [
  { id: "semestrielle", label: "Semestrielle", start: "2026-11-04", end: "2027-02-28" },
  { id: "trimestrielle", label: "Trimestrielle", start: "2026-11-04", end: "2027-01-23" },
  { id: "mensuelle", label: "Mensuelle", start: "2026-11-04", end: "2026-12-03" },
  { id: "personnalisee", label: "Personnalisée", start: "2026-11-04", end: "2027-02-28" },
];

/** Lignes horaires du calendrier (la pause méridienne s'affiche après la ligne 4). */
export const CAL_ROWS = [
  "07:00 – 08:00",
  "08:00 – 09:00",
  "09:15 – 10:15",
  "10:15 – 11:15",
  "11:30 – 12:30",
  "13:30 – 14:30",
  "14:30 – 15:30",
  "15:45 – 16:45",
  "16:45 – 17:45",
];
export const CAL_PAUSE_AFTER = 4;
export const CAL_DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];

function cs(
  id: string,
  day: number,
  row: number,
  span: number,
  course: string,
  kind: CalendarSession["kind"],
  teacher: string,
  roomName: string,
): CalendarSession {
  return { id, day, row, span, course, kind, teacher, room: roomName, locked: false };
}

/** Proposition 1 (recommandée), groupe L2-GL-TD1. */
const BASE_SESSIONS: CalendarSession[] = [
  cs("c1", 0, 1, 2, "Algorithmique", "CM", "Dr. Ndongo Jean", "S101"),
  cs("c2", 0, 4, 1, "Réseaux informatiques", "CM", "M. Mbelek Jean-Paul", "S101"),
  cs("c3", 0, 5, 2, "Base de données", "TP", "M. Essomba Francis", "Labo 1"),
  cs("c4", 1, 1, 2, "Génie logiciel", "TD", "Mme. Ayissi Claire", "S203"),
  cs("c5", 1, 5, 2, "Génie logiciel", "TP", "Dr. Nguimatsia Rodrigue", "Labo 2"),
  cs("c6", 2, 1, 2, "Base de données", "CM", "M. Essomba Francis", "S101"),
  cs("c7", 2, 4, 1, "Math. appliquées", "TD", "Mme. Mvondo Estelle", "S205"),
  cs("c8", 3, 5, 2, "Génie logiciel", "TP", "Dr. Nguimatsia Rodrigue", "Labo 2"),
  cs("c9", 4, 1, 2, "Algorithmique", "TD", "Mme. Ayissi Claire", "S204"),
  cs("c10", 4, 4, 1, "Systèmes d'exploitation", "CM", "M. Mbelek Jean-Paul", "S101"),
  cs("c11", 4, 7, 2, "Anglais technique", "TD", "Mme. Ayissi Claire", "S204"),
];

export const GROUPS_CAL = ["L2-GL-TD1", "L2-GL-TD2"];

const ROOM_SWAP: Record<string, string> = {
  S101: "S102",
  S203: "S206",
  S204: "S206",
  S205: "S203",
  "Labo 1": "Labo 2",
  "Labo 2": "Labo 1",
};

export interface Proposition {
  id: 1 | 2 | 3;
  name: string;
  badge: string;
  conflicts: number;
  prefs: number;
  quality: number;
  occupancy: number;
  conflictNotes: string[];
}

export const PROPOSITIONS: Proposition[] = [
  { id: 1, name: "Proposition 1 – Recommandée", badge: "Optimale", conflicts: 0, prefs: 92, quality: 92, occupancy: 68, conflictNotes: [] },
  {
    id: 2,
    name: "Proposition 2 – Équilibrée",
    badge: "Équilibrée",
    conflicts: 1,
    prefs: 88,
    quality: 88,
    occupancy: 71,
    conflictNotes: ["Mme. Mvondo Estelle : la salle S205 est demandée par L2-GL-TD1 et L2-GL-TD2 le mardi à 11:30."],
  },
  {
    id: 3,
    name: "Proposition 3 – Rapide",
    badge: "Rapide",
    conflicts: 1,
    prefs: 84,
    quality: 84,
    occupancy: 64,
    conflictNotes: ["M. Mbelek Jean-Paul : deux séances consécutives sans pause le jeudi (11:30 et 13:30)."],
  },
];

export function buildSessions(proposition: 1 | 2 | 3, group: string): CalendarSession[] {
  let list = BASE_SESSIONS.map((s) => ({ ...s }));
  if (proposition === 2) {
    list = list.map((s) =>
      s.id === "c7" ? { ...s, day: 1 } : s.id === "c3" ? { ...s, row: 6 } : s,
    );
  }
  if (proposition === 3) {
    list = list.map((s) =>
      s.id === "c11" ? { ...s, day: 3 } : s.id === "c10" ? { ...s, day: 3 } : s,
    );
  }
  if (group === "L2-GL-TD2") {
    list = list.map((s) => ({
      ...s,
      id: s.id + "b",
      day: (s.day + 1) % 5,
      room: ROOM_SWAP[s.room] ?? s.room,
    }));
  }
  return list;
}

/* ── Diagnostic ──────────────────────────────────────────── */

export type IssueLevel = "bloquant" | "completer" | "verifier";
export type CoverageKey = "teachers" | "volumes" | "groups" | "rooms";

export interface DiagIssue {
  id: string;
  level: IssueLevel;
  title: string;
  detail: string;
  tag: string;
  action: string;
  /** Ce que fait la correction, affiché dans la fenêtre de correction. */
  fix: string;
  link?: { href: string; label: string };
  impact?: { key: CoverageKey; delta: number };
}

export const DIAG_ISSUES: DiagIssue[] = [
  {
    id: "b1",
    level: "bloquant",
    title: "Enseignant sans disponibilité",
    detail: "M. Mbelek Jean-Paul n'a pas encore renseigné ses disponibilités.",
    tag: "1 enseignant",
    action: "Renseigner",
    fix: "Applique la grille de disponibilités standard (lundi–vendredi, 8 h–17 h) au profil de M. Mbelek. Il pourra l'ajuster ensuite.",
    link: { href: "/ressources/enseignants/nouveau/", label: "Ouvrir la grille de disponibilités" },
    impact: { key: "teachers", delta: 3 },
  },
  {
    id: "b2",
    level: "bloquant",
    title: "Salles insuffisantes",
    detail: "Le TP de « Réseaux informatiques » nécessite 2 salles en parallèle, mais une seule salle de TP est disponible.",
    tag: "1 matière",
    action: "Gérer les salles",
    fix: "Crée la salle « Labo 3 » (30 places, TP / Laboratoire) au rez-de-chaussée du Bâtiment A, avec vidéo-projecteur, Wi-Fi et ordinateurs.",
    link: { href: "/configuration/infrastructures/salles-en-lot/", label: "Ouvrir la création de salles" },
    impact: { key: "rooms", delta: 6 },
  },
  {
    id: "b3",
    level: "bloquant",
    title: "Matière sans enseignant",
    detail: "La matière « Anglais technique » n'a aucun enseignant affecté à son TD (30 h).",
    tag: "1 matière",
    action: "Affecter",
    fix: "Affecte Mme. Ayissi Claire aux 30 h de TD d'« Anglais technique » (ANG210), pour les 2 groupes.",
    link: { href: "/ressources/affectations/", label: "Ouvrir les affectations" },
    impact: { key: "teachers", delta: 2 },
  },
  {
    id: "w1",
    level: "completer",
    title: "Préférences non renseignées",
    detail: "3 enseignants n'ont pas défini leurs préférences horaires.",
    tag: "3 enseignants",
    action: "Relancer",
    fix: "Envoie un rappel (simulé) aux 3 enseignants concernés. Aucun message réel n'est envoyé dans cette démonstration.",
    impact: { key: "teachers", delta: 1 },
  },
  {
    id: "w2",
    level: "completer",
    title: "Groupes sans capacité",
    detail: "2 groupes n'ont pas de nombre d'étudiants défini.",
    tag: "2 groupes",
    action: "Compléter",
    fix: "Reprend l'effectif des classes parentes pour les 2 groupes sans capacité.",
    link: { href: "/configuration/pedagogie/", label: "Ouvrir l'organisation pédagogique" },
  },
  {
    id: "w3",
    level: "completer",
    title: "Affectation partielle",
    detail: "La matière « Réseaux informatiques » n'a pas d'enseignant pour le TP.",
    tag: "1 matière",
    action: "Affecter",
    fix: "Affecte Dr. Nguimatsia Rodrigue (spécialité Réseaux) aux 10 h de TP de « Réseaux informatiques ».",
    link: { href: "/ressources/affectations/", label: "Ouvrir les affectations" },
    impact: { key: "teachers", delta: 1 },
  },
  {
    id: "w4",
    level: "completer",
    title: "Salle sans équipement",
    detail: "La salle S206 n'a aucun équipement renseigné.",
    tag: "1 salle",
    action: "Voir les salles",
    fix: "Renseigne vidéo-projecteur et Wi-Fi pour la salle S206 (équipement standard des salles de TD).",
    link: { href: "/configuration/infrastructures/", label: "Ouvrir les infrastructures" },
    impact: { key: "rooms", delta: 3 },
  },
  {
    id: "w5",
    level: "completer",
    title: "Créneaux de samedi non définis",
    detail: "Le samedi est désactivé : 2 séances de rattrapage ne pourront pas y être placées.",
    tag: "1 règle",
    action: "Relancer",
    fix: "Conserve le samedi désactivé et signale ces 2 séances comme « à rattraper en semaine » dans le rapport de génération.",
    impact: { key: "volumes", delta: 6 },
  },
  {
    id: "c1",
    level: "verifier",
    title: "Conflit de préférence",
    detail: "Mme Ayissi Claire a une préférence de cours le mardi, mais sa charge actuelle est déjà élevée ce jour.",
    tag: "1 enseignant",
    action: "Analyser",
    fix: "Garde la préférence de Mme Ayissi comme critère souple : le moteur évitera de dépasser 6 h de cours le mardi.",
  },
  {
    id: "c2",
    level: "verifier",
    title: "Salles peu utilisées",
    detail: "3 salles ont un taux d'occupation estimé < 20 %.",
    tag: "3 salles",
    action: "Optimiser",
    fix: "Autorise le moteur à privilégier ces 3 salles pour les TD afin de mieux répartir l'occupation.",
    impact: { key: "rooms", delta: 2 },
  },
];

export const BASE_COVERAGE: Record<CoverageKey, number> = { teachers: 92, volumes: 94, groups: 100, rooms: 85 };
export const COVERAGE_LABELS: Record<CoverageKey, string> = {
  teachers: "Enseignants affectés",
  volumes: "Volumes horaires renseignés",
  groups: "Groupes configurés",
  rooms: "Salles disponibles",
};

/* ═══ Exploitation ═══════════════════════════════════════════ */

function ds(
  id: string,
  time: string,
  course: string,
  kind: DailySession["kind"],
  group: string,
  teacher: string,
  roomName: string,
  status: DailySession["status"],
): DailySession {
  return { id, time, course, kind, group, teacher, room: roomName, status };
}

export const INITIAL_DAILY: DailySession[] = [
  ds("d1", "07:00 – 08:00", "Algorithmique", "CM", "L2-GL", "Dr. Ndongo Jean", "S101", "realisee"),
  ds("d2", "08:00 – 09:00", "Génie logiciel", "TD", "L2-GL-TD1", "Mme. Ayissi Claire", "S203", "realisee"),
  ds("d3", "09:15 – 10:15", "Base de données", "CM", "L2-GL", "M. Essomba Francis", "S101", "realisee"),
  ds("d4", "10:15 – 11:15", "Réseaux informatiques", "TP", "L2-GL-TP1", "M. Mbelek Jean-Paul", "Labo 1", "en_cours"),
  ds("d5", "11:30 – 12:30", "Math. appliquées", "TD", "L2-GL-TD2", "Mme. Mvondo Estelle", "S205", "realisee"),
  ds("d6", "13:30 – 14:30", "Anglais technique", "TD", "L2-GL-TD1", "Mme. Ayissi Claire", "S204", "annulee"),
  ds("d7", "14:30 – 15:30", "Génie logiciel", "TP", "L2-GL-TP2", "Dr. Nguimatsia Rodrigue", "Labo 2", "realisee"),
  ds("d8", "15:45 – 16:45", "Systèmes d'exploitation", "CM", "L2-GL", "M. Mbelek Jean-Paul", "S101", "reprogrammee"),

  ds("d9", "07:00 – 08:00", "Initiation à la programmation", "CM", "L1-GL", "Mme. Ayissi Claire", "B001", "realisee"),
  ds("d10", "08:00 – 09:00", "Mathématiques discrètes", "TD", "L1-GL-TD1", "Dr. Ndongo Jean", "B101", "realisee"),
  ds("d11", "09:15 – 10:15", "Architecture des ordinateurs", "CM", "L1-GL", "M. Essomba Francis", "B001", "realisee"),
  ds("d12", "10:15 – 11:15", "Anglais général", "TD", "L1-GL-TD2", "Mme. Fotsing Sandrine", "B102", "realisee"),
  ds("d13", "11:30 – 12:30", "Algèbre linéaire", "TD", "L1-GL-TD1", "Dr. Ndongo Jean", "B101", "realisee"),
  ds("d14", "13:30 – 14:30", "Bureautique et web", "TP", "L1-GL-TP1", "Dr. Nguimatsia Rodrigue", "A101", "realisee"),
  ds("d15", "14:30 – 15:30", "Initiation à la programmation", "TP", "L1-GL-TP2", "Mme. Ayissi Claire", "A102", "realisee"),
  ds("d16", "15:45 – 16:45", "Bureautique et web", "TP", "L1-GL-TP2", "Dr. Nguimatsia Rodrigue", "A101", "realisee"),
  ds("d17", "07:00 – 08:00", "Protocoles réseau", "CM", "L2-RT", "Dr. Nguimatsia Rodrigue", "S101", "realisee"),
  ds("d18", "08:00 – 09:00", "Administration système", "TP", "L2-RT-TP1", "M. Mbelek Jean-Paul", "Labo 1", "realisee"),
  ds("d19", "09:15 – 10:15", "Sécurité des réseaux", "CM", "L2-RT", "Dr. Nguimatsia Rodrigue", "S101", "realisee"),
  ds("d20", "10:15 – 11:15", "Téléphonie IP", "TD", "L2-RT-TD1", "M. Essomba Francis", "S102", "realisee"),
  ds("d21", "11:30 – 12:30", "Analyse réelle", "CM", "L1-MA", "Dr. Ndongo Jean", "B001", "realisee"),
  ds("d22", "13:30 – 14:30", "Probabilités", "TD", "L1-MA-TD1", "Dr. Ndongo Jean", "B002", "realisee"),
  ds("d23", "14:30 – 15:30", "Analyse réelle", "TD", "L1-MA-TD1", "Dr. Ndongo Jean", "B002", "en_cours"),
  ds("d24", "15:45 – 16:45", "Probabilités", "CM", "L1-MA", "Dr. Ndongo Jean", "B001", "realisee"),
];

export interface RequestItem {
  id: string;
  title: string;
  kind: "remplacement" | "salle" | "report";
  state: "attente" | "approuvee" | "refusee";
}

export const INITIAL_REQUESTS: RequestItem[] = [
  { id: "r1", title: "Demande de remplacement – Dr. Nguimatsia (Jeu. 12 nov.)", kind: "remplacement", state: "attente" },
  { id: "r2", title: "Changement de salle – Réseaux (TP) – L2-GL-TP3", kind: "salle", state: "attente" },
  { id: "r3", title: "Report de séance – Systèmes (CM) – L2-GL", kind: "report", state: "attente" },
];

export interface RetakeItem {
  id: string;
  label: string;
  hours: number;
  sessionId?: string;
}

export const INITIAL_RETAKES: RetakeItem[] = [
  { id: "h1", label: "Anglais technique (TD) – L2-GL-TD1", hours: 1, sessionId: "d6" },
  { id: "h2", label: "Math. appliquées (TP) – L2-GL-TP4", hours: 1 },
  { id: "h3", label: "Base de données (TP) – L2-GL-TP2", hours: 1 },
];

export const REPLAN_SLOTS = [
  { id: "p1", label: "Jeu. 12 nov. 2026", time: "13:30 – 14:30", room: "S204", best: true },
  { id: "p2", label: "Ven. 13 nov. 2026", time: "10:15 – 11:15", room: "S205", best: false },
  { id: "p3", label: "Mar. 17 nov. 2026", time: "13:30 – 14:30", room: "S204", best: false },
];

export const STATUS_LABEL: Record<DailySession["status"], string> = {
  realisee: "Réalisée",
  en_cours: "En cours",
  annulee: "Annulée",
  reprogrammee: "Reprogrammée",
  remplacee: "Remplacée",
  justifiee: "Justifiée",
};

/* ── Présences ───────────────────────────────────────────── */

export const STUDENTS = [
  "Abessolo Kevin",
  "Biloa Esther",
  "Djomo Patrick",
  "Kameni Laure",
  "Mbekou Thomas",
  "Metogo Déborah",
  "Tchoupo Yannick",
  "Fouda Nadine",
  "Ngassa Brice",
  "Eyenga Prisca",
  "Nkeng Samuel",
  "Tagne Olivia",
  "Onana Cédric",
  "Manga Ruth",
  "Bello Aïcha",
  "Nana Grâce",
  "Tchatchoua Éric",
  "Mouelle Sarah",
  "Ewane Junior",
  "Zoa Mélanie",
];

/** Étudiants absents au départ (indices dans STUDENTS). */
export const INITIAL_ABSENT = [4, 12];

export const PRESENCE_HISTORY = [
  { date: "Mar. 10 nov. 2026", course: "Anglais technique (TD)", teacher: "Mme. Ayissi Claire", ens: "present", etu: "18 / 20 (90 %)", status: "en_cours" },
  { date: "Jeu. 06 nov. 2026", course: "Réseaux informatiques (TP)", teacher: "M. Mbelek Jean-Paul", ens: "present", etu: "20 / 20 (100 %)", status: "realisee" },
  { date: "Mar. 03 nov. 2026", course: "Anglais technique (TD)", teacher: "Mme. Ayissi Claire", ens: "present", etu: "19 / 20 (95 %)", status: "realisee" },
  { date: "Jeu. 30 oct. 2026", course: "Génie logiciel (TD)", teacher: "Dr. Nguimatsia Rodrigue", ens: "absent", etu: "0 / 20 (0 %)", status: "annulee" },
] as const;
