"use client";

/*
 * État de la simulation, partagé par tous les écrans.
 * Il survit à la navigation et au rechargement : il est enregistré dans le
 * navigateur (localStorage) et ne revient à son état initial que par
 * « Réinitialiser la simulation ».
 */

import { useCallback, useSyncExternalStore } from "react";
import {
  DEFAULT_GRID,
  DIAG_ISSUES,
  INITIAL_ASSIGNMENTS,
  INITIAL_CAMPAIGN,
  INITIAL_DAILY,
  INITIAL_ORG,
  INITIAL_PEDAGOGY,
  INITIAL_REQUESTS,
  INITIAL_RETAKES,
  INITIAL_ROOMS,
  INITIAL_TEACHERS,
  PROPOSITIONS,
  SUBJECTS,
  type RequestItem,
  type RetakeItem,
} from "./data";
import { descendantIds } from "./org";
import type {
  Assignment,
  CalendarSession,
  Campaign,
  DailySession,
  FiliereData,
  LogEntry,
  OrgNode,
  Room,
  Subject,
  Teacher,
} from "./types";

export interface Version {
  id: string;
  n: number;
  label: string;
  at: string;
  quality: number;
  proposition: 1 | 2 | 3;
}

export type PubStatus = "brouillon" | "en_validation" | "valide" | "publie" | "corrections";
export type StepState = "attente" | "valide" | "corrections";

export interface Publication {
  status: PubStatus;
  rp: StepState;
  da: StepState;
  comment: string;
  mode: "maintenant" | "date" | "brouillon";
  date: string;
  time: string;
  notify: { ens: boolean; etu: boolean; resume: boolean };
  log: LogEntry[];
}

export interface Toast {
  id: number;
  message: string;
  tone: "success" | "info" | "warning";
}

export interface State {
  org: OrgNode[];
  orgSelected: string;
  orgExpanded: string[];
  pedagogy: Record<string, FiliereData>;
  rooms: Room[];
  floorSelected: string;
  teachers: Teacher[];
  subjects: Subject[];
  assignments: Assignment[];
  campaign: Campaign;
  diagResolved: string[];
  proposition: 1 | 2 | 3;
  versions: Version[];
  currentVersion: string;
  publication: Publication;
  daily: DailySession[];
  requests: RequestItem[];
  retakes: RetakeItem[];
  log: LogEntry[];
  /** Ajustements du calendrier des propositions, par « proposition-groupe ». */
  calEdits: Record<string, CalendarSession[]>;
  /** Étapes du parcours accomplies (id → heure). */
  steps: Record<string, string>;
  /** Saisies d'écran conservées (formulaires, réglages, brouillons). */
  memo: Record<string, unknown>;
  /** Dernier écran visité, pour « Reprendre la simulation ». */
  lastPath: string;
  toast: Toast | null;
  /** Vrai une fois l'état enregistré relu dans le navigateur. Non enregistré. */
  hydrated: boolean;
  /** Incrémenté à chaque rechargement complet des données (relecture, import, réinitialisation). Non enregistré. */
  rev: number;
}

function initialState(): State {
  return {
    org: INITIAL_ORG.map((n) => ({ ...n })),
    orgSelected: "gma",
    orgExpanded: ["gma", "cdla", "fsc", "dinf", "fgl", "gl2"],
    pedagogy: structuredClone(INITIAL_PEDAGOGY),
    rooms: INITIAL_ROOMS.map((r) => ({ ...r, equipments: [...r.equipments] })),
    floorSelected: "fA1",
    teachers: INITIAL_TEACHERS.map((t) => ({ ...t })),
    subjects: SUBJECTS.map((s) => ({ ...s })),
    assignments: structuredClone(INITIAL_ASSIGNMENTS),
    campaign: structuredClone(INITIAL_CAMPAIGN),
    diagResolved: [],
    proposition: 1,
    versions: [
      { id: "v3", n: 3, label: "Proposition 1 – Recommandée", at: "04 nov. 2026 – 10:24", quality: 92, proposition: 1 },
      { id: "v2", n: 2, label: "Proposition 2 – Équilibrée", at: "03 nov. 2026 – 16:47", quality: 88, proposition: 2 },
      { id: "v1", n: 1, label: "Brouillon initial", at: "03 nov. 2026 – 14:12", quality: 84, proposition: 3 },
    ],
    currentVersion: "v3",
    publication: {
      status: "brouillon",
      rp: "attente",
      da: "attente",
      comment: "",
      mode: "maintenant",
      date: "2026-11-20",
      time: "08:00",
      notify: { ens: true, etu: true, resume: true },
      log: [],
    },
    daily: INITIAL_DAILY.map((d) => ({ ...d })),
    requests: INITIAL_REQUESTS.map((r) => ({ ...r })),
    retakes: INITIAL_RETAKES.map((r) => ({ ...r })),
    log: [],
    calEdits: {},
    steps: {},
    memo: {},
    lastPath: "",
    toast: null,
    hydrated: false,
    rev: 0,
  };
}

const SERVER_STATE = initialState();
let state: State = initialState();
const listeners = new Set<() => void>();

/* ═══ Enregistrement dans le navigateur ══════════════════════ */

const STORAGE_KEY = "eduplan-simulation-v1";
const TRANSIENT: Array<keyof State> = ["toast", "hydrated", "rev"];
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function snapshot(s: State): Partial<State> {
  const copy: Partial<State> = { ...s };
  for (const k of TRANSIENT) delete copy[k];
  return copy;
}

function persist() {
  if (typeof window === "undefined" || !state.hydrated) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot(state)));
    } catch {
      /* stockage indisponible (navigation privée, quota) : la simulation reste en mémoire */
    }
  }, 250);
}

/** Relit la simulation enregistrée. Appelé une fois, après le premier rendu. */
export function hydrateFromStorage() {
  if (state.hydrated) return;
  let saved: Partial<State> = {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) saved = JSON.parse(raw) as Partial<State>;
  } catch {
    saved = {};
  }
  const base = initialState();
  const merged = { ...base } as State;
  for (const k of Object.keys(base) as Array<keyof State>) {
    if (TRANSIENT.includes(k) || !(k in saved)) continue;
    (merged as unknown as Record<string, unknown>)[k] = saved[k];
  }
  merged.publication = { ...base.publication, ...(saved.publication ?? {}) };
  merged.campaign = { ...base.campaign, ...(saved.campaign ?? {}) };
  state = { ...merged, hydrated: true, toast: null, rev: state.rev + 1 };
  emit();
}

/** Exporte la simulation en JSON (pour la rejouer sur un autre poste). */
export function exportSimulation(): string {
  return JSON.stringify({ app: "eduplan-maquettes", version: 1, savedAt: new Date().toISOString(), state: snapshot(state) }, null, 2);
}

/** Importe une simulation exportée. Renvoie un message d'erreur, ou null si tout va bien. */
export function importSimulation(text: string): string | null {
  try {
    const data = JSON.parse(text.replace(/^﻿/, "")) as { app?: string; state?: Partial<State> };
    if (data.app !== "eduplan-maquettes" || !data.state) return "Ce fichier n'est pas une simulation EduPlan.";
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data.state));
    state = { ...state, hydrated: false };
    hydrateFromStorage();
    showToast("Simulation importée.");
    return null;
  } catch {
    return "Fichier illisible : choisissez un export JSON d'EduPlan.";
  }
}

function emit() {
  for (const l of listeners) l();
  persist();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getState(): State {
  return state;
}

export function setState(update: Partial<State> | ((s: State) => Partial<State>)) {
  const patch = typeof update === "function" ? update(state) : update;
  state = { ...state, ...patch };
  emit();
}

/** Lit une portion de l'état. Le sélecteur doit renvoyer une valeur existante (pas un nouvel objet). */
export function useStore<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(state),
    () => selector(SERVER_STATE),
  );
}

let seq = 0;
export function uid(prefix: string): string {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${seq}`;
}

function nowLabel(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/* ═══ Général ════════════════════════════════════════════════ */

let toastSeq = 0;
export function showToast(message: string, tone: Toast["tone"] = "success") {
  toastSeq += 1;
  setState({ toast: { id: toastSeq, message, tone } });
}

export function dismissToast(id: number) {
  if (state.toast?.id === id) setState({ toast: null });
}

export function addLog(text: string) {
  setState((s) => ({ log: [{ id: uid("log"), at: nowLabel(), text }, ...s.log] }));
}

export function resetDemo() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* rien à effacer */
  }
  state = { ...initialState(), hydrated: true, rev: state.rev + 1 };
  emit();
  showToast("La simulation a été réinitialisée : retour aux données de départ.", "info");
}

/* ═══ Parcours ═══════════════════════════════════════════════ */

/** Marque une étape du parcours comme accomplie (la première fois seulement). */
export function markStep(id: string) {
  if (state.steps[id]) return;
  setState((s) => ({ steps: { ...s.steps, [id]: nowLabel() } }));
}

export function setLastPath(path: string) {
  if (state.lastPath !== path) setState({ lastPath: path });
}

/**
 * Comme useState, mais la valeur est gardée dans la simulation :
 * elle survit au changement d'écran et au rechargement.
 * `initial` doit être stable (constante de module ou valeur primitive).
 */
export function usePersisted<T>(key: string, initial: T): [T, (v: T | ((prev: T) => T)) => void] {
  const stored = useStore((s) => s.memo[key]) as T | undefined;
  const value = stored === undefined ? initial : stored;
  const set = useCallback(
    (v: T | ((prev: T) => T)) => {
      setState((s) => {
        const prev = (s.memo[key] === undefined ? initial : s.memo[key]) as T;
        const next = typeof v === "function" ? (v as (p: T) => T)(prev) : v;
        return { memo: { ...s.memo, [key]: next } };
      });
    },
    // `initial` est volontairement ignoré : seule la première valeur compte.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  return [value, set];
}

/** Écrit (ou efface, avec undefined) une saisie gardée dans la simulation. */
export function setMemo(key: string, value: unknown) {
  setState((s) => {
    const memo = { ...s.memo };
    if (value === undefined) delete memo[key];
    else memo[key] = value;
    return { memo };
  });
}

export function readMemo<T>(key: string, fallback: T): T {
  const v = state.memo[key];
  return v === undefined ? fallback : (v as T);
}

export function setCalEdits(key: string, sessions: CalendarSession[] | null) {
  setState((s) => {
    const next = { ...s.calEdits };
    if (sessions) next[key] = sessions;
    else delete next[key];
    return { calEdits: next };
  });
}

/* ═══ Organisation ═══════════════════════════════════════════ */

export function selectOrg(id: string) {
  setState({ orgSelected: id });
}

export function toggleOrg(id: string) {
  setState((s) => ({
    orgExpanded: s.orgExpanded.includes(id) ? s.orgExpanded.filter((x) => x !== id) : [...s.orgExpanded, id],
  }));
}

export function expandAllOrg() {
  setState((s) => ({ orgExpanded: s.org.map((n) => n.id) }));
}

export function collapseAllOrg() {
  setState({ orgExpanded: ["gma"] });
}

export function addOrgNode(input: Omit<OrgNode, "id" | "status" | "createdAt">): string {
  const id = uid("org");
  const created: OrgNode = { ...input, id, status: "actif", createdAt: "2026-11-16" };
  markStep("organisation");
  setState((s) => ({
    org: [...s.org, created],
    orgSelected: id,
    orgExpanded: input.parentId && !s.orgExpanded.includes(input.parentId) ? [...s.orgExpanded, input.parentId] : s.orgExpanded,
  }));
  return id;
}

export function updateOrgNode(id: string, patch: Partial<OrgNode>) {
  setState((s) => ({ org: s.org.map((n) => (n.id === id ? { ...n, ...patch } : n)) }));
}

export function moveOrgNode(id: string, parentId: string) {
  markStep("organisation");
  setState((s) => ({
    org: s.org.map((n) => (n.id === id ? { ...n, parentId } : n)),
    orgExpanded: s.orgExpanded.includes(parentId) ? s.orgExpanded : [...s.orgExpanded, parentId],
  }));
}

export function deleteOrgNode(id: string) {
  markStep("organisation");
  setState((s) => {
    const gone = new Set([id, ...descendantIds(s.org, id)]);
    const target = s.org.find((n) => n.id === id);
    return {
      org: s.org.filter((n) => !gone.has(n.id)),
      orgSelected: target?.parentId ?? "gma",
    };
  });
}

export function toggleArchiveOrgNode(id: string) {
  setState((s) => ({
    org: s.org.map((n) => (n.id === id ? { ...n, status: n.status === "actif" ? "archivé" : "actif" } : n)),
  }));
}

export function duplicateOrgNode(id: string): string | null {
  const source = state.org.find((n) => n.id === id);
  if (!source || !source.parentId) return null;
  const ids = [id, ...descendantIds(state.org, id)];
  const map = new Map(ids.map((old) => [old, uid("org")]));
  const copies = state.org
    .filter((n) => map.has(n.id))
    .map((n) => ({
      ...n,
      id: map.get(n.id)!,
      parentId: n.id === id ? n.parentId : map.get(n.parentId!)!,
      name: n.id === id ? `${n.name} (copie)` : n.name,
      code: n.id === id ? `${n.code}-C` : n.code,
      createdAt: "2026-11-16",
    }));
  const newId = map.get(id)!;
  markStep("organisation");
  setState((s) => ({ org: [...s.org, ...copies], orgSelected: newId }));
  return newId;
}

/* ═══ Pédagogie ══════════════════════════════════════════════ */

export function updatePedagogy(filiereId: string, update: (d: FiliereData) => FiliereData, fallback: FiliereData) {
  markStep("pedagogie");
  setState((s) => ({ pedagogy: { ...s.pedagogy, [filiereId]: update(s.pedagogy[filiereId] ?? fallback) } }));
}

/* ═══ Infrastructures ════════════════════════════════════════ */

export function selectFloor(id: string) {
  setState({ floorSelected: id });
}

export function addRooms(rooms: Room[]) {
  markStep("salles");
  setState((s) => ({ rooms: [...s.rooms, ...rooms] }));
}

export function upsertRoom(room: Room) {
  markStep("salles");
  setState((s) =>
    s.rooms.some((r) => r.id === room.id)
      ? { rooms: s.rooms.map((r) => (r.id === room.id ? room : r)) }
      : { rooms: [...s.rooms, room] },
  );
}

export function deleteRoom(id: string) {
  setState((s) => ({ rooms: s.rooms.filter((r) => r.id !== id) }));
}

/* ═══ Ressources ═════════════════════════════════════════════ */

export function addTeacher(t: Teacher) {
  markStep("enseignants");
  setState((s) => ({ teachers: [t, ...s.teachers] }));
}

export function updateTeacher(id: string, patch: Partial<Teacher>) {
  markStep("enseignants");
  setState((s) => ({ teachers: s.teachers.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
}

export function upsertAssignment(a: Assignment) {
  setState((s) =>
    s.assignments.some((x) => x.subjectId === a.subjectId)
      ? { assignments: s.assignments.map((x) => (x.subjectId === a.subjectId ? a : x)) }
      : { assignments: [...s.assignments, a] },
  );
}

/* ═══ Planification ══════════════════════════════════════════ */

export function updateCampaign(patch: Partial<Campaign>) {
  setState((s) => ({ campaign: { ...s.campaign, ...patch } }));
}

/** Corrige un problème du diagnostic et applique ses effets sur les autres écrans. */
export function resolveIssue(id: string) {
  if (state.diagResolved.includes(id)) return;
  setState((s) => {
    const patch: Partial<State> = { diagResolved: [...s.diagResolved, id] };
    if (id === "b1") {
      patch.teachers = s.teachers.map((t) => (t.id === "t8" ? { ...t, availability: DEFAULT_GRID } : t));
    }
    if (id === "b2" && !s.rooms.some((r) => r.name === "Labo 3")) {
      patch.rooms = [
        ...s.rooms,
        {
          id: "fA0-Labo 3",
          floorId: "fA0",
          name: "Labo 3",
          capacity: 30,
          type: "TP / Laboratoire",
          equipments: ["videoprojecteur", "wifi", "ordinateurs"],
          status: "active",
          access: "Tout le campus",
          shared: true,
          priority: "Normale",
          hours: "07:00 – 20:00",
        },
      ];
    }
    if (id === "w4") {
      patch.rooms = (patch.rooms ?? s.rooms).map((r) =>
        r.name === "S206" ? { ...r, equipments: ["videoprojecteur", "wifi"] } : r,
      );
    }
    if (id === "b3" || id === "w3") {
      patch.assignments = s.assignments.map((a) => {
        if (id === "b3" && a.subjectId === "s-ang210") return { ...a, teachers: { ...a.teachers, TD: "t2" } };
        if (id === "w3" && a.subjectId === "s-inf340") return { ...a, teachers: { ...a.teachers, TP: "t6" } };
        return a;
      });
    }
    return patch;
  });
  const issue = DIAG_ISSUES.find((i) => i.id === id);
  if (issue) addLog(`Diagnostic : « ${issue.title} » corrigé.`);
}

export function selectProposition(n: 1 | 2 | 3) {
  setState({ proposition: n });
}

/** Rattache la proposition retenue à une version (en crée une si besoin). */
export function commitProposition() {
  const p = PROPOSITIONS.find((x) => x.id === state.proposition)!;
  markStep("propositions");
  const existing = state.versions.find((v) => v.proposition === p.id);
  if (existing) {
    setState({ currentVersion: existing.id });
    return;
  }
  const n = Math.max(...state.versions.map((v) => v.n)) + 1;
  const v: Version = { id: `v${n}`, n, label: p.name, at: "16 nov. 2026 – " + nowLabel(), quality: p.quality, proposition: p.id };
  setState((s) => ({ versions: [v, ...s.versions], currentVersion: v.id }));
}

export function saveVersion() {
  const p = PROPOSITIONS.find((x) => x.id === state.proposition)!;
  const n = Math.max(...state.versions.map((v) => v.n)) + 1;
  const v: Version = {
    id: `v${n}`,
    n,
    label: `${p.name} (révision)`,
    at: "16 nov. 2026 – " + nowLabel(),
    quality: p.quality,
    proposition: p.id,
  };
  setState((s) => ({ versions: [v, ...s.versions], currentVersion: v.id }));
  showToast(`Version v${n} enregistrée.`);
}

export function restoreVersion(id: string) {
  const v = state.versions.find((x) => x.id === id);
  if (!v) return;
  setState({ currentVersion: id, proposition: v.proposition });
  showToast(`Version v${v.n} restaurée comme version de travail.`, "info");
}

function pubLog(text: string): LogEntry {
  return { id: uid("pub"), at: nowLabel(), text };
}

export function updatePublication(patch: Partial<Publication>) {
  setState((s) => ({ publication: { ...s.publication, ...patch } }));
}

export function submitPublication() {
  setState((s) => ({
    publication: {
      ...s.publication,
      status: "en_validation",
      rp: "attente",
      da: "attente",
      comment: "",
      log: [pubLog("Soumis pour validation au responsable pédagogique."), ...s.publication.log],
    },
  }));
  showToast("Emploi du temps soumis pour validation.");
}

export function decide(role: "rp" | "da", approve: boolean, comment = "") {
  const who = role === "rp" ? "Responsable pédagogique" : "Direction académique";
  setState((s) => {
    const p = s.publication;
    if (!approve) {
      return {
        publication: {
          ...p,
          status: "corrections",
          [role]: "corrections",
          comment,
          log: [pubLog(`${who} : corrections demandées — « ${comment} »`), ...p.log],
        },
      };
    }
    const next: Publication = {
      ...p,
      [role]: "valide",
      log: [pubLog(`${who} : validé.`), ...p.log],
    };
    if (role === "da") next.status = "valide";
    return { publication: next };
  });
  showToast(approve ? `${who} : validé.` : `${who} : corrections demandées.`, approve ? "success" : "warning");
}

export function publish(counts: { teachers: number; groups: number }) {
  setState((s) => {
    const p = s.publication;
    const lines: LogEntry[] = [];
    if (p.mode === "date") {
      lines.push(pubLog(`Publication programmée le ${p.date} à ${p.time}.`));
    } else {
      lines.push(pubLog(`Version ${s.currentVersion} publiée.`));
      if (p.notify.ens) lines.push(pubLog(`Notification simulée : ${counts.teachers} enseignants informés.`));
      if (p.notify.etu) lines.push(pubLog(`Notification simulée : ${counts.groups} groupes d'étudiants informés.`));
      if (p.notify.resume) lines.push(pubLog("Notification simulée : résumé des changements envoyé."));
    }
    return { publication: { ...p, status: "publie", log: [...lines.reverse(), ...p.log] } };
  });
  showToast(
    state.publication.mode === "date" ? "Publication programmée." : "Emploi du temps publié. Aucun message réel n'a été envoyé.",
  );
}

/* ═══ Exploitation ═══════════════════════════════════════════ */

export function updateDaily(id: string, patch: Partial<DailySession>) {
  markStep("suivi");
  setState((s) => ({ daily: s.daily.map((d) => (d.id === id ? { ...d, ...patch } : d)) }));
}

export function decideRequest(id: string, decision: "approuvee" | "refusee") {
  const r = state.requests.find((x) => x.id === id);
  markStep("suivi");
  setState((s) => ({ requests: s.requests.map((x) => (x.id === id ? { ...x, state: decision } : x)) }));
  if (r) addLog(`${r.title} : ${decision === "approuvee" ? "approuvée" : "refusée"}.`);
}

export function removeRetake(id: string) {
  setState((s) => ({ retakes: s.retakes.filter((r) => r.id !== id) }));
}

export function addRetake(item: RetakeItem) {
  setState((s) => (s.retakes.some((r) => r.id === item.id) ? {} : { retakes: [...s.retakes, item] }));
}
