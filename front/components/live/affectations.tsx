"use client";

import { Check, CircleAlert, ClipboardList, Clock, Plus, Search, Trash2, UserCheck, Users } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Badge, Button, Card, CardHeader, Checkbox, EmptyState, Field, Kpi, PageHeader, Select, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { can, useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { hours, today } from "@/lib/time";
import { useAction, useApi } from "@/lib/use-api";
import { Failure, Loading } from "./common";
import { loadByTeacher, periodAt, teacherName, useReference, weeksOf, type Assignment, type Demand, type Workload } from "./resources";

const DSTATUS: Record<Demand["status"], string> = { pending: "À préparer", ready: "Prêt", blocked: "Bloqué", completed: "Terminé" };

export function LiveAffectations() {
  const { me } = useSession();
  const ref = useReference();
  const loads = useApi<Workload[]>("workloads", true);
  const manage = can(me, "assignments.manage");
  const params = useSearchParams();
  const [periodId, setPeriodId] = useState(params.get("periode") ?? "");
  const [query, setQuery] = useState("");
  const [modality, setModality] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(params.get("manquants") === "1");
  const [picked, setPicked] = useState<string | null>(null);
  const period = ref.periods.data?.find((p) => p.id === periodId) ?? periodAt(ref.periods.data ?? undefined, today(me?.timezone ?? "Africa/Douala"));
  const weeks = weeksOf(period);
  const live = useMemo(() => (ref.assignments.data ?? []).filter((a) => a.status !== "replaced"), [ref.assignments.data]);
  const load = useMemo(() => loadByTeacher(live, ref.demands.data ?? [], period), [live, ref.demands.data, period]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (ref.demands.data ?? [])
      .filter((d) => !period || d.planning_period === period.id)
      .map((d) => {
        const c = ref.by.course.get(d.course);
        const mine = live.filter((a) => a.demand === d.id);
        const need = d.required_minutes - d.delivered_before_minutes;
        const lead = mine.filter((a) => a.role === "lead").reduce((s, a) => s + a.assigned_minutes, 0);
        return { d, c, mine, need, lead, missing: mine.length === 0 };
      })
      .filter((r) => (!modality || r.d.modality === modality) && (!onlyMissing || r.missing) && (!q || `${r.c?.code} ${r.c?.name} ${r.d.groups.map((g) => { const x = ref.by.group.get(g); return `${x?.code} ${x?.label}`; }).join(" ")}`.toLowerCase().includes(q)))
      .sort((a, b) => Number(b.missing) - Number(a.missing) || (a.c?.code ?? "").localeCompare(b.c?.code ?? "") || (ref.by.modality.get(a.d.modality)?.code ?? "").localeCompare(ref.by.modality.get(b.d.modality)?.code ?? ""));
  }, [ref.demands.data, ref.by, live, period, query, modality, onlyMissing]);
  const inPeriod = (ref.demands.data ?? []).filter((d) => !period || d.planning_period === period.id);
  const missing = inPeriod.filter((d) => !live.some((a) => a.demand === d.id)).length;
  const needTotal = inPeriod.reduce((s, d) => s + d.required_minutes - d.delivered_before_minutes, 0);
  const covered = inPeriod.reduce((s, d) => s + Math.min(d.required_minutes - d.delivered_before_minutes, live.filter((a) => a.demand === d.id && a.role === "lead").reduce((x, a) => x + a.assigned_minutes, 0)), 0);
  const teachers = (ref.teachers.data ?? []).filter((t) => t.status !== "inactive");
  const over = teachers.filter((t) => {
    const w = loads.data?.find((x) => x.teacher === t.id);
    return w && (load.get(t.id) ?? 0) / weeks > w.max_weekly_minutes;
  });
  const current = rows.find((r) => r.d.id === picked) ?? null;
  const reload = () => {
    ref.reload();
    loads.reload();
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader icon={ClipboardList} title="Affectations" subtitle="Qui enseigne quoi : chaque besoin doit avoir un enseignant avant le calcul des emplois du temps." />
      {ref.error && <Failure error={ref.error} retry={reload} />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi icon={ClipboardList} tone="blue" value={String(inPeriod.length)} label="Besoins de la période" />
        <Kpi icon={CircleAlert} tone={missing ? "red" : "green"} value={String(missing)} label="Sans enseignant" />
        <Kpi icon={Clock} tone="violet" value={needTotal ? `${Math.round((covered / needTotal) * 100)} %` : "–"} label={`${hours(covered)} couvertes sur ${hours(needTotal)}`} />
        <Kpi icon={Users} tone={over.length ? "orange" : "green"} value={String(over.length)} label="Enseignants au-delà de leur charge" />
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
        <Card className="min-w-0">
          <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-4">
            {(ref.periods.data?.length ?? 0) > 1 && (
              <Field label="Période" htmlFor="ap" className="w-60">
                <Select id="ap" value={period?.id ?? ""} onChange={(e) => (setPeriodId(e.target.value), setPicked(null))}>
                  {(ref.periods.data ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Rechercher une matière ou un groupe</span>
              <Search aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input className={cn(inputClass, "pl-9")} placeholder="Matière ou groupe" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <Field label="Modalité" htmlFor="am" className="w-36">
              <Select id="am" value={modality} onChange={(e) => setModality(e.target.value)}>
                <option value="">Toutes</option>
                {(ref.modalities.data ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="pb-2">
              <Checkbox label="Sans enseignant" checked={onlyMissing} onChange={setOnlyMissing} />
            </div>
          </div>
          {ref.loading ? (
            <Loading />
          ) : rows.length === 0 ? (
            <div className="p-5">
              <EmptyState icon={ClipboardList} title={onlyMissing ? "Tous les besoins ont un enseignant" : "Aucun besoin"} text={onlyMissing ? "Rien à affecter." : "Modifiez les filtres ou la période."} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead className="border-b border-line bg-surface/60 text-[12px] uppercase tracking-wide text-muted">
                  <tr>
                    <th scope="col" className="px-5 py-2.5 font-semibold">Matière</th>
                    <th scope="col" className="px-3 py-2.5 font-semibold">Groupes</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-semibold">Volume</th>
                    <th scope="col" className="px-3 py-2.5 font-semibold">Enseignant</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map(({ d, c, mine, need, lead, missing: none }) => (
                    <tr key={d.id} className={cn("cursor-pointer hover:bg-brand-50/50", picked === d.id && "bg-brand-50")} onClick={() => setPicked(d.id)}>
                      <td className="px-5 py-3">
                        <button type="button" aria-pressed={picked === d.id} className="cursor-pointer text-left font-semibold text-ink hover:underline" onClick={() => setPicked(d.id)}>
                          {c?.name ?? "?"} <span className="font-normal text-muted">({ref.by.modality.get(d.modality)?.code})</span>
                        </button>
                        <p className="text-[12px] text-muted">
                          {c?.code} · {DSTATUS[d.status]}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-[13px] text-muted">{d.groups.map((g) => ref.by.group.get(g)?.code ?? "?").join(", ") || "—"}</td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        {hours(need)}
                        {!none && lead < need && <span className="block text-[12px] text-amber-700">{hours(need - lead)} non couvertes</span>}
                      </td>
                      <td className="px-3 py-3">
                        {none ? (
                          <Badge tone="red">À affecter</Badge>
                        ) : (
                          <ul className="space-y-0.5 text-[13px]">
                            {mine.map((a) => (
                              <li key={a.id} className="flex items-start gap-1.5">
                                <span aria-hidden className={cn("mt-1.5 size-2 flex-none rounded-full", a.status === "confirmed" ? "bg-emerald-500" : "bg-amber-500")} />
                                <span className="text-ink">
                                  {teacherName(ref.by.teacher.get(a.teacher) ?? { title: null, first_name: "?", last_name: "" })}
                                  {a.role === "assistant" ? " (assistant)" : ""}
                                  {a.status === "proposed" && <span className="text-amber-700"> · proposée</span>}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <div className="space-y-5">
          {current && (
            <DemandPanel
              key={current.d.id}
              d={current.d}
              need={current.need}
              mine={current.mine}
              manage={manage}
              ref_={ref}
              load={load}
              workloads={loads.data ?? []}
              weeks={weeks}
              onChanged={reload}
              siblings={rows.filter((r) => r.missing && r.d.id !== current.d.id && r.d.course === current.d.course).map((r) => ({ d: r.d, need: r.need }))}
              onAssigned={(done) => {
                // le besoin suivant sans enseignant s'ouvre de lui-même
                setPicked(rows.find((r) => r.missing && !done.includes(r.d.id))?.d.id ?? current.d.id);
                reload();
              }}
            />
          )}
          <Card>
            <CardHeader icon={Users} title="Charge des enseignants" subtitle={`Moyenne par semaine sur ${weeks} semaines`} />
            <ul className="max-h-[420px] divide-y divide-line overflow-y-auto">
              {teachers
                .map((t) => ({ t, w: loads.data?.find((x) => x.teacher === t.id), weekly: Math.round((load.get(t.id) ?? 0) / weeks) }))
                .sort((a, b) => b.weekly / (b.w?.max_weekly_minutes ?? 1) - a.weekly / (a.w?.max_weekly_minutes ?? 1))
                .map(({ t, w, weekly }) => {
                  const ratio = w ? weekly / w.max_weekly_minutes : 0;
                  return (
                    <li key={t.id} className="px-5 py-2.5 text-[13px]">
                      <div className="flex justify-between gap-2">
                        <span className="truncate font-semibold text-ink">{teacherName(t)}</span>
                        <span className={cn("flex-none tabular-nums", ratio > 1 ? "font-bold text-red-700" : "text-muted")}>
                          {hours(weekly)} / {w ? hours(w.max_weekly_minutes) : "—"}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface" aria-hidden>
                        <div className={cn("h-full rounded-full", ratio > 1 ? "bg-red-500" : ratio > 0.85 ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
                      </div>
                    </li>
                  );
                })}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}

function DemandPanel({
  d,
  need,
  mine,
  manage,
  ref_,
  load,
  workloads,
  weeks,
  onChanged,
  siblings,
  onAssigned,
}: {
  d: Demand;
  need: number;
  mine: Assignment[];
  manage: boolean;
  ref_: ReturnType<typeof useReference>;
  load: Map<string, number>;
  workloads: Workload[];
  weeks: number;
  onChanged: () => void;
  /** autres besoins de la même matière, encore sans enseignant */
  siblings: Array<{ d: Demand; need: number }>;
  onAssigned: (demands: string[]) => void;
}) {
  const [whole, setWhole] = useState(false);
  const act = useAction();
  const lead = mine.filter((a) => a.role === "lead").reduce((s, a) => s + a.assigned_minutes, 0);
  const [teacher, setTeacher] = useState("");
  const [role, setRole] = useState<"lead" | "assistant">(lead >= need ? "assistant" : "lead");
  const [hrs, setHrs] = useState(String(Math.max(0, need - lead) / 60 || need / 60));
  const course = ref_.by.course.get(d.course);
  const options = (ref_.teachers.data ?? [])
    .filter((t) => t.status !== "inactive" && !mine.some((a) => a.teacher === t.id))
    .map((t) => {
      const w = workloads.find((x) => x.teacher === t.id);
      const weekly = Math.round((load.get(t.id) ?? 0) / weeks);
      return { t, label: `${teacherName(t)} — ${hours(weekly)}${w ? ` / ${hours(w.max_weekly_minutes)}` : ""} par semaine` };
    })
    .sort((a, b) => teacherName(a.t).localeCompare(teacherName(b.t)));
  const minutes = Math.round(Number(hrs) * 60);
  return (
    <Card>
      <CardHeader icon={ClipboardList} title={`${course?.name ?? "?"} (${ref_.by.modality.get(d.modality)?.code})`} subtitle={`${hours(need)} à enseigner · groupes ${d.groups.map((g) => ref_.by.group.get(g)?.code).join(", ") || "—"}`} />
      <div className="space-y-5 p-5">
        {mine.length === 0 ? (
          <p className="text-sm font-semibold text-red-700">Aucun enseignant : ce besoin sera signalé comme bloquant au diagnostic.</p>
        ) : (
          <ul className="space-y-2">
            {mine.map((a) => (
              <li key={a.id} className="rounded-lg border border-line px-3 py-2.5 text-[13px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-ink">{teacherName(ref_.by.teacher.get(a.teacher) ?? { title: null, first_name: "?", last_name: "" })}</span>
                  <Badge tone={a.status === "confirmed" ? "green" : "orange"}>{a.status === "confirmed" ? "Confirmée" : "Proposée"}</Badge>
                </div>
                <p className="text-muted">
                  {a.role === "lead" ? "Titulaire" : "Assistant"} · {hours(a.assigned_minutes)}
                </p>
                {manage && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {a.status === "proposed" && (
                      <Button
                        size="sm"
                        variant="success"
                        icon={Check}
                        disabled={act.busy}
                        onClick={() =>
                          act.run(async () => {
                            await api(`assignments/${a.id}`, "PATCH", { status: "confirmed" });
                            showToast("Affectation confirmée.");
                            onChanged();
                          })
                        }
                      >
                        Confirmer
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="danger"
                      icon={Trash2}
                      disabled={act.busy}
                      onClick={() =>
                        act.run(async () => {
                          await api(`assignments/${a.id}`, "DELETE");
                          showToast("Affectation retirée.");
                          onChanged();
                        })
                      }
                    >
                      Retirer
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {lead > 0 && lead < need && <p className="text-[13px] text-amber-800">Le titulaire couvre {hours(lead)} sur {hours(need)}. Ajoutez un second titulaire pour le reste, ou ajustez le volume.</p>}
        {manage && (
          <div className="space-y-3 border-t border-line pt-4">
            <h3 className="text-sm font-bold text-ink">Affecter un enseignant</h3>
            <Field label="Enseignant" htmlFor="at">
              <Select id="at" value={teacher} onChange={(e) => setTeacher(e.target.value)}>
                <option value="">Choisir…</option>
                {options.map((o) => (
                  <option key={o.t.id} value={o.t.id}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Rôle" htmlFor="ar">
                <Select id="ar" value={role} onChange={(e) => setRole(e.target.value as "lead" | "assistant")}>
                  <option value="lead">Titulaire</option>
                  <option value="assistant">Assistant</option>
                </Select>
              </Field>
              <Field label="Heures" htmlFor="ah" error={minutes > need ? `Au plus ${hours(need)}.` : ""}>
                <input id="ah" type="number" min={0.5} step={0.5} className={inputClass} value={hrs} onChange={(e) => setHrs(e.target.value)} />
              </Field>
            </div>
            {siblings.length > 0 && role === "lead" && (
              <Checkbox
                checked={whole}
                onChange={setWhole}
                label={`Lui confier aussi ${siblings.length > 1 ? `les ${siblings.length} autres besoins` : "l'autre besoin"} de cette matière (${siblings.map((x) => ref_.by.modality.get(x.d.modality)?.code).join(", ")})`}
              />
            )}
            <Button
              variant="primary"
              icon={teacher ? UserCheck : Plus}
              disabled={act.busy || !teacher || !(minutes > 0) || minutes > need}
              onClick={() =>
                act.run(async () => {
                  await api("assignments", "POST", { demand: d.id, teacher, role, assigned_minutes: minutes, status: "confirmed" });
                  const more = whole && role === "lead" ? siblings : [];
                  for (const x of more) await api("assignments", "POST", { demand: x.d.id, teacher, role, assigned_minutes: x.need, status: "confirmed" });
                  showToast(more.length ? `${more.length + 1} affectations enregistrées.` : "Affectation enregistrée.");
                  setTeacher("");
                  onAssigned([d.id, ...more.map((x) => x.d.id)]);
                })
              }
            >
              Affecter
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
