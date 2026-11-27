"use client";

import { ChevronLeft, ChevronRight, Lock } from "lucide-react";
import { cn } from "@/lib/cn";
import { addDays, local, shortDate } from "@/lib/time";
import type { Occurrence } from "./common";

const KIND: Record<string, string> = { CM: "border-brand-200 bg-brand-50", TD: "border-emerald-200 bg-emerald-50", TP: "border-violet-200 bg-violet-50" };
const START = 7 * 60;
const END = 18 * 60 + 30;
const PX = 0.95;

export function WeekNav({ week, onChange, min, max }: { week: string; onChange: (w: string) => void; min?: string; max?: string }) {
  const btn = "inline-flex size-9 cursor-pointer items-center justify-center rounded-md text-brand-600 hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div className="flex items-center rounded-lg border border-line bg-white">
      <button type="button" aria-label="Semaine précédente" className={btn} disabled={!!min && addDays(week, -1) < min} onClick={() => onChange(addDays(week, -7))}>
        <ChevronLeft aria-hidden className="size-4" />
      </button>
      <span aria-live="polite" className="min-w-40 text-center text-[13px] font-semibold text-ink">
        Semaine du {shortDate(week).replace(/^\S+\s/, "")}
      </span>
      <button type="button" aria-label="Semaine suivante" className={btn} disabled={!!max && addDays(week, 7) > max} onClick={() => onChange(addDays(week, 7))}>
        <ChevronRight aria-hidden className="size-4" />
      </button>
    </div>
  );
}

/** Grille horaire. Les séances simultanées (autres groupes) se partagent la largeur du jour. */
export function WeekGrid({ week, items, tz, selected, bad, onSelect }: { week: string; items: Occurrence[]; tz: string; selected?: string | null; bad?: Set<string>; onSelect?: (o: Occurrence) => void }) {
  const days = Array.from({ length: 6 }, (_, i) => addDays(week, i));
  const placed = days.map((d) => {
    const day = items
      .map((o) => ({ o, a: local(o.starts_at, tz), b: local(o.ends_at, tz) }))
      .filter((x) => x.a.date === d)
      .sort((x, y) => x.a.minutes - y.a.minutes || y.b.minutes - x.b.minutes);
    // la largeur se partage entre séances qui se chevauchent, pas sur toute la journée
    const out: Array<(typeof day)[number] & { lane: number; lanes: number }> = [];
    let ends: number[] = [];
    let first = 0;
    const close = () => {
      for (let i = first; i < out.length; i++) out[i].lanes = ends.length;
      first = out.length;
      ends = [];
    };
    for (const x of day) {
      if (ends.length && ends.every((e) => e <= x.a.minutes)) close();
      let lane = ends.findIndex((e) => e <= x.a.minutes);
      if (lane < 0) lane = ends.push(0) - 1;
      ends[lane] = x.b.minutes;
      out.push({ ...x, lane, lanes: 1 });
    }
    close();
    return { d, out };
  });
  const shown = placed.filter((p, i) => i < 5 || p.out.length > 0);
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[640px]" style={{ gridTemplateColumns: `44px repeat(${shown.length}, minmax(0, 1fr))` }}>
        <div />
        {shown.map((p) => (
          <div key={p.d} className="border-b border-line px-2 py-2 text-center text-[13px] font-bold text-ink">
            {shortDate(p.d)}
          </div>
        ))}
        <div className="relative" style={{ height: (END - START) * PX }}>
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i} className="absolute right-2 -translate-y-1/2 text-[11px] text-muted" style={{ top: i * 60 * PX }}>
              {i > 0 && `${7 + i} h`}
            </span>
          ))}
        </div>
        {shown.map((p) => (
          <div key={p.d} className="relative border-l border-line" style={{ height: (END - START) * PX, backgroundImage: "linear-gradient(to bottom, var(--color-line) 1px, transparent 1px)", backgroundSize: `100% ${60 * PX}px` }}>
            {p.out.map(({ o, a, b, lane, lanes }) => {
              const label = `${o.course} (${o.modality}), ${shortDate(a.date)} de ${a.time} à ${b.time}, ${o.teachers.map((t) => t.name).join(", ")}, salle ${o.rooms.map((r) => r.code).join(", ") || "aucune"}`;
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => onSelect?.(o)}
                  disabled={!onSelect}
                  aria-pressed={onSelect ? selected === o.id : undefined}
                  aria-label={label + (o.status === "cancelled" ? ", annulée" : "") + (bad?.has(o.id) ? ", en conflit" : "")}
                  title={label}
                  className={cn(
                    "absolute overflow-hidden rounded-md border px-1.5 py-1 text-left text-[11px] leading-tight text-ink",
                    KIND[o.modality] ?? "border-line bg-surface",
                    onSelect && "cursor-pointer hover:shadow-card",
                    o.status === "cancelled" && "border-dashed bg-white text-muted line-through",
                    bad?.has(o.id) && "border-red-500 bg-red-50",
                    selected === o.id && "z-10 ring-2 ring-brand-600",
                  )}
                  style={{ top: (a.minutes - START) * PX + 1, height: Math.max(22, (b.minutes - a.minutes) * PX - 2), left: `calc(${(lane / lanes) * 100}% + 2px)`, width: `calc(${100 / lanes}% - 4px)` }}
                >
                  <span className="block truncate font-bold">
                    {o.is_locked && <Lock aria-hidden className="mr-0.5 inline size-3" />}
                    {o.course}
                  </span>
                  <span className="block truncate">
                    {o.modality} · {o.rooms.map((r) => r.code).join(", ")}
                  </span>
                  <span className="block truncate text-muted">{o.groups.map((g) => g.code).join(", ")}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
