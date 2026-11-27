"use client";

import { Ban, Check, Star } from "lucide-react";
import { cn } from "@/lib/cn";
import { AVAIL_ROWS, DAYS_LONG, DAYS_SHORT, PAUSE_AFTER_ROW } from "@/lib/data";
import type { AvailabilityGrid as Grid, AvailState } from "@/lib/types";
import { Fragment } from "react";

const NEXT: Record<AvailState, AvailState> = { vide: "dispo", dispo: "pref", pref: "indispo", indispo: "vide" };
const LABEL: Record<AvailState, string> = { vide: "non renseigné", dispo: "disponible", pref: "préférence", indispo: "indisponible" };

export function AvailabilityGrid({ grid, onChange, readOnly }: { grid: Grid; onChange?: (g: Grid) => void; readOnly?: boolean }) {
  const set = (r: number, d: number) => {
    if (!onChange) return;
    onChange(grid.map((row, ri) => (ri !== r ? row : row.map((s, di) => (di === d ? NEXT[s] : s)))));
  };
  return (
    <div className="overflow-x-auto">
      <div role="grid" aria-label="Grille hebdomadaire de disponibilités" className="grid min-w-[640px] grid-cols-[120px_repeat(6,minmax(0,1fr))] gap-1 text-sm">
        <div role="row" className="contents">
          <div role="columnheader" className="rounded-md bg-surface px-2 py-2 text-center text-xs font-bold text-ink">
            Heures
          </div>
          {DAYS_SHORT.map((d, i) => (
            <div key={d} role="columnheader" aria-label={DAYS_LONG[i]} className="rounded-md bg-surface px-2 py-2 text-center text-xs font-bold text-ink">
              {d}
            </div>
          ))}
        </div>
        {AVAIL_ROWS.map((label, r) => (
          <Fragment key={label}>
            <div role="row" className="contents">
              <div role="rowheader" className="flex items-center justify-center rounded-md bg-surface/70 px-2 py-1.5 text-xs font-semibold text-ink">
                {label}
              </div>
              {DAYS_SHORT.map((_, d) => {
                const s = grid[r]?.[d] ?? "vide";
                const content = (
                  <>
                    {s === "dispo" && <Check aria-hidden className="size-4 text-emerald-700" />}
                    {s === "pref" && <Star aria-hidden className="size-4 text-brand-700" />}
                    {s === "indispo" && <Ban aria-hidden className="size-4 text-red-600" />}
                  </>
                );
                const cls = cn(
                  "flex h-9 items-center justify-center rounded-md border transition-colors",
                  s === "dispo" && "border-emerald-200 bg-emerald-100",
                  s === "pref" && "border-brand-200 bg-brand-100",
                  s === "indispo" && "hatch border-red-200",
                  s === "vide" && "border-line bg-white",
                );
                return readOnly ? (
                  <div key={d} role="gridcell" aria-label={`${DAYS_LONG[d]} ${label} : ${LABEL[s]}`} className={cls}>
                    {content}
                  </div>
                ) : (
                  <button
                    key={d}
                    type="button"
                    role="gridcell"
                    aria-label={`${DAYS_LONG[d]} ${label} : ${LABEL[s]}. Cliquer pour changer.`}
                    onClick={() => set(r, d)}
                    className={cn(cls, "cursor-pointer hover:ring-2 hover:ring-brand-200")}
                  >
                    {content}
                  </button>
                );
              })}
            </div>
            {r === PAUSE_AFTER_ROW && (
              <div role="row" className="contents">
                <div role="rowheader" className="flex items-center justify-center rounded-md bg-surface/70 px-2 py-1.5 text-xs font-semibold text-ink">
                  12:30 – 13:30
                </div>
                <div role="gridcell" className="col-span-6 flex items-center justify-center rounded-md bg-brand-50 text-xs font-semibold text-brand-700">
                  Pause méridienne
                </div>
              </div>
            )}
          </Fragment>
        ))}
      </div>
    </div>
  );
}

export function AvailabilityLegend() {
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
      <span className="flex items-center gap-2">
        <span aria-hidden className="size-5 rounded border border-emerald-200 bg-emerald-100" />
        <span>
          <strong>Disponible</strong> <span className="text-muted">(peut enseigner)</span>
        </span>
      </span>
      <span className="flex items-center gap-2">
        <span aria-hidden className="hatch size-5 rounded border border-red-200" />
        <span>
          <strong>Indisponible</strong> <span className="text-muted">(ne pas planifier)</span>
        </span>
      </span>
      <span className="flex items-center gap-2">
        <span aria-hidden className="size-5 rounded border border-brand-200 bg-brand-100" />
        <span>
          <strong>Préférence</strong> <span className="text-muted">(à privilégier)</span>
        </span>
      </span>
    </div>
  );
}

/** « 8h – 17h » pour un jour donné, d'après les créneaux disponibles ou préférés. */
export function dayRange(grid: Grid | null, day: number): string {
  if (!grid) return "—";
  const rows = grid.map((row, i) => ({ i, s: row[day] })).filter((x) => x.s === "dispo" || x.s === "pref");
  if (rows.length === 0) return "—";
  const first = AVAIL_ROWS[rows[0].i].split(" – ")[0];
  const last = AVAIL_ROWS[rows[rows.length - 1].i].split(" – ")[1];
  const h = (t: string) => `${Number(t.slice(0, 2))}h${t.slice(3) === "00" ? "" : t.slice(3)}`;
  return `${h(first)} – ${h(last)}`;
}
