"use client";

import { useRouter } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  Building,
  CalendarDays,
  CalendarRange,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock,
  Coffee,
  Layers,
  Play,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Target,
  Timer,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { campaignSummary } from "@/lib/campaign";
import { CAMPAIGN_KINDS, CAMPAIGN_TREE, DAYS_SHORT, INITIAL_CAMPAIGN, OBJECTIVE_LABELS } from "@/lib/data";
import { formatDate } from "@/lib/format";
import { addLog, markStep, showToast, updateCampaign, useStore } from "@/lib/store";
import type { Campaign } from "@/lib/types";
import { ActionBar, Button, Callout, Card, CardHeader, Checkbox, Field, PageHeader, Radio, Select, Toggle, inputClass } from "@/components/ui";
import { PlanStepper } from "./steppers";

const HOURS = Array.from({ length: 29 }, (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

export function CampagneScreen() {
  const router = useRouter();
  const c = useStore((s) => s.campaign);
  const subjects = useStore((s) => s.subjects);
  const assignments = useStore((s) => s.assignments);
  const teachers = useStore((s) => s.teachers);
  const rooms = useStore((s) => s.rooms);
  const [mode, setMode] = useState<"niveau" | "groupes" | "perso">("niveau");
  const [open, setOpen] = useState<string[]>(["fgl"]);
  const [query, setQuery] = useState("");
  const [touched, setTouched] = useState(false);
  const sum = campaignSummary(c, subjects, assignments, teachers);

  const set = (patch: Partial<Campaign>) => updateCampaign(patch);
  const groupsOf = (levelId: string, n: number) => Array.from({ length: n }, (_, i) => `${levelId}-g${i + 1}`);
  const toggleGroups = (ids: string[], on: boolean) => {
    const next = on ? [...new Set([...c.groupIds, ...ids])] : c.groupIds.filter((g) => !ids.includes(g));
    set({ groupIds: next, levelIds: CAMPAIGN_TREE.flatMap((f) => f.levels.map((l) => l.id)).filter((l) => next.some((g) => g.startsWith(l + "-"))) });
  };
  const state = (ids: string[]) => {
    const n = ids.filter((g) => c.groupIds.includes(g)).length;
    return { checked: n === ids.length && n > 0, indeterminate: n > 0 && n < ids.length };
  };

  const errors = {
    name: !c.name.trim() ? "Donnez un nom à la campagne." : "",
    period: c.end <= c.start ? "La fin de période doit suivre son début." : "",
    scope: c.groupIds.length === 0 ? "Sélectionnez au moins un niveau ou un groupe." : "",
    days: !c.days.some(Boolean) ? "Cochez au moins un jour d'enseignement." : "",
    hours: c.dayEnd <= c.dayStart ? "La plage quotidienne est incohérente." : "",
  };
  const blocking = Object.values(errors).filter(Boolean);
  const readiness = [
    { ok: sum.unassigned === 0, text: sum.unassigned === 0 ? "Toutes les matières sont affectées." : `${sum.unassigned} matière(s) du périmètre sans enseignant complet.` },
    { ok: sum.withoutAvail.length === 0, text: sum.withoutAvail.length === 0 ? "Les disponibilités des enseignants sont renseignées." : `${sum.withoutAvail.length} enseignant(s) sans disponibilités.` },
    { ok: rooms.length > 0 && c.days.some(Boolean), text: "Les salles et horaires sont configurés." },
  ];
  const allGood = readiness.every((r) => r.ok);

  const launch = () => {
    setTouched(true);
    if (blocking.length) return;
    markStep("campagne");
    addLog(`Campagne « ${c.name} » lancée : diagnostic préalable.`);
    showToast("Diagnostic préalable à la génération : 10 points analysés.", "info");
    router.push("/planification/diagnostic/");
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader icon={CalendarRange} title="Planification des emplois du temps" subtitle="Préparez une campagne de planification, définissez les règles et générez les emplois du temps." />
      <PlanStepper current={0} />

      <div className="grid gap-5 xl:grid-cols-2 min-[1700px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,0.95fr)]">
        <div className="space-y-5">
          <Card>
            <CardHeader icon={CalendarDays} title="Campagne de planification" />
            <div className="space-y-4 p-5">
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Nom de la campagne" required htmlFor="c-name" error={touched ? errors.name : ""}>
                  <input id="c-name" className={inputClass} value={c.name} onChange={(e) => set({ name: e.target.value })} aria-invalid={touched && !!errors.name} />
                </Field>
                <div>
                  <p className="mb-1.5 text-[13px] font-semibold text-ink">
                    Période <span className="text-red-600">*</span>
                  </p>
                  <div className="flex items-center gap-2">
                    <input type="date" aria-label="Début de la campagne" className={inputClass} value={c.start} onChange={(e) => set({ start: e.target.value, kind: "personnalisee" })} />
                    <span aria-hidden className="text-muted">→</span>
                    <input type="date" aria-label="Fin de la campagne" className={inputClass} value={c.end} onChange={(e) => set({ end: e.target.value, kind: "personnalisee" })} />
                  </div>
                  {touched && errors.period && <p className="mt-1.5 text-[13px] font-medium text-red-700">{errors.period}</p>}
                </div>
              </div>
              <fieldset>
                <legend className="mb-1.5 text-[13px] font-semibold text-ink">Type de planification</legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {CAMPAIGN_KINDS.map((k) => (
                    <label
                      key={k.id}
                      className={cn(
                        "relative flex cursor-pointer flex-col items-center gap-2 rounded-xl border px-2 py-3 text-center text-sm font-semibold",
                        c.kind === k.id ? "border-brand-600 bg-brand-50 text-brand-700 ring-1 ring-brand-600" : "border-line text-ink hover:border-brand-200",
                      )}
                    >
                      <input
                        type="radio"
                        name="kind"
                        className="sr-only"
                        checked={c.kind === k.id}
                        onChange={() => set(k.id === "personnalisee" ? { kind: k.id } : { kind: k.id, start: k.start, end: k.end })}
                      />
                      <CalendarDays aria-hidden className="size-5" />
                      {k.label}
                      {c.kind === k.id && <CircleCheck aria-hidden className="absolute right-1.5 top-1.5 size-4" />}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          </Card>

          <Card>
            <CardHeader icon={Layers} title="Périmètre à planifier" subtitle="Sélectionnez les filières, niveaux ou groupes concernés." />
            <div className="space-y-4 p-5">
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                <Radio name="mode" checked={mode === "niveau"} onChange={() => setMode("niveau")} label="Par filière / niveau" />
                <Radio name="mode" checked={mode === "groupes"} onChange={() => setMode("groupes")} label="Par classes / groupes" />
                <Radio name="mode" checked={mode === "perso"} onChange={() => setMode("perso")} label="Sélection personnalisée" />
              </div>
              {mode === "perso" && (
                <div className="relative">
                  <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                  <input className={cn(inputClass, "pl-9")} placeholder="Filtrer les filières et niveaux…" aria-label="Filtrer le périmètre" value={query} onChange={(e) => setQuery(e.target.value)} />
                </div>
              )}
              <ul className="divide-y divide-line rounded-xl border border-line">
                {CAMPAIGN_TREE.filter((f) => mode !== "perso" || !query.trim() || f.name.toLowerCase().includes(query.trim().toLowerCase())).map((f) => {
                  const ids = f.levels.flatMap((l) => groupsOf(l.id, l.groups));
                  const st = state(ids);
                  const selLevels = f.levels.filter((l) => groupsOf(l.id, l.groups).some((g) => c.groupIds.includes(g))).length;
                  const selGroups = ids.filter((g) => c.groupIds.includes(g)).length;
                  const isOpen = open.includes(f.id) || mode === "perso";
                  return (
                    <li key={f.id} className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-label={isOpen ? `Replier ${f.name}` : `Déplier ${f.name}`}
                          aria-expanded={isOpen}
                          onClick={() => setOpen(open.includes(f.id) ? open.filter((x) => x !== f.id) : [...open, f.id])}
                          className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-surface"
                        >
                          <ChevronRight aria-hidden className={cn("size-4 transition-transform", isOpen && "rotate-90")} />
                        </button>
                        <Checkbox checked={st.checked} indeterminate={st.indeterminate} onChange={(v) => toggleGroups(ids, v)} label={<strong>{f.name}</strong>} className="flex-1" />
                        <span className="rounded-md bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">
                          {selLevels ? `${selLevels} niveau${selLevels > 1 ? "x" : ""} • ${selGroups} groupes` : `${f.levels.length} niveau${f.levels.length > 1 ? "x" : ""}`}
                        </span>
                      </div>
                      {isOpen && (
                        <ul className="ml-10 mt-1 space-y-1">
                          {f.levels.map((l) => {
                            const gids = groupsOf(l.id, l.groups);
                            const ls = state(gids);
                            return (
                              <li key={l.id}>
                                <div className="flex items-center gap-2 py-1">
                                  <Checkbox checked={ls.checked} indeterminate={ls.indeterminate} onChange={(v) => toggleGroups(gids, v)} label={l.label} className="flex-1" />
                                  <span className="rounded-md bg-surface px-2 py-0.5 text-xs text-muted">{l.groups} groupes</span>
                                </div>
                                {mode === "groupes" && (
                                  <div className="ml-7 flex flex-wrap gap-3 pb-1">
                                    {gids.map((g, i) => (
                                      <Checkbox key={g} checked={c.groupIds.includes(g)} onChange={(v) => toggleGroups([g], v)} label={`G${i + 1}`} />
                                    ))}
                                  </div>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
              {touched && errors.scope && <p className="text-[13px] font-medium text-red-700">{errors.scope}</p>}
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader icon={Settings} title="Règles principales" />
            <div className="space-y-5 p-5">
              <fieldset>
                <legend className="mb-2 flex items-center gap-2 text-sm font-bold text-ink">
                  <CalendarDays aria-hidden className="size-4 text-muted" /> Jours d&apos;enseignement
                </legend>
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  {DAYS_SHORT.map((d, i) => (
                    <Checkbox key={d} checked={c.days[i]} onChange={(v) => set({ days: c.days.map((x, j) => (j === i ? v : x)) })} label={d} />
                  ))}
                </div>
                {touched && errors.days && <p className="mt-2 text-[13px] font-medium text-red-700">{errors.days}</p>}
              </fieldset>
              <fieldset>
                <legend className="mb-2 flex items-center gap-2 text-sm font-bold text-ink">
                  <Clock aria-hidden className="size-4 text-muted" /> Plage horaire quotidienne
                </legend>
                <div className="flex items-center gap-2 text-sm">
                  De
                  <Select aria-label="Début de journée" value={c.dayStart} onChange={(e) => set({ dayStart: e.target.value })}>
                    {HOURS.map((h) => (
                      <option key={h}>{h}</option>
                    ))}
                  </Select>
                  à
                  <Select aria-label="Fin de journée" value={c.dayEnd} onChange={(e) => set({ dayEnd: e.target.value })}>
                    {HOURS.map((h) => (
                      <option key={h}>{h}</option>
                    ))}
                  </Select>
                </div>
                {errors.hours && <p className="mt-2 text-[13px] font-medium text-red-700">{errors.hours}</p>}
              </fieldset>
              <fieldset>
                <legend className="mb-2 flex items-center gap-2 text-sm font-bold text-ink">
                  <Timer aria-hidden className="size-4 text-muted" /> Durée des créneaux
                </legend>
                <div className="grid grid-cols-3 gap-2">
                  {(["1h", "1h30", "2h"] as const).map((d) => (
                    <label key={d} className={cn("flex min-h-11 cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold", c.slot === d ? "border-brand-600 bg-brand-50 text-brand-700" : "border-line text-ink")}>
                      <input type="radio" name="slot" className="sr-only" checked={c.slot === d} onChange={() => set({ slot: d })} />
                      {d.replace("h", " h ")}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div>
                <p className="mb-2 flex items-center gap-2 text-sm font-bold text-ink">
                  <Coffee aria-hidden className="size-4 text-muted" /> Pause méridienne
                </p>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <Toggle checked={c.pause} onChange={(v) => set({ pause: v })} label={c.pause ? "Activée" : "Désactivée"} />
                  {c.pause && (
                    <>
                      De
                      <Select aria-label="Début de la pause" value={c.pauseFrom} onChange={(e) => set({ pauseFrom: e.target.value })}>
                        {HOURS.map((h) => (
                          <option key={h}>{h}</option>
                        ))}
                      </Select>
                      à
                      <Select aria-label="Fin de la pause" value={c.pauseTo} onChange={(e) => set({ pauseTo: e.target.value })}>
                        {HOURS.map((h) => (
                          <option key={h}>{h}</option>
                        ))}
                      </Select>
                    </>
                  )}
                </div>
              </div>
            </div>
          </Card>
          <Card>
            <CardHeader icon={Target} title="Objectifs d'optimisation" />
            <div className="space-y-3 p-5">
              {Object.entries(OBJECTIVE_LABELS).map(([k, label]) => (
                <Checkbox key={k} checked={!!c.objectives[k]} onChange={(v) => set({ objectives: { ...c.objectives, [k]: v } })} label={label} />
              ))}
            </div>
          </Card>
        </div>

        <aside className="grid content-start gap-5 md:grid-cols-2 xl:col-span-2 min-[1700px]:col-span-1 min-[1700px]:grid-cols-1">
          <Card>
            <CardHeader icon={BarChart3} title="Résumé de la campagne" />
            <dl className="divide-y divide-line px-5">
              {[
                [Building, "Établissement", "Marie-Albert – Douala"],
                [CalendarDays, "Période", `${formatDate(c.start)} – ${formatDate(c.end)}`],
                [Layers, "Filières concernées", `${sum.filieres.length} filière${sum.filieres.length > 1 ? "s" : ""}`],
                [Users, "Niveaux", sum.levels.length ? `${sum.levels.length} (${sum.levels.map((l) => l.label.replace("Licence ", "L")).join(", ")})` : "—"],
                [Users, "Groupes", `${sum.groups} groupe${sum.groups > 1 ? "s" : ""}`],
                [BookOpen, "Matières", `${sum.subjects.length} matière${sum.subjects.length > 1 ? "s" : ""}`],
                [UserRound, "Enseignants mobilisés", `${sum.teacherIds.size} enseignant${sum.teacherIds.size > 1 ? "s" : ""}`],
                [Clock, "Volume à planifier", `≈ ${sum.hours} h de séances`],
              ].map(([Icon, k, v]) => {
                const I = Icon as typeof Clock;
                return (
                  <div key={k as string} className="flex items-center gap-3 py-2.5 text-sm">
                    <I aria-hidden className="size-4 shrink-0 text-muted" />
                    <dt className="flex-1 font-semibold text-ink">{k as string}</dt>
                    <dd className="text-right text-ink">{v as string}</dd>
                  </div>
                );
              })}
            </dl>
          </Card>
          <Callout tone={allGood ? "green" : "orange"} icon={allGood ? ShieldCheck : CircleAlert} title={allGood ? "Prêt pour la génération !" : "Génération possible, avec réserves"}>
            <ul className="space-y-1.5">
              {readiness.map((r) => (
                <li key={r.text} className="flex gap-2">
                  {r.ok ? <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-600" />}
                  {r.text}
                </li>
              ))}
            </ul>
            {!allGood && <p className="mt-2 text-[13px]">Le diagnostic de l&apos;étape suivante détaille chaque point et propose sa correction.</p>}
          </Callout>
          {touched && blocking.length > 0 && (
            <Callout tone="red" icon={CircleAlert} title="À corriger avant de lancer">
              <ul className="list-disc space-y-1 pl-4">
                {blocking.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </Callout>
          )}
        </aside>
      </div>

      <ActionBar
        left={
          <Button
            icon={X}
            onClick={() => {
              updateCampaign(structuredClone(INITIAL_CAMPAIGN));
              setTouched(false);
              showToast("Paramètres de la campagne réinitialisés.", "info");
            }}
          >
            Annuler
          </Button>
        }
        right={
          <>
            <Button icon={Save} onClick={() => showToast(`Campagne « ${c.name} » enregistrée en brouillon.`)}>
              Enregistrer en brouillon
            </Button>
            <Button variant="primary" icon={Play} onClick={launch}>
              Lancer la génération
            </Button>
          </>
        }
      />
    </div>
  );
}
