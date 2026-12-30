"use client";

/* Demandes de changement : demander, décider, intégrer à une nouvelle version, suivre jusqu'à la publication. */

import { ArrowLeft, ArrowRight, CalendarClock, CalendarPlus, CalendarX, Check, CircleCheck, DoorOpen, GitBranch, Inbox, Plus, Send, TriangleAlert, Undo2, UserRound, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Badge, Button, Callout, Card, CardHeader, ChoiceCard, EmptyState, Field, IconTile, Modal, PageHeader, Select, Tabs, inputClass, type Tone } from "@/components/ui";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { can, useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { addDays, local, longDate, shortDate, today } from "@/lib/time";
import { rememberCampaign, useAction, useApi } from "@/lib/use-api";
import { CONFLICT, Failure, Loading, StateBadge, type Occurrence } from "./common";

type Kind = "move" | "cancel" | "replace" | "makeup" | "add";
type Stage = "submitted" | "rejected" | "withdrawn" | "to_prepare" | "draft" | "review" | "to_publish" | "refused" | "applied";
interface Problem { id: string; code: string; subject: string | null; resource: string | null; starts_at: string | null }
export interface Change {
  id: string;
  kind: Kind;
  reason: string;
  proposed: { starts_at?: string; ends_at?: string; room?: string; teacher?: string };
  stage: Stage;
  created_at: string;
  mine: boolean;
  snapshot: { course?: string; modality?: string; groups?: string[]; starts_at?: string | null; ends_at?: string | null; rooms?: string[]; teachers?: string[]; by?: string; proposed?: { room?: string; teacher?: string } };
  campaign: { id: string; name: string };
  version: { id: string; no: number; state: string; errors: Problem[] | null } | null;
  decide: string | null;
  can_prepare: boolean;
  can_withdraw: boolean;
  steps: { decision: "pending" | "approved" | "rejected"; comment: string | null }[];
}

const KIND: Record<Kind, [string, LucideIcon, Tone]> = {
  move: ["Déplacer", CalendarClock, "blue"],
  cancel: ["Annuler", CalendarX, "red"],
  replace: ["Remplacer", DoorOpen, "violet"],
  makeup: ["Rattraper", CalendarPlus, "green"],
  add: ["Ajouter", CalendarPlus, "green"],
};
const kindOf = (c: Change): [string, LucideIcon, Tone] => (c.kind !== "replace" ? KIND[c.kind] : c.proposed.teacher ? ["Remplacer l'enseignant", UserRound, "violet"] : ["Changer de salle", DoorOpen, "violet"]);
const n = (x: number, one: string, many = `${one}s`) => `${x} ${x > 1 ? many : one}`;

function stageOf(c: Change): [string, Tone] {
  const v = c.version ? `version ${c.version.no}` : "";
  switch (c.stage) {
    case "submitted": return ["Attend l'accord du responsable pédagogique", "orange"];
    case "to_prepare": return ["Accordée, à intégrer par le planificateur", "violet"];
    case "draft": return [`En préparation, ${v}`, "blue"];
    case "review": return [`En validation, ${v}`, "blue"];
    case "to_publish": return [`Prête à publier, ${v}`, "violet"];
    case "refused": return [`${v[0]?.toUpperCase()}${v.slice(1)} refusée, à reprendre`, "red"];
    case "applied": return ["Publiée", "green"];
    case "rejected": return ["Refusée", "red"];
    default: return ["Retirée", "gray"];
  }
}

const CLOSED: Stage[] = ["applied", "rejected", "withdrawn"];

export function LiveChangements() {
  const { me } = useSession();
  const list = useApi<Change[]>("change-requests");
  const [tab, setTab] = useState("open");
  const [asking, setAsking] = useState(false);
  const all = list.data ?? [];
  const open = all.filter((c) => !CLOSED.includes(c.stage));
  const closed = all.filter((c) => CLOSED.includes(c.stage));
  const todo = open.filter((c) => c.decide);
  const rest = open.filter((c) => !c.decide);
  const reload = list.reload;
  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <PageHeader
        icon={Inbox}
        title="Demandes de changement"
        subtitle="Déplacer, annuler ou rattraper un cours déjà publié."
        actions={can(me, "changes.request") && <Button variant="primary" icon={Plus} onClick={() => setAsking(true)}>Nouvelle demande</Button>}
      />
      {list.error && <Failure error={list.error} retry={reload} />}
      {list.loading && !list.data && <Loading />}
      {list.data && (
        <>
          <Tabs label="Demandes" value={tab} onChange={setTab} tabs={[{ id: "open", label: "En cours", count: open.length }, { id: "closed", label: "Terminées", count: closed.length }]} />
          {tab === "open" && (
            <>
              {todo.length > 0 && <List title={`${n(todo.length, "demande")} ${todo.length > 1 ? "attendent" : "attend"} votre décision`} items={todo} onDone={reload} />}
              <Batches items={open} onDone={reload} />
              {rest.length > 0 && <List title={todo.length ? "Les autres demandes en cours" : "Demandes en cours"} items={rest} onDone={reload} />}
              {open.length === 0 && <EmptyState icon={CircleCheck} title="Aucune demande en cours" text="Les nouvelles demandes des enseignants arrivent ici." />}
            </>
          )}
          {tab === "closed" && (closed.length ? <List title="Demandes terminées" items={closed} onDone={reload} /> : <EmptyState icon={Inbox} title="Aucune demande terminée" text="Les demandes publiées, refusées ou retirées restent visibles ici." />)}
        </>
      )}
      {asking && <AskChange onClose={() => setAsking(false)} onDone={() => (setAsking(false), reload())} />}
    </div>
  );
}

/** Espace enseignant : ses propres demandes. */
export function MyChanges() {
  const list = useApi<Change[]>("change-requests");
  const [asking, setAsking] = useState(false);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Une demande change le planning seulement après accord et publication.</p>
        <Button variant="primary" icon={Plus} onClick={() => setAsking(true)}>Nouvelle demande</Button>
      </div>
      {list.error && <Failure error={list.error} retry={list.reload} />}
      {list.loading && !list.data && <Loading />}
      {list.data && (list.data.length ? <List title="Mes demandes" items={list.data} onDone={list.reload} /> : <EmptyState icon={Inbox} title="Aucune demande" text="Choisissez un cours à déplacer, à annuler ou à rattraper." />)}
      {asking && <AskChange onClose={() => setAsking(false)} onDone={() => (setAsking(false), list.reload())} />}
    </div>
  );
}

function List({ title, items, onDone }: { title: string; items: Change[]; onDone: () => void }) {
  return (
    <Card>
      <CardHeader title={title} />
      <ul className="divide-y divide-line">{items.map((c) => <Item key={c.id} c={c} onDone={onDone} />)}</ul>
    </Card>
  );
}

function Item({ c, onDone }: { c: Change; onDone: () => void }) {
  const tz = useSession().me!.timezone;
  const act = useAction();
  const [refusing, setRefusing] = useState(false);
  const [label, icon, tone] = kindOf(c);
  const [stage, stageTone] = stageOf(c);
  const s = c.snapshot;
  const when = (iso?: string | null) => (iso ? `${shortDate(local(iso, tz).date)} à ${local(iso, tz).time}` : null);
  // un remplacement garde l'horaire : seul ce qui change est barré
  const kept = c.kind === "replace" ? when(s.starts_at) : null;
  const before = (kept ? [c.proposed.room && s.rooms?.join(", "), c.proposed.teacher && s.teachers?.join(", ")] : [when(s.starts_at), s.rooms?.join(", ")]).filter(Boolean).join(" · ");
  const after = [when(c.proposed.starts_at), s.proposed?.room, c.kind === "replace" ? s.proposed?.teacher : null].filter(Boolean).join(" · ");
  const refusal = c.steps.find((x) => x.decision === "rejected")?.comment;
  const decide = (decision: "approved" | "rejected", comment = "") =>
    act.run(async () => {
      await api(`approval-steps/${c.decide}/decide`, "POST", { decision, comment });
      showToast(decision === "approved" ? "Demande accordée. Le planificateur peut l'intégrer." : "Demande refusée.", decision === "approved" ? "success" : "info");
      setRefusing(false);
      onDone();
    });
  return (
    <li className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-start">
      <IconTile icon={icon} tone={tone} />
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-bold text-ink">{label} : {s.course ?? "séance"}{s.modality ? ` (${s.modality})` : ""}</span><Badge tone={stageTone}>{stage}</Badge></p>
        <p className="flex flex-wrap items-center gap-x-2 text-sm">
          {kept && <span className="tabular-nums text-ink">{kept}</span>}
          {before && <span className={cn("tabular-nums", after || c.kind === "cancel" ? "text-muted line-through" : "text-ink")}>{before}</span>}
          {after && <><ArrowRight aria-label="devient" className="size-4 shrink-0 text-muted" /><span className="font-semibold tabular-nums text-ink">{after}</span></>}
        </p>
        <p className="text-sm text-ink">« {c.reason} »</p>
        <p className="text-[13px] text-muted">{[s.by, s.groups?.filter(Boolean).join(", "), `demandé le ${shortDate(local(c.created_at, tz).date).replace(/^\S+\s/, "")}`].filter(Boolean).join(" · ")}</p>
        {refusal && <p className="text-sm font-semibold text-red-700">Motif du refus : {refusal}</p>}
      </div>
      {(c.decide || c.can_withdraw) && (
        <div className="flex shrink-0 flex-wrap gap-2">
          {c.decide && <><Button size="sm" variant="success" icon={Check} disabled={act.busy} onClick={() => decide("approved")}>Accorder</Button><Button size="sm" variant="danger" icon={X} disabled={act.busy} onClick={() => setRefusing(true)}>Refuser</Button></>}
          {c.can_withdraw && <Button size="sm" icon={Undo2} disabled={act.busy} onClick={() => act.run(async () => { await api(`change-requests/${c.id}/withdraw`, "POST", {}); showToast("Demande retirée.", "info"); onDone(); })}>Retirer</Button>}
        </div>
      )}
      {refusing && <Reason title="Refuser la demande" label="Motif, visible par le demandeur" action="Refuser" danger busy={act.busy} onClose={() => setRefusing(false)} onSend={(r) => void decide("rejected", r)} />}
    </li>
  );
}

function Reason({ title, label, action, start = "", danger = false, busy, onClose, onSend }: { title: string; label: string; action: string; start?: string; danger?: boolean; busy: boolean; onClose: () => void; onSend: (reason: string) => void }) {
  const [text, setText] = useState(start);
  return (
    <Modal open onClose={onClose} size="sm" title={title} footer={<><Button onClick={onClose}>Annuler</Button><Button variant={danger ? "danger" : "primary"} disabled={!text.trim() || busy} onClick={() => onSend(text.trim())}>{action}</Button></>}>
      <Field label={label} htmlFor="why" required><textarea id="why" rows={3} maxLength={500} className={inputClass} value={text} onChange={(e) => setText(e.target.value)} /></Field>
    </Modal>
  );
}

/** Du côté du planificateur : intégrer les demandes accordées, puis faire avancer la version qui les regroupe. */
function Batches({ items, onDone }: { items: Change[]; onDone: () => void }) {
  const act = useAction();
  const campaigns = [...new Map(items.filter((c) => c.can_prepare).map((c) => [c.campaign.id, c.campaign])).values()];
  const versions = [...new Map(items.filter((c) => c.version?.errors).map((c) => [c.version!.id, { v: c.version!, campaign: c.campaign }])).values()];
  return (
    <>
      {campaigns.map((k) => {
        const ready = items.filter((c) => c.can_prepare && c.campaign.id === k.id);
        return (
          <Callout key={k.id} tone="blue" icon={GitBranch} title={`${n(ready.length, "demande accordée", "demandes accordées")} à intégrer · ${k.name}`}>
            <p>Elles seront appliquées ensemble dans une nouvelle version. L&apos;emploi du temps publié ne change pas encore.</p>
            <Button size="sm" variant="primary" icon={GitBranch} className="mt-2" disabled={act.busy} onClick={() => act.run(async () => {
              const [v] = await api<{ no: number; conflicts: { severity: string }[] }[]>("change-requests/prepare", "POST", { ids: ready.map((c) => c.id) });
              const bad = v.conflicts.filter((x) => x.severity === "error").length;
              showToast(bad ? `Version ${v.no} préparée : ${n(bad, "point")} à régler.` : `Version ${v.no} préparée, sans conflit.`, bad ? "warning" : "success");
              onDone();
            })}>Préparer la nouvelle version</Button>
          </Callout>
        );
      })}
      {versions.map(({ v, campaign }) => <Batch key={v.id} v={v} campaign={campaign} items={items.filter((c) => c.version?.id === v.id)} onDone={onDone} />)}
    </>
  );
}

function Batch({ v, campaign, items, onDone }: { v: NonNullable<Change["version"]>; campaign: Change["campaign"]; items: Change[]; onDone: () => void }) {
  const { me } = useSession();
  const act = useAction();
  const [waiving, setWaiving] = useState<Problem | null>(null);
  const errors = v.errors ?? [];
  const manage = can(me, "planning.manage");
  const approve = can(me, "planning.approve");
  const follow = () => rememberCampaign(campaign.id);
  return (
    <Card>
      <CardHeader icon={GitBranch} title={`Version ${v.no} : ${n(items.length, "changement")}`} subtitle={campaign.name} right={<StateBadge state={v.state} />} />
      <div className="space-y-3 p-5">
        {v.state === "draft" && errors.length === 0 && <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700"><CircleCheck aria-hidden className="size-5" />Aucun conflit. La version peut être soumise à validation.</p>}
        {errors.length > 0 && (
          <ul className="space-y-2">
            {errors.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <TriangleAlert aria-hidden className="size-5 shrink-0" />
                <span className="min-w-0 flex-1"><span className="font-bold">{CONFLICT[x.code] ?? x.code}</span>{[x.subject, x.resource, x.starts_at && me ? `${shortDate(local(x.starts_at, me.timezone).date)} à ${local(x.starts_at, me.timezone).time}` : null].filter(Boolean).map((t) => ` · ${t}`)}
                  <span className="block text-[13px]">{x.code === "demand_unplaced" ? (approve ? "Des heures seront perdues. Acceptez-les ici, ou attendez un rattrapage." : "Des heures seront perdues : le responsable pédagogique doit l'accepter, ou un rattrapage doit être ajouté.") : "À corriger dans la version : autre horaire, autre salle ou autre enseignant."}</span>
                </span>
                {x.code === "demand_unplaced" && approve && <Button size="sm" disabled={act.busy} onClick={() => setWaiving(x)}>Accepter les heures perdues</Button>}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          {manage && v.state === "draft" && <Button variant="primary" icon={Send} disabled={act.busy || errors.length > 0} onClick={() => act.run(async () => { await api(`versions/${v.id}/submit`, "POST", {}); showToast("Version soumise à validation."); onDone(); })}>Soumettre à validation</Button>}
          <Link href={`/planification/propositions/?version=${v.id}`} onClick={follow} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-surface">Voir la version</Link>
          {v.state !== "draft" && <Link href="/planification/publication/" onClick={follow} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700">Validation et publication<ArrowRight aria-hidden className="size-4" /></Link>}
        </div>
      </div>
      {waiving && <Reason title="Accepter les heures perdues ?" label="Motif, conservé dans le journal" action="Accepter" start={items.find((c) => c.kind === "cancel" && waiving.subject?.startsWith(c.snapshot.course ?? "\0"))?.reason} busy={act.busy} onClose={() => setWaiving(null)} onSend={(reason) => void act.run(async () => { await api(`conflicts/${waiving.id}/waive`, "POST", { reason }); showToast("Heures perdues acceptées."); setWaiving(null); onDone(); })} />}
    </Card>
  );
}

/* ═══ Formulaire ═════════════════════════════════════════════ */

type Choice = "move" | "room" | "teacher" | "cancel" | "makeup";
interface Slot { starts_at: string; ends_at: string; outside: boolean; rooms: string[] }
interface Options { session: Occurrence | null; kinds: Choice[]; pending: boolean; until: string; slots: Slot[]; rooms: { id: string; code: string; capacity: number; free: boolean }[]; teachers: { id: string; name: string; knows: boolean; outside: boolean }[] }

const CHOICE: Record<Choice, [string, LucideIcon]> = { move: ["Déplacer", CalendarClock], room: ["Changer de salle", DoorOpen], teacher: ["Remplacer l'enseignant", UserRound], cancel: ["Annuler le cours", CalendarX], makeup: ["Rattraper", CalendarPlus] };

export function AskChange({ session, onClose, onDone }: { session?: string; onClose: () => void; onDone: () => void }) {
  const [id, setId] = useState(session ?? "");
  return id ? <AskForm key={id} session={id} onBack={session ? undefined : () => setId("")} onClose={onClose} onDone={onDone} /> : <PickSession onClose={onClose} onPick={setId} />;
}

function PickSession({ onClose, onPick }: { onClose: () => void; onPick: (id: string) => void }) {
  const tz = useSession().me!.timezone;
  const [day, setDay] = useState(today(tz));
  const [q, setQ] = useState("");
  const list = useApi<Occurrence[]>(day ? `timetable?from=${day}&to=${day}` : null);
  const next = useApi<Occurrence[]>(list.data?.length === 0 ? `timetable?from=${day}&to=${addDays(day, 28)}` : null);
  const found = (list.data ?? []).filter((o) => `${o.course} ${o.groups.map((g) => g.code).join(" ")} ${o.teachers.map((t) => t.name).join(" ")}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Modal open onClose={onClose} size="lg" title="Quel cours voulez-vous changer ?" description="Choisissez le jour prévu à l'emploi du temps publié." footer={<Button onClick={onClose}>Annuler</Button>}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Jour" htmlFor="cd"><input id="cd" type="date" className={inputClass} value={day} onChange={(e) => setDay(e.target.value)} /></Field>
          {(list.data?.length ?? 0) > 6 && <Field label="Filtrer" htmlFor="cq"><input id="cq" className={inputClass} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Matière, groupe ou enseignant" /></Field>}
        </div>
        {list.error && <Failure error={list.error} retry={list.reload} />}
        {list.loading && <Loading />}
        <ul className="space-y-2">
          {found.map((o) => (
            <li key={o.id}>
              <button type="button" onClick={() => onPick(o.session_id)} className="flex w-full cursor-pointer items-center gap-4 rounded-lg border border-line bg-white px-4 py-3 text-left hover:border-brand-200 hover:bg-brand-50/50">
                <span className="shrink-0 text-sm font-bold tabular-nums text-ink">{local(o.starts_at, tz).time}</span>
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-ink">{o.course} ({o.modality})</span><span className="block text-[13px] text-muted">{[o.groups.map((g) => g.code).join(", "), o.rooms.map((r) => r.code).join(", "), o.teachers.map((t) => t.name).join(", ")].filter(Boolean).join(" · ")}</span></span>
                {o.status === "cancelled" ? <Badge tone="red">Annulée</Badge> : o.execution_status === "not_delivered" ? <Badge tone="red">Non faite</Badge> : null}
              </button>
            </li>
          ))}
        </ul>
        {list.data && list.data.length > 0 && found.length === 0 && <p className="text-sm text-muted">Aucun cours ne correspond.</p>}
        {list.data?.length === 0 && <div className="flex flex-wrap items-center gap-3 text-sm text-muted"><p>Aucun cours publié ce jour-là.</p>{next.data?.[0] && <Button size="sm" onClick={() => setDay(local(next.data![0].starts_at, tz).date)}>Aller au {longDate(local(next.data[0].starts_at, tz).date)}</Button>}</div>}
      </div>
    </Modal>
  );
}

function AskForm({ session, onBack, onClose, onDone }: { session: string; onBack?: () => void; onClose: () => void; onDone: () => void }) {
  const tz = useSession().me!.timezone;
  const act = useAction();
  const base = useApi<Options>(`sessions/${session}/change-options`);
  const o = base.data?.session ?? null;
  const [from, setFrom] = useState("");
  const more = useApi<Options>(from ? `sessions/${session}/change-options?from=${from}` : null);
  const [picked, setPicked] = useState<Choice | null>(null);
  const kind = picked ?? base.data?.kinds[0] ?? null;
  const [slot, setSlot] = useState<Slot | null>(null);
  const [room, setRoom] = useState("");
  const [teacher, setTeacher] = useState("");
  const [reason, setReason] = useState("");
  const [now] = useState(() => Date.now());
  const page = from ? more : base;
  const timed = kind === "move" || kind === "makeup";
  const free = (base.data?.rooms ?? []).filter((r) => (timed ? slot?.rooms.includes(r.id) : r.free));
  const chosen = free.some((r) => r.id === room) ? room : timed ? (slot?.rooms[0] ?? "") : "";
  const ready = reason.trim() && (kind === "cancel" || (timed ? slot && chosen : kind === "room" ? chosen : teacher));
  const first = from || today(tz);
  const days = [...new Set((page.data?.slots ?? []).map((s) => local(s.starts_at, tz).date))];
  const send = () =>
    act.run(async () => {
      const proposed =
        kind === "move" ? { starts_at: slot!.starts_at, ...(o!.rooms.some((r) => r.id === chosen) ? {} : { room: chosen }) }
        : kind === "makeup" ? { starts_at: slot!.starts_at, ends_at: slot!.ends_at, room: chosen, teacher: (o!.teachers.find((t) => t.role === "lead") ?? o!.teachers[0]).id }
        : kind === "room" ? { room: chosen } : kind === "teacher" ? { teacher } : {};
      await api("change-requests", "POST", { kind: kind === "room" || kind === "teacher" ? "replace" : kind, session, ...(kind === "makeup" ? { demand: o!.demand_id } : {}), reason: reason.trim(), proposed });
      showToast("Demande envoyée au responsable pédagogique.");
      onDone();
    });
  let blocked: ReactNode = null;
  if (base.data?.pending) blocked = "Une demande est déjà en cours pour cette séance. Retirez-la pour en faire une autre.";
  else if (base.data && !base.data.kinds.length) blocked = o && Date.parse(o.starts_at) <= now ? "Cette séance est passée. Pour la rattraper, indiquez d'abord qu'elle n'a pas été faite, dans le suivi des cours." : "Cette séance est déjà rattrapée ou n'est plus publiée.";
  return (
    <Modal open onClose={onClose} size="lg" title="Demander un changement" description={o ? `${o.course} (${o.modality}) · ${longDate(local(o.starts_at, tz).date)} à ${local(o.starts_at, tz).time} · ${o.rooms.map((r) => r.code).join(", ") || "sans salle"}` : undefined}
      footer={<>{onBack && <Button icon={ArrowLeft} className="mr-auto" onClick={onBack}>Autre cours</Button>}<Button onClick={onClose}>Annuler</Button><Button variant="primary" icon={Send} disabled={!ready || !!blocked || act.busy} onClick={send}>Envoyer la demande</Button></>}>
      {base.error && <Failure error={base.error} retry={base.reload} />}
      {base.loading && !base.data && <Loading label="Recherche des horaires libres…" />}
      {blocked && <Callout tone="orange" icon={TriangleAlert}>{blocked}</Callout>}
      {base.data && !blocked && kind && (
        <div className="space-y-5">
          {base.data.kinds.length > 1 && (
            <fieldset><legend className="mb-2 text-sm font-semibold text-ink">Que voulez-vous faire ?</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{base.data.kinds.map((k) => <ChoiceCard key={k} name="kind" icon={CHOICE[k][1]} title={CHOICE[k][0]} selected={kind === k} onSelect={() => (setPicked(k), setRoom(""))} />)}</div>
            </fieldset>
          )}
          {timed && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-ink">Horaires où l&apos;enseignant, les étudiants et une salle sont libres</p>
                <div className="flex gap-2"><Button size="sm" icon={ArrowLeft} disabled={first <= today(tz)} onClick={() => setFrom(addDays(first, -14) <= today(tz) ? "" : addDays(first, -14))}>Avant</Button><Button size="sm" iconRight={ArrowRight} disabled={addDays(first, 14) > base.data.until} onClick={() => setFrom(addDays(first, 14))}>Après</Button></div>
              </div>
              {page.loading && !page.data && <Loading />}
              {page.error && <Failure error={page.error} retry={page.reload} />}
              {page.data && days.length === 0 && <p className="rounded-lg bg-surface px-4 py-3 text-sm text-muted">Aucun horaire libre entre le {shortDate(first)} et le {shortDate(addDays(first, 13))}. Essayez les semaines suivantes.</p>}
              <div className="space-y-2 sm:max-h-64 sm:overflow-y-auto sm:pr-1">
                {days.map((d) => (
                  <div key={d} className="flex flex-col gap-2 sm:flex-row sm:items-start">
                    <span className="w-40 shrink-0 pt-2 text-sm text-ink first-letter:uppercase">{longDate(d)}</span>
                    <span className="flex flex-wrap gap-2">
                      {page.data!.slots.filter((s) => local(s.starts_at, tz).date === d).map((s) => {
                        const on = slot?.starts_at === s.starts_at;
                        return <button key={s.starts_at} type="button" aria-pressed={on} onClick={() => (setSlot(s), setRoom(""))} className={cn("min-h-10 cursor-pointer rounded-lg border px-3 text-sm font-semibold tabular-nums", on ? "border-brand-600 bg-brand-600 text-white" : s.outside ? "border-dashed border-amber-400 bg-white text-ink hover:bg-amber-50" : "border-line bg-white text-ink hover:border-brand-200 hover:bg-brand-50")}>{local(s.starts_at, tz).time} – {local(s.ends_at, tz).time}{s.outside && <span className="sr-only"> hors disponibilités déclarées</span>}</button>;
                      })}
                    </span>
                  </div>
                ))}
              </div>
              {page.data?.slots.some((s) => s.outside) && <p className="text-[13px] text-muted">En pointillés : en dehors des disponibilités déclarées par l&apos;enseignant.</p>}
            </div>
          )}
          {((timed && slot) || kind === "room") && (
            <Field label={timed ? "Salle" : "Nouvelle salle, libre à cet horaire"} htmlFor="cr" required>
              <Select id="cr" value={chosen} onChange={(e) => setRoom(e.target.value)}>
                {!timed && <option value="">{free.length ? "Choisir…" : "Aucune autre salle libre"}</option>}
                {free.map((r) => <option key={r.id} value={r.id}>{r.code} ({r.capacity} places){o?.rooms.some((x) => x.id === r.id) ? ", salle actuelle" : ""}</option>)}
              </Select>
            </Field>
          )}
          {kind === "teacher" && (
            <Field label="Remplaçant, libre à cet horaire" htmlFor="ct" required>
              <Select id="ct" value={teacher} onChange={(e) => setTeacher(e.target.value)}>
                <option value="">{base.data.teachers.length ? "Choisir…" : "Aucun enseignant libre"}</option>
                {base.data.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}{t.knows ? ", enseigne cette matière" : ""}{t.outside ? ", hors disponibilités" : ""}</option>)}
              </Select>
            </Field>
          )}
          {kind === "cancel" && <Callout tone="orange" icon={TriangleAlert}>Les heures seront perdues tant qu&apos;un rattrapage n&apos;est pas demandé. Si vous connaissez déjà un autre horaire, choisissez plutôt « Déplacer ».</Callout>}
          <Field label="Motif" htmlFor="cm" required hint="Lu par le responsable pédagogique qui décide."><textarea id="cm" rows={2} maxLength={500} className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </div>
      )}
    </Modal>
  );
}
