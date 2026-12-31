/* Jours fériés légaux du Cameroun : proposés, jamais imposés. */
import { addDays } from "./time";

export interface Holiday {
  date: string;
  name: string;
  /** fête musulmane : date calculée, fixée officiellement quelques jours avant */
  estimated?: boolean;
}

const FIXED: Array<[string, string]> = [
  ["01-01", "Jour de l'An"],
  ["02-11", "Fête de la Jeunesse"],
  ["05-01", "Fête du Travail"],
  ["05-20", "Fête nationale"],
  ["08-15", "Assomption"],
  ["12-25", "Noël"],
];

/** Dimanche de Pâques (calendrier grégorien, méthode de Meeus). */
export function easter(year: number): string {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${year}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
}

/** Jours fériés entre deux dates incluses, dans l'ordre. */
export function holidays(from: string, to: string): Holiday[] {
  const out: Holiday[] = [];
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
    for (const [d, name] of FIXED) out.push({ date: `${y}-${d}`, name });
    out.push({ date: addDays(easter(y), -2), name: "Vendredi saint" }, { date: addDays(easter(y), 39), name: "Ascension" });
  }
  const hijri = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { day: "numeric", month: "numeric", timeZone: "UTC" });
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const p = Object.fromEntries(hijri.formatToParts(new Date(`${d}T12:00:00Z`)).map((x) => [x.type, x.value]));
    if (p.month === "10" && p.day === "1") out.push({ date: d, name: "Fête du Ramadan", estimated: true });
    if (p.month === "12" && p.day === "10") out.push({ date: d, name: "Fête du Mouton", estimated: true });
  }
  return out.filter((h) => h.date >= from && h.date <= to).sort((a, b) => a.date.localeCompare(b.date));
}
