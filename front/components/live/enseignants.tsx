"use client";

import { CalendarClock, CircleAlert, Clock, FileSpreadsheet, Plus, Save, Search, Smartphone, Trash2, UserPlus, Users } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Badge, Button, ButtonLink, Callout, Card, CardHeader, Checkbox, EmptyState, Field, Kpi, Modal, PageHeader, Select, Tabs, inputClass, type Tone } from "@/components/ui";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { can, useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { hours, today } from "@/lib/time";
import { useAction, useApi } from "@/lib/use-api";
import { Failure, Loading } from "./common";
import { clipped, coverage, useCalendarShape, loadByTeacher, periodAt, teacherName, useReference, weeksOf, type Assignment, type Availability, type Demand, type Preference, type Shape, type Teacher, type Workload } from "./resources";

import { InviteDialog, pending, type Invitation } from "./utilisateurs";

/** Fiche à ouvrir en revenant sur la liste (après une création). */
const OPEN = "eduplan-teacher";

const STATUS: Record<Teacher["status"], [string, Tone]> = { active: ["Actif", "green"], pending: ["En attente", "orange"], inactive: ["Inactif", "gray"] };

const TITLES = <datalist id="titres">{["M.", "Mme", "Mlle", "Dr", "Pr", "Ing."].map((x) => <option key={x} value={x} />)}</datalist>;

export function LiveEnseignants() {
  const { me } = useSession();
  const ref = useReference();
  const shape = useCalendarShape();
  const avail = useApi<Availability[]>("availability", true);
  const preferences = useApi<Preference[]>("preferences", true);
  const loads = useApi<Workload[]>("workloads", true);
  const [query, setQuery] = useState("");
  // gardé d'un enseignant à l'autre : on renseigne souvent la même chose pour tous
  const [tab, setTab] = useState("fiche");
  const [status, setStatus] = useState("");
  const [picked, setPicked] = useState<string | null>(() => (typeof window === "undefined" ? null : window.sessionStorage.getItem(OPEN)));
  useEffect(() => window.sessionStorage.removeItem(OPEN), []);
  const manage = can(me, "resources.manage");
  const params = useSearchParams();
  const [periodId, setPeriodId] = useState(params.get("periode") ?? "");
  const period = ref.periods.data?.find((p) => p.id === periodId) ?? periodAt(ref.periods.data ?? undefined, today(me?.timezone ?? "Africa/Douala"));
  const assigned = useMemo(() => loadByTeacher(ref.assignments.data ?? [], ref.demands.data ?? [], period), [ref.assignments.data, ref.demands.data, period]);
  const weeks = weeksOf(period);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (ref.teachers.data ?? [])
      .filter((t) => (!status || t.status === status) && (!q || teacherName(t).toLowerCase().includes(q) || (t.email ?? "").toLowerCase().includes(q)))
      .map((t) => {
        const w = (loads.data ?? []).find((x) => x.teacher === t.id);
        const minutes = assigned.get(t.id) ?? 0;
        const weekly = Math.round(minutes / weeks);
        return { t, w, minutes, weekly, over: !!w && weekly > w.max_weekly_minutes, noAvail: !(avail.data ?? []).some((a) => a.teacher === t.id && a.effect === "available") };
      });
  }, [ref.teachers.data, loads.data, avail.data, assigned, weeks, query, status]);
  const current = rows.find((r) => r.t.id === picked) ?? null;
  const reload = () => {
    ref.reload();
    avail.reload();
    preferences.reload();
    loads.reload();
  };
  const all = rows.length === (ref.teachers.data ?? []).length ? rows : null;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      {TITLES}
      <PageHeader
        icon={Users}
        title="Enseignants"
        subtitle="Identité, charge et disponibilités : ce que le calcul des emplois du temps utilise."
        actions={
          <div className="flex flex-wrap gap-2">
            {can(me, "imports.manage") && <ButtonLink href="/ressources/enseignants/import/" icon={FileSpreadsheet}>Importer depuis Excel</ButtonLink>}
            {manage && (
              <ButtonLink href="/ressources/enseignants/nouveau/" variant="primary" icon={UserPlus}>
                Ajouter un enseignant
              </ButtonLink>
            )}
          </div>
        }
      />
      {ref.error && <Failure error={ref.error} retry={reload} />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi icon={Users} tone="blue" value={String(ref.teachers.data?.length ?? "–")} label="Enseignants" />
        <Kpi icon={Clock} tone="violet" value={hours([...assigned.values()].reduce((a, b) => a + b, 0))} label={`Affectés sur ${period?.name ?? "la période"}`} />
        <Kpi icon={CalendarClock} tone={(all ?? rows).some((r) => r.noAvail) ? "orange" : "green"} value={String((all ?? rows).filter((r) => r.noAvail).length)} label="Sans disponibilités" />
        <Kpi icon={CircleAlert} tone={(all ?? rows).some((r) => r.over) ? "red" : "green"} value={String((all ?? rows).filter((r) => r.over).length)} label="Au-delà de leur charge" />
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_440px]">
        <Card className="min-w-0">
          <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-4">
            <label className="relative min-w-52 flex-1">
              <span className="sr-only">Rechercher un enseignant</span>
              <Search aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input className={cn(inputClass, "pl-9")} placeholder="Nom ou courriel" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            {(ref.periods.data?.length ?? 0) > 1 && (
              <Field label="Charge sur" htmlFor="tp" className="w-60">
                <Select id="tp" value={period?.id ?? ""} onChange={(e) => setPeriodId(e.target.value)}>{ref.periods.data!.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
              </Field>
            )}
            <Field label="Statut" htmlFor="ts" className="w-40">
              <Select id="ts" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">Tous</option>
                <option value="active">Actifs</option>
                <option value="pending">En attente</option>
                <option value="inactive">Inactifs</option>
              </Select>
            </Field>
          </div>
          {ref.loading ? (
            <Loading />
          ) : rows.length === 0 ? (
            <div className="p-5">
              <EmptyState icon={Users} title="Aucun enseignant" text={query || status ? "Modifiez la recherche." : "Ajoutez le premier enseignant."} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-line bg-surface/60 text-[12px] uppercase tracking-wide text-muted">
                  <tr>
                    <th scope="col" className="px-5 py-2.5 font-semibold">Enseignant</th>
                    <th scope="col" className="px-3 py-2.5 font-semibold">Statut</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-semibold">Affecté / semaine</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-semibold">Maximum</th>
                    <th scope="col" className="px-3 py-2.5 font-semibold">Disponibilités</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map(({ t, w, weekly, over, noAvail }) => (
                    <tr key={t.id} className={cn("cursor-pointer hover:bg-brand-50/50", picked === t.id && "bg-brand-50")} onClick={() => setPicked(t.id)}>
                      <td className="px-5 py-3">
                        <button type="button" aria-pressed={picked === t.id} className="cursor-pointer text-left font-semibold text-ink hover:underline" onClick={() => setPicked(t.id)}>
                          {teacherName(t)}
                        </button>
                        <p className="text-[12px] text-muted">{t.email ?? t.grade ?? "—"}</p>
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={STATUS[t.status][1]}>{STATUS[t.status][0]}</Badge>
                      </td>
                      <td className={cn("px-3 py-3 text-right tabular-nums", over && "font-bold text-red-700")}>{hours(weekly)}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-muted">{w ? hours(w.max_weekly_minutes) : "—"}</td>
                      <td className="px-3 py-3">{noAvail ? <Badge tone="orange">À renseigner</Badge> : <Badge tone="green">Renseignées</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        {current && shape ? (
          <TeacherPanel
            key={current.t.id + shape.halves.map((h) => h.start + h.end).join() + (preferences.data ?? []).filter((p) => p.teacher === current.t.id).map((p) => p.id).join()}
            tab={tab}
            onTab={setTab}
            shape={shape}
            t={current.t}
            workload={current.w}
            avail={(avail.data ?? []).filter((a) => a.teacher === current.t.id)}
            preferences={(preferences.data ?? []).filter((p) => p.teacher === current.t.id)}
            minutes={current.minutes}
            weeks={weeks}
            manage={manage}
            courses={ref.by}
            assignments={(ref.assignments.data ?? []).filter((a) => a.teacher === current.t.id && a.status !== "replaced")}
            demands={ref.demands.data ?? []}
            onChanged={reload}
            onDeleted={() => (setPicked(null), reload())}
          />
        ) : (
          <Card className="hidden p-5 text-sm text-muted xl:block">Sélectionnez un enseignant pour modifier sa fiche, sa charge et ses disponibilités.</Card>
        )}
      </div>
    </div>
  );
}

function TeacherPanel({
  tab,
  onTab,
  shape,
  t,
  workload,
  avail,
  preferences,
  minutes,
  weeks,
  manage,
  courses,
  assignments,
  demands,
  onChanged,
  onDeleted,
}: {
  tab: string;
  onTab: (id: string) => void;
  shape: Shape;
  t: Teacher;
  workload?: Workload;
  avail: Availability[];
  preferences: Preference[];
  minutes: number;
  weeks: number;
  manage: boolean;
  courses: ReturnType<typeof useReference>["by"];
  assignments: Assignment[];
  demands: Demand[];
  onChanged: () => void;
  onDeleted: () => void;
}) {
  const { me } = useSession();
  const tz = me?.timezone ?? "Africa/Douala";
  const act = useAction();
  const [form, setForm] = useState({ title: t.title ?? "", first_name: t.first_name, last_name: t.last_name, grade: t.grade ?? "", email: t.email ?? "", phone: t.phone ?? "", status: t.status });
  const [weekly, setWeekly] = useState(workload ? String(workload.max_weekly_minutes / 60) : "");
  const [daily, setDaily] = useState(workload ? String(workload.max_daily_minutes / 60) : "");
  const available = avail.filter((a) => a.effect === "available");
  const liked = preferences.filter((p) => p.weight > 0);
  const cells = shape.days.flatMap((_, i) => shape.halves.map((h) => ({ k: `${i + 1}${h.key}`, day: i + 1, h })));
  const keys = (rows: typeof available | typeof liked, want: "all" | "part") => new Set(cells.filter((c) => coverage(rows, c.day, c.h.start, c.h.end) === want).map((c) => c.k));
  const [grid, setGrid] = useState(() => keys(available, "all"));
  // quelques créneaux seulement, choisis par l'enseignant : montrés, et gardés tant qu'on n'y touche pas
  const [partial, setPartial] = useState(() => keys(available, "part"));
  const [preferred, setPreferred] = useState(() => keys(liked, "all"));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const dirty = form.title !== (t.title ?? "") || form.first_name !== t.first_name || form.last_name !== t.last_name || form.grade !== (t.grade ?? "") || form.email !== (t.email ?? "") || form.phone !== (t.phone ?? "") || form.status !== t.status;
  const wl = Number(weekly), dl = Number(daily);
  const wlError = weekly && (!(wl > 0) || wl > 60) ? "Entre 1 et 60 h." : dl && wl && dl > wl ? "Le maximum par jour dépasse celui de la semaine." : "";

  const saveIdentity = () =>
    act.run(async () => {
      const blank = (v: string) => v.trim() || null;
      await api(`teachers/${t.id}`, "PATCH", { title: blank(form.title), first_name: form.first_name.trim(), last_name: form.last_name.trim(), grade: blank(form.grade), email: blank(form.email), phone: blank(form.phone), status: form.status });
      showToast("Fiche enregistrée.");
      onChanged();
    });
  const saveWorkload = () =>
    act.run(async () => {
      const body = { teacher: t.id, max_weekly_minutes: Math.round(wl * 60), max_daily_minutes: Math.round(dl * 60), valid_from: workload?.valid_from ?? today(tz) };
      if (workload) await api(`workloads/${workload.id}`, "PATCH", body);
      else await api("workloads", "POST", body);
      showToast("Charge maximale enregistrée.");
      onChanged();
    });
  const everyDay = () => (setGrid(new Set(cells.map((c) => c.k))), setPartial(new Set()));
  const before = { grid: keys(available, "all"), partial: keys(available, "part"), preferred: keys(liked, "all") };
  const touched = (k: string) => before.grid.has(k) !== grid.has(k) || before.partial.has(k) !== partial.has(k) || before.preferred.has(k) !== preferred.has(k);
  const gridDirty = cells.some((c) => touched(c.k));
  const saveGrid = () =>
    act.run(async () => {
      // seuls les jours modifiés sont réécrits ; leurs demi-journées intactes gardent les créneaux de l'enseignant.
      // Les plages « indisponible » saisies ailleurs sont conservées.
      const days = new Set(cells.filter((c) => touched(c.k)).map((c) => c.day));
      const from = available[0]?.valid_from ?? today(tz);
      for (const a of available) if (days.has(a.weekday)) await api(`availability/${a.id}`, "DELETE");
      for (const p of preferences) if (days.has(p.weekday)) await api(`preferences/${p.id}`, "DELETE");
      for (const { k, day, h } of cells.filter((c) => days.has(c.day))) {
        const whole = { time_start: h.start, time_end: h.end };
        const kept = !touched(k);
        for (const w of kept ? clipped(available, day, h.start, h.end) : grid.has(k) ? [whole] : [])
          await api("availability", "POST", { teacher: t.id, weekday: day, time_start: w.time_start, time_end: w.time_end, effect: "available", valid_from: from });
        for (const w of kept ? clipped(preferences, day, h.start, h.end) : preferred.has(k) ? [{ ...whole, weight: 5 }] : [])
          await api("preferences", "POST", { teacher: t.id, weekday: day, time_start: w.time_start, time_end: w.time_end, weight: w.weight });
      }
      const some = grid.size + partial.size > 0;
      showToast(some ? "Disponibilités et préférences enregistrées." : "Aucune disponibilité : l'enseignant ne pourra pas être planifié.", some ? "success" : "warning");
      onChanged();
    });

  return (
    <Card className="xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto">
      <CardHeader icon={Users} title={teacherName(t)} subtitle={`${hours(minutes)} affectées sur la période, soit ${hours(Math.round(minutes / weeks))} par semaine`} />
      <Tabs
        label="Sections de la fiche"
        className="px-3"
        value={tab}
        onChange={onTab}
        tabs={[
          { id: "fiche", label: dirty ? "Fiche •" : "Fiche" },
          { id: "dispo", label: gridDirty ? "Disponibilités •" : "Disponibilités" },
          { id: "cours", label: `Cours (${assignments.length})` },
        ]}
      />
      <div className="space-y-6 p-5">
        {tab === "fiche" && (
          <>
        <section aria-labelledby={`id-${t.id}`} className="space-y-3">
          <h3 id={`id-${t.id}`} className="text-sm font-bold text-ink">
            Identité
          </h3>
          <div className="grid grid-cols-[90px_1fr_1fr] gap-3">
            <Field label="Titre" htmlFor="ft">
              <input id="ft" list="titres" className={inputClass} maxLength={20} value={form.title} onChange={set("title")} disabled={!manage} />
            </Field>
            <Field label="Nom" htmlFor="fl" required>
              <input id="fl" className={inputClass} value={form.last_name} onChange={set("last_name")} disabled={!manage} />
            </Field>
            <Field label="Prénom" htmlFor="ff" required>
              <input id="ff" className={inputClass} value={form.first_name} onChange={set("first_name")} disabled={!manage} />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Courriel" htmlFor="fe">
              <input id="fe" type="email" className={inputClass} value={form.email} onChange={set("email")} disabled={!manage} />
            </Field>
            <Field label="Téléphone" htmlFor="fp">
              <input id="fp" className={inputClass} value={form.phone} onChange={set("phone")} disabled={!manage} />
            </Field>
            <Field label="Grade" htmlFor="fg">
              <input id="fg" className={inputClass} value={form.grade} onChange={set("grade")} disabled={!manage} />
            </Field>
            <Field label="Statut" htmlFor="fs">
              <Select id="fs" value={form.status} onChange={set("status")} disabled={!manage}>
                <option value="active">Actif</option>
                <option value="pending">En attente</option>
                <option value="inactive">Inactif</option>
              </Select>
            </Field>
          </div>
          {manage && (
            <Button size="sm" icon={Save} disabled={act.busy || !dirty || !form.first_name.trim() || !form.last_name.trim()} onClick={saveIdentity}>
              Enregistrer la fiche
            </Button>
          )}
        </section>

        <section aria-labelledby={`wl-${t.id}`} className="space-y-3 border-t border-line pt-5">
          <h3 id={`wl-${t.id}`} className="text-sm font-bold text-ink">
            Charge maximale
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Heures par semaine" htmlFor="fw" error={wlError}>
              <input id="fw" type="number" min={1} max={60} step={0.5} className={inputClass} value={weekly} onChange={(e) => setWeekly(e.target.value)} disabled={!manage} />
            </Field>
            <Field label="Heures par jour" htmlFor="fd">
              <input id="fd" type="number" min={1} max={12} step={0.5} className={inputClass} value={daily} onChange={(e) => setDaily(e.target.value)} disabled={!manage} />
            </Field>
          </div>
          {!workload && <p className="text-[13px] text-amber-800">Aucune charge maximale : le calcul ne limitera pas ses heures.</p>}
          {manage && (
            <Button size="sm" icon={Save} disabled={act.busy || !!wlError || !(wl > 0) || !(dl > 0)} onClick={saveWorkload}>
              Enregistrer la charge
            </Button>
          )}
        </section>

        {can(me, "users.manage") && <MobileAccess t={t} />}
        {manage && (
          <div className="border-t border-line pt-4">
            <Button size="sm" variant="danger" icon={Trash2} disabled={act.busy} onClick={() => setConfirmDelete(true)}>
              Supprimer l&apos;enseignant
            </Button>
          </div>
        )}
          </>
        )}

        {tab === "dispo" && (
        <section aria-labelledby={`av-${t.id}`} className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 id={`av-${t.id}`} className="text-sm font-bold text-ink">
              Disponibilités habituelles
            </h3>
            {manage && (
              <span className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={everyDay}>
                  Toute la semaine
                </Button>
                <Button size="sm" variant="ghost" disabled={!grid.size && !partial.size} onClick={() => (setGrid(new Set()), setPartial(new Set()), setPreferred(new Set()))}>
                  Effacer
                </Button>
              </span>
            )}
          </div>
          {t.availability_note && <Callout title="Précision de l'enseignant">{t.availability_note}</Callout>}
          <p className="text-[13px] text-muted">Un clic : disponible. Deux clics : préféré. Trois clics : indisponible.</p>
          <table className="w-full text-[13px]">
            <thead>
              <tr>
                <th scope="col" className="sr-only">
                  Jour
                </th>
                {shape.halves.map((h) => (
                  <th key={h.key} scope="col" className="pb-1 text-left font-semibold text-muted">
                    {h.label} <span className="font-normal">({h.start}–{h.end})</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shape.days.map((d, i) => (
                <tr key={d}>
                  <th scope="row" className="py-1 pr-2 text-left font-semibold text-ink">
                    {d}
                  </th>
                  {shape.halves.map((h) => {
                    const k = `${i + 1}${h.key}`;
                    const on = grid.has(k);
                    const pref = preferred.has(k);
                    const part = !on && partial.has(k);
                    return (
                      <td key={h.key} className="py-1 pr-2">
                        <button
                          type="button"
                          aria-pressed={on}
                          aria-label={`${d} ${h.label.toLowerCase()} : ${pref ? "préféré" : on ? "disponible" : part ? "disponible en partie" : "indisponible"}`}
                          disabled={!manage}
                          onClick={() =>
                            // à partir de l'état courant : des clics rapprochés ne s'annulent pas
                            { if (part) setPartial((prev) => { const n = new Set(prev); n.delete(k); return n; }); if (!on) setGrid((prev) => new Set(prev).add(k)); else if (!pref) setPreferred((prev) => new Set(prev).add(k)); else { setPreferred((prev) => { const n = new Set(prev); n.delete(k); return n; }); setGrid((prev) => { const n = new Set(prev); n.delete(k); return n; }); } }
                          }
                          className={cn("h-9 w-full cursor-pointer rounded-md border text-[12px] font-semibold disabled:cursor-default", pref ? "border-violet-300 bg-violet-50 text-violet-800" : on ? "border-emerald-300 bg-emerald-50 text-emerald-800" : part ? "border-dashed border-emerald-300 bg-surface text-emerald-800" : "border-line bg-surface text-muted")}
                        >
                          {pref ? "Préféré" : on ? "Disponible" : part ? "En partie" : "—"}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {manage && (
            <Button size="sm" icon={Save} disabled={act.busy || !gridDirty} onClick={saveGrid}>
              Enregistrer disponibilités et préférences
            </Button>
          )}
        </section>
        )}

        {tab === "cours" && (
        <section aria-labelledby={`as-${t.id}`} className="space-y-2">
          <h3 id={`as-${t.id}`} className="text-sm font-bold text-ink">
            Enseignements affectés
          </h3>
          {assignments.length === 0 ? (
            <p className="text-sm text-muted">Aucune affectation. Voir l&apos;écran Affectations.</p>
          ) : (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {assignments.map((a) => {
                const d = demands.find((x) => x.id === a.demand);
                return (
                  <li key={a.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[13px]">
                    <span className="min-w-0 truncate text-ink">
                      {d ? `${courses.course.get(d.course)?.name ?? "?"} (${courses.modality.get(d.modality)?.code ?? "?"})` : "Besoin"}
                    </span>
                    <span className="flex-none tabular-nums text-muted">
                      {hours(a.assigned_minutes)}
                      {a.status === "proposed" && " · proposée"}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        )}
      </div>
      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        size="sm"
        title={`Supprimer ${teacherName(t)} ?`}
        footer={
          <>
            <Button onClick={() => setConfirmDelete(false)}>Annuler</Button>
            <Button
              variant="danger"
              disabled={act.busy}
              onClick={() =>
                act.run(async () => {
                  await api(`teachers/${t.id}`, "DELETE");
                  showToast("Enseignant supprimé.");
                  setConfirmDelete(false);
                  onDeleted();
                })
              }
            >
              Supprimer
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">Impossible s&apos;il a déjà des séances planifiées ou des affectations : passez-le plutôt en « Inactif ».</p>
      </Modal>
    </Card>
  );
}

/** Compte de l'application mobile : relié, invité ou à créer. */
function MobileAccess({ t }: { t: Teacher }) {
  const invitations = useApi<Invitation[]>(t.global_user_id ? null : "invitations");
  const [now] = useState(() => Date.now());
  const [inviting, setInviting] = useState(false);
  const waiting = pending(invitations.data, now).find((i) => i.role === "enseignant" && i.email === t.email?.toLowerCase());
  return (
    <section aria-labelledby={`mo-${t.id}`} className="space-y-2 border-t border-line pt-5">
      <div className="flex items-center justify-between gap-2">
        <h3 id={`mo-${t.id}`} className="text-sm font-bold text-ink">
          Application mobile
        </h3>
        <Badge tone={t.global_user_id ? "green" : waiting ? "orange" : "gray"}>{t.global_user_id ? "Compte relié" : waiting ? "Invitation en attente" : "Aucun compte"}</Badge>
      </div>
      {!t.global_user_id && (
        <>
          <p className="text-[13px] text-muted">{t.email ? "Il verra ses cours, déclarera ses disponibilités et fera l'appel." : "Enregistrez d'abord un courriel dans sa fiche."}</p>
          <Button size="sm" icon={Smartphone} disabled={!t.email} onClick={() => setInviting(true)}>
            {waiting ? "Nouveau lien d'invitation" : "Donner accès"}
          </Button>
        </>
      )}
      {inviting && t.email && <InviteDialog fixed email={t.email} role="enseignant" onClose={() => setInviting(false)} onDone={invitations.reload} />}
    </section>
  );
}

export function LiveEnseignantNouveau() {
  const router = useRouter();
  const { me } = useSession();
  const act = useAction();
  const shape = useCalendarShape();
  const [always, setAlways] = useState(true);
  const [f, setF] = useState({ title: "", first_name: "", last_name: "", email: "", phone: "", grade: "", weekly: "20", daily: "6" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  if (!can(me, "resources.manage"))
    return (
      <div className="mx-auto max-w-2xl">
        <Callout tone="orange" icon={CircleAlert} title="Accès refusé">
          Votre compte ne peut pas ajouter d&apos;enseignant.
        </Callout>
      </div>
    );
  const ok = f.first_name.trim() && f.last_name.trim() && Number(f.weekly) > 0 && Number(f.daily) > 0 && Number(f.daily) <= Number(f.weekly);
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {TITLES}
      <PageHeader icon={UserPlus} title="Ajouter un enseignant" subtitle="Identité, charge et disponibilités. Tout se modifie ensuite depuis sa fiche." />
      <Card className="space-y-4 p-5">
        <div className="grid gap-3 sm:grid-cols-[110px_1fr_1fr]">
          <Field label="Titre" htmlFor="nt">
            <input id="nt" list="titres" className={inputClass} maxLength={20} value={f.title} onChange={set("title")} />
          </Field>
          <Field label="Nom" htmlFor="nl" required>
            <input id="nl" className={inputClass} value={f.last_name} onChange={set("last_name")} />
          </Field>
          <Field label="Prénom" htmlFor="nf" required>
            <input id="nf" className={inputClass} value={f.first_name} onChange={set("first_name")} />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Courriel" htmlFor="ne">
            <input id="ne" type="email" className={inputClass} value={f.email} onChange={set("email")} />
          </Field>
          <Field label="Téléphone" htmlFor="np">
            <input id="np" className={inputClass} value={f.phone} onChange={set("phone")} />
          </Field>
          <Field label="Grade" htmlFor="ng">
            <input id="ng" className={inputClass} value={f.grade} onChange={set("grade")} />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Charge maximale par semaine (h)" htmlFor="nw" required>
            <input id="nw" type="number" min={1} max={60} step={0.5} className={inputClass} value={f.weekly} onChange={set("weekly")} />
          </Field>
          <Field label="Charge maximale par jour (h)" htmlFor="nd" required error={Number(f.daily) > Number(f.weekly) ? "Dépasse le maximum hebdomadaire." : ""}>
            <input id="nd" type="number" min={1} max={12} step={0.5} className={inputClass} value={f.daily} onChange={set("daily")} />
          </Field>
        </div>
        <Checkbox checked={always} onChange={setAlways} label="Disponible sur toute la semaine de cours (à ajuster dans sa fiche)" />
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <ButtonLink href="/ressources/enseignants/">Annuler</ButtonLink>
          <Button
            variant="primary"
            icon={Plus}
            disabled={!ok || !shape || act.busy}
            onClick={() =>
              act.run(async () => {
                const blank = (v: string) => v.trim() || null;
                const t = await api<Teacher>("teachers", "POST", { title: blank(f.title), first_name: f.first_name.trim(), last_name: f.last_name.trim(), email: blank(f.email), phone: blank(f.phone), grade: blank(f.grade), status: "active" });
                await api("workloads", "POST", { teacher: t.id, max_weekly_minutes: Math.round(Number(f.weekly) * 60), max_daily_minutes: Math.round(Number(f.daily) * 60), valid_from: today(me?.timezone ?? "Africa/Douala") });
                if (always)
                  await Promise.all(shape!.days.flatMap((_, i) => shape!.halves.map((h) => api("availability", "POST", { teacher: t.id, weekday: i + 1, time_start: h.start, time_end: h.end, effect: "available", valid_from: today(me?.timezone ?? "Africa/Douala") }))));
                showToast(always ? `${teacherName(t)} ajouté.` : `${teacherName(t)} ajouté. Renseignez ses disponibilités.`);
                window.sessionStorage.setItem(OPEN, t.id);
                router.push("/ressources/enseignants/");
              })
            }
          >
            Ajouter
          </Button>
        </div>
      </Card>
    </div>
  );
}
