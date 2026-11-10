import { create, type StoreApi, type UseBoundStore } from "zustand";
import { persist } from "zustand/middleware";
export type NodeType =
  | "groupe"
  | "etablissement"
  | "campus"
  | "departement"
  | "filiere"
  | "niveau"
  | "classe"
  | "autre";
export type OrgNode = {
  id: string;
  parentId: string | null;
  type: NodeType;
  name: string;
  code: string;
  city?: string;
  description?: string;
  archived?: boolean;
  inheritance?: "herite" | "personnalise" | "verrouille";
};
export type Teacher = {
  id: string;
  name: string;
  email: string;
  subjectIds: string[];
  available: number[];
  preferred: number[];
  maxHours: number;
  phone?: string;
  title?: string;
  department?: string;
  status?: "active" | "pending";
  specialties?: string[];
  qualifications?: string[];
  campus?: string;
  slotAvailability?: Record<
    string,
    "unknown" | "available" | "preferred" | "unavailable"
  >;
};
export type Subject = {
  id: string;
  name: string;
  code?: string;
  hours: number;
  cmHours?: number;
  tdHours?: number;
  tpHours?: number;
  teacherId: string;
  groupId: string;
  roomType: string;
};
export type Room = {
  id: string;
  name: string;
  capacity: number;
  type: string;
  campusId: string;
  building?: string;
  floor?: string;
  equipment?: string[];
};
export type Session = {
  id: string;
  subjectId: string;
  teacherId: string;
  groupId: string;
  roomId: string;
  day: number;
  slot: number;
  locked: boolean;
};
export type Theme = {
  brand: string;
  primary: string;
  nav: string;
  radius: number;
  font: string;
  compact: boolean;
};
export type Campaign = {
  name: string;
  year: string;
  period: string;
  scopeIds: string[];
  mode: "auto" | "assiste";
  maxConsecutive: number;
  breakMinutes: number;
  prioritizePreferences: boolean;
  balanceDays: boolean;
};
export type ChangeRequest = {
  id: string;
  sessionId: string;
  kind: "absence" | "salle" | "report" | "annulation";
  reason: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  resolvedAt?: string;
  targetDay?: number;
  targetSlot?: number;
  targetRoomId?: string;
};
export type ApprovalStatus = "draft" | "review" | "approved" | "published";
export type ScheduleVersion = {
  version: number;
  publishedAt: string;
  campaignName: string;
  sessions: Session[];
};
export type EduState = {
  nodes: OrgNode[];
  teachers: Teacher[];
  subjects: Subject[];
  rooms: Room[];
  sessions: Session[];
  campaign: Campaign;
  theme: Theme;
  published: boolean;
  approvalStatus: ApprovalStatus;
  reviewComment: string;
  versions: ScheduleVersion[];
  changeRequests: ChangeRequest[];
  requestChange: (
    v: Omit<ChangeRequest, "id" | "status" | "createdAt">,
  ) => void;
  resolveChange: (
    id: string,
    approved: boolean,
  ) => { ok: boolean; message: string };
  submitReview: () => void;
  approve: () => void;
  requestChanges: (reason: string) => void;
  publishVersion: () => void;
  wizard: number;
  page: string;
  selectedNode: string;
  generationStatus: string;
  setPage: (p: string) => void;
  setWizard: (n: number) => void;
  setSelectedNode: (id: string) => void;
  addNode: (v: Omit<OrgNode, "id">) => void;
  updateNode: (id: string, v: Partial<OrgNode>) => void;
  deleteNode: (id: string) => void;
  addTeacher: (v: Omit<Teacher, "id">) => void;
  updateTeacher: (id: string, v: Partial<Teacher>) => void;
  deleteTeacher: (id: string) => void;
  addSubject: (v: Omit<Subject, "id">) => void;
  updateSubject: (id: string, v: Partial<Subject>) => void;
  deleteSubject: (id: string) => void;
  addRoom: (v: Omit<Room, "id">) => void;
  deleteRoom: (id: string) => void;
  setCampaign: (v: Partial<Campaign>) => void;
  setTheme: (v: Partial<Theme>) => void;
  setSessions: (v: Session[]) => void;
  updateSession: (id: string, v: Partial<Session>) => void;
  setPublished: (v: boolean) => void;
  setGenerationStatus: (v: string) => void;
  reset: () => void;
  load: (v: Partial<EduState>) => void;
};
export const sampleNodes: OrgNode[] = [
  {
    id: "root",
    parentId: null,
    type: "groupe",
    name: "Groupe Marie-Albert",
    code: "GMA",
    city: "Douala",
  },
  {
    id: "inst",
    parentId: "root",
    type: "etablissement",
    name: "Institut Marie-Albert",
    code: "IMA",
  },
  {
    id: "camp-dla",
    parentId: "inst",
    type: "campus",
    name: "Campus Douala",
    code: "DLA",
    city: "Douala",
  },
  {
    id: "camp-yde",
    parentId: "inst",
    type: "campus",
    name: "Campus Yaoundé",
    code: "YDE",
    city: "Yaoundé",
  },
  {
    id: "dep-info",
    parentId: "camp-dla",
    type: "departement",
    name: "Département Informatique",
    code: "INFO",
  },
  {
    id: "fil-gl",
    parentId: "dep-info",
    type: "filiere",
    name: "Génie logiciel",
    code: "GL",
  },
  {
    id: "n1",
    parentId: "fil-gl",
    type: "niveau",
    name: "Licence 1",
    code: "L1",
  },
  {
    id: "n2",
    parentId: "fil-gl",
    type: "niveau",
    name: "Licence 2",
    code: "L2",
  },
  { id: "g-a", parentId: "n2", type: "classe", name: "Groupe A", code: "GA" },
  { id: "g-b", parentId: "n2", type: "classe", name: "Groupe B", code: "GB" },
  {
    id: "dep-gestion",
    parentId: "camp-dla",
    type: "departement",
    name: "Département Gestion",
    code: "GEST",
  },
];
export const sampleTeachers: Teacher[] = [
  {
    id: "t1",
    name: "Dr. Ndiaye Paul",
    email: "ndiaye@marie-albert.edu",
    subjectIds: ["s1"],
    available: [0, 1, 2, 3, 4],
    preferred: [0, 2],
    maxHours: 20,
    phone: "+237 6 98 76 54 32",
    title: "Maître de conférences",
    department: "Sciences exactes",
    status: "active",
    specialties: ["Mathématiques", "Physique"],
    qualifications: ["Doctorat en mathématiques appliquées", "Master en mathématiques"],
    campus: "Douala",
  },
  {
    id: "t2",
    name: "Pr. Mbezele Aline",
    email: "mbezele@marie-albert.edu",
    subjectIds: ["s2"],
    available: [0, 1, 3, 4],
    preferred: [1, 3],
    maxHours: 18,
    phone: "+237 6 77 24 18 08",
    title: "Professeure titulaire",
    department: "Informatique",
    status: "active",
    specialties: ["Bases de données", "Algorithmique"],
    qualifications: ["Doctorat en informatique"],
    campus: "Douala",
  },
  {
    id: "t3",
    name: "M. Kamga Yves",
    email: "kamga@marie-albert.edu",
    subjectIds: ["s3", "s4"],
    available: [0, 1, 2, 3, 4],
    preferred: [2, 4],
    maxHours: 20,
    phone: "+237 6 90 44 31 12",
    title: "Chargé de cours",
    department: "Informatique",
    status: "active",
    specialties: ["Génie logiciel", "Java"],
    qualifications: ["Master en génie logiciel"],
    campus: "Douala",
  },
  {
    id: "t4",
    name: "Mme Fosto Claire",
    email: "fosto@marie-albert.edu",
    subjectIds: ["s5"],
    available: [1, 2, 3, 4],
    preferred: [2, 3],
    maxHours: 16,
    phone: "+237 6 55 16 82 41",
    title: "Assistante",
    department: "Réseaux & systèmes",
    status: "pending",
    specialties: ["Réseaux", "Sécurité"],
    qualifications: ["Master réseaux et télécommunications"],
    campus: "Douala",
  },
];
export const sampleSubjects: Subject[] = [
  {
    id: "s1",
    name: "Algorithmique",
    hours: 4,
    teacherId: "t1",
    groupId: "g-a",
    roomType: "Standard",
  },
  {
    id: "s2",
    name: "Bases de données",
    hours: 4,
    teacherId: "t2",
    groupId: "g-a",
    roomType: "Informatique",
  },
  {
    id: "s3",
    name: "POO (Java)",
    hours: 4,
    teacherId: "t3",
    groupId: "g-a",
    roomType: "Informatique",
  },
  {
    id: "s4",
    name: "Génie logiciel",
    hours: 2,
    teacherId: "t3",
    groupId: "g-b",
    roomType: "Standard",
  },
  {
    id: "s5",
    name: "Réseaux",
    hours: 4,
    teacherId: "t4",
    groupId: "g-b",
    roomType: "Informatique",
  },
];
export const sampleRooms: Room[] = [
  {
    id: "r1",
    name: "Salle A1",
    capacity: 60,
    type: "Standard",
    campusId: "camp-dla",
  },
  {
    id: "r2",
    name: "Salle A2",
    capacity: 45,
    type: "Standard",
    campusId: "camp-dla",
  },
  {
    id: "r3",
    name: "Laboratoire INFO",
    capacity: 35,
    type: "Informatique",
    campusId: "camp-dla",
  },
  {
    id: "r4",
    name: "Salle B1",
    capacity: 50,
    type: "Standard",
    campusId: "camp-dla",
  },
];
const base = {
  nodes: sampleNodes,
  teachers: sampleTeachers,
  subjects: sampleSubjects,
  rooms: sampleRooms,
  sessions: [] as Session[],
  campaign: {
    name: "Emploi du temps — Semestre 1",
    year: "2026 – 2027",
    period: "Semestre 1",
    scopeIds: ["camp-dla"],
    mode: "auto" as const,
    maxConsecutive: 4,
    breakMinutes: 15,
    prioritizePreferences: true,
    balanceDays: true,
  },
  theme: {
    brand: "EduPlan",
    primary: "#075EEB",
    nav: "#061B3A",
    radius: 10,
    font: '"Plus Jakarta Sans", Inter, Arial, sans-serif',
    compact: false,
  },
  published: false,
  approvalStatus: "draft" as ApprovalStatus,
  reviewComment: "",
  versions: [] as ScheduleVersion[],
  changeRequests: [] as ChangeRequest[],
  wizard: 1,
  page: "dashboard",
  selectedNode: "camp-dla",
  generationStatus: "",
};
const uid = () => Math.random().toString(36).slice(2, 10);
export const useEdu: UseBoundStore<StoreApi<EduState>> = create<EduState>()(
  persist<EduState, [], [], Partial<EduState>>(
    (set, get) => ({
      ...base,
      setPage: (page) => set({ page }),
      setWizard: (wizard) => set({ wizard }),
      setSelectedNode: (selectedNode) => set({ selectedNode }),
      addNode: (v) =>
        set((s) => ({ nodes: [...s.nodes, { ...v, id: uid() }] })),
      updateNode: (id, v) =>
        set((s) => ({
          nodes: s.nodes.map((n) => (n.id === id ? { ...n, ...v } : n)),
        })),
      deleteNode: (id) =>
        set((s) => {
          const removed = new Set([id]);
          let changed = true;
          while (changed) {
            changed = false;
            for (const n of s.nodes)
              if (n.parentId && removed.has(n.parentId) && !removed.has(n.id)) {
                removed.add(n.id);
                changed = true;
              }
          }
          return {
            nodes: s.nodes.filter((n) => !removed.has(n.id)),
            selectedNode: "root",
          };
        }),
      addTeacher: (v) =>
        set((s) => ({ teachers: [...s.teachers, { ...v, id: uid() }] })),
      updateTeacher: (id, v) =>
        set((s) => ({
          teachers: s.teachers.map((t) => (t.id === id ? { ...t, ...v } : t)),
        })),
      deleteTeacher: (id) =>
        set((s) => ({ teachers: s.teachers.filter((t) => t.id !== id) })),
      addSubject: (v) =>
        set((s) => ({ subjects: [...s.subjects, { ...v, id: uid() }] })),
      updateSubject: (id, v) =>
        set((s) => ({
          subjects: s.subjects.map((t) => (t.id === id ? { ...t, ...v } : t)),
        })),
      deleteSubject: (id) =>
        set((s) => ({ subjects: s.subjects.filter((t) => t.id !== id) })),
      addRoom: (v) =>
        set((s) => ({ rooms: [...s.rooms, { ...v, id: uid() }] })),
      deleteRoom: (id) =>
        set((s) => ({ rooms: s.rooms.filter((t) => t.id !== id) })),
      setCampaign: (v) => set((s) => ({ campaign: { ...s.campaign, ...v } })),
      setTheme: (v) => set((s) => ({ theme: { ...s.theme, ...v } })),
      setSessions: (sessions) =>
        set({
          sessions,
          published: false,
          approvalStatus: "draft",
          reviewComment: "",
        }),
      updateSession: (id, v) =>
        set((s) => ({
          sessions: s.sessions.map((x) => (x.id === id ? { ...x, ...v } : x)),
          published: false,
          approvalStatus: "draft",
        })),
      setPublished: (published) =>
        set({ published, approvalStatus: published ? "published" : "draft" }),
      requestChange: (v) =>
        set((s) => ({
          changeRequests: [
            ...s.changeRequests,
            {
              ...v,
              id: uid(),
              status: "pending",
              createdAt: new Date().toISOString(),
            },
          ],
        })),
      resolveChange: (id, approved) => {
        const s = get(),
          request = s.changeRequests.find((r) => r.id === id);
        if (!request || request.status !== "pending")
          return { ok: false, message: "Demande introuvable ou déjà traitée" };
        const session = s.sessions.find((x) => x.id === request.sessionId);
        if (!session) return { ok: false, message: "Séance introuvable" };
        if (approved) {
          const next = {
            ...session,
            day: request.targetDay ?? session.day,
            slot: request.targetSlot ?? session.slot,
            roomId: request.targetRoomId ?? session.roomId,
          };
          if (request.kind === "salle" && next.roomId === session.roomId)
            return { ok: false, message: "Sélectionnez une autre salle" };
          if (
            request.kind === "report" &&
            next.day === session.day &&
            next.slot === session.slot
          )
            return { ok: false, message: "Sélectionnez un autre créneau" };
          const teacher = s.teachers.find((t) => t.id === next.teacherId);
          if (
            !teacher?.available.includes(next.day) &&
            request.kind !== "annulation"
          )
            return { ok: false, message: "Enseignant indisponible" };
          const subject = s.subjects.find((x) => x.id === next.subjectId);
          const room = s.rooms.find((x) => x.id === next.roomId);
          if (
            request.kind !== "annulation" &&
            (!room || room.type !== subject?.roomType)
          )
            return { ok: false, message: "Salle incompatible" };
          if (request.kind === "absence") {
            set({
              changeRequests: s.changeRequests.map((x) =>
                x.id === id
                  ? {
                      ...x,
                      status: "approved",
                      resolvedAt: new Date().toISOString(),
                    }
                  : x,
              ),
            });
            return {
              ok: true,
              message:
                "Absence signalée ; organisez un report, remplacement ou une annulation séparément",
            };
          }
          const trial =
            request.kind === "annulation"
              ? s.sessions.filter((x) => x.id !== session.id)
              : s.sessions.map((x) => (x.id === session.id ? next : x));
          if (conflicts(trial).length)
            return { ok: false, message: conflicts(trial)[0] };
          set({
            sessions: trial,
            published: false,
            approvalStatus: "draft",
            changeRequests: s.changeRequests.map((x) =>
              x.id === id
                ? {
                    ...x,
                    status: "approved",
                    resolvedAt: new Date().toISOString(),
                  }
                : x,
            ),
          });
        } else
          set({
            changeRequests: s.changeRequests.map((x) =>
              x.id === id
                ? {
                    ...x,
                    status: "rejected",
                    resolvedAt: new Date().toISOString(),
                  }
                : x,
            ),
          });
        return {
          ok: true,
          message: approved
            ? "Changement approuvé et appliqué au brouillon"
            : "Demande rejetée",
        };
      },
      submitReview: () => set({ approvalStatus: "review", reviewComment: "" }),
      approve: () =>
        set((s) =>
          s.approvalStatus === "review" ? { approvalStatus: "approved" } : {},
        ),
      requestChanges: (reason) =>
        set({ approvalStatus: "draft", reviewComment: reason }),
      publishVersion: () =>
        set((s) =>
          s.approvalStatus !== "approved"
            ? {}
            : {
                published: true,
                approvalStatus: "published",
                versions: [
                  ...s.versions,
                  {
                    version: s.versions.length + 1,
                    publishedAt: new Date().toISOString(),
                    campaignName: s.campaign.name,
                    sessions: s.sessions.map((x) => ({ ...x })),
                  },
                ],
              },
        ),
      setGenerationStatus: (generationStatus) => set({ generationStatus }),
      reset: () => set({ ...base }),
      load: (v) => set((s) => ({ ...s, ...v })),
    }),
    {
      name: "eduplan-studio-v1",
      partialize: (s) => ({
        nodes: s.nodes,
        teachers: s.teachers,
        subjects: s.subjects,
        rooms: s.rooms,
        sessions: s.sessions,
        campaign: s.campaign,
        theme: s.theme,
        published: s.published,
        approvalStatus: s.approvalStatus,
        reviewComment: s.reviewComment,
        versions: s.versions,
        changeRequests: s.changeRequests,
        wizard: s.wizard,
        page: s.page,
        selectedNode: s.selectedNode,
        generationStatus: s.generationStatus,
      }),
      merge: (persisted, current) => ({
        ...current,
        ...(persisted as Partial<EduState>),
        theme: {
          ...current.theme,
          ...(persisted as Partial<EduState>)?.theme,
          ...((persisted as Partial<EduState>)?.theme?.primary === "#6424e8"
            ? { primary: "#075EEB", nav: "#061B3A", radius: 10 }
            : {}),
        },
        approvalStatus:
          (persisted as Partial<EduState>)?.approvalStatus ??
          ((persisted as Partial<EduState>)?.published ? "published" : "draft"),
        reviewComment: (persisted as Partial<EduState>)?.reviewComment ?? "",
        versions: (persisted as Partial<EduState>)?.versions ?? [],
        changeRequests: (persisted as Partial<EduState>)?.changeRequests ?? [],
      }),
    },
  ),
);
export const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];
export const SLOTS = [
  "08:00 – 10:00",
  "10:15 – 12:15",
  "13:00 – 15:00",
  "15:15 – 17:15",
];
export function descendants(nodes: OrgNode[], id: string): string[] {
  const found = [id];
  for (let i = 0; i < found.length; i++)
    for (const n of nodes) if (n.parentId === found[i]) found.push(n.id);
  return found;
}
export function conflicts(sessions: Session[]): string[] {
  const issues: string[] = [];
  for (let i = 0; i < sessions.length; i++)
    for (let j = i + 1; j < sessions.length; j++) {
      const a = sessions[i],
        b = sessions[j];
      if (a.day !== b.day || a.slot !== b.slot) continue;
      if (a.teacherId === b.teacherId)
        issues.push("Enseignant affecté simultanément à deux cours");
      if (a.roomId === b.roomId) issues.push("Salle réservée simultanément");
      if (a.groupId === b.groupId)
        issues.push("Groupe ayant deux cours simultanés");
    }
  return issues;
}
/** Two-hour slots: report every unplaced teaching hour instead of silently truncating quotas. */
export function scheduleCoverage(subjects: Subject[], sessions: Session[]) {
  return subjects.map((subject) => {
    const required = Math.max(0, subject.hours);
    const planned =
      sessions.filter((s) => s.subjectId === subject.id).length * 2;
    return {
      subjectId: subject.id,
      name: subject.name,
      required,
      planned,
      missing: Math.max(0, required - planned),
    };
  });
}
export function campaignSubjects(
  nodes: OrgNode[],
  subjects: Subject[],
  campaign: Campaign,
): Subject[] {
  if (!campaign.scopeIds.length) return [];
  const allowed = new Set(
    campaign.scopeIds.flatMap((id) => descendants(nodes, id)),
  );
  return subjects.filter((s) => allowed.has(s.groupId));
}
export function generateSchedule(
  teachers: Teacher[],
  subjects: Subject[],
  rooms: Room[],
  old: Session[],
  campaign: Campaign,
): { sessions: Session[]; unplaced: string[] } {
  const target = new Set(subjects.map((s) => s.id));
  const sessions = old.filter((s) => s.locked || !target.has(s.subjectId));
  const unplaced: string[] = [];
  for (const subject of subjects) {
    const required = Math.ceil(Math.max(0, subject.hours) / 2);
    const teacher = teachers.find((t) => t.id === subject.teacherId);
    const campusRoomIds = new Set(
      rooms.filter((r) => r.type === subject.roomType).map((r) => r.id),
    );
    let already = sessions.filter((s) => s.subjectId === subject.id).length;
    for (; already < required; already++) {
      const candidates: {
        day: number;
        slot: number;
        roomId: string;
        score: number;
      }[] = [];
      for (let day = 0; day < DAYS.length; day++)
        for (let slot = 0; slot < SLOTS.length; slot++)
          for (const room of rooms) {
            if (
              !campusRoomIds.has(room.id) ||
              !teacher ||
              !teacher.available.includes(day)
            )
              continue;
            if (
              sessions.some(
                (s) =>
                  s.day === day &&
                  s.slot === slot &&
                  (s.teacherId === subject.teacherId ||
                    s.groupId === subject.groupId ||
                    s.roomId === room.id),
              )
            )
              continue;
            const weeklyTeacherHours =
              sessions.filter((s) => s.teacherId === teacher.id).length * 2;
            if (weeklyTeacherHours + 2 > teacher.maxHours) continue;
            const dailyTeacherHours =
              sessions.filter(
                (s) => s.teacherId === teacher.id && s.day === day,
              ).length * 2;
            if (dailyTeacherHours + 2 > campaign.maxConsecutive) continue;
            const pref = teacher.preferred.includes(day) ? 25 : 0;
            const load = sessions.filter(
              (s) => s.day === day && s.groupId === subject.groupId,
            ).length;
            const score =
              (campaign.prioritizePreferences ? pref : 0) -
              (campaign.balanceDays ? load * 12 : 0) -
              slot * 2;
            candidates.push({ day, slot, roomId: room.id, score });
          }
      candidates.sort(
        (a, b) => b.score - a.score || a.day - b.day || a.slot - b.slot,
      );
      if (!candidates.length) {
        unplaced.push(
          subject.name + " — " + (required - already) * 2 + " h non placées",
        );
        break;
      }
      const choice = candidates[0];
      sessions.push({
        id: uid(),
        subjectId: subject.id,
        teacherId: subject.teacherId,
        groupId: subject.groupId,
        roomId: choice.roomId,
        day: choice.day,
        slot: choice.slot,
        locked: false,
      });
    }
  }
  return { sessions, unplaced };
}
