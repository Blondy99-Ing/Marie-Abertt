"use client";

import { BookMarked, GraduationCap, Layers, Plus, Save, Send, Sparkles, Split, Trash2, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Badge, Button, ButtonLink, Callout, Card, CardHeader, Checkbox, EmptyState, Field, Kpi, Modal, PageHeader, Select, Tabs, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { can, useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { useAction, useApi } from "@/lib/use-api";
import { Failure, Loading } from "./common";
import { Cursus } from "./cursus";
import { KEEP } from "./formation";
import { RefTable } from "./referentiel";

interface Year { id: string; code?: string; label?: string; name?: string; starts_on?: string }
interface Level { id: string; code: string; label: string; sort_order: number }
interface Program { id: string; owner_node: string; code: string; name: string; status: "active" | "archived" }
interface ProgramVersion { id: string; program: string; version_no: number; status: "draft" | "published" | "retired"; published_at: string | null }
interface Cohort { id: string; owner_node: string; academic_year: string; program_version: string; level: string; code: string; label: string; estimated_size: number; max_daily_minutes: number }
interface Group { id: string; cohort: string; code: string; size_estimate: number }
interface TGroup { id: string; code: string; label: string; members: string[] }
interface OrgNode { id: string; name: string; is_root: boolean }

function usePeda() {
  const years = useApi<Year[]>("academic-years", true);
  const levels = useApi<Level[]>("levels", true);
  const programs = useApi<Program[]>("programs", true);
  const versions = useApi<ProgramVersion[]>("program-versions", true);
  const cohorts = useApi<Cohort[]>("cohorts", true);
  const groups = useApi<Group[]>("atomic-groups", true);
  const tgroups = useApi<TGroup[]>("teaching-groups", true);
  const nodes = useApi<OrgNode[]>("nodes", true);
  const all = [years, levels, programs, versions, cohorts, groups, tgroups, nodes];
  return {
    years: years.data ?? [], levels: levels.data ?? [], programs: programs.data ?? [], versions: versions.data ?? [], cohorts: cohorts.data ?? [], groups: groups.data ?? [], tgroups: tgroups.data ?? [], nodes: nodes.data ?? [],
    loading: all.some((x) => x.loading && !x.data), error: all.find((x) => x.error)?.error ?? null, reload: () => all.forEach((x) => x.reload()),
  };
}
type P = ReturnType<typeof usePeda>;
const yearName = (y?: Year) => (y ? y.label ?? y.name ?? y.code ?? y.starts_on ?? "?" : "?");

export function LivePedagogie() {
  const { me } = useSession();
  const p = usePeda();
  const manage = can(me, "academics.manage");
  const [picked, setTab] = useState<string | null>(null);
  // établissement neuf : on commence par la formation, sans laquelle rien d'autre ne se crée
  const tab = picked ?? (p.programs.length ? "promotions" : "ref");
  // le calcul utilise l'effectif des groupes : c'est lui qui compte
  const students = p.groups.reduce((s, g) => s + g.size_estimate, 0);
  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader icon={GraduationCap} title="Organisation pédagogique" subtitle="Promotions, groupes et groupes de cours : qui suit quel cours, et avec qui."
        actions={manage && <ButtonLink href="/configuration/pedagogie/nouvelle-formation/" variant="primary" icon={Sparkles}>Nouvelle formation</ButtonLink>} />
      {p.error && <Failure error={p.error} retry={p.reload} />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi icon={GraduationCap} tone="blue" value={String(p.cohorts.length)} label="Promotions" />
        <Kpi icon={Split} tone="violet" value={String(p.groups.length)} label="Groupes" />
        <Kpi icon={Users} tone="green" value={String(students)} label="Étudiants dans les groupes" />
        <Kpi icon={BookMarked} tone="orange" value={String(p.programs.filter((x) => x.status === "active").length)} label="Formations actives" />
      </div>
      <Tabs tabs={[{ id: "ref", label: "1. Formations et niveaux" }, { id: "cursus", label: "2. Cursus et matières" }, { id: "promotions", label: "3. Promotions et groupes" }, { id: "cours", label: "4. Groupes de cours" }]} value={tab} onChange={setTab} label="Sections de la pédagogie" />
      {p.loading ? <Loading /> : tab === "promotions" ? <Promotions p={p} manage={manage} /> : tab === "cours" ? <TeachingGroups p={p} manage={manage} /> : tab === "cursus" ? <Cursus manage={manage} /> : <Referentials p={p} manage={manage} />}
    </div>
  );
}

function Promotions({ p, manage }: { p: P; manage: boolean }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const sorted = [...p.cohorts].sort((a, b) => (p.levels.find((l) => l.id === a.level)?.sort_order ?? 0) - (p.levels.find((l) => l.id === b.level)?.sort_order ?? 0) || a.code.localeCompare(b.code));
  const current = p.cohorts.find((c) => c.id === picked) ?? sorted[0] ?? null;
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_440px]">
      <Card className="min-w-0">
        <CardHeader icon={GraduationCap} title="Promotions" right={manage && <Button size="sm" variant="soft" icon={Plus} onClick={() => setCreating(true)}>Promotion</Button>} />
        {sorted.length === 0 ? <div className="p-5"><EmptyState icon={GraduationCap} title="Aucune promotion" text="Créez la première promotion." /></div> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="border-b border-line bg-surface/60 text-[12px] uppercase tracking-wide text-muted"><tr><th scope="col" className="px-5 py-2.5 font-semibold">Promotion</th><th scope="col" className="px-3 py-2.5 font-semibold">Niveau</th><th scope="col" className="px-3 py-2.5 text-right font-semibold">Effectif</th><th scope="col" className="px-3 py-2.5 font-semibold">Groupes</th></tr></thead>
              <tbody className="divide-y divide-line">
                {sorted.map((c) => {
                  const gs = p.groups.filter((g) => g.cohort === c.id);
                  return (
                    <tr key={c.id} className={cn("cursor-pointer hover:bg-brand-50/50", current?.id === c.id && "bg-brand-50")} onClick={() => setPicked(c.id)}>
                      <td className="px-5 py-3"><button type="button" aria-pressed={current?.id === c.id} onClick={() => setPicked(c.id)} className="cursor-pointer text-left font-semibold text-ink hover:underline">{c.label}</button><p className="text-[12px] text-muted">{c.code}</p></td>
                      <td className="px-3 py-3 text-muted">{p.levels.find((l) => l.id === c.level)?.label ?? "?"}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{c.estimated_size}</td>
                      <td className="px-3 py-3 text-[13px] text-muted">{gs.map((g) => g.code).join(", ") || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {current && <CohortPanel key={current.id} c={current} p={p} manage={manage} />}
      {creating && <CreateCohort p={p} onClose={() => setCreating(false)} onDone={(id) => { setCreating(false); setPicked(id); p.reload(); }} />}
    </div>
  );
}

function CohortPanel({ c, p, manage }: { c: Cohort; p: P; manage: boolean }) {
  const act = useAction();
  const router = useRouter();
  const version = p.versions.find((v) => v.id === c.program_version);
  const program = p.programs.find((x) => x.id === version?.program);
  const unfinished = version?.status === "draft";
  const gs = p.groups.filter((g) => g.cohort === c.id).sort((a, b) => a.code.localeCompare(b.code));
  const [size, setSize] = useState(String(c.estimated_size));
  const [daily, setDaily] = useState(String(c.max_daily_minutes / 60));
  const [split, setSplit] = useState(false);
  const [newCode, setNewCode] = useState("");
  const [newSize, setNewSize] = useState("");
  const inGroups = gs.reduce((s, g) => s + g.size_estimate, 0);
  const dirty = Number(size) !== c.estimated_size || Math.round(Number(daily) * 60) !== c.max_daily_minutes;
  return (
    <Card>
      <CardHeader icon={GraduationCap} title={c.label} subtitle={`${c.code} · ${p.levels.find((l) => l.id === c.level)?.label ?? ""} · ${yearName(p.years.find((y) => y.id === c.academic_year))}`} />
      <div className="space-y-5 p-5">
        {manage && unfinished && (
          <Callout tone="blue" title="Programme inachevé">
            <p>Il manque peut-être un semestre. Une fois complet, il est publié.</p>
            <Button size="sm" icon={Sparkles} className="mt-2" onClick={() => { window.sessionStorage.setItem(KEEP, JSON.stringify({ name: program?.name ?? "", level: c.level, year: c.academic_year })); router.push("/configuration/pedagogie/nouvelle-formation/"); }}>Compléter les matières</Button>
          </Callout>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Effectif estimé" htmlFor="cs"><input id="cs" type="number" min={0} className={inputClass} value={size} onChange={(e) => setSize(e.target.value)} disabled={!manage} /></Field>
          <Field label="Heures de cours par jour (max.)" htmlFor="cd" hint="Le calcul ne dépasse pas ce plafond."><input id="cd" type="number" min={1} max={24} step={0.5} className={inputClass} value={daily} onChange={(e) => setDaily(e.target.value)} disabled={!manage} /></Field>
        </div>
        {manage && <Button size="sm" icon={Save} disabled={act.busy || !dirty || !(Number(daily) >= 1)} onClick={() => act.run(async () => { await api(`cohorts/${c.id}`, "PATCH", { estimated_size: Number(size), max_daily_minutes: Math.round(Number(daily) * 60) }); showToast("Promotion enregistrée."); p.reload(); })}>Enregistrer</Button>}
        <section className="space-y-2 border-t border-line pt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-ink">Groupes ({gs.length})</h3>
            {manage && <Button size="sm" variant="soft" icon={Split} onClick={() => setSplit(true)}>Répartir en groupes</Button>}
          </div>
          {inGroups !== c.estimated_size && gs.length > 0 && <p className="text-[12px] text-amber-800">Les groupes totalisent {inGroups} étudiants pour un effectif de {c.estimated_size}.</p>}
          <ul className="divide-y divide-line rounded-lg border border-line">
            {gs.map((g) => <GroupRow key={g.id + g.size_estimate} g={g} manage={manage} onChanged={p.reload} />)}
            {gs.length === 0 && <li className="px-3 py-2.5 text-sm text-muted">Aucun groupe : le calcul ne peut pas planifier cette promotion.</li>}
          </ul>
          {manage && (
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Nouveau groupe" htmlFor="ng" className="w-36"><input id="ng" className={inputClass} placeholder={`${c.code}-${gs.length + 1}`} value={newCode} onChange={(e) => setNewCode(e.target.value)} /></Field>
              <Field label="Effectif" htmlFor="nz" className="w-24"><input id="nz" type="number" min={0} className={inputClass} value={newSize} onChange={(e) => setNewSize(e.target.value)} /></Field>
              <Button size="sm" icon={Plus} disabled={act.busy || !newSize} onClick={() => act.run(async () => { await api("atomic-groups", "POST", { cohort: c.id, code: newCode.trim() || `${c.code}-${gs.length + 1}`, size_estimate: Number(newSize) }); setNewCode(""); setNewSize(""); showToast("Groupe ajouté."); p.reload(); })}>Ajouter</Button>
            </div>
          )}
        </section>
      </div>
      {split && <SplitModal c={c} existing={gs.length} onClose={() => setSplit(false)} onDone={() => { setSplit(false); p.reload(); }} />}
    </Card>
  );
}

function GroupRow({ g, manage, onChanged }: { g: Group; manage: boolean; onChanged: () => void }) {
  const act = useAction();
  const [size, setSize] = useState(String(g.size_estimate));
  return (
    <li className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
      <span className="min-w-20 font-semibold text-ink">{g.code}</span>
      <label className="sr-only" htmlFor={`gs-${g.id}`}>Effectif de {g.code}</label>
      <input id={`gs-${g.id}`} type="number" min={0} className={cn(inputClass, "h-9")} style={{ width: 88 }} value={size} onChange={(e) => setSize(e.target.value)} disabled={!manage} />
      <span className="text-muted">étudiants</span>
      {manage && (
        <span className="ml-auto flex gap-1">
          {Number(size) !== g.size_estimate && <Button size="sm" icon={Save} disabled={act.busy} onClick={() => act.run(async () => { await api(`atomic-groups/${g.id}`, "PATCH", { size_estimate: Number(size) }); showToast("Groupe enregistré."); onChanged(); })}>OK</Button>}
          <button type="button" aria-label={`Supprimer ${g.code}`} disabled={act.busy} onClick={() => act.run(async () => { await api(`atomic-groups/${g.id}`, "DELETE"); showToast("Groupe supprimé."); onChanged(); })} className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-red-50 hover:text-red-700"><Trash2 aria-hidden className="size-4" /></button>
        </span>
      )}
    </li>
  );
}

function SplitModal({ c, existing, onClose, onDone }: { c: Cohort; existing: number; onClose: () => void; onDone: () => void }) {
  const act = useAction();
  const [n, setN] = useState("2");
  const k = Math.max(1, Math.min(20, Number(n) || 1));
  const sizes = Array.from({ length: k }, (_, i) => Math.floor(c.estimated_size / k) + (i < c.estimated_size % k ? 1 : 0));
  return (
    <Modal open onClose={onClose} size="sm" title={`Répartir ${c.label}`}
      footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={act.busy} onClick={() => act.run(async () => {
        for (let i = 0; i < k; i++) await api("atomic-groups", "POST", { cohort: c.id, code: `${c.code}-${existing + i + 1}`, size_estimate: sizes[i] });
        showToast(`${k} groupes créés.`); onDone();
      })}>Créer {k} groupes</Button></>}>
      <div className="space-y-3">
        <Field label="Nombre de groupes" htmlFor="sn"><input id="sn" type="number" min={1} max={20} className={inputClass} value={n} onChange={(e) => setN(e.target.value)} /></Field>
        <p className="text-sm text-muted">{sizes.map((s, i) => `${c.code}-${existing + i + 1} : ${s}`).join(" · ")}</p>
        {existing > 0 && <p className="text-[12px] text-amber-800">Les {existing} groupes existants sont conservés.</p>}
      </div>
    </Modal>
  );
}

function CreateCohort({ p, onClose, onDone }: { p: P; onClose: () => void; onDone: (id: string) => void }) {
  const act = useAction();
  const root = p.nodes.find((n) => n.is_root);
  const pv = p.versions.filter((v) => v.status !== "retired");
  // une promotion suit par défaut le rattachement de sa formation
  const ownerOf = (version: string) => p.programs.find((x) => x.id === pv.find((v) => v.id === version)?.program)?.owner_node ?? root?.id ?? p.nodes[0]?.id ?? "";
  const [f, setF] = useState({ code: "", label: "", size: "30", year: p.years[0]?.id ?? "", version: pv[0]?.id ?? "", level: p.levels[0]?.id ?? "", node: ownerOf(pv[0]?.id ?? "") });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const progName = (v: ProgramVersion) => `${p.programs.find((x) => x.id === v.program)?.name ?? "?"} v${v.version_no}`;
  return (
    <Modal open onClose={onClose} title="Nouvelle promotion"
      footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={act.busy || !f.code.trim() || !f.label.trim() || !f.year || !f.version || !f.level || !f.node} onClick={() => act.run(async () => {
        const c = await api<Cohort>("cohorts", "POST", { code: f.code.trim(), label: f.label.trim(), estimated_size: Number(f.size), academic_year: f.year, program_version: f.version, level: f.level, owner_node: f.node, max_daily_minutes: 480 });
        showToast("Promotion créée. Répartissez-la en groupes."); onDone(c.id);
      })}>Créer</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Code" htmlFor="pc" required><input id="pc" className={inputClass} maxLength={60} value={f.code} onChange={set("code")} placeholder="GL1" /></Field>
        <Field label="Libellé" htmlFor="pl" required><input id="pl" className={inputClass} maxLength={150} value={f.label} onChange={set("label")} placeholder="Génie logiciel 1" /></Field>
        <Field label="Formation" htmlFor="pv" required><Select id="pv" value={f.version} onChange={(e) => setF((x) => ({ ...x, version: e.target.value, node: ownerOf(e.target.value) }))}>{pv.map((v) => <option key={v.id} value={v.id}>{progName(v)}</option>)}</Select></Field>
        <Field label="Niveau" htmlFor="pn" required><Select id="pn" value={f.level} onChange={set("level")}>{[...p.levels].sort((a, b) => a.sort_order - b.sort_order).map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</Select></Field>
        <Field label="Année" htmlFor="py" required><Select id="py" value={f.year} onChange={set("year")}>{p.years.map((y) => <option key={y.id} value={y.id}>{yearName(y)}</option>)}</Select></Field>
        <Field label="Effectif estimé" htmlFor="ps"><input id="ps" type="number" min={0} className={inputClass} value={f.size} onChange={set("size")} /></Field>
        <Field label="Rattachement" htmlFor="po" className="sm:col-span-2"><Select id="po" value={f.node} onChange={set("node")}>{p.nodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</Select></Field>
      </div>
    </Modal>
  );
}

function TeachingGroups({ p, manage }: { p: P; manage: boolean }) {
  const [editing, setEditing] = useState<TGroup | "new" | null>(null);
  const act = useAction();
  const code = (id: string) => p.groups.find((g) => g.id === id)?.code ?? "?";
  const size = (t: TGroup) => t.members.reduce((s, id) => s + (p.groups.find((g) => g.id === id)?.size_estimate ?? 0), 0);
  return (
    <Card>
      <CardHeader icon={Layers} title="Groupes de cours" subtitle="Les groupes réunis pour un même cours, par exemple un CM commun à deux groupes de TD." right={manage && <Button size="sm" variant="soft" icon={Plus} onClick={() => setEditing("new")}>Groupe de cours</Button>} />
      {p.tgroups.length === 0 ? <div className="p-5"><EmptyState icon={Layers} title="Aucun groupe de cours" text="Créez-en un par ensemble de groupes qui suivent un cours ensemble." /></div> : (
        <ul className="divide-y divide-line">
          {[...p.tgroups].sort((a, b) => a.code.localeCompare(b.code)).map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
              <span className="min-w-40 font-semibold text-ink">{t.label}</span>
              <span className="flex flex-wrap gap-1">{t.members.map((m) => <Badge key={m} tone="blue">{code(m)}</Badge>)}</span>
              <span className="text-muted">{size(t)} étudiants</span>
              {manage && <span className="ml-auto flex gap-2"><Button size="sm" onClick={() => setEditing(t)}>Modifier</Button><Button size="sm" variant="danger" icon={Trash2} disabled={act.busy} onClick={() => act.run(async () => { await api(`teaching-groups/${t.id}`, "DELETE"); showToast("Groupe de cours supprimé."); p.reload(); })}>Supprimer</Button></span>}
            </li>
          ))}
        </ul>
      )}
      {editing && <TGroupModal t={editing === "new" ? null : editing} p={p} onClose={() => setEditing(null)} onDone={() => { setEditing(null); p.reload(); }} />}
    </Card>
  );
}

function TGroupModal({ t, p, onClose, onDone }: { t: TGroup | null; p: P; onClose: () => void; onDone: () => void }) {
  const act = useAction();
  const [members, setMembers] = useState<string[]>(t?.members ?? []);
  const [label, setLabel] = useState(t?.label ?? "");
  const auto = useMemo(() => members.map((m) => p.groups.find((g) => g.id === m)?.code).filter(Boolean).sort().join("+"), [members, p.groups]);
  const byCohort = [...p.cohorts].sort((a, b) => a.code.localeCompare(b.code));
  return (
    <Modal open onClose={onClose} title={t ? `Modifier ${t.label}` : "Nouveau groupe de cours"}
      footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={act.busy || members.length === 0} onClick={() => act.run(async () => {
        const body = { code: t?.code ?? auto, label: label.trim() || auto, members };
        if (t) await api(`teaching-groups/${t.id}`, "PATCH", body); else await api("teaching-groups", "POST", body);
        showToast("Groupe de cours enregistré."); onDone();
      })}>Enregistrer</Button></>}>
      <div className="space-y-4">
        <Field label="Libellé" htmlFor="tl" optional hint={`Par défaut : ${auto || "les groupes cochés"}`}><input id="tl" className={inputClass} maxLength={150} value={label} onChange={(e) => setLabel(e.target.value)} /></Field>
        {byCohort.map((c) => (
          <fieldset key={c.id}>
            <legend className="mb-1.5 text-[13px] font-semibold text-ink">{c.label}</legend>
            <div className="flex flex-wrap gap-3">
              {p.groups.filter((g) => g.cohort === c.id).sort((a, b) => a.code.localeCompare(b.code)).map((g) => <Checkbox key={g.id} label={`${g.code} (${g.size_estimate})`} checked={members.includes(g.id)} onChange={(on) => setMembers((prev) => (on ? [...prev, g.id] : prev.filter((x) => x !== g.id)))} />)}
            </div>
          </fieldset>
        ))}
      </div>
    </Modal>
  );
}

function Referentials({ p, manage }: { p: P; manage: boolean }) {
  const act = useAction();
  const [pg, setPg] = useState({ code: "", name: "" });
  const [node, setNode] = useState("");
  const owner = node || (p.nodes.find((n) => n.is_root) ?? p.nodes[0])?.id;
  const STATUS: Record<ProgramVersion["status"], [string, "gray" | "green" | "navy"]> = { draft: ["Brouillon", "gray"], published: ["Publiée", "green"], retired: ["Retirée", "navy"] };
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader icon={BookMarked} title="Formations" subtitle="Chaque formation a des maquettes versionnées ; une promotion suit une version publiée." />
        <ul className="divide-y divide-line">
          {p.programs.map((x) => (
            <li key={x.id} className="space-y-1.5 px-5 py-3 text-sm">
              <div className="flex justify-between gap-2"><span className="font-semibold text-ink">{x.name}</span><span className="text-muted">{x.code}</span></div>
              <ul className="flex flex-wrap gap-2">
                {p.versions.filter((v) => v.program === x.id).sort((a, b) => a.version_no - b.version_no).map((v) => (
                  <li key={v.id} className="flex items-center gap-1.5">
                    <Badge tone={STATUS[v.status][1]}>v{v.version_no} · {STATUS[v.status][0]}</Badge>
                    {manage && v.status === "draft" && <Button size="sm" icon={Send} disabled={act.busy} onClick={() => act.run(async () => { await api(`program-versions/${v.id}/publish`, "POST", {}); showToast("Maquette publiée."); p.reload(); })}>Publier</Button>}
                  </li>
                ))}
              </ul>
              {p.nodes.length > 1 && (
                <label className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
                  Rattachée à
                  {manage ? (
                    <Select className="min-w-56" aria-label={`Rattachement de ${x.name}`} value={x.owner_node} disabled={act.busy} onChange={(e) => { const to = e.target.value; void act.run(async () => { await api(`programs/${x.id}`, "PATCH", { owner_node: to }); showToast("Rattachement enregistré."); p.reload(); }); }}>
                      {p.nodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
                    </Select>
                  ) : (
                    <span className="font-semibold text-ink">{p.nodes.find((n) => n.id === x.owner_node)?.name ?? "—"}</span>
                  )}
                </label>
              )}
            </li>
          ))}
        </ul>
        {manage && owner && (
          <div className="flex flex-wrap items-end gap-2 border-t border-line p-4">
            <Field label="Code" htmlFor="pgc" className="w-28"><input id="pgc" className={inputClass} value={pg.code} onChange={(e) => setPg((x) => ({ ...x, code: e.target.value }))} /></Field>
            <Field label="Nouvelle formation" htmlFor="pgn" className="min-w-40 flex-1"><input id="pgn" className={inputClass} value={pg.name} onChange={(e) => setPg((x) => ({ ...x, name: e.target.value }))} /></Field>
            {p.nodes.length > 1 && <Field label="Rattachement" htmlFor="pgo" className="min-w-40 flex-1"><Select id="pgo" value={owner} onChange={(e) => setNode(e.target.value)}>{p.nodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</Select></Field>}
            <Button size="sm" icon={Plus} disabled={act.busy || !pg.code.trim() || !pg.name.trim()} onClick={() => act.run(async () => {
              const prog = await api<Program>("programs", "POST", { owner_node: owner, code: pg.code.trim(), name: pg.name.trim(), status: "active" });
              await api("program-versions", "POST", { program: prog.id, version_no: 1 });
              setPg({ code: "", name: "" }); showToast("Formation créée avec une maquette v1 en brouillon."); p.reload();
            })}>Ajouter</Button>
          </div>
        )}
      </Card>
      <RefTable title="Niveaux" subtitle="Dans l'ordre du cursus." icon={Layers} path="levels" manage={manage} sort={(a, b) => Number(a.sort_order) - Number(b.sort_order)}
        cols={[{ key: "label", label: "Libellé", required: true }, { key: "code", label: "Code", required: true, width: 90 }, { key: "sort_order", label: "Ordre", type: "number", required: true, width: 80, initial: p.levels.length + 1 }]} />
      <RefTable title="Modalités d'enseignement" subtitle="CM, TD, TP… ou les vôtres." icon={BookMarked} path="modalities" manage={manage}
        cols={[{ key: "code", label: "Code", required: true, width: 90 }, { key: "name", label: "Nom", required: true }, { key: "requires_room", label: "Salle requise", type: "bool", initial: true, width: 110 }]} />
      <RefTable title="Années scolaires" icon={Layers} path="academic-years" manage={manage} sort={(a, b) => String(b.starts_on).localeCompare(String(a.starts_on))}
        cols={[{ key: "code", label: "Code", required: true }, { key: "starts_on", label: "Début", type: "date", required: true }, { key: "ends_on", label: "Fin", type: "date", required: true }]} />
      <RefTable title="Semestres et trimestres" subtitle="Découpage de chaque année." icon={Layers} path="academic-terms" manage={manage} sort={(a, b) => String(a.starts_on).localeCompare(String(b.starts_on))}
        cols={[{ key: "label", label: "Libellé", required: true }, { key: "code", label: "Code", required: true, width: 80 }, { key: "academic_year", label: "Année", type: "select", required: true, options: p.years.map((y) => ({ value: y.id, label: yearName(y) })) }, { key: "starts_on", label: "Début", type: "date", required: true }, { key: "ends_on", label: "Fin", type: "date", required: true }]} />
      <RefTable title="Périodes de planification" subtitle="Chaque campagne d'emplois du temps porte sur une période." icon={Layers} path="periods" manage={manage} sort={(a, b) => String(a.starts_on).localeCompare(String(b.starts_on))}
        cols={[{ key: "name", label: "Nom", required: true }, { key: "starts_on", label: "Début", type: "date", required: true }, { key: "ends_on", label: "Fin", type: "date", required: true }]} />
    </div>
  );
}
