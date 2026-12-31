"use client";

import { BookOpen, CalendarCheck, CalendarOff, CalendarRange, Clock, Copy, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge, Button, Callout, Card, CardHeader, Checkbox, EmptyState, Field, Kpi, Modal, PageHeader, Select, inputClass, type Tone } from "@/components/ui";
import { api } from "@/lib/api";
import { can, useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { holidays } from "@/lib/holidays";
import { addDays, hours, instant, local, longDate, today } from "@/lib/time";
import { useAction, useApi } from "@/lib/use-api";
import { Failure, Loading } from "./common";

interface Policy { id: string; name: string; scope_node: string | null; site: string | null; valid_from: string; valid_to: string | null; timezone: string; priority: number; programs: string[] }
interface Slot { id: string; policy: string; weekday: number; start_time: string; end_time: string; slot_kind: "teaching" | "break" | "closed"; label: string | null; modalities: string[] }
interface Exception { id: string; policy: string; starts_at: string; ends_at: string; kind: "holiday" | "vacation" | "closure" | "opening"; reason: string | null }
interface Program { id: string; code: string; name: string }
interface Modality { id: string; code: string; name: string }

const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const KIND: Record<Slot["slot_kind"], [string, Tone]> = { teaching: ["Cours", "blue"], break: ["Pause", "orange"], closed: ["Fermé", "gray"] };
const XKIND: Record<Exception["kind"], [string, Tone]> = { holiday: ["Jour férié", "red"], vacation: ["Vacances", "violet"], closure: ["Fermeture", "gray"], opening: ["Ouverture exceptionnelle", "green"] };
const hm = (t: string) => t.slice(0, 5);
const span = (s: Slot) => {
  const [a, b] = [hm(s.start_time), hm(s.end_time)].map((x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3)));
  return b - a;
};

export function LiveRegles() {
  const { me } = useSession();
  const manage = can(me, "calendar.manage");
  const policies = useApi<Policy[]>("calendars", true);
  const programs = useApi<Program[]>("programs", true);
  const modalities = useApi<Modality[]>("modalities", true);
  const [picked, setPicked] = useState("");
  const [creating, setCreating] = useState(false);
  const policy = policies.data?.find((p) => p.id === picked) ?? [...(policies.data ?? [])].sort((a, b) => b.priority - a.priority)[0];
  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader icon={CalendarRange} title="Règles et calendrier" subtitle="Les créneaux où l'on peut enseigner, les pauses et les jours sans cours. Le calcul des emplois du temps s'y conforme." />
      {policies.error && <Failure error={policies.error} retry={policies.reload} />}
      {policies.loading && !policies.data && <Loading />}
      {policies.data && policies.data.length === 0 && (
        <EmptyState icon={CalendarRange} title="Aucun calendrier" text="Sans calendrier, aucun emploi du temps ne peut être calculé. Créez-le, ou appliquez les règles par défaut depuis l'écran Établissement."
          action={manage && <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>Créer le calendrier</Button>} />
      )}
      {creating && <CreatePolicy programs={programs.data ?? []} onClose={() => setCreating(false)} onDone={() => { setCreating(false); policies.reload(); }} />}
      {policies.data && policies.data.length > 1 && (
        <Card as="div" className="px-5 py-4">
          <Field label="Calendrier" htmlFor="pol" className="max-w-md">
            <Select id="pol" value={policy?.id ?? ""} onChange={(e) => setPicked(e.target.value)}>
              {policies.data.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
        </Card>
      )}
      {policy && <PolicyView key={policy.id} p={policy} manage={manage} programs={programs.data ?? []} modalities={modalities.data ?? []} reloadPolicies={policies.reload} />}
    </div>
  );
}

function PolicyView({ p, manage, programs, modalities, reloadPolicies }: { p: Policy; manage: boolean; programs: Program[]; modalities: Modality[]; reloadPolicies: () => void }) {
  const slots = useApi<Slot[]>(`calendar-slots?policy=${p.id}`, true);
  const exceptions = useApi<Exception[]>(`calendar-exceptions?policy=${p.id}`, true);
  const act = useAction();
  const [adding, setAdding] = useState(false);
  const [addingX, setAddingX] = useState(false);
  const [legal, setLegal] = useState(false);
  const [copy, setCopy] = useState(false);
  const [copyProfile, setCopyProfile] = useState(false);
  const byDay = useMemo(() => {
    const m = new Map<number, Slot[]>();
    for (const s of slots.data ?? []) m.set(s.weekday, [...(m.get(s.weekday) ?? []), s].sort((a, b) => a.start_time.localeCompare(b.start_time)));
    return m;
  }, [slots.data]);
  const days = DAYS.map((_, i) => i + 1).filter((d) => d <= 6 || byDay.has(d));
  const teaching = (slots.data ?? []).filter((s) => s.slot_kind === "teaching");
  const weekly = teaching.reduce((s, x) => s + span(x), 0);
  const xs = [...(exceptions.data ?? [])].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const remove = (path: string, msg: string, reload: () => void) => act.run(async () => { await api(path, "DELETE"); showToast(msg); reload(); });
  const asDate = (iso: string) => local(iso, p.timezone).date;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi icon={Clock} tone="blue" value={hours(weekly)} label="De cours possibles par semaine" />
        <Kpi icon={CalendarRange} tone="violet" value={String(new Set(teaching.map((s) => s.weekday)).size)} label="Jours d'enseignement" />
        <Kpi icon={CalendarOff} tone="orange" value={String(xs.filter((x) => x.kind !== "opening").length)} label="Périodes sans cours" />
        <Kpi icon={CalendarRange} tone="green" value={p.timezone.split("/").pop()!.replace("_", " ")} label={`Valable depuis le ${longDate(p.valid_from)}`} />
      </div>
      <Callout tone="blue" title="Quand les changements comptent-ils ?">
        Au prochain calcul. Les emplois du temps déjà publiés ne bougent pas ; un nouveau calcul en tiendra compte, en déplaçant le moins possible les séances existantes.
      </Callout>
      <Card>
        <CardHeader icon={BookOpen} title="Programmes utilisant ce profil" subtitle="Un même profil peut servir à plusieurs cursus ; sa copie crée une variante indépendante."
          right={manage && <Button size="sm" icon={Copy} onClick={() => setCopyProfile(true)}>Copier vers un programme</Button>} />
        <div className="flex flex-wrap gap-2 px-5 pb-5">
          {p.programs.length ? p.programs.map((id) => { const x = programs.find((q) => q.id === id); return <Badge key={id} tone="violet">{x ? `${x.code} · ${x.name}` : id}</Badge>; }) : <span className="text-sm text-muted">Profil général de l’établissement : applicable à tous les programmes.</span>}
        </div>
      </Card>
      {(slots.error || exceptions.error) && <Failure error={(slots.error ?? exceptions.error)!} retry={() => (slots.reload(), exceptions.reload())} />}
      <Card>
        <CardHeader icon={Clock} title="Semaine type" subtitle="Créneaux de cours, pauses et heures fermées, jour par jour."
          right={manage && (<div className="flex flex-wrap gap-2"><Button size="sm" icon={Copy} onClick={() => setCopy(true)} disabled={!byDay.get(1)?.length}>Copier le lundi</Button><Button size="sm" variant="soft" icon={Plus} onClick={() => setAdding(true)}>Créneau</Button></div>)} />
        {slots.loading && !slots.data ? <Loading /> : (
          <div className="overflow-x-auto">
            <div className="grid min-w-[760px] gap-3 p-4" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
              {days.map((d) => (
                <section key={d} aria-label={DAYS[d - 1]} className="rounded-lg border border-line">
                  <h3 className="border-b border-line px-3 py-2 text-sm font-bold text-ink">{DAYS[d - 1]}</h3>
                  <ul className="space-y-1.5 p-2">
                    {(byDay.get(d) ?? []).map((s) => (
                      <li key={s.id} className="flex items-start justify-between gap-1 rounded-md bg-surface px-2 py-1.5 text-[12px]">
                        <span>
                          <span className="block font-semibold text-ink tabular-nums">{hm(s.start_time)}–{hm(s.end_time)}</span>
                          <Badge tone={KIND[s.slot_kind][1]}>{KIND[s.slot_kind][0]}</Badge>
                          {s.label && <span className="ml-1 text-muted">{s.label}</span>}
                          {s.slot_kind === "teaching" && <span className="mt-1 block text-[11px] text-muted">{s.modalities.length ? s.modalities.map((id) => modalities.find((m) => m.id === id)?.code ?? "?").join(" · ") : "Toutes modalités"}</span>}
                        </span>
                        {manage && <button type="button" aria-label={`Supprimer le créneau ${hm(s.start_time)}–${hm(s.end_time)} du ${DAYS[d - 1].toLowerCase()}`} disabled={act.busy} onClick={() => remove(`calendar-slots/${s.id}`, "Créneau supprimé.", slots.reload)} className="inline-flex size-7 flex-none cursor-pointer items-center justify-center rounded text-muted hover:bg-white hover:text-red-700"><Trash2 aria-hidden className="size-3.5" /></button>}
                      </li>
                    ))}
                    {!byDay.get(d)?.length && <li className="px-2 py-1.5 text-[12px] text-muted">Aucun créneau : pas de cours ce jour.</li>}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        )}
      </Card>
      <Card>
        <CardHeader icon={CalendarOff} title="Jours sans cours et exceptions" subtitle="Jours fériés, vacances, fermetures ; une ouverture exceptionnelle rend un jour enseigné." right={manage && <div className="flex flex-wrap gap-2">{p.timezone === "Africa/Douala" && <Button size="sm" icon={CalendarCheck} onClick={() => setLegal(true)}>Jours fériés du Cameroun</Button>}<Button size="sm" variant="soft" icon={Plus} onClick={() => setAddingX(true)}>Ajouter</Button></div>} />
        {exceptions.loading && !exceptions.data ? <Loading /> : xs.length === 0 ? <p className="p-5 text-sm text-muted">Aucune exception.</p> : (
          <ul className="divide-y divide-line">
            {xs.map((x) => {
              const a = asDate(x.starts_at), b = addDays(asDate(x.ends_at), local(x.ends_at, p.timezone).minutes === 0 ? -1 : 0);
              return (
                <li key={x.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                  <Badge tone={XKIND[x.kind][1]}>{XKIND[x.kind][0]}</Badge>
                  <span className="font-semibold text-ink">{a === b ? longDate(a) : `du ${longDate(a)} au ${longDate(b)}`}</span>
                  {x.reason && <span className="text-muted">{x.reason}</span>}
                  {manage && <Button size="sm" variant="danger" icon={Trash2} className="ml-auto" disabled={act.busy} onClick={() => remove(`calendar-exceptions/${x.id}`, "Exception supprimée.", exceptions.reload)}>Supprimer</Button>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {adding && <AddSlot p={p} modalities={modalities} onClose={() => setAdding(false)} onDone={() => { setAdding(false); slots.reload(); }} />}
      {legal && <LegalHolidays p={p} existing={exceptions.data ?? []} onClose={() => setLegal(false)} onDone={() => { setLegal(false); exceptions.reload(); }} />}
      {addingX && <AddException p={p} onClose={() => setAddingX(false)} onDone={() => { setAddingX(false); exceptions.reload(); }} />}
      <Modal open={copy} onClose={() => setCopy(false)} size="sm" title="Copier les créneaux du lundi ?"
        footer={<><Button onClick={() => setCopy(false)}>Annuler</Button><Button variant="primary" disabled={act.busy} onClick={() => act.run(async () => {
          for (let d = 2; d <= 5; d++) {
            for (const s of byDay.get(d) ?? []) await api(`calendar-slots/${s.id}`, "DELETE");
            for (const s of byDay.get(1) ?? []) await api("calendar-slots", "POST", { policy: p.id, weekday: d, start_time: hm(s.start_time), end_time: hm(s.end_time), slot_kind: s.slot_kind, label: s.label, modalities: s.modalities });
          }
          showToast("Créneaux du lundi copiés du mardi au vendredi."); setCopy(false); slots.reload();
        })}>Copier</Button></>}>
        <p className="text-sm text-muted">Les créneaux du mardi au vendredi sont remplacés par ceux du lundi. Le samedi n&apos;est pas touché.</p>
      </Modal>
      {copyProfile && <CopyProfile source={p} slots={slots.data ?? []} programs={programs} onClose={() => setCopyProfile(false)} onDone={() => { setCopyProfile(false); reloadPolicies(); }} />}
    </>
  );
}

function AddSlot({ p, modalities, onClose, onDone }: { p: Policy; modalities: Modality[]; onClose: () => void; onDone: () => void }) {
  const act = useAction();
  const [days, setDays] = useState<number[]>([1]);
  const [start, setStart] = useState("08:00");
  const [end, setEnd] = useState("10:00");
  const [kind, setKind] = useState<Slot["slot_kind"]>("teaching");
  const [label, setLabel] = useState("");
  const [allowed, setAllowed] = useState<string[]>([]);
  const bad = end <= start;
  return (
    <Modal open onClose={onClose} title="Nouveau créneau"
      footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={act.busy || bad || days.length === 0} onClick={() => act.run(async () => {
        for (const d of days) await api("calendar-slots", "POST", { policy: p.id, weekday: d, start_time: start, end_time: end, slot_kind: kind, label: label.trim() || null, modalities: kind === "teaching" ? allowed : [] });
        showToast(days.length > 1 ? `${days.length} créneaux ajoutés.` : "Créneau ajouté."); onDone();
      })}>Ajouter</Button></>}>
      <div className="space-y-4">
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-semibold text-ink">Jours</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {DAYS.map((d, i) => <Checkbox key={d} label={d} checked={days.includes(i + 1)} onChange={(on) => setDays((prev) => (on ? [...prev, i + 1] : prev.filter((x) => x !== i + 1)))} />)}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Début" htmlFor="ss" required><input id="ss" type="time" step={900} className={inputClass} value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="Fin" htmlFor="se" required error={bad ? "La fin doit suivre le début." : ""}><input id="se" type="time" step={900} className={inputClass} value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
        </div>
        {kind === "teaching" && <fieldset><legend className="mb-1.5 text-[13px] font-semibold text-ink">Modalités autorisées <span className="font-normal text-muted">(aucune = toutes)</span></legend><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{modalities.map((m) => <Checkbox key={m.id} label={m.code} checked={allowed.includes(m.id)} onChange={(on) => setAllowed((x) => on ? [...x, m.id] : x.filter((id) => id !== m.id))} />)}</div></fieldset>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nature" htmlFor="sk"><Select id="sk" value={kind} onChange={(e) => setKind(e.target.value as Slot["slot_kind"])}><option value="teaching">Cours</option><option value="break">Pause</option><option value="closed">Fermé</option></Select></Field>
          <Field label="Libellé" htmlFor="sl" optional><input id="sl" className={inputClass} maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} /></Field>
        </div>
      </div>
    </Modal>
  );
}

function LegalHolidays({ p, existing, onClose, onDone }: { p: Policy; existing: Exception[]; onClose: () => void; onDone: () => void }) {
  const act = useAction();
  const years = useApi<{ id: string; code: string; starts_on: string; ends_on: string }[]>("academic-years", true);
  const now = today(p.timezone);
  const list = [...(years.data ?? [])].sort((a, b) => b.starts_on.localeCompare(a.starts_on));
  const [picked, setPicked] = useState("");
  const year = list.find((y) => y.id === picked) ?? list.find((y) => y.starts_on <= now && now <= y.ends_on) ?? list[0];
  const [flip, setFlip] = useState<Set<string>>(new Set());
  const from = year?.starts_on ?? `${now.slice(0, 4)}-01-01`, to = year?.ends_on ?? `${now.slice(0, 4)}-12-31`;
  const days = holidays(from, to).map((h) => {
    const start = instant(h.date, "00:00", p.timezone), end = instant(addDays(h.date, 1), "00:00", p.timezone);
    const known = existing.some((x) => x.kind !== "opening" && Date.parse(x.starts_at) <= Date.parse(start) && Date.parse(x.ends_at) >= Date.parse(end));
    // une date estimée n'est jamais cochée d'office
    return { ...h, start, end, known, on: !known && (flip.has(h.date) ? !!h.estimated : !h.estimated) };
  });
  const chosen = days.filter((d) => d.on);
  return (
    <Modal open onClose={onClose} title="Jours fériés du Cameroun" description="Décochez ce que votre établissement n'observe pas."
      footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={act.busy || !chosen.length || years.loading} onClick={() => act.run(async () => {
        for (const d of chosen) await api("calendar-exceptions", "POST", { policy: p.id, kind: "holiday", starts_at: d.start, ends_at: d.end, reason: d.name });
        showToast(`${chosen.length} jour${chosen.length > 1 ? "s" : ""} férié${chosen.length > 1 ? "s" : ""} ajouté${chosen.length > 1 ? "s" : ""}.`); onDone();
      })}>Ajouter {chosen.length} jour{chosen.length > 1 ? "s" : ""}</Button></>}>
      <div className="space-y-3">
        {list.length > 1 && <Field label="Année scolaire" htmlFor="hy"><Select id="hy" value={year?.id ?? ""} onChange={(e) => { setPicked(e.target.value); setFlip(new Set()); }}>{list.map((y) => <option key={y.id} value={y.id}>{y.code}</option>)}</Select></Field>}
        <ul className="divide-y divide-line rounded-lg border border-line">
          {days.map((d) => (
            <li key={d.date + d.name} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
              <Checkbox checked={d.known || d.on} disabled={d.known} onChange={() => setFlip((s) => { const n = new Set(s); if (!n.delete(d.date)) n.add(d.date); return n; })} label={d.name} />
              <span className="flex items-center gap-2 text-muted">{longDate(d.date)} {d.date.slice(0, 4)}{d.known ? <Badge tone="green">Déjà saisi</Badge> : d.estimated && <Badge tone="orange">Date estimée</Badge>}</span>
            </li>
          ))}
        </ul>
        <p className="text-[13px] text-muted">Les dates des fêtes musulmanes sont annoncées officiellement peu avant : confirmez-les avant de les cocher.</p>
      </div>
    </Modal>
  );
}

function AddException({ p, onClose, onDone }: { p: Policy; onClose: () => void; onDone: () => void }) {
  const act = useAction();
  const [kind, setKind] = useState<Exception["kind"]>("holiday");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const last = to || from;
  const bad = from && last < from;
  return (
    <Modal open onClose={onClose} title="Ajouter une exception"
      footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={act.busy || !from || !!bad} onClick={() => act.run(async () => {
        // journées entières, dans le fuseau du calendrier : de 0 h le premier jour à 0 h le lendemain du dernier
        await api("calendar-exceptions", "POST", { policy: p.id, kind, starts_at: instant(from, "00:00", p.timezone), ends_at: instant(addDays(last, 1), "00:00", p.timezone), reason: reason.trim() || null });
        showToast("Exception ajoutée."); onDone();
      })}>Ajouter</Button></>}>
      <div className="space-y-4">
        <Field label="Nature" htmlFor="xk"><Select id="xk" value={kind} onChange={(e) => setKind(e.target.value as Exception["kind"])}>{Object.entries(XKIND).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Du" htmlFor="xf" required><input id="xf" type="date" className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Au" htmlFor="xt" optional hint="Vide : un seul jour." error={bad ? "Avant la date de début." : ""}><input id="xt" type="date" className={inputClass} value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
        <Field label="Motif" htmlFor="xr" optional><input id="xr" className={inputClass} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex. Fête de l'Unité" /></Field>
      </div>
    </Modal>
  );
}

function CreatePolicy({ programs, onClose, onDone }: { programs: Program[]; onClose: () => void; onDone: () => void }) {
  const { me } = useSession();
  const act = useAction();
  const nodes = useApi<{ id: string; is_root: boolean }[]>("nodes?is_root=true", true);
  const [name, setName] = useState("Calendrier général");
  const [from, setFrom] = useState("");
  const [selectedPrograms, setSelectedPrograms] = useState<string[]>([]);
  const root = nodes.data?.[0]?.id;
  return (
    <Modal open onClose={onClose} size="sm" title="Créer le calendrier"
      footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={act.busy || !name.trim() || !from || !root} onClick={() => act.run(async () => {
        // rattaché à la racine : c'est le calendrier que lit le moteur de planification
        await api("calendars", "POST", { name: name.trim(), valid_from: from, timezone: me?.timezone ?? "Africa/Douala", scope_node: root, priority: 0, programs: selectedPrograms });
        showToast("Calendrier créé. Ajoutez ses créneaux."); onDone();
      })}>Créer</Button></>}>
      <div className="space-y-4">
        <Field label="Nom" htmlFor="pn" required><input id="pn" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Valable à partir du" htmlFor="pf" required><input id="pf" type="date" className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <fieldset><legend className="mb-1.5 text-[13px] font-semibold text-ink">Programmes concernés <span className="font-normal text-muted">(aucun = profil général)</span></legend><div className="space-y-2">{programs.map((p) => <Checkbox key={p.id} label={`${p.code} · ${p.name}`} checked={selectedPrograms.includes(p.id)} onChange={(on) => setSelectedPrograms((x) => on ? [...x, p.id] : x.filter((id) => id !== p.id))} />)}</div></fieldset>
      </div>
    </Modal>
  );
}

function CopyProfile({ source, slots, programs, onClose, onDone }: { source: Policy; slots: Slot[]; programs: Program[]; onClose: () => void; onDone: () => void }) {
  const act = useAction();
  const [name, setName] = useState(`${source.name} — copie`);
  const [program, setProgram] = useState("");
  return <Modal open onClose={onClose} title="Copier le profil scolaire" footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={act.busy || !name.trim() || !program} onClick={() => act.run(async () => {
    const made = await api<Policy>("calendars", "POST", { name: name.trim(), scope_node: source.scope_node, site: source.site, valid_from: source.valid_from, valid_to: source.valid_to, timezone: source.timezone, priority: source.priority, programs: [program] });
    for (const s of slots) await api("calendar-slots", "POST", { policy: made.id, weekday: s.weekday, start_time: hm(s.start_time), end_time: hm(s.end_time), slot_kind: s.slot_kind, label: s.label, modalities: s.modalities });
    showToast("Profil copié. La nouvelle configuration est maintenant indépendante."); onDone();
  })}>Créer la copie</Button></>}><div className="space-y-4"><Field label="Nom du nouveau profil" htmlFor="cpn" required><input id="cpn" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} /></Field><Field label="Programme destinataire" htmlFor="cpp" required><Select id="cpp" value={program} onChange={(e) => setProgram(e.target.value)}><option value="">Choisir…</option>{programs.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</Select></Field><Callout tone="green" title="Copie indépendante">Les jours, heures, pauses et modalités sont reproduits. Modifier cette copie n’altérera pas le profil d’origine.</Callout></div></Modal>;
}
