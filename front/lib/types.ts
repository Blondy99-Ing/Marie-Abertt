/* Types métier partagés par tous les écrans. */

export type OrgType =
  | "Groupe"
  | "Campus"
  | "Faculté"
  | "École"
  | "Département"
  | "Filière"
  | "Option / Série"
  | "Niveau"
  | "Classe"
  | "Groupe personnalisé";

export interface OrgNode {
  id: string;
  parentId: string | null;
  name: string;
  code: string;
  type: OrgType;
  description: string;
  status: "actif" | "archivé";
  responsable?: string;
  createdAt: string;
}

/* ── Pédagogie ───────────────────────────────────────────── */

export interface Level {
  id: string;
  name: string;
  cycle: "Licence" | "Master";
  hours: number;
  active: boolean;
}

export interface Group {
  id: string;
  label: string;
  kind: "TD" | "TP";
  size: number;
}

export interface ClassRow {
  id: string;
  levelId: string;
  name: string;
  groups: Group[];
}

export interface FiliereData {
  levels: Level[];
  classes: ClassRow[];
}

/* ── Infrastructures ─────────────────────────────────────── */

export type Equipment = "videoprojecteur" | "wifi" | "sono" | "clim" | "ordinateurs";
export type RoomType = "Cours magistral" | "TD" | "TP / Laboratoire" | "Salle spécialisée";

export interface Campus {
  id: string;
  name: string;
}
export interface Building {
  id: string;
  campusId: string;
  name: string;
}
export interface Floor {
  id: string;
  buildingId: string;
  name: string;
}

export interface Room {
  id: string;
  floorId: string;
  name: string;
  capacity: number;
  type: RoomType;
  equipments: Equipment[];
  status: "active" | "maintenance";
  access: string;
  shared: boolean;
  priority: "Basse" | "Normale" | "Haute";
  hours: string;
}

/* ── Ressources ──────────────────────────────────────────── */

export type AvailState = "dispo" | "indispo" | "pref" | "vide";
/** [ligne horaire][jour] */
export type AvailabilityGrid = AvailState[][];

export interface Teacher {
  id: string;
  title: string;
  first: string;
  last: string;
  grade: string;
  status: "actif" | "attente";
  email: string;
  phone: string;
  city: string;
  department: string;
  subjects: string[];
  qualifications: string[];
  availability: AvailabilityGrid | null;
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  filiereId: string;
  levelLabel: string;
  cm: number;
  td: number;
  tp: number;
}

export type Kind = "CM" | "TD" | "TP";

export interface Assignment {
  subjectId: string;
  volumes: Record<Kind, number>;
  groups: Record<Kind, number>;
  teachers: Partial<Record<Kind, string>>;
  teamLabel?: string;
}

/* ── Planification ───────────────────────────────────────── */

export interface Campaign {
  name: string;
  kind: "semestrielle" | "trimestrielle" | "mensuelle" | "personnalisee";
  start: string;
  end: string;
  levelIds: string[];
  /** Groupes retenus, sous la forme « <niveau>-g<n> » (ex. gl2-g1). */
  groupIds: string[];
  days: boolean[];
  dayStart: string;
  dayEnd: string;
  slot: "1h" | "1h30" | "2h";
  pause: boolean;
  pauseFrom: string;
  pauseTo: string;
  objectives: Record<string, boolean>;
}

export interface CalendarSession {
  id: string;
  day: number;
  row: number;
  span: number;
  course: string;
  kind: Kind;
  teacher: string;
  room: string;
  locked: boolean;
}

/* ── Exploitation ────────────────────────────────────────── */

export type DailyStatus = "realisee" | "en_cours" | "annulee" | "reprogrammee" | "remplacee" | "justifiee";

export interface DailySession {
  id: string;
  time: string;
  course: string;
  kind: Kind;
  group: string;
  teacher: string;
  room: string;
  status: DailyStatus;
  reason?: string;
}

export interface LogEntry {
  id: string;
  at: string;
  text: string;
}
