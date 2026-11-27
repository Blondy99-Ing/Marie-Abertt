/*
 * Valeurs de départ des réglages gardés dans la simulation (usePersisted).
 * Partagées entre les écrans qui les saisissent et ceux qui les relisent.
 */

export interface Slot {
  id: number;
  start: string;
  end: string;
  label: string;
}

export const DEFAULT_DAYS = [true, true, true, true, true, false, false];

export const DEFAULT_SLOTS: Slot[] = [
  { id: 1, start: "07:00", end: "09:00", label: "Créneau 1" },
  { id: 2, start: "09:15", end: "11:15", label: "Créneau 2" },
  { id: 3, start: "11:30", end: "13:30", label: "Créneau 3" },
  { id: 4, start: "14:00", end: "16:00", label: "Créneau 4" },
  { id: 5, start: "16:15", end: "18:15", label: "Créneau 5" },
];

export const DEFAULT_PERIOD = { start: "2026-10-01", end: "2027-07-31" };
