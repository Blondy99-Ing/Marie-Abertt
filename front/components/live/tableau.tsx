"use client";

/* Accueil par profil : quatre chiffres au plus, chacun ouvre la liste à traiter. */

import { ArrowRight, BookOpen, CalendarClock, CalendarX, ChevronRight, CircleCheck, ClipboardCheck, ClipboardList, Clock, DoorOpen, Gauge, Inbox, Send, TriangleAlert, UserCheck, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Button, ButtonLink, Card, CardHeader, Field, IconTile, Modal, Select, Tabs } from "@/components/ui";
import { api } from "@/lib/api";
import { can, useSession, type Me } from "@/lib/session";
import { hours, local, longDate, monday } from "@/lib/time";
import { rememberCampaign, useApi } from "@/lib/use-api";
import { Failure, Loading } from "./common";

export type View = "direction" | "planning" | "unit";
interface Row { title: string; detail: string; date: string | null }
interface List { value: number; items: Row[] }
interface Direction { published: boolean; done: { value: number | null; done: number; planned: number; unmarked: number; items: Row[] }; lost: List; attendance: { value: number | null; present: number; marked: number }; to_publish: List; cohorts: { label: string; done: number; planned: number; value: number | null }[] }
interface Planning { ready: { value: number | null; ready: number; total: number; items: Row[] }; unplaced: { value: number; need: number; count: number; outside: number; items: Row[] }; changes: List & { to_prepare: number }; campaigns: { id: string; name: string }[] }
interface Unit { missing: List; over: List & { teachers: number }; rooms: { value: number | null; rooms: number; unused: number; items: Row[] }; lost: List }
interface Answer { view: View; period: { id: string; name: string; started: boolean } | null; periods: { id: string; name: string }[]; data: unknown }

const VIEWS: { id: View; label: string; perms: string[] }[] = [
  { id: "direction", label: "Direction", perms: ["planning.publish", "timetable.read"] },
  { id: "planning", label: "Planification", perms: ["planning.manage"] },
  { id: "unit", label: "Équipe et salles", perms: ["assignments.manage", "resources.read"] },
];
export const viewsOf = (me: Me | null) => VIEWS.filter((v) => v.perms.every((p) => can(me, p)));

const n = (x: number, one: string, many = `${one}s`) => `${x} ${x > 1 ? many : one}`;

type Tone = "blue" | "green" | "violet" | "orange" | "red" | "gray";
interface Detail { title: string; text?: string; items: Row[]; total: number; empty: string; link?: { href: string; label: string } }

function Metric({ icon, tone, value, label, note, onOpen }: { icon: LucideIcon; tone: Tone; value: string; label: string; note?: ReactNode; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="flex w-full cursor-pointer items-center gap-4 rounded-xl border border-line bg-white p-4 text-left shadow-card transition-[border-color,box-shadow] duration-200 hover:border-brand-200 hover:shadow-raised">
      <IconTile icon={icon} tone={tone} size="lg" />
      <span className="min-w-0 flex-1">
        <span className="block text-2xl font-extrabold leading-none tracking-tight text-ink tabular-nums">{value}</span>
        <span className="mt-1.5 block text-sm font-semibold text-ink">{label}</span>
        {note && <span className="mt-0.5 block text-[13px] text-muted">{note}</span>}
      </span>
      <ChevronRight aria-hidden className="mt-1 size-4 shrink-0 self-start text-muted" />
    </button>
  );
}

export function Tableau({ view, onView }: { view: View; onView: (v: View) => void }) {
  const { me } = useSession();
  const [period, setPeriod] = useState("");
  const [open, setOpen] = useState<Detail | null>(null);
  const got = useApi<Answer>(`dashboard?view=${view}${period ? `&period=${period}` : ""}`);
  const views = viewsOf(me);
  const a = got.data?.view === view ? got.data : null;
  const props = { show: setOpen, period: a?.period?.id ?? "", started: a?.period?.started ?? false };
  return (
    <section aria-label="Indicateurs" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        {views.length > 1 ? <Tabs label="Point de vue" value={view} onChange={(v) => onView(v as View)} tabs={views.map((v) => ({ id: v.id, label: v.label }))} /> : <h2 className="text-lg font-bold text-ink">{a?.period?.name ?? "Indicateurs"}</h2>}
        {a && a.periods.length > 1 && (
          <Field label="Période" htmlFor="kp" className="w-60">
            <Select id="kp" value={a.period?.id ?? ""} onChange={(e) => setPeriod(e.target.value)}>{a.periods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
          </Field>
        )}
      </div>
      {got.error && <Failure error={got.error} retry={got.reload} />}
      {!a && !got.error && <Loading label="Calcul des indicateurs…" />}
      {a && !a.data && <Card className="p-5"><p className="text-sm text-muted">Les indicateurs apparaîtront dès qu&apos;une année scolaire et ses périodes seront créées.</p></Card>}
      {a?.data && view === "direction" ? <DirectionView d={a.data as Direction} {...props} /> : null}
      {a?.data && view === "planning" ? <PlanningView d={a.data as Planning} {...props} /> : null}
      {a?.data && view === "unit" ? <UnitView d={a.data as Unit} {...props} /> : null}
      {open && <Details d={open} tz={me!.timezone} onClose={() => setOpen(null)} />}
    </section>
  );
}

interface P { show: (d: Detail) => void; period: string; started: boolean }
const Grid = ({ children }: { children: ReactNode }) => <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{children}</div>;
const lostDetail = (l: List): Detail => ({ title: "Cours à rattraper", text: "Annulés ou non faits, sans séance de rattrapage. Ouvrez une ligne pour voir sa semaine.", items: l.items, total: l.value, empty: "Aucun cours à rattraper sur cette période." });

function DirectionView({ d, show, started }: P & { d: Direction }) {
  const none = !d.published ? "aucun emploi du temps publié" : !started ? "la période n'a pas commencé" : "aucune séance passée";
  return (
    <>
      <Grid>
        <Metric icon={Clock} tone="blue" value={d.done.value === null ? "–" : `${d.done.value} %`} label="Heures de cours faites" note={d.done.value === null ? none : <>{hours(d.done.done)} sur {hours(d.done.planned)} prévues{d.done.unmarked > 0 && <span className="block font-semibold text-amber-700">{n(d.done.unmarked, "séance")} à confirmer</span>}</>}
          onOpen={() => show({ title: "Séances passées à confirmer", text: "Personne n'a encore indiqué si elles ont eu lieu : elles ne comptent pas comme faites. Ouvrez une ligne pour voir sa semaine.", items: d.done.items, total: d.done.unmarked, empty: "Toutes les séances passées sont confirmées." })} />
        <Metric icon={CalendarX} tone={d.lost.value ? "red" : "green"} value={String(d.lost.value)} label="Cours à rattraper" note="annulés ou non faits" onOpen={() => show(lostDetail(d.lost))} />
        <Metric icon={UserCheck} tone="violet" value={d.attendance.value === null ? "–" : `${d.attendance.value} %`} label="Présence des étudiants" note={d.attendance.marked ? `sur ${n(d.attendance.marked, "pointage")}` : "aucun appel enregistré"}
          onOpen={() => show({ title: "Présence des étudiants", text: d.attendance.marked ? `${n(d.attendance.present, "présence")} et ${n(d.attendance.marked - d.attendance.present, "absence")} relevées par les enseignants sur la période.` : "Les enseignants font l'appel depuis leur téléphone. Le taux apparaîtra dès le premier appel.", items: [], total: 0, empty: "" })} />
        <Metric icon={Send} tone={d.to_publish.value ? "orange" : "green"} value={String(d.to_publish.value)} label="Emplois du temps à publier" note={d.to_publish.value ? "approuvés, en attente" : "rien en attente"}
          onOpen={() => show({ title: "Emplois du temps à publier", text: "Approuvés, toutes périodes confondues. Personne ne les voit tant qu'ils ne sont pas publiés.", items: d.to_publish.items, total: d.to_publish.value, empty: "Aucun emploi du temps n'attend d'être publié.", link: { href: "/planification/publication/", label: "Ouvrir la publication" } })} />
      </Grid>
      {d.cohorts.length > 0 && (
        <Card>
          <CardHeader icon={BookOpen} title="Avancement par promotion" subtitle="Heures faites, sur toutes les heures publiées de la période." />
          <ul className="divide-y divide-line">
            {d.cohorts.map((c) => (
              <li key={c.label} className="px-5 py-3">
                <div className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 truncate font-semibold text-ink">{c.label}</span><span className="shrink-0 tabular-nums text-muted">{hours(c.done)} / {hours(c.planned)} · <span className="font-bold text-ink">{c.value ?? 0} %</span></span></div>
                <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface"><div className="h-full rounded-full bg-brand-600" style={{ width: `${c.value ?? 0}%` }} /></div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function PlanningView({ d, show, period }: P & { d: Planning }) {
  // le diagnostic de chaque campagne arrive après les autres chiffres, sans les retarder
  const key = d.campaigns.map((c) => c.id).join();
  const [diag, setDiag] = useState<{ key: string; rows: Row[]; total: number; failed: number } | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all(d.campaigns.map((c) => api<{ blocking: number }>(`campaigns/${c.id}/diagnostic`).then((x) => x.blocking, () => null))).then((xs) => {
      if (live) setDiag({ key, total: xs.reduce<number>((s, x) => s + (x ?? 0), 0), failed: xs.filter((x) => x === null).length, rows: d.campaigns.flatMap((c, i) => (xs[i] === 0 ? [] : [{ title: c.name, detail: xs[i] === null ? "diagnostic impossible" : n(xs[i]!, "point bloquant", "points bloquants"), date: null }])) });
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const g = diag?.key === key ? diag : null;
  const bad = Boolean(g && (g.total || g.failed));
  // les écrans de planification s'ouvrent sur une campagne de cette période
  const follow = () => { if (d.campaigns.length) rememberCampaign((d.campaigns.find((c) => g?.rows.some((r) => r.title === c.name)) ?? d.campaigns[0]).id); };
  return (
    <Grid>
      <Metric icon={ClipboardCheck} tone={d.ready.value === 100 ? "green" : "orange"} value={d.ready.value === null ? "–" : `${d.ready.value} %`} label="Cours prêts à planifier" note={d.ready.total ? `${d.ready.ready} sur ${d.ready.total}` : "aucun cours sur cette période"}
        onOpen={() => show({ title: "Cours pas encore prêts", text: "Un cours est prêt quand toutes ses heures ont un enseignant confirmé.", items: d.ready.items, total: d.ready.total - d.ready.ready, empty: d.ready.total ? "Tous les cours sont prêts." : "Aucun cours à planifier sur cette période.", link: { href: `/ressources/affectations/?periode=${period}`, label: "Ouvrir les affectations" } })} />
      <Metric icon={TriangleAlert} tone={!d.campaigns.length ? "gray" : !g ? "gray" : bad ? "red" : "green"} value={!d.campaigns.length ? "–" : !g ? "…" : g.failed && !g.total ? "?" : String(g.total)} label="Points bloquants" note={!d.campaigns.length ? "aucune campagne" : !g ? "diagnostic en cours" : g.failed ? `${n(g.failed, "diagnostic")} impossible${g.failed > 1 ? "s" : ""}` : `sur ${n(d.campaigns.length, "campagne")}`}
        onOpen={() => { follow(); show({ title: "Points bloquants", text: d.campaigns.length ? "Ils empêchent de calculer un emploi du temps complet." : "Créez une campagne pour cette période : son diagnostic s'affichera ici.", items: g?.rows ?? [], total: g?.rows.length ?? 0, empty: !d.campaigns.length ? "" : g ? "Rien ne bloque le calcul." : "Diagnostic en cours…", link: d.campaigns.length ? { href: "/planification/diagnostic/", label: "Ouvrir le diagnostic" } : { href: "/planification/campagne/", label: "Ouvrir les campagnes" } }); }} />
      <Metric icon={CalendarClock} tone={d.unplaced.value ? "orange" : "green"} value={d.unplaced.need ? hours(d.unplaced.value) : "–"} label="Heures non placées" note={!d.unplaced.need ? "aucun cours sur cette période" : <>sur {hours(d.unplaced.need)} à planifier{d.unplaced.outside > 0 && <span className="block font-semibold text-amber-700">{d.unplaced.outside} cours hors campagne</span>}</>}
        onOpen={() => { follow(); show({ title: "Heures non placées", text: d.unplaced.outside ? "Les cours qui ne sont dans aucune campagne ne seront jamais calculés : ajoutez leur promotion à une campagne." : "Absentes de l'emploi du temps publié ou, à défaut, de la version la plus avancée.", items: d.unplaced.items, total: d.unplaced.count, empty: "Toutes les heures sont placées.", link: d.unplaced.outside ? { href: "/planification/campagne/", label: "Ouvrir les campagnes" } : { href: "/planification/propositions/", label: "Ouvrir les propositions" } }); }} />
      <Metric icon={Inbox} tone={d.changes.to_prepare ? "orange" : d.changes.value ? "blue" : "green"} value={String(d.changes.value)} label="Demandes de changement" note={d.changes.to_prepare ? `${d.changes.to_prepare} à intégrer` : d.changes.value ? "en cours" : "rien en attente"}
        onOpen={() => show({ title: "Demandes de changement", text: "Toutes périodes confondues.", items: d.changes.items, total: d.changes.value, empty: "Aucune demande en cours.", link: { href: "/exploitation/changements/", label: "Ouvrir les demandes" } })} />
    </Grid>
  );
}

function UnitView({ d, show, period }: P & { d: Unit }) {
  return (
    <Grid>
      <Metric icon={ClipboardList} tone={d.missing.value ? "red" : "green"} value={String(d.missing.value)} label="Cours sans enseignant" note="à affecter avant le calcul"
        onOpen={() => show({ title: "Cours sans enseignant", items: d.missing.items, total: d.missing.value, empty: "Tous les cours ont un enseignant.", link: { href: `/ressources/affectations/?periode=${period}&manquants=1`, label: "Choisir les enseignants" } })} />
      <Metric icon={Gauge} tone={d.over.value ? "orange" : "green"} value={String(d.over.value)} label="Enseignants surchargés" note={`sur ${d.over.teachers} avec une charge fixée`}
        onOpen={() => show({ title: "Enseignants surchargés", text: "Leur moyenne par semaine dépasse le maximum indiqué dans leur fiche, toutes unités confondues.", items: d.over.items, total: d.over.value, empty: "Personne ne dépasse son maximum.", link: { href: `/ressources/enseignants/?periode=${period}`, label: "Ouvrir les enseignants" } })} />
      <Metric icon={DoorOpen} tone="violet" value={d.rooms.value === null ? "–" : `${d.rooms.value} %`} label="Occupation des salles" note={d.rooms.value === null ? "aucun emploi du temps publié" : d.rooms.unused ? `${n(d.rooms.unused, "salle")} jamais utilisée${d.rooms.unused > 1 ? "s" : ""}` : `sur ${n(d.rooms.rooms, "salle")}`}
        onOpen={() => show({ title: "Occupation des salles", text: "Heures publiées, rapportées aux heures d'ouverture de toute la période.", items: d.rooms.value === null ? [] : d.rooms.items, total: d.rooms.value === null ? 0 : d.rooms.rooms, empty: "Le taux apparaîtra dès qu'un emploi du temps sera publié sur cette période.", link: { href: "/configuration/infrastructures/", label: "Ouvrir les infrastructures" } })} />
      <Metric icon={CalendarX} tone={d.lost.value ? "red" : "green"} value={String(d.lost.value)} label="Cours à rattraper" note="annulés ou non faits" onOpen={() => show(lostDetail(d.lost))} />
    </Grid>
  );
}

function Details({ d, tz, onClose }: { d: Detail; tz: string; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} size="lg" title={d.title} description={d.text} footer={<><Button onClick={onClose}>Fermer</Button>{d.link && <ButtonLink href={d.link.href} variant="primary" iconRight={ArrowRight}>{d.link.label}</ButtonLink>}</>}>
      {d.items.length === 0 ? d.empty && <p className="flex items-center gap-2 text-sm text-ink"><CircleCheck aria-hidden className="size-5 shrink-0 text-emerald-600" />{d.empty}</p> : (
        <ul className="-my-2 divide-y divide-line">
          {d.items.map((r, i) => {
            const at = r.date ? local(r.date, tz) : null;
            const body = <><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-ink">{r.title}</span><span className="block text-[13px] text-muted">{r.detail}</span></span>{at && <span className="shrink-0 text-right text-[13px] tabular-nums text-muted">{longDate(at.date)}<span className="block">{at.time}</span></span>}</>;
            return <li key={i}>{at ? <Link href={`/exploitation/suivi/?semaine=${monday(at.date)}`} className="-mx-2 flex items-center gap-4 rounded-lg px-2 py-2.5 hover:bg-brand-50/70">{body}</Link> : <div className="flex items-center gap-4 py-2.5">{body}</div>}</li>;
          })}
        </ul>
      )}
      {d.total > d.items.length && d.items.length > 0 && <p className="mt-4 text-[13px] text-muted">Les {d.items.length} premières lignes sur {d.total}.</p>}
    </Modal>
  );
}
