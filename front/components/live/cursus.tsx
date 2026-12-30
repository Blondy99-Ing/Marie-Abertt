"use client";

/* Éditeur de cursus : formation → version → semestres → unités → matières et volumes ; ouvertures et besoins. */

import { BookOpen, Copy, Layers, Plus, Send, Settings2, Sparkles, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge, Button, Callout, Card, CardHeader, Checkbox, EmptyState, Field, Modal, Select, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { showToast } from "@/lib/store";
import { useAction, useApi } from "@/lib/use-api";
import { Loading } from "./common";

interface Program { id: string; code: string; name: string }
interface PVersion { id: string; program: string; version_no: number; status: "draft" | "published" | "retired" }
interface Semester { id: string; program_version: string; semester_no: number; label: string; level: string }
interface Unit { id: string; curriculum_semester: string; code: string; title: string; credits: string | null; order_no: number }
interface CCourse { id: string; unit: string; course: string; coefficient: string | null }
interface Req { id: string; curriculum_course: string; modality: string; required_minutes: number; room_types: string[]; equipment: { equipment: string; min_quantity: number }[] }
interface RoomType { id: string; code: string; label: string }
interface Equipment { id: string; code: string; label: string }
interface Course { id: string; code: string; name: string }
interface Modality { id: string; code: string; name: string }
interface Level { id: string; code: string; label: string; sort_order: number }
interface Cohort { id: string; code: string; label: string; program_version: string; level: string }
interface Term { id: string; code: string; label: string; starts_on: string; ends_on: string }
interface Period { id: string; name: string; starts_on: string; ends_on: string }
interface Offering { id: string; cohort_id: string; curriculum_semester_id: string; academic_term_id: string; status: string }

const VSTATUS = { draft: ["Brouillon", "gray"], published: ["Publiée", "green"], retired: ["Retirée", "navy"] } as const;

export function Cursus({ manage }: { manage: boolean }) {
  const programs = useApi<Program[]>("programs", true);
  const versions = useApi<PVersion[]>("program-versions", true);
  const [prog, setProg] = useState("");
  const [ver, setVer] = useState("");
  const act = useAction();
  const program = programs.data?.find((p) => p.id === prog) ?? programs.data?.[0];
  const vs = (versions.data ?? []).filter((v) => v.program === program?.id).sort((a, b) => b.version_no - a.version_no);
  const version = vs.find((v) => v.id === ver) ?? vs[0];
  if (programs.loading && !programs.data) return <Loading />;
  if (!program) return <EmptyState icon={BookOpen} title="Aucune formation" text="Créez d'abord une formation dans l'onglet « Formations et référentiels »." />;
  return (
    <div className="space-y-5">
      <Card as="div" className="flex flex-wrap items-end gap-3 px-5 py-4">
        <Field label="Formation" htmlFor="cp" className="min-w-56 flex-1">
          <Select id="cp" value={program.id} onChange={(e) => { setProg(e.target.value); setVer(""); }}>{(programs.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
        </Field>
        <Field label="Version de la maquette" htmlFor="cv" className="w-56">
          <Select id="cv" value={version?.id ?? ""} onChange={(e) => setVer(e.target.value)}>{vs.map((v) => <option key={v.id} value={v.id}>v{v.version_no} · {VSTATUS[v.status][0]}</option>)}</Select>
        </Field>
        {version && <Badge tone={VSTATUS[version.status][1]}>{VSTATUS[version.status][0]}</Badge>}
        {manage && version?.status === "draft" && <Button icon={Send} disabled={act.busy} onClick={() => act.run(async () => { await api(`program-versions/${version.id}/publish`, "POST", {}); showToast("Maquette publiée : elle ne se modifie plus."); versions.reload(); })}>Publier</Button>}
        {manage && version && version.status !== "draft" && <Button icon={Copy} disabled={act.busy} onClick={() => act.run(async () => { const r = await api<PVersion>(`program-versions/${version.id}/copy`, "POST", {}); showToast(`Version ${r.version_no} créée en brouillon.`); versions.reload(); setVer(r.id); })}>Nouvelle version (copie)</Button>}
        {manage && !version && <Button icon={Plus} onClick={() => act.run(async () => { const r = await api<PVersion>("program-versions", "POST", { program: program.id, version_no: 1 }); versions.reload(); setVer(r.id); })}>Créer la version 1</Button>}
      </Card>
      {version && <VersionEditor key={version.id} v={version} manage={manage} />}
    </div>
  );
}

function VersionEditor({ v, manage }: { v: PVersion; manage: boolean }) {
  const editable = manage && v.status === "draft";
  const sems = useApi<Semester[]>(`semesters?program_version=${v.id}`, true);
  const levels = useApi<Level[]>("levels", true);
  const [picked, setPicked] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const list = [...(sems.data ?? [])].sort((a, b) => a.semester_no - b.semester_no);
  const sem = list.find((s) => s.id === picked) ?? list[0];
  return (
    <div className="space-y-5">
      {!editable && manage && <Callout tone="blue" title="Maquette publiée">Elle ne se modifie plus, pour ne pas changer les cursus déjà suivis. Créez une nouvelle version (copie) pour la faire évoluer.</Callout>}
      <div role="group" aria-label="Semestres" className="flex flex-wrap gap-2">
        {list.map((s) => (
          <button key={s.id} type="button" aria-pressed={sem?.id === s.id} onClick={() => setPicked(s.id)} className={cn("cursor-pointer rounded-xl border px-4 py-2 text-left text-sm", sem?.id === s.id ? "border-brand-600 bg-brand-50 font-bold text-ink" : "border-line bg-white text-muted hover:border-brand-200")}>
            {s.label} <span className="block text-[12px] font-normal">{levels.data?.find((l) => l.id === s.level)?.label}</span>
          </button>
        ))}
        {editable && <Button icon={Plus} variant="soft" onClick={() => setAdding(true)}>Semestre</Button>}
      </div>
      {list.length === 0 && <EmptyState icon={Layers} title="Aucun semestre" text={editable ? "Ajoutez le premier semestre de cette maquette." : "Cette version est vide."} />}
      {sem && <SemesterEditor key={sem.id} s={sem} editable={editable} manage={manage} />}
      {adding && (
        <SimpleModal title="Nouveau semestre" onClose={() => setAdding(false)} fields={[
          { key: "semester_no", label: "Numéro", type: "number", initial: String(list.length + 1) },
          { key: "label", label: "Libellé", initial: `Semestre ${list.length + 1}` },
          { key: "level", label: "Niveau", type: "select", options: [...(levels.data ?? [])].sort((a, b) => a.sort_order - b.sort_order).map((l) => ({ value: l.id, label: l.label })) },
        ]} onSave={async (f) => { await api("semesters", "POST", { program_version: v.id, semester_no: Number(f.semester_no), label: f.label, level: f.level }); sems.reload(); }} />
      )}
    </div>
  );
}

function SemesterEditor({ s, editable, manage }: { s: Semester; editable: boolean; manage: boolean }) {
  const units = useApi<Unit[]>(`units?curriculum_semester=${s.id}`, true);
  const ccs = useApi<CCourse[]>("curriculum-courses", true);
  const reqs = useApi<Req[]>("requirements", true);
  const courses = useApi<Course[]>("courses", true);
  const mods = useApi<Modality[]>("modalities", true);
  const roomTypes = useApi<RoomType[]>("room-types", true);
  const equipment = useApi<Equipment[]>("equipment-types", true);
  const act = useAction();
  const [addUnit, setAddUnit] = useState(false);
  const [addCourse, setAddCourse] = useState<string | null>(null);
  const us = [...(units.data ?? [])].sort((a, b) => a.order_no - b.order_no);
  const ms = mods.data ?? [];
  const reload = () => (units.reload(), ccs.reload(), reqs.reload(), courses.reload());
  const total = (cc: CCourse) => (reqs.data ?? []).filter((q) => q.curriculum_course === cc.id).reduce((x, q) => x + q.required_minutes, 0);
  return (
    <div className="space-y-5">
      {us.map((u) => {
        const nameOf = (id: string) => courses.data?.find((x) => x.id === id)?.name ?? "";
        const rows = (ccs.data ?? []).filter((c) => c.unit === u.id).sort((a, b) => nameOf(a.course).localeCompare(nameOf(b.course)));
        return (
          <Card key={u.id} className="min-w-0">
            <CardHeader icon={Layers} title={`${u.code} · ${u.title}`} subtitle={u.credits ? `${Number(u.credits)} crédits` : undefined}
              right={editable && <div className="flex gap-2"><Button size="sm" variant="soft" icon={Plus} onClick={() => setAddCourse(u.id)}>Matière</Button><Button size="sm" variant="danger" icon={Trash2} disabled={act.busy} onClick={() => act.run(async () => { await api(`units/${u.id}`, "DELETE"); showToast("Unité supprimée."); reload(); })}>Unité</Button></div>} />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="border-b border-line bg-surface/60 text-[12px] uppercase tracking-wide text-muted">
                  <tr><th scope="col" className="px-4 py-2 font-semibold">Matière</th>{ms.map((m) => <th key={m.id} scope="col" className="w-24 px-2 py-2 text-right font-semibold">{m.code} (h)</th>)}<th scope="col" className="w-20 px-2 py-2 text-right font-semibold">Total</th>{editable && <th scope="col" className="w-12"><span className="sr-only">Actions</span></th>}</tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((cc) => {
                    const c = courses.data?.find((x) => x.id === cc.course);
                    return (
                      <tr key={cc.id}>
                        <td className="px-4 py-2"><span className="font-semibold text-ink">{c?.name ?? "?"}</span> <span className="text-[12px] text-muted">{c?.code}</span></td>
                        {ms.map((m) => <HoursCell key={m.id} cc={cc} m={m} req={(reqs.data ?? []).find((q) => q.curriculum_course === cc.id && q.modality === m.id)} editable={editable} roomTypes={roomTypes.data ?? []} equipment={equipment.data ?? []} onSaved={reqs.reload} />)}
                        <td className="px-2 py-2 text-right tabular-nums text-muted">{total(cc) / 60} h</td>
                        {editable && <td className="px-2 py-2"><button type="button" aria-label={`Retirer ${c?.name ?? "la matière"}`} disabled={act.busy} onClick={() => act.run(async () => { for (const q of (reqs.data ?? []).filter((x) => x.curriculum_course === cc.id)) await api(`requirements/${q.id}`, "DELETE"); await api(`curriculum-courses/${cc.id}`, "DELETE"); showToast("Matière retirée du cursus."); reload(); })} className="inline-flex size-8 cursor-pointer items-center justify-center rounded text-muted hover:bg-red-50 hover:text-red-700"><Trash2 aria-hidden className="size-4" /></button></td>}
                      </tr>
                    );
                  })}
                  {rows.length === 0 && <tr><td colSpan={ms.length + 3} className="px-4 py-3 text-sm text-muted">Aucune matière dans cette unité.</td></tr>}
                </tbody>
              </table>
            </div>
          </Card>
        );
      })}
      {us.length === 0 && <EmptyState icon={Layers} title="Aucune unité d'enseignement" text={editable ? "Ajoutez une unité, puis ses matières et leurs volumes." : "Ce semestre est vide."} />}
      {editable && <Button icon={Plus} variant="soft" onClick={() => setAddUnit(true)}>Unité d&apos;enseignement</Button>}
      <Offerings s={s} manage={manage} />
      {addUnit && <SimpleModal title="Nouvelle unité" onClose={() => setAddUnit(false)} fields={[{ key: "code", label: "Code", initial: `UE${us.length + 1}` }, { key: "title", label: "Intitulé" }, { key: "credits", label: "Crédits", type: "number", optional: true }]}
        onSave={async (f) => { await api("units", "POST", { curriculum_semester: s.id, code: f.code, title: f.title, credits: f.credits ? Number(f.credits) : null, order_no: us.length + 1 }); reload(); }} />}
      {addCourse && <AddCourse unit={addCourse} courses={courses.data ?? []} onClose={() => setAddCourse(null)} onDone={() => { setAddCourse(null); reload(); }} />}
    </div>
  );
}

function HoursCell({ cc, m, req, editable, roomTypes, equipment, onSaved }: { cc: CCourse; m: Modality; req?: Req; editable: boolean; roomTypes: RoomType[]; equipment: Equipment[]; onSaved: () => void }) {
  const act = useAction();
  const [val, setVal] = useState(req ? String(req.required_minutes / 60) : "");
  const [config, setConfig] = useState(false);
  const save = () => {
    const minutes = Math.round(Number(val.replace(",", ".")) * 60) || 0;
    if (minutes === (req?.required_minutes ?? 0)) return;
    act.run(async () => {
      if (req && minutes === 0) await api(`requirements/${req.id}`, "DELETE");
      else if (req) await api(`requirements/${req.id}`, "PATCH", { required_minutes: minutes });
      else await api("requirements", "POST", { curriculum_course: cc.id, modality: m.id, required_minutes: minutes });
      onSaved();
    });
  };
  return (
    <td className="px-2 py-1.5 text-right">
      {editable ? <div className="flex items-center justify-end gap-1"><input aria-label={`Heures de ${m.code}`} inputMode="decimal" className={cn(inputClass, "h-9 text-right")} style={{ width: 66 }} value={val} placeholder="0" onChange={(e) => setVal(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} disabled={act.busy} />{req && <button type="button" aria-label={`Contraintes de salle pour ${m.code}`} onClick={() => setConfig(true)} className="inline-flex size-8 cursor-pointer items-center justify-center rounded text-brand-600 hover:bg-brand-50"><Settings2 aria-hidden className="size-4" /></button>}</div>
        : <span className="tabular-nums text-muted">{req ? req.required_minutes / 60 : "—"}</span>}
      {config && req && <RequirementConfig req={req} modality={m} roomTypes={roomTypes} equipment={equipment} onClose={() => setConfig(false)} onDone={() => { setConfig(false); onSaved(); }} />}
    </td>
  );
}

function RequirementConfig({ req, modality, roomTypes, equipment, onClose, onDone }: { req: Req; modality: Modality; roomTypes: RoomType[]; equipment: Equipment[]; onClose: () => void; onDone: () => void }) {
  const act = useAction();
  const [types, setTypes] = useState(req.room_types ?? []);
  const [eq, setEq] = useState<Record<string, string>>(() => Object.fromEntries((req.equipment ?? []).map((x) => [x.equipment, String(x.min_quantity)])));
  return <Modal open onClose={onClose} title={`Contraintes de salle — ${modality.code}`} footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" icon={Settings2} disabled={act.busy} onClick={() => act.run(async () => { await api(`requirements/${req.id}`, "PATCH", { room_types: types, equipment: Object.entries(eq).filter(([, q]) => Number(q) > 0).map(([equipment, q]) => ({ equipment, min_quantity: Number(q) })) }); showToast("Contraintes pédagogiques enregistrées."); onDone(); })}>Enregistrer</Button></>}><div className="space-y-5"><fieldset><legend className="mb-2 text-[13px] font-semibold text-ink">Types de salle acceptés <span className="font-normal text-muted">(aucun = tous)</span></legend><div className="grid grid-cols-2 gap-2">{roomTypes.map((t) => <Checkbox key={t.id} label={t.label} checked={types.includes(t.id)} onChange={(on) => setTypes((x) => on ? [...x, t.id] : x.filter((id) => id !== t.id))} />)}</div></fieldset><fieldset><legend className="mb-2 text-[13px] font-semibold text-ink">Équipements obligatoires</legend><div className="grid gap-3 sm:grid-cols-2">{equipment.map((e) => <Field key={e.id} label={e.label} htmlFor={`re-${e.id}`}><input id={`re-${e.id}`} type="number" min={0} className={inputClass} value={eq[e.id] ?? ""} placeholder="0" onChange={(x) => setEq((p) => ({ ...p, [e.id]: x.target.value }))} /></Field>)}</div></fieldset><Callout tone="blue" title="Pris en compte par le moteur">Une séance ne pourra être placée que dans une salle compatible et suffisamment équipée.</Callout></div></Modal>;
}

function AddCourse({ unit, courses, onClose, onDone }: { unit: string; courses: Course[]; onClose: () => void; onDone: () => void }) {
  const act = useAction();
  const [mode, setMode] = useState<"existing" | "new">(courses.length ? "existing" : "new");
  const [course, setCourse] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  return (
    <Modal open onClose={onClose} size="sm" title="Ajouter une matière"
      footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={act.busy || (mode === "existing" ? !course : !code.trim() || !name.trim())} onClick={() => act.run(async () => {
        const id = mode === "existing" ? course : (await api<Course>("courses", "POST", { code: code.trim().toUpperCase(), name: name.trim(), is_active: true })).id;
        await api("curriculum-courses", "POST", { unit, course: id }); showToast("Matière ajoutée : saisissez ses volumes."); onDone();
      })}>Ajouter</Button></>}>
      <div className="space-y-4">
        <div className="flex gap-4"><Checkbox label="Du catalogue" checked={mode === "existing"} onChange={() => setMode("existing")} /><Checkbox label="Nouvelle matière" checked={mode === "new"} onChange={() => setMode("new")} /></div>
        {mode === "existing" ? (
          <Field label="Matière" htmlFor="ac"><Select id="ac" value={course} onChange={(e) => setCourse(e.target.value)}><option value="">Choisir…</option>{[...courses].sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}</Select></Field>
        ) : (
          <div className="grid grid-cols-[110px_1fr] gap-3">
            <Field label="Code" htmlFor="nc" required><input id="nc" className={inputClass} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
            <Field label="Nom" htmlFor="nn" required><input id="nn" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} /></Field>
          </div>
        )}
      </div>
    </Modal>
  );
}

function Offerings({ s, manage }: { s: Semester; manage: boolean }) {
  const offs = useApi<Offering[]>(`offerings?curriculum_semester_id=${s.id}`, true);
  const cohorts = useApi<Cohort[]>("cohorts", true);
  const terms = useApi<Term[]>("academic-terms", true);
  const act = useAction();
  const [adding, setAdding] = useState(false);
  const [gen, setGen] = useState<Offering | null>(null);
  const eligible = (cohorts.data ?? []).filter((c) => c.level === s.level);
  return (
    <Card>
      <CardHeader icon={Sparkles} title="Ouvertures et besoins d'enseignement" subtitle="Quelle promotion suit ce semestre, et quand. Les besoins à planifier en sont générés."
        right={manage && <Button size="sm" variant="soft" icon={Plus} onClick={() => setAdding(true)} disabled={eligible.length === 0}>Ouvrir</Button>} />
      {eligible.length === 0 && <p className="px-5 py-3 text-[13px] text-muted">Aucune promotion de ce niveau : créez-la dans l&apos;onglet Promotions.</p>}
      <ul className="divide-y divide-line">
        {(offs.data ?? []).map((o) => (
          <li key={o.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
            <span className="font-semibold text-ink">{cohorts.data?.find((c) => c.id === o.cohort_id)?.label ?? "?"}</span>
            <span className="text-muted">{terms.data?.find((t) => t.id === o.academic_term_id)?.label}</span>
            {manage && <span className="ml-auto flex gap-2">
              <Button size="sm" variant="primary" icon={Sparkles} onClick={() => setGen(o)}>Générer les besoins</Button>
              <Button size="sm" variant="danger" icon={Trash2} disabled={act.busy} onClick={() => act.run(async () => { await api(`offerings/${o.id}`, "DELETE"); showToast("Ouverture supprimée."); offs.reload(); })}>Supprimer</Button>
            </span>}
          </li>
        ))}
        {offs.data?.length === 0 && <li className="px-5 py-3 text-sm text-muted">Aucune ouverture.</li>}
      </ul>
      {adding && <SimpleModal title="Ouvrir ce semestre" onClose={() => setAdding(false)} fields={[
        { key: "cohort", label: "Promotion", type: "select", options: eligible.map((c) => ({ value: c.id, label: c.label })) },
        { key: "term", label: "Semestre de l'année", type: "select", options: (terms.data ?? []).map((t) => ({ value: t.id, label: t.label })) },
      ]} onSave={async (f) => { await api("offerings", "POST", { cohort_id: f.cohort, curriculum_semester_id: s.id, academic_term_id: f.term }); offs.reload(); }} />}
      {gen && <Generate o={gen} term={terms.data?.find((t) => t.id === gen.academic_term_id)} onClose={() => setGen(null)} />}
    </Card>
  );
}

function Generate({ o, term, onClose }: { o: Offering; term?: Term; onClose: () => void }) {
  const periods = useApi<Period[]>("periods", true);
  const mods = useApi<Modality[]>("modalities", true);
  const act = useAction();
  const overlap = useMemo(() => (periods.data ?? []).find((p) => term && p.starts_on <= term.ends_on && term.starts_on <= p.ends_on), [periods.data, term]);
  const [period, setPeriod] = useState("");
  const [whole, setWhole] = useState<string[] | null>(null);
  const [lo, setLo] = useState("60");
  const [hi, setHi] = useState("120");
  const chosen = whole ?? (mods.data ?? []).filter((m) => m.code === "CM").map((m) => m.id);
  const pid = period || overlap?.id || "";
  return (
    <Modal open onClose={onClose} title="Générer les besoins d'enseignement"
      footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" icon={Sparkles} disabled={act.busy || !pid || Number(hi) < Number(lo)} onClick={() => act.run(async () => {
        const r = await api<{ created: number; skipped: number }>(`offerings/${o.id}/demands`, "POST", { period: pid, whole_cohort: chosen, min_session: Number(lo), max_session: Number(hi) });
        showToast(`${r.created} besoin${r.created > 1 ? "s" : ""} créé${r.created > 1 ? "s" : ""}${r.skipped ? `, ${r.skipped} déjà présent${r.skipped > 1 ? "s" : ""}` : ""}. Affectez-leur un enseignant.`); onClose();
      })}>Générer</Button></>}>
      <div className="space-y-4">
        <Field label="Période de planification" htmlFor="gp"><Select id="gp" value={pid} onChange={(e) => setPeriod(e.target.value)}>{(periods.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-semibold text-ink">Suivies en promotion entière</legend>
          <div className="flex flex-wrap gap-4">{(mods.data ?? []).map((m) => <Checkbox key={m.id} label={`${m.code} — ${m.name}`} checked={chosen.includes(m.id)} onChange={(on) => setWhole((on ? [...chosen, m.id] : chosen.filter((x) => x !== m.id)))} />)}</div>
          <p className="mt-1 text-[12px] text-muted">Les autres modalités sont suivies groupe par groupe.</p>
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Séance la plus courte (min)" htmlFor="gl"><input id="gl" type="number" min={15} step={15} className={inputClass} value={lo} onChange={(e) => setLo(e.target.value)} /></Field>
          <Field label="Séance la plus longue (min)" htmlFor="gh"><input id="gh" type="number" min={15} step={15} className={inputClass} value={hi} onChange={(e) => setHi(e.target.value)} /></Field>
        </div>
        <p className="text-[12px] text-muted">Rejouable : un besoin déjà généré n&apos;est pas recréé.</p>
      </div>
    </Modal>
  );
}

function SimpleModal({ title, fields, onClose, onSave }: { title: string; fields: { key: string; label: string; type?: "text" | "number" | "select"; options?: { value: string; label: string }[]; initial?: string; optional?: boolean }[]; onClose: () => void; onSave: (f: Record<string, string>) => Promise<void> }) {
  const act = useAction();
  const [f, setF] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((x) => [x.key, x.initial ?? (x.type === "select" ? x.options?.[0]?.value ?? "" : "")])));
  const ok = fields.every((x) => x.optional || f[x.key]);
  return (
    <Modal open onClose={onClose} size="sm" title={title}
      footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={act.busy || !ok} onClick={() => act.run(async () => { await onSave(f); showToast("Ajouté."); onClose(); })}>Ajouter</Button></>}>
      <div className="space-y-3">
        {fields.map((x) => (
          <Field key={x.key} label={x.label} htmlFor={`sm-${x.key}`} required={!x.optional}>
            {x.type === "select" ? <Select id={`sm-${x.key}`} value={f[x.key]} onChange={(e) => setF((p) => ({ ...p, [x.key]: e.target.value }))}>{(x.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
              : <input id={`sm-${x.key}`} type={x.type === "number" ? "number" : "text"} className={inputClass} value={f[x.key]} onChange={(e) => setF((p) => ({ ...p, [x.key]: e.target.value }))} />}
          </Field>
        ))}
      </div>
    </Modal>
  );
}
