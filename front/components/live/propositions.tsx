"use client";

import { ArrowLeft, ArrowRight, CalendarDays, CircleCheck, Download, FileSpreadsheet, GitBranch, Lock, LockOpen, Printer, RefreshCw, Save, Send, TriangleAlert, Undo2, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ActionBar, Badge, Button, ButtonLink, Callout, Card, CardHeader, EmptyState, Field, Modal, PageHeader, Select, inputClass } from "@/components/ui";
import { PlanStepper } from "@/components/screens/steppers";
import { ApiError, api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { can, useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { addDays, instant, local, longDate, monday, shortDate, today } from "@/lib/time";
import { useAction, useApi, useCampaign } from "@/lib/use-api";
import { CONFLICT, CampaignBar, Failure, Loading, StateBadge, type Conflict, type Occurrence, type Version } from "./common";
import { WeekGrid, WeekNav } from "./week-grid";

interface Group {
  id: string;
  code: string;
  cohort: string;
}
interface Cohort { id: string; code: string; label: string; level: string }
interface Level { id: string; code: string; label: string; sort_order: number }
interface Room {
  id: string;
  code: string;
  capacity: number;
}
interface Period {
  id: string;
  starts_on: string;
  ends_on: string;
}

export function LivePropositions() {
  const { me } = useSession();
  const c = useCampaign();
  const versions = useApi<Version[]>(c.campaign ? `versions?campaign=${c.campaign.id}` : null, true);
  const periods = useApi<Period[]>("periods", true);
  const params = useSearchParams();
  const [picked, setPicked] = useState<string | null>(params.get("version"));
  const list = [...(versions.data ?? [])].sort((a, b) => b.version_no - a.version_no);
  // parmi les propositions d'un même calcul, la première est l'équilibrée
  const lastDraft = list.find((v) => v.state === "draft");
  // qui approuve sans planifier ouvre d'abord la version qui attend sa décision
  const toReview = can(me, "planning.manage") ? undefined : list.find((v) => v.state === "submitted" || v.state === "approved");
  const cur = list.find((v) => v.id === picked) ?? toReview ?? (lastDraft?.run ? list.filter((v) => v.state === "draft" && v.run === lastDraft.run).at(-1) : lastDraft) ?? list[0];
  const period = periods.data?.find((p) => p.id === c.campaign?.period);
  return (
    <div className="mx-auto max-w-[1600px] space-y-5">
      <PageHeader icon={CalendarDays} title="Propositions et ajustements" subtitle="Parcourez les versions, déplacez des séances, puis soumettez-en une à validation." />
      <PlanStepper current={2} />
      <CampaignBar c={c} />
      {versions.error && <Failure error={versions.error} retry={versions.reload} />}
      {versions.loading && !versions.data && <Loading />}
      {versions.data && list.length === 0 && <EmptyState icon={CalendarDays} title="Aucune version" text="Lancez un calcul depuis le diagnostic." action={<ButtonLink href="/planification/diagnostic/" variant="primary">Ouvrir le diagnostic</ButtonLink>} />}
      {list.length > 0 && (
        <div role="group" aria-label="Versions" className="flex gap-3 overflow-x-auto overflow-y-hidden pb-1">
          {list.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={v.id === cur?.id}
              onClick={() => setPicked(v.id)}
              className={cn("min-w-56 cursor-pointer rounded-xl border bg-white px-4 py-3 text-left", v.id === cur?.id ? "border-brand-600 ring-1 ring-brand-600" : "border-line hover:border-brand-200")}
            >
              <span className="flex items-center justify-between gap-3">
                <span className="font-bold text-ink">v{v.version_no}</span>
                <StateBadge state={v.state} />
              </span>
              <span className="mt-1 block truncate text-[13px] text-muted">{v.label ?? "Version de travail"}</span>
              {v.coverage?.optimality && (
                <span className={cn("mt-0.5 block text-[12px] font-semibold", v.coverage.optimality.status === "optimal" ? "text-emerald-700" : "text-blue-700")}>
                  {v.coverage.optimality.status === "optimal"
                    ? "Optimalité démontrée"
                    : v.coverage.optimality.relative_gap <= 0.25
                      ? `Solution valide · à ${(v.coverage.optimality.relative_gap * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} % au plus de l'optimum`
                      : "Solution valide · un calcul plus long peut l'améliorer"}
                </span>
              )}
              {v.coverage?.soft?.moved !== undefined && (
                <span className={cn("mt-0.5 block text-[12px] font-semibold", v.coverage.soft.moved ? "text-amber-700" : "text-emerald-700")}>
                  {v.coverage.soft.moved ? `${v.coverage.soft.moved} séance${v.coverage.soft.moved > 1 ? "s" : ""} déplacée${v.coverage.soft.moved > 1 ? "s" : ""}` : "Aucune séance déplacée"}
                </span>
              )}
              {!!v.coverage?.absences && v.coverage.absences.moved + v.coverage.absences.unresolved > 0 && (
                <span className="mt-0.5 block text-[12px] text-muted">
                  {v.coverage.absences.moved} décalée{v.coverage.absences.moved > 1 ? "s" : ""} pour absence
                  {v.coverage.absences.unresolved > 0 && <span className="font-semibold text-red-700"> · {v.coverage.absences.unresolved} sans créneau</span>}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      {cur && period && <Editor key={cur.id} campaign={c.campaign!.id} version={cur} period={period} onChanged={() => (setPicked(cur.id), versions.reload())} onFork={(id) => (setPicked(id), versions.reload())} />}
      <ActionBar
        left={
          <ButtonLink href="/planification/diagnostic/" icon={ArrowLeft}>
            Diagnostic
          </ButtonLink>
        }
        right={
          <ButtonLink href="/planification/publication/" iconRight={ArrowRight}>
            Validation
          </ButtonLink>
        }
      />
    </div>
  );
}

function Editor({ campaign, version, period, onChanged, onFork }: { campaign: string; version: Version; period: Period; onChanged: () => void; onFork: (id: string) => void }) {
  const { me } = useSession();
  const tz = me!.timezone;
  const now = today(tz);
  const first = now > period.starts_on && now < period.ends_on ? now : period.starts_on;
  const [week, setWeek] = useState(monday(first));
  const [group, setGroup] = useState("");
  const [sel, setSel] = useState<Occurrence | null>(null);
  const [exporting, setExporting] = useState(false);
  const every = useApi<Group[]>("atomic-groups", true);
  const frozen = useApi<{ groups: string[] }>(`campaigns/${campaign}/freeze`);
  // seuls les groupes de la campagne ont des séances dans ses versions
  const groups = { data: every.data && (frozen.data || frozen.error) ? (frozen.data?.groups.length ? every.data.filter((g) => frozen.data!.groups.includes(g.id)) : every.data) : null };
  const cohorts = useApi<Cohort[]>("cohorts", true);
  const levels = useApi<Level[]>("levels", true);
  const gid = group || groups.data?.[0]?.id || "";
  const occ = useApi<Occurrence[]>(gid ? `versions/${version.id}/occurrences?from=${week}&to=${addDays(week, 6)}${gid === "all" ? "" : `&group=${gid}`}` : null);
  const conf = useApi<Conflict[]>(`versions/${version.id}/conflicts`);
  const act = useAction();
  const draft = version.state === "draft";
  const edit = draft && can(me, "planning.manage");
  const open = (conf.data ?? []).filter((x) => !x.resolved_at);
  const errors = open.filter((x) => x.severity === "error");
  const bad = new Set(open.filter((x) => x.occurrence_id).map((x) => x.occurrence_id!));
  const refresh = () => {
    occ.reload();
    conf.reload();
  };
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <Card className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-5 py-4">
          <Field label="Groupe" htmlFor="grp" className="w-56">
            <Select id="grp" value={gid} onChange={(e) => (setGroup(e.target.value), setSel(null))}>
              {(groups.data ?? []).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.code}
                </option>
              ))}
              <option value="all">Tous les groupes</option>
            </Select>
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <Button icon={Download} onClick={() => setExporting(true)}>Éditer / exporter</Button>
            <WeekNav week={week} onChange={(w) => (setWeek(w), setSel(null))} min={period.starts_on} max={period.ends_on} />
          </div>
        </div>
        <div className="p-4">
          {occ.error && <Failure error={occ.error} retry={occ.reload} />}
          {occ.loading && !occ.data && <Loading />}
          {occ.data && <WeekGrid week={week} items={occ.data} tz={tz} selected={sel?.id} bad={bad} onSelect={(o) => setSel(sel?.id === o.id ? null : o)} />}
          {occ.data?.length === 0 && <p className="py-4 text-center text-sm text-muted">Aucune séance cette semaine.</p>}
        </div>
      </Card>
      {exporting && groups.data && cohorts.data && levels.data && (
        <TimetableExport version={version} period={period} groups={groups.data} cohorts={cohorts.data} levels={levels.data} tz={tz} onClose={() => setExporting(false)} />
      )}
      <div className="space-y-5">
        {sel && <Session key={sel.id + sel.starts_at + sel.status + sel.is_locked} o={sel} tz={tz} edit={edit} onClose={() => setSel(null)} onSaved={(o) => (setSel(o), refresh())} />}
        <Card>
          <CardHeader
            icon={errors.length ? TriangleAlert : CircleCheck}
            title="Contrôle de la version"
            right={
              edit && (
                <Button size="sm" icon={RefreshCw} disabled={act.busy} onClick={() => act.run(async () => (await api(`versions/${version.id}/conflicts`, "POST", {}), conf.reload()))}>
                  Recontrôler
                </Button>
              )
            }
          />
          <div className="space-y-3 p-5">
            {conf.loading && !conf.data ? (
              <Loading />
            ) : open.length === 0 ? (
              <p className="text-sm font-semibold text-emerald-700">Aucun conflit enregistré.</p>
            ) : (
              <Conflicts list={open} canWaive={can(me, "planning.approve")} tz={tz} onDone={conf.reload} onWeek={(d) => (setWeek(monday(d)), setGroup("all"), setSel(null))} />
            )}
            {edit && (
              <Button
                variant="primary"
                icon={Send}
                className="w-full"
                disabled={act.busy}
                onClick={() =>
                  act.run(async () => {
                    try {
                      await api(`versions/${version.id}/submit`, "POST", {});
                    } catch (e) {
                      if (e instanceof ApiError && e.code === "conflicts") conf.reload();
                      throw e;
                    }
                    showToast("Version soumise à validation.");
                    onChanged();
                  })
                }
              >
                Soumettre à validation
              </Button>
            )}
            {version.state === "published" && can(me, "planning.manage") && (
              <Button icon={GitBranch} className="w-full" disabled={act.busy} onClick={() => act.run(async () => onFork((await api<{ id: string }>(`versions/${version.id}/fork`, "POST", {})).id))}>
                Créer une version de travail
              </Button>
            )}
            {["rejected", "submitted", "approved"].includes(version.state) && can(me, "planning.manage") && (
              <Button icon={Undo2} className="w-full" disabled={act.busy} onClick={() => act.run(async () => (await api(`versions/${version.id}/reopen`, "POST", {}), onChanged()))}>
                Reprendre en brouillon
              </Button>
            )}
            {!draft && <p className="text-[13px] text-muted">Cette version n&apos;est pas modifiable dans son état actuel.</p>}
          </div>
        </Card>
      </div>
    </div>
  );
}

function cycleOf(l: Level) {
  const v = `${l.code} ${l.label}`.toLowerCase();
  if (/\b(l[123]|licence)\b/.test(v)) return "Licence";
  if (/\b(m[12]|master)\b/.test(v)) return "Master";
  if (/ing[ée]nieur|^ing/.test(v)) return "Ingénieur";
  return "Autres niveaux";
}

function csvCell(v: unknown) {
  const s = String(v ?? "").replace(/^([=+\-@\t\r])/, "'$1").replaceAll('"', '""');
  return `"${s}"`;
}

function saveCsv(name: string, rows: string[][]) {
  const blob = new Blob(["\uFEFF" + rows.map((r) => r.map(csvCell).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function TimetableExport({ version, period, groups, cohorts, levels, tz, onClose }: { version: Version; period: Period; groups: Group[]; cohorts: Cohort[]; levels: Level[]; tz: string; onClose: () => void }) {
  const currentMonth = today(tz).slice(0, 7);
  const month = currentMonth >= period.starts_on.slice(0, 7) && currentMonth <= period.ends_on.slice(0, 7) ? currentMonth : period.starts_on.slice(0, 7);
  const [from, setFrom] = useState(`${month}-01`);
  const monthEnd = new Date(`${month}-01T12:00:00`); monthEnd.setMonth(monthEnd.getMonth() + 1); monthEnd.setDate(0);
  const [to, setTo] = useState(monthEnd.toISOString().slice(0, 10));
  const cycles = useMemo(() => [...new Set(levels.map(cycleOf))], [levels]);
  const [cycle, setCycle] = useState(cycles.includes("Licence") ? "Licence" : cycles[0] ?? "");
  const cycleLevels = levels.filter((l) => cycleOf(l) === cycle).sort((a, b) => a.sort_order - b.sort_order);
  const [levelIds, setLevelIds] = useState<string[]>(() => cycleLevels.map((l) => l.id));
  const eligible = groups.filter((g) => levelIds.includes(cohorts.find((c) => c.id === g.cohort)?.level ?? ""));
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const selectedGroups = groupIds.length ? eligible.filter((g) => groupIds.includes(g.id)) : eligible;
  const occ = useApi<Occurrence[]>(from && to ? `versions/${version.id}/occurrences?from=${from}&to=${to}` : null);
  const selected = (occ.data ?? []).filter((o) => o.groups.some((g) => selectedGroups.some((x) => x.id === g.id)));
  const toggle = (set: (v: string[]) => void, values: string[], id: string) => set(values.includes(id) ? values.filter((x) => x !== id) : [...values, id]);
  const changeCycle = (v: string) => { setCycle(v); setLevelIds(levels.filter((l) => cycleOf(l) === v).map((l) => l.id)); setGroupIds([]); };
  const rows = selected.map((o) => {
    const a = local(o.starts_at, tz), b = local(o.ends_at, tz);
    return [a.date, a.time, b.time, o.course, o.modality, o.teachers.map((x) => x.name).join(", "), o.rooms.map((x) => x.code).join(", "), o.groups.map((x) => x.code).join(", "), o.status === "cancelled" ? "Annulée" : "Prévue"];
  });
  const title = `Emploi du temps — Cycle ${cycle} — ${shortDate(from)} au ${shortDate(to)}`;
  const print = () => {
    const esc = (s: unknown) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
    const body = rows.map((r) => `<tr>${r.map((x) => `<td>${esc(x)}</td>`).join("")}</tr>`).join("");
    const frame = document.createElement("iframe");
    frame.setAttribute("title", "Impression de l'emploi du temps");
    Object.assign(frame.style, { position: "fixed", width: "1px", height: "1px", right: "0", bottom: "0", border: "0", opacity: "0" });
    document.body.appendChild(frame);
    const printDocument = frame.contentDocument;
    if (!printDocument || !frame.contentWindow) {
      frame.remove();
      return showToast("Impossible de préparer le document à imprimer.", "warning");
    }
    printDocument.open();
    printDocument.write(`<!doctype html><html lang="fr"><head><title>${esc(title)}</title><style>@page{size:A4 landscape;margin:12mm}body{font:11px Arial;color:#0b1f44}h1{font-size:20px;margin:0 0 4px}.meta{color:#52627a;margin:0 0 14px}table{width:100%;border-collapse:collapse}th{background:#0b2a55;color:white;text-align:left}th,td{border:1px solid #cbd8ea;padding:5px}tr:nth-child(even){background:#f3f7fd}</style></head><body><h1>${esc(title)}</h1><p class="meta">${selectedGroups.map((g) => g.code).join(", ")} · ${rows.length} séances · version ${version.version_no}</p><table><thead><tr>${["Date","Début","Fin","Matière","Type","Enseignant(s)","Salle","Groupe(s)","État"].map((x) => `<th>${x}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></body></html>`);
    printDocument.close();
    window.setTimeout(() => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      window.setTimeout(() => frame.remove(), 1_000);
    }, 100);
  };
  return (
    <Modal open onClose={onClose} size="xl" title="Éditer et exporter les emplois du temps" footer={<><Button onClick={onClose}>Fermer</Button><Button icon={FileSpreadsheet} disabled={!rows.length} onClick={() => saveCsv(`emploi-du-temps-${cycle.toLowerCase()}-${from}-${to}.csv`, [["Date","Début","Fin","Matière","Type","Enseignant(s)","Salle","Groupe(s)","État"], ...rows])}>Excel (CSV)</Button><Button variant="primary" icon={Printer} disabled={!rows.length} onClick={print}>Imprimer / PDF</Button></>}>
      <div className="space-y-5">
        <Callout tone="blue" title="Export consolidé">Choisissez un cycle complet, quelques niveaux ou des groupes précis. Sans sélection de groupe, tous les groupes des niveaux cochés sont inclus.</Callout>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Cycle" htmlFor="ex-cycle"><Select id="ex-cycle" value={cycle} onChange={(e) => changeCycle(e.target.value)}>{cycles.map((x) => <option key={x}>{x}</option>)}</Select></Field>
          <Field label="Du" htmlFor="ex-from"><input id="ex-from" type="date" min={period.starts_on} max={to} className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Au" htmlFor="ex-to"><input id="ex-to" type="date" min={from} max={period.ends_on} className={inputClass} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
        <section><h3 className="mb-2 font-bold text-ink">Niveaux du cycle</h3><div className="flex flex-wrap gap-2">{cycleLevels.map((l) => <label key={l.id} className={cn("cursor-pointer rounded-lg border px-3 py-2 text-sm font-semibold", levelIds.includes(l.id) ? "border-brand-500 bg-brand-50 text-brand-800" : "border-line text-muted")}><input className="mr-2" type="checkbox" checked={levelIds.includes(l.id)} onChange={() => { toggle(setLevelIds, levelIds, l.id); setGroupIds([]); }} />{l.label}</label>)}</div></section>
        <section><div className="mb-2 flex items-center justify-between"><h3 className="font-bold text-ink">Groupes</h3><button type="button" className="text-sm font-semibold text-brand-600" onClick={() => setGroupIds(groupIds.length ? [] : eligible.map((g) => g.id))}>{groupIds.length ? "Utiliser tous les groupes" : "Sélectionner individuellement"}</button></div><div className="grid max-h-36 grid-cols-2 gap-2 overflow-y-auto rounded-xl border border-line p-3 md:grid-cols-4">{eligible.map((g) => <label key={g.id} className="text-sm"><input className="mr-2" type="checkbox" checked={!groupIds.length || groupIds.includes(g.id)} onChange={() => toggle(setGroupIds, groupIds.length ? groupIds : eligible.map((x) => x.id), g.id)} />{g.code}</label>)}</div></section>
        <div className="rounded-xl bg-surface px-4 py-3 text-sm"><strong>{title}</strong><span className="ml-2 text-muted">{occ.loading ? "Chargement…" : `${rows.length} séance${rows.length > 1 ? "s" : ""} · ${selectedGroups.length} groupe${selectedGroups.length > 1 ? "s" : ""}`}</span></div>
        {occ.error && <Failure error={occ.error} retry={occ.reload} />}
      </div>
    </Modal>
  );
}

function Conflicts({ list, canWaive, tz, onDone, onWeek }: { list: Conflict[]; canWaive: boolean; tz: string; onDone: () => void; onWeek: (date: string) => void }) {
  const [waive, setWaive] = useState<Conflict | null>(null);
  const [reason, setReason] = useState("");
  const act = useAction();
  return (
    <>
      <ul className="max-h-80 space-y-2 overflow-y-auto">
        {list.slice(0, 50).map((c) => (
          <li key={c.id} className="rounded-lg border border-line px-3 py-2 text-[13px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-ink">{CONFLICT[c.constraint_code] ?? c.constraint_code}</span>
              <Badge tone={c.severity === "error" ? "red" : "orange"}>{c.severity === "error" ? "Bloquant" : "À traiter"}</Badge>
            </div>
            <p className="text-ink">
              {[c.subject, c.resource].filter(Boolean).join(" · ")}
              {c.starts_at && (
                <>
                  {" "}
                  <button type="button" className="cursor-pointer font-semibold text-brand-600 underline" onClick={() => onWeek(local(c.starts_at!, tz).date)}>
                    {shortDate(local(c.starts_at, tz).date)} {local(c.starts_at, tz).time}
                  </button>
                </>
              )}
            </p>
            <Detail c={c} />
            {c.constraint_code === "demand_unplaced" && canWaive && (
              <Button size="sm" className="mt-1.5" onClick={() => setWaive(c)}>
                Accorder une dérogation
              </Button>
            )}
          </li>
        ))}
      </ul>
      {list.length > 50 && <p className="text-[13px] text-muted">… et {list.length - 50} autres.</p>}
      <Modal
        open={!!waive}
        onClose={() => setWaive(null)}
        size="sm"
        title="Dérogation de volume"
        footer={
          <>
            <Button onClick={() => setWaive(null)}>Annuler</Button>
            <Button
              variant="primary"
              disabled={!reason.trim() || act.busy}
              onClick={() =>
                act.run(async () => {
                  await api(`conflicts/${waive!.id}/waive`, "POST", { reason });
                  setWaive(null);
                  setReason("");
                  onDone();
                })
              }
            >
              Accorder
            </Button>
          </>
        }
      >
        <Field label="Motif" htmlFor="wr" required>
          <textarea id="wr" rows={3} className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </Modal>
    </>
  );
}

function Detail({ c }: { c: Conflict }) {
  const d = c.details as { required?: number; placed?: number; room?: string; capacity?: number; size?: number; reason?: string; minutes_per_cycle?: number; reasons?: string[] };
  if (c.constraint_code === "demand_unplaced")
    return <p className="text-muted">{d.required !== undefined ? `${d.placed} min placées sur ${d.required}.` : (d.reasons ?? []).join(" ; ") || `${d.minutes_per_cycle} min par cycle non placées.`}</p>;
  if (c.constraint_code === "room_capacity")
    return (
      <p className="text-muted">
        {d.room} : {d.capacity} places pour {d.size}.
      </p>
    );
  if (c.constraint_code === "resource_blocked") return <p className="text-muted">{d.reason}</p>;
  return null;
}

function Session({ o, tz, edit, onClose, onSaved }: { o: Occurrence; tz: string; edit: boolean; onClose: () => void; onSaved: (o: Occurrence) => void }) {
  const a = local(o.starts_at, tz);
  const b = local(o.ends_at, tz);
  const [date, setDate] = useState(a.date);
  const [time, setTime] = useState(a.time);
  const [room, setRoom] = useState(o.rooms[0]?.id ?? "");
  const rooms = useApi<Room[]>(edit ? "rooms" : null, true);
  const act = useAction();
  const free = edit && !o.is_locked;
  const patch = (body: Record<string, unknown>, msg: string) =>
    act.run(async () => {
      const r = await api<{ occurrence: Occurrence; conflicts: Conflict[] }>(`occurrences/${o.id}`, "PATCH", body);
      const mine = r.conflicts.filter((x) => x.occurrence_id === o.id && x.severity === "error").length;
      showToast(mine ? `Enregistré, mais ${mine} conflit${mine > 1 ? "s" : ""} sur cette séance.` : msg, mine ? "warning" : "success");
      onSaved(r.occurrence);
    });
  const moved = date !== a.date || time !== a.time;
  return (
    <Card>
      <CardHeader
        title={`${o.course} (${o.modality})`}
        subtitle={`${longDate(a.date)}, ${a.time} – ${b.time}`}
        right={
          <button type="button" aria-label="Fermer le détail" onClick={onClose} className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-surface">
            <X aria-hidden className="size-4" />
          </button>
        }
      />
      <div className="space-y-4 p-5">
        <dl className="grid grid-cols-[90px_1fr] gap-y-1.5 text-sm">
          <dt className="text-muted">Enseignant</dt>
          <dd className="font-medium text-ink">{o.teachers.map((t) => t.name).join(", ") || "—"}</dd>
          <dt className="text-muted">Groupes</dt>
          <dd className="font-medium text-ink">{o.groups.map((g) => g.code).join(", ")}</dd>
          <dt className="text-muted">Salle</dt>
          <dd className="font-medium text-ink">{o.rooms.map((r) => r.code).join(", ") || "—"}</dd>
        </dl>
        {o.status === "cancelled" && <Callout tone="orange">Séance annulée dans cette version.</Callout>}
        {free && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date" htmlFor="sd">
                <input id="sd" type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field label="Début" htmlFor="st">
                <input id="st" type="time" step={900} className={inputClass} value={time} onChange={(e) => setTime(e.target.value)} />
              </Field>
            </div>
            <Field label="Salle" htmlFor="sr">
              <Select id="sr" value={room} onChange={(e) => setRoom(e.target.value)}>
                {(rooms.data ?? o.rooms.map((r) => ({ ...r, capacity: 0 }))).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.code}
                    {r.capacity ? ` (${r.capacity} places)` : ""}
                  </option>
                ))}
              </Select>
            </Field>
            <Button
              variant="primary"
              icon={Save}
              className="w-full"
              disabled={act.busy || !date || !time || (!moved && room === (o.rooms[0]?.id ?? ""))}
              onClick={() => patch({ ...(moved ? { starts_at: instant(date, time, tz) } : {}), ...(room && room !== o.rooms[0]?.id ? { room } : {}) }, "Séance enregistrée.")}
            >
              Enregistrer le déplacement
            </Button>
          </>
        )}
        {edit && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={o.is_locked ? LockOpen : Lock} disabled={act.busy} onClick={() => patch({ is_locked: !o.is_locked }, o.is_locked ? "Séance déverrouillée." : "Séance verrouillée.")}>
              {o.is_locked ? "Déverrouiller" : "Verrouiller"}
            </Button>
            {free && (
              <Button size="sm" variant={o.status === "planned" ? "danger" : "secondary"} disabled={act.busy} onClick={() => patch({ status: o.status === "planned" ? "cancelled" : "planned" }, o.status === "planned" ? "Séance annulée dans ce brouillon." : "Séance rétablie.")}>
                {o.status === "planned" ? "Annuler la séance" : "Rétablir"}
              </Button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
