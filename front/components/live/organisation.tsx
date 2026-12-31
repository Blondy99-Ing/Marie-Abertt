"use client";
/* eslint-disable @next/next/no-img-element -- le logo d'établissement peut venir de son propre domaine. */

import { Archive, Building, ChevronRight, FolderTree, GitBranch, Palette, Plus, RotateCcw, Save, Sparkles, Upload, UserCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge, Button, Callout, Card, CardHeader, EmptyState, Field, Kpi, Modal, PageHeader, Select, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { readable } from "@/lib/color";
import { cn } from "@/lib/cn";
import { can, useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { useAction, useApi } from "@/lib/use-api";
import { Failure, Loading } from "./common";
import { RefTable } from "./referentiel";

interface NodeType { id: string; code: string; label: string; category: string; is_active: boolean }
interface Rule { id: string; parent_type: string; child_type: string; allowed: boolean }
interface OrgNode { id: string; parent: string | null; node_type: string; code: string; name: string; description: string | null; is_root: boolean; row_version: number; archived_at: string | null }

/** Arbre libre : seule une interdiction explicite retire un type sous ce parent. */
function allowedTypes(types: NodeType[], rules: Rule[], parentType: string) {
  const denied = new Set(rules.filter((r) => r.parent_type === parentType && !r.allowed).map((r) => r.child_type));
  return types.filter((t) => t.is_active && !denied.has(t.id));
}

export function LiveOrganisation() {
  const { me } = useSession();
  const manage = can(me, "organization.manage");
  const nodes = useApi<OrgNode[]>("nodes", true);
  const types = useApi<NodeType[]>("node-types", true);
  const rules = useApi<Rule[]>("type-rules", true);
  const defaults = useAction();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [picked, setPicked] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const all = useMemo(() => nodes.data ?? [], [nodes.data]);
  const root = all.find((n) => n.is_root);
  const kids = useMemo(() => {
    const m = new Map<string, OrgNode[]>();
    for (const n of all) if (n.parent && (showArchived || !n.archived_at)) m.set(n.parent, [...(m.get(n.parent) ?? []), n].sort((a, b) => a.name.localeCompare(b.name)));
    return m;
  }, [all, showArchived]);
  const typeOf = (n: OrgNode) => types.data?.find((t) => t.id === n.node_type)?.label ?? "?";
  const current = all.find((n) => n.id === picked) ?? root ?? null;
  const reload = () => (nodes.reload(), types.reload(), rules.reload());
  const toggle = (id: string) => setOpen((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const tree = (n: OrgNode, depth: number): React.ReactNode => {
    const c = kids.get(n.id) ?? [];
    const expanded = depth === 0 || open.has(n.id);
    return (
      <li key={n.id}>
        <div className={cn("flex items-center gap-1 rounded-lg pr-2 transition-colors duration-150", current?.id === n.id ? "bg-brand-50 ring-1 ring-inset ring-brand-200" : "hover:bg-surface")} style={{ paddingLeft: depth * 16 }}>
          {c.length > 0 && depth > 0 ? (
            <button type="button" aria-expanded={expanded} aria-label={`${expanded ? "Replier" : "Déplier"} ${n.name}`} onClick={() => toggle(n.id)} className="inline-flex size-7 cursor-pointer items-center justify-center rounded text-muted hover:bg-surface"><ChevronRight aria-hidden className={cn("size-4 transition-transform", expanded && "rotate-90")} /></button>
          ) : <span className="w-7" />}
          <button type="button" aria-pressed={current?.id === n.id} onClick={() => setPicked(n.id)} className={cn("flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 text-left text-sm", n.archived_at ? "text-muted line-through" : "text-ink")}>
            {n.is_root ? <Building aria-hidden className="size-4 flex-none text-brand-600" /> : <GitBranch aria-hidden className="size-4 flex-none text-brand-600" />}
            <span className="truncate font-semibold">{n.name}</span>
            <span className="hidden flex-none text-[12px] text-muted sm:inline">{typeOf(n)}</span>
          </button>
        </div>
        {expanded && c.length > 0 && <ul>{c.map((x) => tree(x, depth + 1))}</ul>}
      </li>
    );
  };
  const active = all.filter((n) => !n.archived_at);
  return (
    <div className="mx-auto max-w-[1300px] space-y-5">
      <PageHeader icon={FolderTree} title="Organisation" subtitle="Construisez librement votre université : écoles, facultés, campus, départements et niveaux personnalisés, sans profondeur imposée." />
      {(nodes.error || types.error) && <Failure error={(nodes.error ?? types.error)!} retry={reload} />}
      <Callout tone="blue" icon={Sparkles} title="Une arborescence qui s'adapte à votre établissement">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>Plusieurs écoles, facultés ou campus peuvent coexister au même niveau. Chaque entité peut recevoir autant de sous-entités que nécessaire.</p>
          {manage && (types.data ?? []).filter((t) => t.is_active).length < 6 && (
            <Button size="sm" variant="soft" icon={Sparkles} disabled={defaults.busy} onClick={() => defaults.run(async () => {
              const r = await api<{ created: Record<string, number> }>("settings/defaults", "POST", {});
              showToast(createdSummary(r.created)); reload();
            })}>{defaults.busy ? "Préparation…" : "Ajouter les types courants"}</Button>
          )}
        </div>
      </Callout>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Kpi icon={FolderTree} tone="blue" value={String(Math.max(0, active.length - 1))} label="Entités sous l'établissement" />
        <Kpi icon={GitBranch} tone="violet" value={String(new Set(active.map((n) => n.node_type)).size)} label="Types utilisés" />
        <Kpi icon={Archive} tone="gray" value={String(all.length - active.length)} label="Archivées" />
      </div>
      {nodes.loading && !nodes.data ? <Loading /> : !root ? <EmptyState icon={FolderTree} title="Aucune organisation" text="La racine de l'établissement est introuvable." /> : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
          <Card className="min-w-0">
            <CardHeader icon={FolderTree} title="Arborescence" right={<label className="flex items-center gap-2 text-[13px] text-muted"><input type="checkbox" className="size-4" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />Archivées</label>} />
            <ul className="p-3">{tree(root, 0)}</ul>
          </Card>
          {current && <NodePanel key={current.id + current.row_version} n={current} all={all} types={types.data ?? []} rules={rules.data ?? []} manage={manage} typeOf={typeOf} onChanged={reload} onCreated={(id, parent, stay) => { setOpen((p) => new Set(p).add(parent)); setPicked(stay ? parent : id); reload(); }} />}
        </div>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <RefTable title="Types d'entités" subtitle="Campus, département, filière… ou vos propres niveaux d'organisation." icon={FolderTree} path="node-types" manage={manage}
          cols={[{ key: "label", label: "Libellé", required: true }, { key: "code", label: "Code", required: true, width: 110 }, { key: "category", label: "Nature", type: "select", required: true, initial: "academic", options: [{ value: "administrative", label: "Administrative" }, { value: "academic", label: "Pédagogique" }, { value: "mixed", label: "Mixte" }] }, { key: "is_active", label: "Actif", type: "bool", initial: true, width: 70 }]} />
        <RefTable title="Exceptions d'imbrication" subtitle="Tout est permis par défaut. Ajoutez uniquement les relations que vous souhaitez interdire explicitement." icon={GitBranch} path="type-rules" manage={manage}
          cols={[{ key: "parent_type", label: "Type parent", type: "select", required: true, options: (types.data ?? []).map((t) => ({ value: t.id, label: t.label })) }, { key: "child_type", label: "Type enfant", type: "select", required: true, options: (types.data ?? []).map((t) => ({ value: t.id, label: t.label })) }, { key: "allowed", label: "Autorisé", type: "bool", initial: false, width: 80 }]} />
      </div>
    </div>
  );
}

function NodePanel({ n, all, types, rules, manage, typeOf, onChanged, onCreated }: { n: OrgNode; all: OrgNode[]; types: NodeType[]; rules: Rule[]; manage: boolean; typeOf: (n: OrgNode) => string; onChanged: () => void; onCreated: (id: string, parent: string, stay: boolean) => void }) {
  const act = useAction();
  const [name, setName] = useState(n.name);
  const [code, setCode] = useState(n.code);
  const [description, setDescription] = useState(n.description ?? "");
  const [child, setChild] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const childTypes = allowedTypes(types, rules, n.node_type);
  const activeKids = all.filter((x) => x.parent === n.id && !x.archived_at);
  const dirty = name.trim() !== n.name || code.trim() !== n.code || description.trim() !== (n.description ?? "");
  const path: string[] = [];
  for (let p = all.find((x) => x.id === n.parent); p; p = all.find((x) => x.id === p!.parent)) path.unshift(p.name);
  return (
    <Card>
      <CardHeader icon={n.is_root ? Building : GitBranch} title={n.name} subtitle={[typeOf(n), ...path].join(" · ")} right={n.archived_at ? <Badge tone="gray">Archivée</Badge> : undefined} />
      <div className="space-y-4 p-5">
        <div className="grid grid-cols-[110px_1fr] gap-3">
          <Field label="Code" htmlFor="nc" required><input id="nc" className={inputClass} maxLength={80} value={code} onChange={(e) => setCode(e.target.value)} disabled={!manage || !!n.archived_at} /></Field>
          <Field label="Nom" htmlFor="nn" required><input id="nn" className={inputClass} maxLength={200} value={name} onChange={(e) => setName(e.target.value)} disabled={!manage || !!n.archived_at} /></Field>
        </div>
        <Field label="Description" htmlFor="nd" optional><textarea id="nd" rows={2} className={inputClass} value={description} onChange={(e) => setDescription(e.target.value)} disabled={!manage || !!n.archived_at} /></Field>
        {manage && !n.archived_at && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={Save} disabled={act.busy || !dirty || !name.trim() || !code.trim()} onClick={() => act.run(async () => { await api(`nodes/${n.id}`, "PATCH", { name: name.trim(), code: code.trim(), description: description.trim() || null, row_version: n.row_version }); showToast("Entité enregistrée."); onChanged(); })}>Enregistrer</Button>
            <Button size="sm" variant="soft" icon={Plus} disabled={childTypes.length === 0} onClick={() => setChild(childTypes[0]?.id ?? "")}>Ajouter une sous-entité</Button>
            {!n.is_root && <Button size="sm" icon={GitBranch} onClick={() => setMoving(true)}>Déplacer</Button>}
            {!n.is_root && <Button size="sm" variant="danger" icon={Archive} disabled={act.busy || activeKids.length > 0} onClick={() => act.run(async () => { await api(`nodes/${n.id}/archive`, "POST", { row_version: n.row_version }); showToast("Entité archivée."); onChanged(); })}>Archiver</Button>}
          </div>
        )}
        {manage && !n.is_root && activeKids.length > 0 && <p className="text-[12px] text-muted">Pour archiver, archivez d&apos;abord ses {activeKids.length} sous-entités.</p>}
        {childTypes.length === 0 && manage && <p className="text-[12px] text-muted">Aucun type de sous-entité n&apos;est permis sous un « {typeOf(n)} ».</p>}
        {manage && !n.archived_at && childTypes.length > 0 && (
          <div>
            <p className="mb-2 text-[12px] font-semibold text-muted">Ajout rapide sous « {n.name} »</p>
            <div className="flex flex-wrap gap-1.5">{childTypes.slice(0, 8).map((t) => <button key={t.id} type="button" onClick={() => setChild(t.id)} className="cursor-pointer rounded-full border border-line bg-white px-3 py-1.5 text-[12px] font-semibold text-ink hover:border-brand-200 hover:bg-brand-50"><Plus className="mr-1 inline size-3" />{t.label}</button>)}</div>
          </div>
        )}
        <section className="border-t border-line pt-4">
          <h3 className="mb-2 text-sm font-bold text-ink">Sous-entités ({activeKids.length})</h3>
          {activeKids.length === 0 ? <p className="text-sm text-muted">Aucune.</p> : <ul className="flex flex-wrap gap-1.5">{activeKids.map((k) => <li key={k.id}><Badge tone="blue">{k.name}</Badge></li>)}</ul>}
        </section>
      </div>
      {child !== null && <AddChild parent={n} types={childTypes} initialType={child} onClose={() => setChild(null)} onDone={(id, again) => { if (!again) setChild(null); onCreated(id, n.id, again); }} />}
      {moving && <Move n={n} all={all} types={types} rules={rules} onClose={() => setMoving(false)} onDone={() => { setMoving(false); onChanged(); }} />}
    </Card>
  );
}

function AddChild({ parent, types, initialType, onClose, onDone }: { parent: OrgNode; types: NodeType[]; initialType: string; onClose: () => void; onDone: (id: string, again: boolean) => void }) {
  const act = useAction();
  const [type, setType] = useState(initialType || types[0]?.id || "");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [again, setAgain] = useState(false);
  return (
    <Modal open onClose={onClose} size="sm" title={`Ajouter sous ${parent.name}`}
      footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={act.busy || !type || !code.trim() || !name.trim()} onClick={() => act.run(async () => {
        const r = await api<OrgNode>("nodes", "POST", { parent: parent.id, node_type: type, code: code.trim(), name: name.trim() });
        showToast("Entité créée.");
        if (again) { setCode(""); setName(""); }
        onDone(r.id, again);
      })}>Créer</Button></>}>
      <div className="space-y-4">
        <Field label="Type d'entité" htmlFor="ct" hint="Tous les types actifs sont proposés : l'arbre n'impose aucun niveau."><Select id="ct" value={type} onChange={(e) => setType(e.target.value)}>{types.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select></Field>
        <Field label="Code" htmlFor="cc" required><input id="cc" className={inputClass} maxLength={80} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
        <Field label="Nom" htmlFor="cn" required><input id="cn" className={inputClass} maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <label className="flex cursor-pointer items-start gap-2 rounded-lg bg-brand-50 px-3 py-2 text-[13px] text-ink"><input type="checkbox" className="mt-0.5 size-4" checked={again} onChange={(e) => setAgain(e.target.checked)} /><span><strong className="block">Créer plusieurs entités au même niveau</strong><span className="text-muted">Le formulaire reste ouvert sous « {parent.name} » après chaque création.</span></span></label>
      </div>
    </Modal>
  );
}

function Move({ n, all, types, rules, onClose, onDone }: { n: OrgNode; all: OrgNode[]; types: NodeType[]; rules: Rule[]; onClose: () => void; onDone: () => void }) {
  const act = useAction();
  // descendants exclus : on ne déplace pas une entité sous elle-même
  const below = new Set<string>([n.id]);
  for (let grew = true; grew;) { grew = false; for (const x of all) if (x.parent && below.has(x.parent) && !below.has(x.id)) { below.add(x.id); grew = true; } }
  const targets = all.filter((x) => !x.archived_at && !below.has(x.id) && x.id !== n.parent && allowedTypes(types, rules, x.node_type).some((t) => t.id === n.node_type));
  const [target, setTarget] = useState(targets[0]?.id ?? "");
  return (
    <Modal open onClose={onClose} size="sm" title={`Déplacer ${n.name}`}
      footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={act.busy || !target} onClick={() => act.run(async () => { await api(`nodes/${n.id}/move`, "POST", { parent: target, row_version: n.row_version }); showToast("Entité déplacée."); onDone(); })}>Déplacer</Button></>}>
      {targets.length === 0 ? <p className="text-sm text-muted">Aucun autre parent n&apos;accepte ce type d&apos;entité.</p> : (
        <Field label="Nouveau parent" htmlFor="mt" hint="Ses sous-entités suivent."><Select id="mt" value={target} onChange={(e) => setTarget(e.target.value)}>{targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
      )}
    </Modal>
  );
}

/** « 3 modalités, 5 niveaux… » ; vide = rien à ajouter. */
export function createdSummary(made: Record<string, number>) {
  const parts = Object.entries(made).map(([k, n]) => `${n} ${k}`);
  return parts.length ? `Ajouté : ${parts.join(", ")}.` : "Tout était déjà en place : rien n'a été ajouté.";
}

interface Settings { slug: string; name: string; logo: string | null; login_background: string | null; primary_color: string | null; accent_color: string | null; timezone: string; locale: string; attendance_opens_minutes: number; attendance_closes_minutes: number }

export function LiveIdentite() {
  const { me } = useSession();
  const s = useApi<Settings>("settings");
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader icon={Palette} title="Identité de l'établissement" subtitle="Le nom et les couleurs affichés sur la page de connexion et dans l'application." />
      {s.error && <Failure error={s.error} retry={s.reload} />}
      {s.loading && !s.data && <Loading />}
      {s.data && <IdentityForm key={JSON.stringify(s.data)} s={s.data} manage={can(me, "organization.manage")} onSaved={s.reload} />}
      {s.data && <AttendanceWindow key={`${s.data.attendance_opens_minutes}-${s.data.attendance_closes_minutes}`} s={s.data} manage={can(me, "organization.manage")} onSaved={s.reload} />}
    </div>
  );
}

const UNITS = [["minutes", 1], ["heures", 60], ["jours", 1440]] as const;

/** Une durée saisie dans l'unité la plus lisible, rendue en minutes. */
function DurationField({ id, label, hint, value, max, disabled, onChange }: { id: string; label: string; hint: string; value: number; max: number; disabled: boolean; onChange: (minutes: number) => void }) {
  const [unit, setUnit] = useState<number>(value && value % 1440 === 0 ? 1440 : value && value % 60 === 0 ? 60 : 1);
  const [text, setText] = useState(String(value / unit));
  const minutes = Number(text) * unit;
  const ok = text.trim() !== "" && Number.isInteger(minutes) && minutes >= 0 && minutes <= max;
  const set = (t: string, u: number) => {
    setText(t);
    setUnit(u);
    const m = Number(t) * u;
    onChange(t.trim() !== "" && Number.isInteger(m) && m >= 0 && m <= max ? m : NaN);
  };
  return (
    <Field label={label} htmlFor={id} hint={hint} error={ok ? "" : `De 0 à ${max / 1440} jour${max > 1440 ? "s" : ""}.`}>
      <div className="flex gap-2">
        <input id={id} type="number" min={0} className={`${inputClass} w-24`} value={text} disabled={disabled} onChange={(e) => set(e.target.value, unit)} />
        <Select className="min-w-32" aria-label={`Unité : ${label.toLowerCase()}`} value={unit} disabled={disabled} onChange={(e) => set(text, Number(e.target.value))}>
          {UNITS.map(([name, size]) => <option key={size} value={size}>{name}</option>)}
        </Select>
      </div>
    </Field>
  );
}

function AttendanceWindow({ s, manage, onSaved }: { s: Settings; manage: boolean; onSaved: () => void }) {
  const act = useAction();
  const [opens, setOpens] = useState(s.attendance_opens_minutes);
  const [closes, setCloses] = useState(s.attendance_closes_minutes);
  const dirty = opens !== s.attendance_opens_minutes || closes !== s.attendance_closes_minutes;
  return (
    <Card>
      <CardHeader icon={UserCheck} title="Délai pour faire l'appel" subtitle="Hors de ce délai, l'enseignant ne peut plus modifier l'appel ; la scolarité garde la main, avec un motif." />
      <div className="space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <DurationField id="ao" label="Ouverture avant le début du cours" hint="Un jour au plus." value={s.attendance_opens_minutes} max={1440} disabled={!manage} onChange={setOpens} />
          <DurationField id="ac" label="Fermeture après la fin du cours" hint="Trente jours au plus." value={s.attendance_closes_minutes} max={43200} disabled={!manage} onChange={setCloses} />
        </div>
        {manage && <Button variant="primary" icon={Save} disabled={act.busy || !dirty || Number.isNaN(opens) || Number.isNaN(closes)} onClick={() => act.run(async () => { await api("settings", "PATCH", { attendance_opens_minutes: opens, attendance_closes_minutes: closes }); showToast("Délai enregistré."); onSaved(); })}>Enregistrer le délai</Button>}
      </div>
    </Card>
  );
}

function IdentityForm({ s, manage, onSaved }: { s: Settings; manage: boolean; onSaved: () => void }) {
  const act = useAction();
  const [name, setName] = useState(s.name);
  const [logo, setLogo] = useState(s.logo ?? "");
  const [background, setBackground] = useState(s.login_background ?? "");
  const [primary, setPrimary] = useState(s.primary_color ?? "#1d5ce5");
  const [accent, setAccent] = useState(s.accent_color ?? "#0f1b3d");
  const dirty = name.trim() !== s.name || logo.trim() !== (s.logo ?? "") || background.trim() !== (s.login_background ?? "") || primary !== (s.primary_color ?? "#1d5ce5") || accent !== (s.accent_color ?? "#0f1b3d");
  const upload = (file: File, kind: "logos" | "connexion", done: (url: string) => void) => act.run(async () => {
    const form = new FormData();
    form.append("kind", kind);
    form.append("file", file);
    const result = await api<{ url: string }>("branding/upload", "POST", form);
    done(result.url);
    showToast("Image importée. Enregistrez pour l'appliquer.");
  });
  return (
    <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_320px]">
      <Card className="space-y-4 p-5">
        <Field label="Nom affiché" htmlFor="in" required><input id="in" className={inputClass} maxLength={200} value={name} onChange={(e) => setName(e.target.value)} disabled={!manage} /></Field>
        <MediaPicker label="Logo de l'établissement" value={logo} disabled={!manage || act.busy} onPick={(file) => void upload(file, "logos", setLogo)} onReset={() => setLogo("")} resetLabel="Revenir au logo EduPlan par défaut" />
        <MediaPicker label="Image d'arrière-plan de la connexion" value={background} disabled={!manage || act.busy} onPick={(file) => void upload(file, "connexion", setBackground)} onReset={() => setBackground("")} resetLabel="Revenir à l'image EduPlan par défaut" />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Couleur principale" htmlFor="ip"><input id="ip" type="color" className="h-11 w-full cursor-pointer rounded-lg border border-line bg-white p-1" value={primary} onChange={(e) => setPrimary(e.target.value)} disabled={!manage} /></Field>
          <Field label="Couleur d'accent" htmlFor="ia"><input id="ia" type="color" className="h-11 w-full cursor-pointer rounded-lg border border-line bg-white p-1" value={accent} onChange={(e) => setAccent(e.target.value)} disabled={!manage} /></Field>
        </div>
        {(readable(primary) !== primary || readable(accent) !== accent) && <Callout tone="blue">Une de ces couleurs est trop claire pour du texte blanc : la page de connexion l&apos;affiche un peu plus foncée.</Callout>}
        <dl className="grid grid-cols-[140px_1fr] gap-y-1.5 text-sm">
          <dt className="text-muted">Adresse</dt><dd className="font-medium text-ink">{s.slug}.…</dd>
          <dt className="text-muted">Fuseau horaire</dt><dd className="font-medium text-ink">{s.timezone}</dd>
          <dt className="text-muted">Langue</dt><dd className="font-medium text-ink">{s.locale === "fr" ? "Français" : s.locale}</dd>
        </dl>
        <Callout tone="blue">Le fuseau et l&apos;adresse se changent avec l&apos;équipe EduPlan : ils touchent toutes les dates déjà planifiées.</Callout>
        {manage && <Button variant="primary" icon={Save} disabled={act.busy || !dirty || !name.trim()} onClick={() => act.run(async () => { await api("settings", "PATCH", { name: name.trim(), logo: logo.trim() || null, login_background: background.trim() || null, primary_color: primary, accent_color: accent }); showToast("Identité enregistrée."); onSaved(); })}>Enregistrer</Button>}
        {manage && (
          <div className="space-y-2 border-t border-line pt-4">
            <p className="text-sm font-bold text-ink">Règles par défaut</p>
            <p className="text-[13px] text-muted">Types d&apos;entités, modalités CM/TD/TP, types de salle, équipements, niveaux L1 à M2, année et semestres, calendrier du lundi au vendredi. Seul ce qui manque est ajouté ; tout reste modifiable ensuite.</p>
            <Button icon={Plus} disabled={act.busy} onClick={() => act.run(async () => { const r = await api<{ created: Record<string, number> }>("settings/defaults", "POST", {}); showToast(createdSummary(r.created)); })}>
              Appliquer les règles par défaut
            </Button>
          </div>
        )}
      </Card>
      <Card className="overflow-hidden">
        <p className="border-b border-line px-5 py-3 text-[13px] font-semibold text-muted">Aperçu</p>
        <div className="relative min-h-52 space-y-3 overflow-hidden p-5" style={{ background: `linear-gradient(135deg, ${accent}d9, ${primary}80), url(${background || "/login-campus-default.png"}) center/cover` }}>
          <div className="flex items-center gap-3">
            <img src={logo || "/logo-eduplan-default.png"} alt="" className="h-12 max-w-44 object-contain" />
            <p className="font-extrabold text-white">{name || "—"}</p>
          </div>
          <button type="button" tabIndex={-1} aria-hidden className="h-10 w-full rounded-lg font-bold text-white" style={{ background: readable(primary) }}>Se connecter</button>
          <p className="text-[12px] text-white/80">Aperçu de l&apos;écran de connexion</p>
        </div>
      </Card>
    </div>
  );
}

function MediaPicker({ label, value, disabled, onPick, onReset, resetLabel }: { label: string; value: string; disabled: boolean; onPick: (file: File) => void; onReset: () => void; resetLabel: string }) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-ink">{label}</p>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-brand-200 bg-brand-50/40 p-3">
        <label className={cn("inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line bg-white px-4 text-sm font-semibold text-ink shadow-sm", disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:border-brand-200 hover:bg-brand-50")}>
          <Upload className="size-4" /> Choisir une image
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={disabled} onChange={(e) => { const file = e.target.files?.[0]; if (file) onPick(file); e.currentTarget.value = ""; }} />
        </label>
        {value && <Button type="button" size="sm" variant="ghost" icon={RotateCcw} onClick={onReset} disabled={disabled}>{resetLabel}</Button>}
        <span className="w-full text-[12px] text-muted">PNG, JPEG ou WebP · 5 Mo maximum. Le fichier est classé automatiquement.</span>
      </div>
    </div>
  );
}
