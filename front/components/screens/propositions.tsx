"use client";

import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRightLeft,
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock,
  Download,
  FileSpreadsheet,
  Gauge as GaugeIcon,
  Info,
  Lock,
  LockOpen,
  Move,
  Printer,
  RotateCcw,
  Save,
  Scale,
  Send,
  TriangleAlert,
  Trophy,
  UserRound,
  Users,
  Utensils,
  Zap,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { CAL_DAYS, CAL_PAUSE_AFTER, CAL_ROWS, GROUPS_CAL, PROPOSITIONS, buildSessions } from "@/lib/data";
import { downloadText, formatDate } from "@/lib/format";
import { commitProposition, saveVersion, selectProposition, setCalEdits, showToast, useStore } from "@/lib/store";
import type { CalendarSession, Kind } from "@/lib/types";
import { ActionBar, Button, Card, CardHeader, Menu, Modal, PageHeader, ProgressBar, Ring, Select, Tabs } from "@/components/ui";
import { CampaignChips } from "./campaign-banner";
import { PlanStepper } from "./steppers";
import { subjectVisual } from "./subject-icon";

const KIND_STYLE: Record<Kind, string> = {
  CM: "border-brand-200 bg-brand-50",
  TD: "border-emerald-200 bg-emerald-50",
  TP: "border-violet-200 bg-violet-50",
};
const TEACHERS_POOL = ["Dr. Ndongo Jean", "Mme. Ayissi Claire", "M. Essomba Francis", "Dr. Nguimatsia Rodrigue", "Mme. Mvondo Estelle", "M. Mbelek Jean-Paul", "Mme. Fotsing Sandrine"];

const gridRow = (r: number) => r + 2 + (r > CAL_PAUSE_AFTER ? 1 : 0);
const sameHalf = (a: number, b: number) => (a <= CAL_PAUSE_AFTER) === (b <= CAL_PAUSE_AFTER);

export function PropositionsScreen() {
  const router = useRouter();
  const propId = useStore((s) => s.proposition);
  const c = useStore((s) => s.campaign);
  const prop = PROPOSITIONS.find((p) => p.id === propId)!;
  const [group, setGroup] = useState(GROUPS_CAL[0]);
  const [view, setView] = useState<"semaine" | "jour">("semaine");
  const [day, setDay] = useState(0);
  const [week, setWeek] = useState(0);
  const [tab, setTab] = useState("edt");
  const [selected, setSelected] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [reassign, setReassign] = useState(false);

  const key = `${propId}-${group}`;
  const edited = useStore((s) => s.calEdits[key]);
  const sessions = edited ?? buildSessions(propId, group);
  const save = (list: CalendarSession[]) => setCalEdits(key, list);
  const sel = sessions.find((s) => s.id === selected);

  const weekStart = new Date(Date.parse(c.start) + week * 7 * 86400000);
  const weekEnd = new Date(weekStart.getTime() + 4 * 86400000);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const weeksTotal = Math.max(1, Math.ceil((Date.parse(c.end) - Date.parse(c.start)) / (7 * 86400000)));

  const hours = sessions.reduce((n, s) => n + s.span, 0);
  const teachers = new Set(sessions.map((s) => s.teacher));
  const days = view === "semaine" ? [0, 1, 2, 3, 4] : [day];

  const occupied = (d: number, r: number, ignore?: string) => sessions.some((s) => s.id !== ignore && s.day === d && r >= s.row && r < s.row + s.span);

  const tryMove = (d: number, r: number) => {
    if (!sel) return;
    if (sel.locked) return showToast("Cette séance est verrouillée : déverrouillez-la avant de la déplacer.", "warning");
    const fits = Array.from({ length: sel.span }, (_, i) => r + i).every((row) => row < CAL_ROWS.length && sameHalf(r, row) && !occupied(d, row, sel.id));
    if (!fits) return showToast(`Ce créneau ne peut pas accueillir une séance de ${sel.span} h (place insuffisante ou pause méridienne).`, "warning");
    save(sessions.map((s) => (s.id === sel.id ? { ...s, day: d, row: r } : s)));
    setMoving(false);
    showToast(`${sel.course} (${sel.kind}) déplacé au ${CAL_DAYS[d].toLowerCase()} ${CAL_ROWS[r].split(" – ")[0]}.`);
  };

  const exportCsv = () => {
    const rows = [["Jour", "Début", "Fin", "Matière", "Type", "Enseignant", "Salle"]];
    for (const s of [...sessions].sort((a, b) => a.day - b.day || a.row - b.row)) {
      rows.push([CAL_DAYS[s.day], CAL_ROWS[s.row].split(" – ")[0], CAL_ROWS[s.row + s.span - 1].split(" – ")[1], s.course, s.kind, s.teacher, s.room]);
    }
    downloadText(`emploi-du-temps-${group}-proposition-${propId}.csv`, rows.map((r) => r.map((x) => `"${x}"`).join(";")).join("\n"));
    showToast(`Emploi du temps ${group} exporté en CSV.`);
  };

  return (
    <div className="mx-auto max-w-[1600px] space-y-5">
      <PageHeader icon={CalendarDays} title="Résultats de planification" subtitle="Plusieurs propositions d'emplois du temps ont été générées. Comparez, analysez et choisissez la meilleure." />
      <PlanStepper current={2} />
      <Card className="px-4 py-3">
        <CampaignChips />
      </Card>

      <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-5">
          <section aria-labelledby="props">
            <h2 id="props" className="mb-3 text-lg font-bold text-ink">
              Propositions générées ({PROPOSITIONS.length})
            </h2>
            <div className="grid gap-3 md:grid-cols-3">
              {PROPOSITIONS.map((p) => {
                const active = p.id === propId;
                const Icon = p.id === 1 ? Trophy : p.id === 2 ? Scale : Zap;
                return (
                  <label key={p.id} className={cn("flex cursor-pointer gap-3 rounded-xl border bg-white px-4 py-3 shadow-card", active ? "border-brand-600 ring-1 ring-brand-600" : "border-line hover:border-brand-200")}>
                    <input
                      type="radio"
                      name="prop"
                      checked={active}
                      onChange={() => {
                        selectProposition(p.id);
                        setSelected(null);
                        setMoving(false);
                      }}
                      className="mt-1 size-4 accent-brand-600"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <Icon aria-hidden className={cn("size-4", p.id === 1 ? "text-emerald-600" : p.id === 2 ? "text-brand-600" : "text-amber-500")} />
                        <span className={cn("font-bold", active ? "text-brand-700" : "text-ink")}>{p.name}</span>
                        <span className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-semibold", p.id === 1 ? "bg-emerald-50 text-emerald-700" : "bg-surface text-muted")}>{p.badge}</span>
                      </span>
                      <span className="mt-1 block text-[13px] text-muted">
                        Conflits : <strong className={p.conflicts ? "text-red-700" : "text-ink"}>{p.conflicts}</strong> · Respect des préférences : <strong className="text-ink">{p.prefs} %</strong>
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </section>

          <Card>
            <Tabs
              className="px-4"
              label="Vues de la proposition"
              value={tab}
              onChange={setTab}
              tabs={[
                { id: "edt", label: "Emploi du temps", icon: CalendarDays },
                { id: "analyse", label: "Analyse & statistiques", icon: BarChart3 },
                { id: "conflits", label: `Conflits (${prop.conflicts})`, icon: TriangleAlert },
                { id: "compare", label: "Comparaison des propositions", icon: Scale },
              ]}
            />

            {tab === "edt" && (
              <div className="space-y-4 p-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <h3 className="flex items-center gap-2 text-[15px] font-bold text-ink">
                    <CalendarDays aria-hidden className="size-5 text-brand-600" />
                    Emploi du temps – Licence 2 Génie logiciel ({group})
                  </h3>
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="text-xs font-semibold text-muted">
                      Vue
                      <Select className="mt-1 w-32 py-2" value={view} onChange={(e) => setView(e.target.value as "semaine" | "jour")}>
                        <option value="semaine">Semaine</option>
                        <option value="jour">Jour</option>
                      </Select>
                    </label>
                    <label className="text-xs font-semibold text-muted">
                      Groupe
                      <Select className="mt-1 w-36 py-2" value={group} onChange={(e) => (setGroup(e.target.value), setSelected(null))}>
                        {GROUPS_CAL.map((g) => (
                          <option key={g}>{g}</option>
                        ))}
                      </Select>
                    </label>
                    <div className="flex items-center gap-1 rounded-lg border border-line px-1 py-1">
                      <button
                        type="button"
                        aria-label={view === "semaine" ? "Semaine précédente" : "Jour précédent"}
                        disabled={view === "semaine" ? week === 0 : day === 0}
                        onClick={() => (view === "semaine" ? setWeek(week - 1) : setDay(day - 1))}
                        className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-brand-600 hover:bg-brand-50 disabled:opacity-40"
                      >
                        <ChevronLeft aria-hidden className="size-4" />
                      </button>
                      <span className="min-w-44 text-center text-[13px] font-semibold text-ink">
                        {view === "semaine" ? `Semaine du ${formatDate(iso(weekStart)).slice(0, 2)} – ${formatDate(iso(weekEnd))}` : CAL_DAYS[day]}
                      </span>
                      <button
                        type="button"
                        aria-label={view === "semaine" ? "Semaine suivante" : "Jour suivant"}
                        disabled={view === "semaine" ? week >= weeksTotal - 1 : day === 4}
                        onClick={() => (view === "semaine" ? setWeek(week + 1) : setDay(day + 1))}
                        className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-brand-600 hover:bg-brand-50 disabled:opacity-40"
                      >
                        <ChevronRight aria-hidden className="size-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {moving && sel && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-800" role="status">
                    <span className="flex items-center gap-2">
                      <Move aria-hidden className="size-4" />
                      Choisissez un créneau libre pour <strong>{sel.course} ({sel.kind})</strong>.
                    </span>
                    <Button size="sm" onClick={() => setMoving(false)}>
                      Annuler le déplacement
                    </Button>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <div
                    className="grid min-w-[760px] gap-1"
                    style={{ gridTemplateColumns: `110px repeat(${days.length}, minmax(0, 1fr))`, gridTemplateRows: `auto repeat(${CAL_ROWS.length + 1}, minmax(52px, auto))` }}
                    role="grid"
                    aria-label={`Emploi du temps du groupe ${group}`}
                  >
                    <div className="rounded-md bg-surface px-2 py-2 text-center text-xs font-bold text-ink" style={{ gridRow: 1, gridColumn: 1 }}>
                      Heure
                    </div>
                    {days.map((d, i) => (
                      <div key={d} role="columnheader" className="rounded-md bg-surface px-2 py-2 text-center text-xs font-bold text-ink" style={{ gridRow: 1, gridColumn: i + 2 }}>
                        {CAL_DAYS[d]}
                      </div>
                    ))}
                    {CAL_ROWS.map((label, r) => (
                      <div key={label} role="rowheader" className="flex items-center justify-center rounded-md bg-surface/60 px-1 text-xs font-semibold text-ink" style={{ gridRow: gridRow(r), gridColumn: 1 }}>
                        {label}
                      </div>
                    ))}
                    <div className="flex items-center justify-center gap-2 rounded-md bg-brand-50 text-xs font-semibold text-brand-700" style={{ gridRow: CAL_PAUSE_AFTER + 3, gridColumn: `1 / span ${days.length + 1}` }}>
                      <Utensils aria-hidden className="size-3.5" /> Pause méridienne
                    </div>
                    {days.map((d, i) =>
                      CAL_ROWS.map((label, r) => {
                        const free = !occupied(d, r);
                        if (!free) return null;
                        return moving ? (
                          <button
                            key={`${d}-${r}`}
                            type="button"
                            aria-label={`Placer la séance le ${CAL_DAYS[d]} à ${label}`}
                            onClick={() => tryMove(d, r)}
                            className="cursor-pointer rounded-md border-2 border-dashed border-brand-200 bg-white hover:border-brand-600 hover:bg-brand-50"
                            style={{ gridRow: gridRow(r), gridColumn: i + 2 }}
                          />
                        ) : (
                          <div key={`${d}-${r}`} aria-hidden className="rounded-md border border-line/70 bg-white" style={{ gridRow: gridRow(r), gridColumn: i + 2 }} />
                        );
                      }),
                    )}
                    {sessions
                      .filter((s) => days.includes(s.day))
                      .map((s) => {
                        const v = subjectVisual(s.course);
                        const isSel = s.id === selected;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              setSelected(isSel ? null : s.id);
                              setMoving(false);
                            }}
                            aria-pressed={isSel}
                            aria-label={`${s.course} (${s.kind}), ${s.teacher}, salle ${s.room}, ${CAL_DAYS[s.day]} ${CAL_ROWS[s.row]}`}
                            className={cn(
                              "flex cursor-pointer gap-2 rounded-lg border p-2 text-left transition-shadow",
                              KIND_STYLE[s.kind],
                              isSel ? "ring-2 ring-brand-600 shadow-pop" : "hover:shadow-card",
                            )}
                            style={{ gridRow: `${gridRow(s.row)} / span ${s.span}`, gridColumn: days.indexOf(s.day) + 2 }}
                          >
                            <v.icon aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-700" />
                            <span className="min-w-0">
                              <span className="block text-[13px] font-bold leading-tight text-ink">
                                {s.course} ({s.kind})
                              </span>
                              <span className="block truncate text-xs text-muted">{s.teacher}</span>
                              <span className="mt-1 inline-flex items-center gap-1 rounded bg-white/80 px-1.5 text-[11px] font-bold text-ink">
                                {s.locked && <Lock aria-label="Verrouillée" className="size-3" />}
                                {s.room}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line px-4 py-2.5 text-[13px]">
                  <div className="flex flex-wrap gap-4">
                    {(["CM", "TD", "TP"] as Kind[]).map((k) => (
                      <span key={k} className="flex items-center gap-2">
                        <span aria-hidden className={cn("h-3 w-6 rounded border", KIND_STYLE[k])} />
                        {k === "CM" ? "CM – Cours magistral" : k === "TD" ? "TD – Travaux dirigés" : "TP – Travaux pratiques"}
                      </span>
                    ))}
                  </div>
                  <span className="font-semibold text-ink">
                    Total semaine (groupe) : <span className="text-brand-700">{hours} h</span>
                  </span>
                </div>
              </div>
            )}

            {tab === "analyse" && (
              <div className="space-y-4 p-5">
                {[
                  ["Respect des préférences enseignants", prop.prefs],
                  ["Taux d'occupation des salles", prop.occupancy],
                  ["Couverture des heures du programme", prop.id === 1 ? 100 : prop.id === 2 ? 98 : 97],
                  ["Équilibre de la charge enseignante", prop.id === 1 ? 90 : prop.id === 2 ? 86 : 80],
                ].map(([label, v]) => (
                  <div key={label as string} className="grid items-center gap-3 sm:grid-cols-[280px_minmax(0,1fr)_50px]">
                    <span className="text-sm font-semibold text-ink">{label}</span>
                    <ProgressBar value={v as number} tone="blue" label={label as string} />
                    <span className="text-right text-sm font-bold text-ink">{v} %</span>
                  </div>
                ))}
                <p className="flex gap-2 text-[13px] text-muted">
                  <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
                  Indicateurs de démonstration, calculés à l&apos;avance pour chaque proposition.
                </p>
              </div>
            )}

            {tab === "conflits" && (
              <div className="space-y-3 p-5">
                {prop.conflictNotes.length === 0 ? (
                  <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
                    <CircleCheck aria-hidden className="size-5" /> Aucun conflit pour cette proposition.
                  </p>
                ) : (
                  prop.conflictNotes.map((n) => (
                    <p key={n} className="flex gap-2 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
                      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                      {n}
                    </p>
                  ))
                )}
              </div>
            )}

            {tab === "compare" && (
              <div className="overflow-x-auto p-4">
                <table className="w-full min-w-[620px] text-sm">
                  <caption className="sr-only">Comparaison des trois propositions</caption>
                  <thead className="bg-surface text-left text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Critère</th>
                      {PROPOSITIONS.map((p) => (
                        <th key={p.id} scope="col" className={cn("px-4 py-2.5 font-semibold", p.id === propId && "text-brand-700")}>
                          Proposition {p.id}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {[
                      ["Score global", (p: (typeof PROPOSITIONS)[number]) => `${p.quality} %`],
                      ["Conflits", (p: (typeof PROPOSITIONS)[number]) => String(p.conflicts)],
                      ["Respect des préférences", (p: (typeof PROPOSITIONS)[number]) => `${p.prefs} %`],
                      ["Occupation des salles", (p: (typeof PROPOSITIONS)[number]) => `${p.occupancy} %`],
                    ].map(([label, fn]) => (
                      <tr key={label as string}>
                        <th scope="row" className="px-4 py-3 text-left font-semibold text-ink">{label as string}</th>
                        {PROPOSITIONS.map((p) => (
                          <td key={p.id} className={cn("px-4 py-3", p.id === propId && "bg-brand-50/60 font-semibold")}>
                            {(fn as (x: (typeof PROPOSITIONS)[number]) => string)(p)}
                          </td>
                        ))}
                      </tr>
                    ))}
                    <tr>
                      <td />
                      {PROPOSITIONS.map((p) => (
                        <td key={p.id} className="px-4 py-3">
                          <Button size="sm" variant={p.id === propId ? "primary" : "secondary"} disabled={p.id === propId} onClick={() => (selectProposition(p.id), setTab("edt"))}>
                            {p.id === propId ? "Retenue" : "Choisir"}
                          </Button>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <aside className="grid content-start gap-5 md:grid-cols-2 2xl:grid-cols-1">
          <Card className="p-5">
            <h2 className="text-[15px] font-bold text-ink">Qualité de la proposition</h2>
            <div className="mt-3 flex items-center gap-4">
              <Ring value={prop.quality} size={104} sub="Score global" />
              <ul className="space-y-1.5 text-[13px]">
                <li className="flex gap-1.5">{prop.conflicts ? <TriangleAlert aria-hidden className="size-4 shrink-0 text-red-600" /> : <CircleCheck aria-hidden className="size-4 shrink-0 text-emerald-600" />}{prop.conflicts ? `${prop.conflicts} conflit détecté` : "Aucun conflit détecté"}</li>
                <li className="flex gap-1.5"><CircleCheck aria-hidden className="size-4 shrink-0 text-emerald-600" />Disponibilités respectées</li>
                <li className="flex gap-1.5"><CircleCheck aria-hidden className="size-4 shrink-0 text-emerald-600" />Salles correctement allouées</li>
                <li className="flex gap-1.5"><CircleCheck aria-hidden className="size-4 shrink-0 text-emerald-600" />Charge {prop.id === 3 ? "acceptable" : "équilibrée"}</li>
              </ul>
            </div>
          </Card>
          <Card className="p-5">
            <h2 className="text-[15px] font-bold text-ink">Conflits et ajustements</h2>
            {prop.conflicts === 0 ? (
              <p className="mt-3 flex gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
                <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-emerald-600" />
                <span>
                  <strong>Aucun conflit pour cette proposition.</strong> Vous pouvez la valider ou l&apos;ajuster si besoin.
                </span>
              </p>
            ) : (
              <p className="mt-3 flex gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-900">
                <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
                {prop.conflictNotes[0]}
              </p>
            )}
          </Card>
          <Card>
            <CardHeader title={`Statistiques de la semaine (${group})`} />
            <dl className="divide-y divide-line px-5">
              {[
                [CalendarDays, "Nombre de séances", String(sessions.length)],
                [Clock, "Volume planifié", `${hours} h`],
                [Users, "Taux d'occupation des salles", `${prop.occupancy} %`],
                [UserRound, "Charge des enseignants (moy.)", `${(hours / teachers.size).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} h`],
                [GaugeIcon, "Respect des préférences", `${prop.prefs} %`],
              ].map(([I, k, v]) => {
                const Icon = I as typeof Clock;
                return (
                  <div key={k as string} className="flex items-center gap-3 py-2.5 text-sm">
                    <Icon aria-hidden className="size-4 text-muted" />
                    <dt className="flex-1 text-ink">{k as string}</dt>
                    <dd className="font-bold text-ink">{v as string}</dd>
                  </div>
                );
              })}
            </dl>
          </Card>
          <Card>
            <CardHeader title="Actions rapides" subtitle={sel ? `${sel.course} (${sel.kind}) · ${CAL_DAYS[sel.day]} ${CAL_ROWS[sel.row].split(" – ")[0]} · ${sel.room}` : "Sélectionnez une séance dans le calendrier."} />
            <div className="space-y-2 p-4">
              <Button className="w-full justify-start" icon={ArrowRightLeft} disabled={!sel} onClick={() => setReassign(true)}>
                Réaffecter une séance
              </Button>
              <Button className="w-full justify-start" icon={Move} disabled={!sel} variant={moving ? "soft" : "secondary"} onClick={() => setMoving(!moving)}>
                {moving ? "Choisissez un créneau…" : "Déplacer un cours"}
              </Button>
              <Button
                className="w-full justify-start"
                icon={sel?.locked ? LockOpen : Lock}
                disabled={!sel}
                onClick={() => {
                  if (!sel) return;
                  save(sessions.map((s) => (s.id === sel.id ? { ...s, locked: !s.locked } : s)));
                  showToast(sel.locked ? "Séance déverrouillée." : "Séance verrouillée : elle ne bougera plus lors d'une régénération.", "info");
                }}
              >
                {sel?.locked ? "Déverrouiller la séance" : "Verrouiller la séance"}
              </Button>
              <Menu
                label="Autres actions"
                align="left"
                items={[
                  { label: "Exporter ce groupe en CSV", icon: FileSpreadsheet, onSelect: exportCsv },
                  {
                    label: "Annuler mes ajustements",
                    icon: RotateCcw,
                    onSelect: () => {
                      setCalEdits(key, null);
                      setSelected(null);
                      showToast("Ajustements annulés pour ce groupe.", "info");
                    },
                  },
                ]}
              />
            </div>
          </Card>
        </aside>
      </div>

      <ActionBar
        left={
          <Button icon={ArrowLeft} onClick={() => router.push("/planification/diagnostic/")}>
            Retour au diagnostic
          </Button>
        }
        right={
          <>
            <Button icon={Scale} onClick={() => setTab("compare")}>
              Comparer les propositions
            </Button>
            <Menu
              label="Exporter (PDF/Excel)"
              icon={Download}
              items={[
                { label: "Imprimer / enregistrer en PDF", icon: Printer, onSelect: () => window.print() },
                { label: "Excel (fichier CSV)", icon: FileSpreadsheet, onSelect: exportCsv },
              ]}
            />
            <Button icon={Save} onClick={saveVersion} title="Crée une nouvelle version, visible dans l'historique de la publication">
              Enregistrer en brouillon
            </Button>
            <Button
              variant="primary"
              icon={Send}
              onClick={() => {
                commitProposition();
                router.push("/planification/publication/");
              }}
            >
              Valider et publier
            </Button>
          </>
        }
      />

      {reassign && sel && (
        <ReassignModal
          session={sel}
          onClose={() => setReassign(false)}
          onSave={(teacher) => {
            save(sessions.map((s) => (s.id === sel.id ? { ...s, teacher } : s)));
            showToast(`${sel.course} (${sel.kind}) réaffecté à ${teacher}.`);
            setReassign(false);
          }}
        />
      )}
    </div>
  );
}

function ReassignModal({ session, onClose, onSave }: { session: CalendarSession; onClose: () => void; onSave: (t: string) => void }) {
  const [t, setT] = useState(session.teacher);
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Réaffecter une séance"
      description={`${session.course} (${session.kind}) · ${CAL_DAYS[session.day]} ${CAL_ROWS[session.row]}`}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" disabled={t === session.teacher} onClick={() => onSave(t)}>
            Réaffecter
          </Button>
        </>
      }
    >
      <fieldset className="space-y-2">
        <legend className="mb-2 text-[13px] font-semibold text-ink">Nouvel enseignant</legend>
        {TEACHERS_POOL.map((name) => (
          <label key={name} className={cn("flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm", t === name ? "border-brand-600 bg-brand-50" : "border-line")}>
            <input type="radio" name="reassign" checked={t === name} onChange={() => setT(name)} className="size-4 accent-brand-600" />
            {name}
            {name === session.teacher && <span className="text-xs text-muted">(actuel)</span>}
          </label>
        ))}
      </fieldset>
    </Modal>
  );
}
