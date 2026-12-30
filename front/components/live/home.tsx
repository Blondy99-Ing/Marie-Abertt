"use client";

import { ArrowRight, CalendarCheck, CalendarRange, Check, ClipboardList, Inbox, ListChecks, ListTodo, Send, UserCheck, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Badge, ButtonLink, Callout, Card, CardHeader, IconTile, PageHeader } from "@/components/ui";
import { cn } from "@/lib/cn";
import { can, useSession } from "@/lib/session";
import { useApi, useCampaign } from "@/lib/use-api";
import { CampaignBar, Loading, StateBadge, type Version } from "./common";
import type { Assignment, Availability, Demand, Teacher } from "./resources";
import { Tableau, viewsOf, type View } from "./tableau";
import { pending, type Invitation, type Member } from "./utilisateurs";
import { useState } from "react";

export function LiveHome() {
  const { me } = useSession();
  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <PageHeader icon={CalendarRange} title={me?.tenant_name ?? ""} subtitle={`Connecté : ${me?.email}`} />
      {can(me, "organization.manage") && can(me, "users.manage") && <Setup />}
      {can(me, "planning.read") ? (
        <Staff />
      ) : (
        <Card className="p-5">
          <p className="text-sm text-muted">Votre planning publié est dans « Suivi des cours ».</p>
          <ButtonLink href="/exploitation/suivi/" variant="primary" icon={CalendarCheck} className="mt-3">
            Voir mon planning
          </ButtonLink>
        </Card>
      )}
    </div>
  );
}

/** Mise en service : ce qui est fait, ce qui reste, dans l'ordre où chaque étape dépend de la précédente. */
function Setup() {
  const nodes = useApi<Array<{ is_root: boolean }>>("nodes", true);
  const rooms = useApi<unknown[]>("rooms", true);
  const versions = useApi<Array<{ status: string }>>("program-versions", true);
  const groups = useApi<Array<{ id: string }>>("atomic-groups", true);
  const demands = useApi<Demand[]>("demands", true);
  const teachers = useApi<Teacher[]>("teachers", true);
  const avail = useApi<Availability[]>("availability", true);
  const assignments = useApi<Assignment[]>("assignments", true);
  const enrollments = useApi<Array<{ atomic_group: string }>>("student-enrollments", true);
  const exceptions = useApi<unknown[]>("calendar-exceptions", true);
  const members = useApi<Member[]>("members");
  const invitations = useApi<Invitation[]>("invitations");
  const plans = useApi<Version[]>("versions", true);
  const [now] = useState(() => Date.now());
  const [all, setAll] = useState(false);
  const reads = [nodes, rooms, versions, groups, demands, teachers, avail, assignments, enrollments, exceptions, members, invitations, plans];
  if (reads.some((r) => r.error)) return null;
  if (reads.some((r) => !r.data)) return <Loading label="Lecture de l'état de la configuration…" />;

  const count = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;
  const staffed = teachers.data!.filter((t) => t.status !== "inactive");
  const free = staffed.filter((t) => avail.data!.some((a) => a.teacher === t.id && a.effect === "available")).length;
  const given = new Set(assignments.data!.filter((a) => a.status !== "replaced").map((a) => a.demand));
  const taught = demands.data!.filter((d) => given.has(d.id)).length;
  const listed = new Set(enrollments.data!.map((e) => e.atomic_group));
  const lists = groups.data!.filter((g) => listed.has(g.id)).length;
  const roles = new Set([...members.data!.filter((m) => m.status === "active").flatMap((m) => m.roles.map((r) => r.role)), ...pending(invitations.data, now).map((i) => i.role)]);
  const approvers = ["responsable", "direction"].filter((r) => roles.has(r)).length;
  const published = plans.data!.some((v) => v.state === "published");
  // rien encore : l'assistant crée la formation, sa promotion et ses besoins d'un coup
  const training = versions.data!.length || groups.data!.length ? "/configuration/pedagogie/" : "/configuration/pedagogie/nouvelle-formation/";
  const steps = [
    { title: "Organisation", text: "Départements, filières ou unités.", done: nodes.data!.some((n) => !n.is_root), info: count(nodes.data!.filter((n) => !n.is_root).length, "unité"), href: "/configuration/organisation/" },
    { title: "Bâtiments et salles", text: "Capacité et type de chaque salle.", done: rooms.data!.length > 0, info: count(rooms.data!.length, "salle"), href: "/configuration/infrastructures/" },
    { title: "Horaires, jours fériés et vacances", text: "Créneaux de cours et périodes sans cours.", done: exceptions.data!.length > 0, info: exceptions.data!.length ? count(exceptions.data!.length, "période sans cours", "périodes sans cours") : "aucun jour férié saisi", href: "/configuration/regles/" },
    { title: "Formations et matières", text: "Cursus publié, avec les heures de chaque matière.", done: versions.data!.some((v) => v.status === "published"), info: count(versions.data!.filter((v) => v.status === "published").length, "cursus publié", "cursus publiés"), href: training },
    { title: "Promotions et groupes", text: "Puis ouverture du semestre, qui crée les besoins.", done: groups.data!.length > 0 && demands.data!.length > 0, info: `${count(groups.data!.length, "groupe")}, ${count(demands.data!.length, "besoin")}`, href: training },
    { title: "Enseignants", text: "Identité, charge maximale et disponibilités.", done: staffed.length > 0 && free === staffed.length, info: staffed.length ? `${free} sur ${staffed.length} avec disponibilités` : "aucun enseignant", href: "/ressources/enseignants/" },
    { title: "Affectations", text: "Un enseignant pour chaque besoin.", done: demands.data!.length > 0 && taught === demands.data!.length, info: `${taught} sur ${demands.data!.length} besoins`, href: "/ressources/affectations/" },
    { title: "Accès de l'équipe", text: "Au moins un responsable pédagogique et une direction, pour approuver.", done: approvers === 2, info: `${approvers} sur 2 approbateurs`, href: "/configuration/utilisateurs/" },
    { title: "Étudiants", text: "La liste de chaque groupe, pour l'appel.", done: groups.data!.length > 0 && lists === groups.data!.length, info: `${lists} sur ${groups.data!.length} groupes`, href: "/ressources/etudiants/" },
    { title: "Emploi du temps", text: "Campagne, calcul, validation et publication.", done: published, info: published ? "publié" : count(plans.data!.length, "version"), href: "/planification/campagne/" },
  ];
  const done = steps.filter((s) => s.done).length;
  const next = steps.findIndex((s) => !s.done);
  if (next < 0 && !all) return null;
  return (
    <Card>
      <CardHeader
        icon={ListTodo}
        title="Mise en service"
        subtitle={`Suivez l'ordre : chaque étape s'appuie sur la précédente.`}
        right={<span className="text-sm font-bold tabular-nums text-ink">{done} / {steps.length}</span>}
      />
      <div className="mx-5 mt-4 h-1.5 overflow-hidden rounded-full bg-surface" role="progressbar" aria-label="Étapes terminées" aria-valuenow={done} aria-valuemin={0} aria-valuemax={steps.length}>
        <div className="h-full rounded-full bg-emerald-500 transition-[width] duration-500" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="p-3">
        {steps.map((s, i) => (all || !s.done) && (
          <li key={s.title}>
            <Link href={s.href} className={cn("flex min-h-14 items-center gap-4 rounded-lg px-3 py-2.5 hover:bg-brand-50/70", i === next && "bg-brand-50")}>
              <span className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold", s.done ? "bg-emerald-600 text-white" : i === next ? "bg-brand-600 text-white" : "border-2 border-line text-muted")}>{s.done ? <Check aria-hidden className="size-4" /> : i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-ink">{s.title}</span>
                <span className="block text-[13px] text-muted">{s.text}</span>
              </span>
              <span className="hidden text-[13px] tabular-nums text-muted sm:block">{s.info}</span>
              {i === next && <Badge>À faire</Badge>}
            </Link>
          </li>
        ))}
      </ol>
      {done > 0 && (
        <button type="button" onClick={() => setAll(!all)} className="w-full cursor-pointer border-t border-line px-5 py-3 text-left text-[13px] font-semibold text-brand-700 hover:bg-surface">
          {all ? "Masquer les étapes terminées" : `Afficher aussi ${done > 1 ? `les ${done} étapes terminées` : "l'étape terminée"}`}
        </button>
      )}
    </Card>
  );
}

interface Shortcut { href: string; icon: LucideIcon; title: string; text: string }

const SHORTCUTS: Record<"direction" | "unit", (Shortcut & { perm: string })[]> = {
  direction: [
    { perm: "planning.read", href: "/planification/publication/", icon: Send, title: "Validation et publication", text: "Relire, approuver et publier." },
    { perm: "timetable.read", href: "/exploitation/suivi/", icon: CalendarCheck, title: "Suivi des cours", text: "Le planning officiel, semaine par semaine." },
  ],
  unit: [
    { perm: "assignments.manage", href: "/ressources/affectations/", icon: ClipboardList, title: "Affectations", text: "Choisir l'enseignant de chaque cours." },
    { perm: "resources.read", href: "/ressources/enseignants/", icon: Users, title: "Enseignants", text: "Charge et disponibilités." },
    { perm: "timetable.read", href: "/exploitation/suivi/", icon: CalendarCheck, title: "Suivi des cours", text: "Confirmer les séances, déclarer une absence." },
    { perm: "changes.request", href: "/exploitation/changements/", icon: Inbox, title: "Demandes de changement", text: "Déplacer, annuler ou rattraper un cours." },
    { perm: "operations.manage", href: "/exploitation/presences/", icon: UserCheck, title: "Présences", text: "Appels faits et étudiants absents." },
  ],
};

function Shortcuts({ items }: { items: Shortcut[] }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {items.map((s) => (
        <Link key={s.href} href={s.href} className="group flex items-center gap-4 rounded-xl border border-line bg-white p-5 shadow-card hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-raised">
          <IconTile icon={s.icon} size="lg" />
          <span className="min-w-0 flex-1">
            <span role="heading" aria-level={2} className="block font-bold text-ink">{s.title}</span>
            <span className="block text-sm text-muted">{s.text}</span>
          </span>
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 transition-[background-color,color,transform] duration-200 ease-soft group-hover:translate-x-0.5 group-hover:bg-brand-600 group-hover:text-white">
            <ArrowRight aria-hidden className="size-4" />
          </span>
        </Link>
      ))}
    </div>
  );
}

/** Personnel : les chiffres de son profil, puis les écrans où agir. */
function Staff() {
  const { me } = useSession();
  const views = viewsOf(me);
  const [picked, setPicked] = useState<View | null>(null);
  const view = picked ?? views[0]?.id ?? null;
  const queue = useApi<{ version: string | null }[]>(can(me, "planning.approve") ? "approval-steps" : null);
  const waiting = queue.data?.filter((q) => q.version).length ?? 0;
  const asked = (queue.data?.length ?? 0) - waiting;
  return (
    <>
      {waiting > 0 && (
        <Callout tone="blue" icon={Send} title={`${waiting} emploi${waiting > 1 ? "s" : ""} du temps attend${waiting > 1 ? "ent" : ""} votre décision`}>
          <ButtonLink href="/planification/publication/" size="sm" variant="primary" className="mt-1">
            Relire et décider
          </ButtonLink>
        </Callout>
      )}
      {asked > 0 && (
        <Callout tone="blue" icon={Inbox} title={`${asked} demande${asked > 1 ? "s" : ""} de changement attend${asked > 1 ? "ent" : ""} votre décision`}>
          <ButtonLink href="/exploitation/changements/" size="sm" variant="primary" className="mt-1">
            Ouvrir les demandes
          </ButtonLink>
        </Callout>
      )}
      {view && <Tableau view={view} onView={setPicked} />}
      {view === "direction" || view === "unit" ? <Shortcuts items={SHORTCUTS[view].filter((x) => can(me, x.perm))} /> : <Planner waiting={waiting} />}
    </>
  );
}

function Planner({ waiting }: { waiting: number }) {
  const c = useCampaign();
  const versions = useApi<Version[]>(c.campaign ? `versions?campaign=${c.campaign.id}` : null, true);
  const steps = [
    { href: "/planification/campagne/", icon: CalendarRange, title: "Campagne", text: "Période, date d'effet et périmètre." },
    { href: "/planification/diagnostic/", icon: ListChecks, title: "Diagnostic et calcul", text: "Corriger les blocages, générer des propositions." },
    { href: "/planification/propositions/", icon: CalendarRange, title: "Propositions", text: "Comparer, ajuster, soumettre." },
    { href: "/planification/publication/", icon: Send, title: "Validation et publication", text: waiting ? `${waiting} décision${waiting > 1 ? "s" : ""} vous attend${waiting > 1 ? "ent" : ""}.` : "Approuver et publier." },
  ];
  return (
    <>
      <CampaignBar c={c} />
      <Shortcuts items={steps} />
      <Card>
        <CardHeader title="Versions de la campagne" />
        {versions.loading && !versions.data ? (
          <Loading />
        ) : (
          <ul className="divide-y divide-line">
            {(versions.data ?? []).map((v) => (
              <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <span className="font-semibold text-ink">
                  v{v.version_no} {v.label ? `– ${v.label}` : ""}
                </span>
                <StateBadge state={v.state} />
              </li>
            ))}
            {versions.data?.length === 0 && <li className="px-5 py-4 text-sm text-muted">Aucune version. Lancez un calcul depuis le diagnostic.</li>}
          </ul>
        )}
      </Card>
    </>
  );
}
