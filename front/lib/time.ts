/* Dates : l'API parle en instants, l'écran dans le fuseau du client. */

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string, o: Intl.DateTimeFormatOptions) {
  const k = tz + JSON.stringify(o);
  let f = cache.get(k);
  if (!f) cache.set(k, (f = new Intl.DateTimeFormat("fr-FR", { timeZone: tz, ...o })));
  return f;
}

export interface Local {
  date: string; // AAAA-MM-JJ
  time: string; // HH:MM
  minutes: number;
}

export function local(iso: string, tz: string): Local {
  const p = Object.fromEntries(
    fmt(tz, { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

/** Date et heure locales du client vers un instant ISO. */
export function instant(date: string, time: string, tz: string): string {
  const guess = new Date(`${date}T${time}:00Z`);
  const seen = local(guess.toISOString(), tz);
  const shift = Date.parse(`${seen.date}T${seen.time}:00Z`) - guess.getTime();
  return new Date(guess.getTime() - shift).toISOString();
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function monday(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  return addDays(date, -((d.getUTCDay() + 6) % 7));
}

export function longDate(date: string): string {
  return new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

export function shortDate(date: string): string {
  return new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

export function today(tz: string): string {
  return local(new Date().toISOString(), tz).date;
}

export function hours(min: number): string {
  const h = Math.floor(min / 60);
  return min % 60 ? `${h} h ${String(min % 60).padStart(2, "0")}` : `${h} h`;
}

/** « 14:05 » aujourd'hui, « Hier », sinon la date courte. */
export function ago(iso: string, tz: string): string {
  const at = local(iso, tz);
  const now = today(tz);
  return at.date === now ? at.time : at.date === addDays(now, -1) ? "Hier" : shortDate(at.date);
}

/** Délai réglé par l'établissement : « 15 minutes », « 2 heures », « 7 jours ». */
export function delay(min: number): string {
  const [n, unit] = min && min % 1440 === 0 ? [min / 1440, "jour"] : min && min % 60 === 0 ? [min / 60, "heure"] : [min, "minute"];
  return `${n} ${unit}${n > 1 ? "s" : ""}`;
}
