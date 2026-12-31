"use client";

/* Référentiels partagés par les écrans Enseignants, Matières et Affectations. */

import { useMemo } from "react";
import { useApi } from "@/lib/use-api";

export interface Teacher {
  id: string;
  title: string | null;
  first_name: string;
  last_name: string;
  grade: string | null;
  email: string | null;
  phone: string | null;
  employee_code: string | null;
  availability_note: string | null;
  status: "pending" | "active" | "inactive";
  global_user_id: string | null;
}
export interface Availability {
  id: string;
  teacher: string;
  weekday: number;
  time_start: string;
  time_end: string;
  effect: "available" | "unavailable";
  valid_from: string;
  valid_to: string | null;
}
export interface Workload {
  id: string;
  teacher: string;
  max_weekly_minutes: number;
  max_daily_minutes: number;
  valid_from: string;
  valid_to: string | null;
}
export interface Preference {
  id: string;
  teacher: string;
  weekday: number;
  time_start: string;
  time_end: string;
  weight: number;
}
export interface Course {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
}
export interface Modality {
  id: string;
  code: string;
  name: string;
}
export interface TeachingGroup {
  id: string;
  code: string;
  label: string;
}
export interface Demand {
  id: string;
  planning_period: string;
  course: string;
  modality: string;
  required_minutes: number;
  delivered_before_minutes: number;
  min_session_minutes: number;
  max_session_minutes: number;
  status: "pending" | "ready" | "blocked" | "completed";
  groups: string[];
}
export interface Assignment {
  id: string;
  demand: string;
  teacher: string;
  role: "lead" | "assistant";
  assigned_minutes: number;
  status: "proposed" | "confirmed" | "replaced";
}
export interface Period {
  id: string;
  name: string;
  starts_on: string;
  ends_on: string;
}

export const teacherName = (t: Pick<Teacher, "title" | "first_name" | "last_name">) => [t.title, t.last_name, t.first_name].filter(Boolean).join(" ");

/** Demi-journées de la grille de disponibilités (mêmes bornes que le diagnostic). */
export const HALVES = [
  { key: "am", label: "Matin", start: "07:00", end: "13:30" },
  { key: "pm", label: "Après-midi", start: "13:30", end: "18:15" },
] as const;
export const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];

const hm = (t: string) => t.slice(0, 5);

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** Pause entre deux cours : l'application enseignant enregistre créneau par créneau, ce n'est pas un trou. */
const BREAK = 30;
type Window = { weekday: number; time_start: string; time_end: string };

/** Plages d'un jour ramenées à une demi-journée. */
export function clipped<W extends Window>(rows: W[], weekday: number, start: string, end: string) {
  return rows
    .filter((r) => r.weekday === weekday && hm(r.time_start) < end && hm(r.time_end) > start)
    .map((r) => ({ ...r, time_start: hm(r.time_start) < start ? start : hm(r.time_start), time_end: hm(r.time_end) > end ? end : hm(r.time_end) }))
    .sort((a, b) => a.time_start.localeCompare(b.time_start));
}

/** Demi-journée couverte en entier, en partie ou pas du tout. */
export function coverage(rows: Window[], weekday: number, start: string, end: string): "all" | "part" | "none" {
  const windows = clipped(rows, weekday, start, end);
  if (!windows.length) return "none";
  let at = minutes(windows[0].time_end);
  if (windows[0].time_start > start) return "part";
  for (const w of windows.slice(1)) {
    if (minutes(w.time_start) - at > BREAK) return "part";
    at = Math.max(at, minutes(w.time_end));
  }
  return at >= minutes(end) ? "all" : "part";
}

/** Minutes affectées (hors remplacées) sur une période, par enseignant. */
export function loadByTeacher(assignments: Assignment[], demands: Demand[], period: Period | undefined) {
  const m = new Map<string, number>();
  const inside = new Set(demands.filter((d) => !period || d.planning_period === period.id).map((d) => d.id));
  for (const a of assignments) if (a.status !== "replaced" && inside.has(a.demand)) m.set(a.teacher, (m.get(a.teacher) ?? 0) + a.assigned_minutes);
  return m;
}

/** Période en cours, sinon la prochaine, sinon la dernière. */
export function periodAt<P extends { starts_on: string; ends_on: string }>(periods: P[] | undefined, now: string) {
  const ps = [...(periods ?? [])].sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  return ps.find((p) => p.ends_on >= now) ?? ps.at(-1);
}

/** Semaines d'une période (au moins une). */
export function weeksOf(p: Period | undefined) {
  if (!p) return 1;
  return Math.max(1, Math.round((Date.parse(p.ends_on) - Date.parse(p.starts_on)) / (7 * 86400000)));
}

export function useReference() {
  const teachers = useApi<Teacher[]>("teachers", true);
  const courses = useApi<Course[]>("courses", true);
  const modalities = useApi<Modality[]>("modalities", true);
  const groups = useApi<TeachingGroup[]>("teaching-groups", true);
  const demands = useApi<Demand[]>("demands", true);
  const assignments = useApi<Assignment[]>("assignments", true);
  const periods = useApi<Period[]>("periods", true);
  const by = useMemo(
    () => ({
      teacher: new Map((teachers.data ?? []).map((x) => [x.id, x])),
      course: new Map((courses.data ?? []).map((x) => [x.id, x])),
      modality: new Map((modalities.data ?? []).map((x) => [x.id, x])),
      group: new Map((groups.data ?? []).map((x) => [x.id, x])),
    }),
    [teachers.data, courses.data, modalities.data, groups.data],
  );
  const all = [teachers, courses, modalities, groups, demands, assignments, periods];
  return {
    teachers,
    courses,
    modalities,
    groups,
    demands,
    assignments,
    periods,
    by,
    loading: all.some((x) => x.loading && !x.data),
    error: all.find((x) => x.error)?.error ?? null,
    reload: () => all.forEach((x) => x.reload()),
  };
}

export interface Half { key: string; label: string; start: string; end: string }
export interface Shape { days: string[]; halves: Half[] }
const DAY_NAMES = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

/**
 * Jours et demi-journées de la grille de disponibilités, tirés du calendrier de l'établissement :
 * matin = du premier au dernier créneau de cours commençant avant 12 h 30, après-midi = les suivants.
 * Sans calendrier ni créneau, la grille classique ci-dessus. null tant que le calendrier se charge.
 */
export function useCalendarShape(): Shape | null {
  const pols = useApi<{ id: string; priority: number }[]>("calendars", true);
  const pol = [...(pols.data ?? [])].sort((a, b) => b.priority - a.priority)[0];
  const slots = useApi<{ weekday: number; start_time: string; end_time: string; slot_kind: string }[]>(pol ? `calendar-slots?policy=${pol.id}` : null, true);
  return useMemo(() => {
    if (!pols.data && !pols.error) return null;
    if (pol && !slots.data && !slots.error) return null;
    const hm = (x: string) => x.slice(0, 5);
    const t = (slots.data ?? []).filter((s) => s.slot_kind === "teaching");
    if (!t.length) return { days: DAYS, halves: [...HALVES] };
    const span = (xs: typeof t) => ({ start: xs.map((s) => hm(s.start_time)).sort()[0], end: xs.map((s) => hm(s.end_time)).sort().at(-1)! });
    const am = t.filter((s) => hm(s.start_time) < "12:30");
    const pm = t.filter((s) => hm(s.start_time) >= "12:30");
    return {
      days: DAY_NAMES.slice(0, Math.max(...t.map((s) => s.weekday))),
      halves: [...(am.length ? [{ key: "am", label: "Matin", ...span(am) }] : []), ...(pm.length ? [{ key: "pm", label: "Après-midi", ...span(pm) }] : [])],
    };
  }, [pols.data, pols.error, pol, slots.data, slots.error]);
}
