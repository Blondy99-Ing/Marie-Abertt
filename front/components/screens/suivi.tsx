"use client";

import {
  ArrowRight,
  ArrowRightLeft,
  Bell,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleX,
  Clock,
  DoorOpen,
  History,
  LayoutGrid,
  MapPin,
  MoreHorizontal,
  Play,
  Repeat,
  Search,
  Sparkles,
  TriangleAlert,
  UserRound,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { REPLAN_SLOTS, STATUS_LABEL, type RetakeItem } from "@/lib/data";
import { addLog, addRetake, decideRequest, removeRetake, showToast, updateDaily, usePersisted, useStore } from "@/lib/store";
import type { DailySession, DailyStatus } from "@/lib/types";
import { Avatar, Badge, Button, Callout, Card, CardHeader, Kpi, Modal, PageHeader, Ring, Select, Tabs, inputClass, type Tone } from "@/components/ui";
import { subjectVisual } from "./subject-icon";

const PAGE = 8;
const DATES = ["Lun. 09 nov. 2026", "Mar. 10 nov. 2026", "Mer. 11 nov. 2026"];
const STATUS_TONE: Record<DailyStatus, Tone> = { realisee: "green", en_cours: "orange", annulee: "red", reprogrammee: "blue", remplacee: "violet", justifiee: "gray" };
const BAR: Record<DailyStatus, string> = { realisee: "bg-emerald-500", en_cours: "bg-amber-500", annulee: "bg-red-500", reprogrammee: "bg-brand-600", remplacee: "bg-violet-500", justifiee: "bg-slate-400" };
const SUBSTITUTES = ["Dr. Ndongo Jean", "M. Essomba Francis", "Mme. Fotsing Sandrine", "Dr. Nguimatsia Rodrigue"];

export function SuiviScreen() {
  const daily = useStore((s) => s.daily);
  const retakes = useStore((s) => s.retakes);
  const requests = useStore((s) => s.requests);
  const log = useStore((s) => s.log);
  const [dateIdx, setDateIdx] = useState(1);
  const [tab, setTab] = useState("overview");
  const [filter, setFilter] = useState<"all" | "done" | "live" | "incident">("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState("d6");
  const [retakeFor, setRetakeFor] = useState<string | null>(null);
  const [filiere, setFiliere] = usePersisted("suivi.filiere", "all");
  const pub = useStore((s) => s.publication.status);
  const version = useStore((s) => s.versions.find((v) => v.id === s.currentVersion));

  const hasData = dateIdx === 1;
  const list = hasData ? daily.filter((d) => filiere === "all" || d.group.split("-")[1] === filiere) : [];
  const done = list.filter((d) => d.status === "realisee" || d.status === "remplacee").length;
  const live = list.filter((d) => d.status === "en_cours").length;
  const cancelled = list.filter((d) => d.status === "annulee" || d.status === "justifiee").length;
  const moved = list.filter((d) => d.status === "reprogrammee").length;
  const rate = list.length ? Math.round((done / list.length) * 100) : 0;
  const pending = requests.filter((r) => r.state === "attente");

  const filtered = list.filter(
    (d) =>
      (filter === "all" || (filter === "done" && (d.status === "realisee" || d.status === "remplacee")) || (filter === "live" && d.status === "en_cours") || (filter === "incident" && ["annulee", "reprogrammee", "justifiee"].includes(d.status))) &&
      (!q.trim() || `${d.course} ${d.teacher} ${d.room} ${d.group}`.toLowerCase().includes(q.trim().toLowerCase())),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const visible = filtered.slice(cur * PAGE, cur * PAGE + PAGE);
  const selected = list.find((d) => d.id === selectedId);
  const incidentCount = list.filter((d) => ["annulee", "reprogrammee", "justifiee"].includes(d.status)).length;

  const table = (
    <Card className="min-w-0">
      <CardHeader icon={CalendarDays} title={`Séances du jour – ${DATES[dateIdx].replace(/^\w+\.\s/, "")}`} />
      <div className="flex flex-wrap items-center gap-2 px-4 pt-4">
        {(
          [
            ["all", "Toutes", list.length, "bg-brand-600"],
            ["done", "Réalisées", done, "bg-emerald-700"],
            ["live", "En cours", live, "bg-amber-700"],
            ["incident", "Incidents", incidentCount, "bg-red-600"],
          ] as const
        ).map(([id, label, n, dot]) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => (setFilter(id), setPage(0))}
            className={cn("inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-semibold", filter === id ? "border-brand-600 bg-brand-50 text-brand-700" : "border-line text-ink hover:border-brand-200")}
          >
            {label}
            <span className={cn("rounded-full px-1.5 text-xs text-white", dot)}>{n}</span>
          </button>
        ))}
        <div className="relative ml-auto min-w-56 flex-1 md:max-w-xs">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input className={cn(inputClass, "pl-9")} placeholder="Rechercher un cours, enseignant ou salle…" aria-label="Rechercher une séance" value={q} onChange={(e) => (setQ(e.target.value), setPage(0))} />
        </div>
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <caption className="sr-only">Séances du jour</caption>
          <thead className="bg-surface text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-semibold">Heure</th>
              <th scope="col" className="px-2 py-2.5 font-semibold">Cours</th>
              <th scope="col" className="px-2 py-2.5 font-semibold">Groupe / classe</th>
              <th scope="col" className="px-2 py-2.5 font-semibold">Enseignant</th>
              <th scope="col" className="px-2 py-2.5 font-semibold">Salle</th>
              <th scope="col" className="px-2 py-2.5 font-semibold">Statut</th>
              <th scope="col" className="px-4 py-2.5 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {visible.map((d) => {
              const v = subjectVisual(d.course);
              const sel = d.id === selectedId;
              return (
                <tr key={d.id} onClick={() => setSelectedId(d.id)} className={cn("cursor-pointer", sel ? "bg-brand-50/70 outline outline-1 -outline-offset-1 outline-brand-200" : "hover:bg-surface")}>
                  <td className="px-4 py-2.5">
                    <span className="flex items-center gap-3">
                      <span aria-hidden className={cn("h-8 w-1 rounded-full", BAR[d.status])} />
                      <span className="whitespace-nowrap font-semibold text-ink">{d.time}</span>
                    </span>
                  </td>
                  <td className="px-2 py-2.5">
                    <span className="flex items-center gap-2 font-bold text-ink">
                      <v.icon aria-hidden className="size-5 text-brand-600" />
                      {d.course} ({d.kind})
                    </span>
                  </td>
                  <td className="px-2 py-2.5 text-ink">{d.group}</td>
                  <td className="px-2 py-2.5">
                    <span className="flex items-center gap-2 text-ink">
                      <Avatar name={d.teacher} size="sm" />
                      {d.teacher}
                    </span>
                  </td>
                  <td className="px-2 py-2.5">
                    <span className="rounded-md bg-surface px-2 py-1 text-xs font-bold text-ink">{d.room}</span>
                  </td>
                  <td className="px-2 py-2.5">
                    <Badge tone={STATUS_TONE[d.status]}>{STATUS_LABEL[d.status]}</Badge>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button type="button" aria-label={`Ouvrir la séance ${d.course} de ${d.time}`} onClick={() => setSelectedId(d.id)} className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-line text-ink hover:bg-brand-50">
                      <MoreHorizontal aria-hidden className="size-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {visible.length === 0 && <p className="px-5 py-10 text-center text-sm text-muted">{hasData ? "Aucune séance ne correspond à ce filtre." : "Aucune séance enregistrée pour cette date dans la démonstration."}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm">
        <span className="text-muted">
          {filtered.length ? cur * PAGE + 1 : 0} – {cur * PAGE + visible.length} sur {filtered.length} séances
        </span>
        <nav aria-label="Pagination des séances" className="flex items-center gap-1">
          <button type="button" aria-label="Page précédente" disabled={cur === 0} onClick={() => setPage(cur - 1)} className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-surface disabled:opacity-40">
            <ChevronLeft aria-hidden className="size-4" />
          </button>
          {Array.from({ length: pages }, (_, i) => (
            <button key={i} type="button" aria-current={i === cur ? "page" : undefined} onClick={() => setPage(i)} className={cn("inline-flex size-9 cursor-pointer items-center justify-center rounded-lg font-semibold", i === cur ? "bg-brand-600 text-white" : "text-ink hover:bg-surface")}>
              {i + 1}
            </button>
          ))}
          <button type="button" aria-label="Page suivante" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)} className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-surface disabled:opacity-40">
            <ChevronRight aria-hidden className="size-4" />
          </button>
        </nav>
      </div>
    </Card>
  );

  return (
    <div className="mx-auto max-w-[1600px] space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader icon={CalendarCheck} title="Gestion quotidienne des cours" subtitle="Suivez la réalisation des cours, gérez les absences, remplacements, changements de salle et reprogrammez les heures non réalisées." />
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-56">
            <Select aria-label="Filière" value={filiere} onChange={(e) => (setFiliere(e.target.value), setPage(0))}>
              <option value="all">Toutes les filières</option>
              <option value="GL">Génie logiciel (L1, L2)</option>
              <option value="RT">Réseaux & Télécoms (L2)</option>
              <option value="MA">Mathématiques (L1)</option>
            </Select>
          </div>
          <div className="flex items-center rounded-lg border border-line bg-white">
            <button type="button" aria-label="Jour précédent" disabled={dateIdx === 0} onClick={() => setDateIdx(dateIdx - 1)} className="inline-flex size-10 cursor-pointer items-center justify-center text-muted hover:text-ink disabled:opacity-40">
              <ChevronLeft aria-hidden className="size-4" />
            </button>
            <span className="flex items-center gap-2 px-2 text-sm font-semibold text-ink">
              <CalendarDays aria-hidden className="size-4 text-muted" />
              {DATES[dateIdx]}
            </span>
            <button type="button" aria-label="Jour suivant" disabled={dateIdx === DATES.length - 1} onClick={() => setDateIdx(dateIdx + 1)} className="inline-flex size-10 cursor-pointer items-center justify-center text-muted hover:text-ink disabled:opacity-40">
              <ChevronRight aria-hidden className="size-4" />
            </button>
          </div>
        </div>
      </div>

      {pub === "publie" ? (
        <Callout tone="green" icon={CircleCheck} title={`Emploi du temps en vigueur : version ${version ? `v${version.n} – ${version.label}` : "publiée"}`}>
          Les séances ci-dessous découlent de l&apos;emploi du temps publié. Chaque clôture, annulation ou replanification
          est enregistrée dans la simulation.
        </Callout>
      ) : (
        <Callout tone="orange" icon={TriangleAlert} title="Aucun emploi du temps publié dans cette simulation">
          <p>
            Le suivi présente les séances de démonstration. Dans le produit, il s&apos;ouvre une fois l&apos;emploi du temps
            publié.{" "}
            <Link href="/planification/publication/" className="font-semibold text-brand-700 underline">
              Aller à la publication
            </Link>
          </p>
        </Callout>
      )}

      <Tabs
        label="Vues du suivi"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: "Vue d'ensemble", icon: LayoutGrid },
          { id: "seances", label: "Séances du jour", icon: CalendarDays },
          { id: "incidents", label: "Incidents & demandes", icon: MapPin, count: pending.length || undefined },
          { id: "retakes", label: "Heures à rattraper", icon: Clock },
          { id: "history", label: "Historique", icon: History },
        ]}
      />

      {tab === "overview" && (
        <>
          <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-6">
            <Kpi icon={CalendarDays} value={list.length} label="Séances prévues" />
            <Kpi icon={CircleCheck} tone="green" value={done} label="Réalisées" />
            <Kpi icon={Play} tone="orange" value={live} label="En cours" />
            <Kpi icon={CircleX} tone="red" value={cancelled} label="Annulée(s)" />
            <Kpi icon={Repeat} tone="violet" value={moved} label="Reprogrammée(s)" />
            <Card as="div" className="flex items-center gap-3 p-4">
              <Ring value={rate} size={64} stroke={8} label=" " />
              <div>
                <p className="text-2xl font-extrabold text-ink">{rate} %</p>
                <p className="text-[13px] text-muted">Taux de réalisation du jour</p>
              </div>
            </Card>
          </div>

          <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_420px]">
            {table}
            <SessionPanel key={selected?.id ?? "none"} session={selected} retakes={retakes} onClear={() => setSelectedId("")} />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader icon={Clock} title="Heures non réalisées (à rattraper)" right={<Badge tone="orange">{retakes.reduce((n, r) => n + r.hours, 0)} h</Badge>} />
              <ul className="divide-y divide-line">
                {retakes.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                    <TriangleAlert aria-hidden className="size-4 shrink-0 text-red-600" />
                    <span className="flex-1 text-ink">{r.label}</span>
                    <span className="font-semibold text-ink">{r.hours} h</span>
                  </li>
                ))}
                {retakes.length === 0 && <li className="px-5 py-6 text-center text-sm text-muted">Aucune heure à rattraper.</li>}
              </ul>
              {retakes.length > 0 && (
                <div className="flex justify-center border-t border-line p-3">
                  <Button iconRight={ArrowRight} onClick={() => setRetakeFor(retakes[0].id)}>
                    Planifier le rattrapage
                  </Button>
                </div>
              )}
            </Card>
            <Card>
              <CardHeader icon={Bell} title={`Demandes en attente (${pending.length})`} />
              <ul className="divide-y divide-line">
                {pending.map((r) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => setTab("incidents")} className="flex w-full cursor-pointer items-center gap-3 px-5 py-3 text-left text-sm hover:bg-surface">
                      {r.kind === "remplacement" ? <UserRound aria-hidden className="size-4 text-red-600" /> : r.kind === "salle" ? <DoorOpen aria-hidden className="size-4 text-red-600" /> : <CalendarClock aria-hidden className="size-4 text-amber-600" />}
                      <span className="flex-1 text-ink">{r.title}</span>
                      <ChevronRight aria-hidden className="size-4 text-muted" />
                    </button>
                  </li>
                ))}
                {pending.length === 0 && <li className="px-5 py-6 text-center text-sm text-muted">Aucune demande en attente.</li>}
              </ul>
              <div className="flex justify-center border-t border-line p-3">
                <Button onClick={() => setTab("incidents")}>Voir toutes les demandes</Button>
              </div>
            </Card>
          </div>
        </>
      )}

      {tab === "seances" && table}

      {tab === "incidents" && (
        <Card>
          <ul className="divide-y divide-line">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <span className="min-w-0 flex-1 text-sm font-semibold text-ink">{r.title}</span>
                {r.state === "attente" ? (
                  <div className="flex gap-2">
                    <Button size="sm" variant="danger" icon={X} onClick={() => decideRequest(r.id, "refusee")}>
                      Refuser
                    </Button>
                    <Button size="sm" variant="success" icon={Check} onClick={() => decideRequest(r.id, "approuvee")}>
                      Approuver
                    </Button>
                  </div>
                ) : (
                  <Badge tone={r.state === "approuvee" ? "green" : "red"}>{r.state === "approuvee" ? "Approuvée" : "Refusée"}</Badge>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {tab === "retakes" && (
        <Card>
          <ul className="divide-y divide-line">
            {retakes.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-4 text-sm">
                <Clock aria-hidden className="size-4 text-amber-600" />
                <span className="flex-1 font-semibold text-ink">{r.label}</span>
                <span className="text-muted">{r.hours} h</span>
                <Button size="sm" variant="soft" icon={CalendarClock} onClick={() => setRetakeFor(r.id)}>
                  Planifier
                </Button>
              </li>
            ))}
            {retakes.length === 0 && <li className="px-5 py-10 text-center text-sm text-muted">Toutes les heures ont été rattrapées ou justifiées.</li>}
          </ul>
        </Card>
      )}

      {tab === "history" && (
        <Card>
          {log.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted">Le journal se remplit au fil de vos actions : replanification, remplacement, décisions…</p>
          ) : (
            <ol className="divide-y divide-line">
              {log.map((l) => (
                <li key={l.id} className="flex gap-4 px-5 py-3 text-sm">
                  <span className="w-12 shrink-0 font-mono text-xs text-muted">{l.at}</span>
                  <span className="text-ink">{l.text}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      )}

      {retakeFor && <RetakeModal id={retakeFor} onClose={() => setRetakeFor(null)} />}
    </div>
  );
}

type Choice = "reprog" | "remplacant" | "reporter" | "justifier";

function SessionPanel({ session: s, retakes, onClear }: { session?: DailySession; retakes: RetakeItem[]; onClear: () => void }) {
  const [choice, setChoice] = useState<Choice>("reprog");
  const [slot, setSlot] = useState(REPLAN_SLOTS[0].id);
  const [sub, setSub] = useState(SUBSTITUTES[0]);
  const [reason, setReason] = useState("Absence justifiée");

  if (!s) {
    return (
      <Card className="flex flex-col items-center justify-center gap-2 p-8 text-center">
        <CalendarDays aria-hidden className="size-8 text-brand-600" />
        <p className="font-semibold text-ink">Sélectionnez une séance</p>
        <p className="text-sm text-muted">Le détail et les actions possibles s&apos;affichent ici.</p>
      </Card>
    );
  }

  const ref = `#CRS-${7888 + Number(s.id.slice(1))}`;
  const linked = retakes.find((r) => r.sessionId === s.id);
  const confirm = () => {
    if (choice === "reprog") {
      const sl = REPLAN_SLOTS.find((x) => x.id === slot)!;
      updateDaily(s.id, { status: "reprogrammee", reason: `Reprogrammée au ${sl.label} (${sl.time}, ${sl.room})` });
      if (linked) removeRetake(linked.id);
      addLog(`${s.course} (${s.kind}) ${s.group} reprogrammé au ${sl.label} ${sl.time} en ${sl.room}.`);
      showToast(`Séance reprogrammée au ${sl.label}, ${sl.time} (${sl.room}).`);
    } else if (choice === "remplacant") {
      updateDaily(s.id, { status: "remplacee", reason: `Assurée par ${sub} en remplacement de ${s.teacher}`, teacher: sub });
      if (linked) removeRetake(linked.id);
      addLog(`${s.course} (${s.kind}) ${s.group} : ${sub} remplace ${s.teacher}.`);
      showToast(`${sub} assure la séance en remplacement.`);
    } else if (choice === "reporter") {
      addRetake({ id: `h-${s.id}`, label: `${s.course} (${s.kind}) – ${s.group}`, hours: 1, sessionId: s.id });
      addLog(`${s.course} (${s.kind}) ${s.group} reporté en heure à rattraper.`);
      showToast("Heure ajoutée aux heures à rattraper.", "info");
    } else {
      updateDaily(s.id, { status: "justifiee", reason: "Justifiée, sans rattrapage" });
      if (linked) removeRetake(linked.id);
      addLog(`${s.course} (${s.kind}) ${s.group} marqué justifié (sans rattrapage).`);
      showToast("Séance marquée comme justifiée.", "info");
    }
  };

  const header =
    s.status === "annulee" ? (
      <div className="flex items-center justify-between gap-2 border-b border-red-200 bg-red-50 px-5 py-4">
        <h2 className="flex items-center gap-2 text-lg font-bold text-red-700">
          <CircleX aria-hidden className="size-5" /> Séance annulée
        </h2>
        <span className="rounded-md bg-white px-2 py-0.5 text-xs font-semibold text-ink ring-1 ring-line">Réf. {ref}</span>
      </div>
    ) : (
      <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-4">
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
          <CalendarDays aria-hidden className="size-5 text-brand-600" /> Détail de la séance
        </h2>
        <Badge tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Badge>
      </div>
    );

  return (
    <Card className="self-start overflow-hidden">
      {header}
      <div className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          {(() => {
            const v = subjectVisual(s.course);
            return <v.icon aria-hidden className="mt-0.5 size-6 shrink-0 text-red-600" />;
          })()}
          <div>
            <p className="font-bold text-ink">
              {s.course} ({s.kind})
            </p>
            <p className="text-[13px] text-muted">
              {s.group} · Mar. 10 nov. 2026 · {s.time}
            </p>
          </div>
        </div>
        <dl className="divide-y divide-line text-sm">
          {[
            [UserRound, "Enseignant", s.teacher],
            [MapPin, "Salle", s.room],
            [Users, "Groupe / classe", s.group],
          ].map(([I, k, v]) => {
            const Icon = I as typeof Users;
            return (
              <div key={k as string} className="flex items-center gap-3 py-2">
                <Icon aria-hidden className="size-4 text-muted" />
                <dt className="w-32 shrink-0 font-semibold text-ink">{k as string}</dt>
                <dd className="text-ink">{v as string}</dd>
              </div>
            );
          })}
          {s.status === "annulee" && (
            <div className="flex items-center gap-3 py-2">
              <TriangleAlert aria-hidden className="size-4 text-muted" />
              <dt className="w-32 shrink-0 font-semibold text-ink">Motif d&apos;annulation</dt>
              <dd>
                <Badge tone="blue">{s.reason ?? "Absence justifiée"}</Badge>
              </dd>
            </div>
          )}
          {s.reason && s.status !== "annulee" && (
            <div className="flex items-center gap-3 py-2">
              <CircleCheck aria-hidden className="size-4 text-muted" />
              <dt className="w-32 shrink-0 font-semibold text-ink">Suite donnée</dt>
              <dd className="text-ink">{s.reason}</dd>
            </div>
          )}
        </dl>

        {s.status === "annulee" && (
          <>
            <fieldset>
              <legend className="mb-2 flex items-center gap-2 font-bold text-brand-700">
                <Sparkles aria-hidden className="size-4" /> Que souhaitez-vous faire ?
              </legend>
              <div className="space-y-2">
                {(
                  [
                    ["reprog", CalendarClock, "Reprogrammer la séance"],
                    ["remplacant", ArrowRightLeft, "Assigner un remplaçant"],
                    ["reporter", Clock, "Reporter comme heure à rattraper"],
                    ["justifier", Check, "Marquer comme justifiée (sans rattrapage)"],
                  ] as const
                ).map(([id, Icon, label]) => (
                  <label key={id} className={cn("flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm font-semibold", choice === id ? "border-brand-600 bg-brand-50 text-brand-700" : "border-line text-ink hover:border-brand-200")}>
                    <input type="radio" name="choice" className="sr-only" checked={choice === id} onChange={() => setChoice(id)} />
                    <Icon aria-hidden className="size-4" />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            {choice === "reprog" && (
              <fieldset className="rounded-xl bg-brand-50/60 p-3">
                <legend className="flex items-center gap-2 px-1 text-sm font-bold text-ink">
                  <Sparkles aria-hidden className="size-4 text-amber-500" /> Créneaux de replanification suggérés
                </legend>
                <div className="mt-2 space-y-1.5">
                  {REPLAN_SLOTS.map((p) => (
                    <label key={p.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-white">
                      <input type="radio" name="slot" checked={slot === p.id} onChange={() => setSlot(p.id)} className="size-4 accent-brand-600" />
                      <span className="flex-1 text-ink">
                        {p.label} | {p.time} | {p.room}
                      </span>
                      {p.best && <Badge tone="green">Optimal</Badge>}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {choice === "remplacant" && (
              <label className="block text-[13px] font-semibold text-ink">
                Enseignant remplaçant
                <Select className="mt-1.5" value={sub} onChange={(e) => setSub(e.target.value)}>
                  {SUBSTITUTES.filter((t) => t !== s.teacher).map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </Select>
              </label>
            )}
            <div className="flex justify-end gap-2">
              <Button icon={X} onClick={onClear}>
                Annuler
              </Button>
              <Button variant="primary" icon={Check} onClick={confirm}>
                {choice === "reprog" ? "Confirmer la replanification" : "Confirmer"}
              </Button>
            </div>
          </>
        )}

        {s.status === "en_cours" && (
          <div className="space-y-3 rounded-xl border border-line p-3">
            <label className="block text-[13px] font-semibold text-ink">
              En cas d&apos;absence, motif
              <Select className="mt-1.5" value={reason} onChange={(e) => setReason(e.target.value)}>
                <option>Absence justifiée</option>
                <option>Absence non justifiée</option>
                <option>Salle indisponible</option>
              </Select>
            </label>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="danger"
                icon={TriangleAlert}
                onClick={() => {
                  updateDaily(s.id, { status: "annulee", reason });
                  addRetake({ id: `h-${s.id}`, label: `${s.course} (${s.kind}) – ${s.group}`, hours: 1, sessionId: s.id });
                  addLog(`${s.course} (${s.kind}) ${s.group} annulé : ${reason.toLowerCase()}.`);
                  showToast("Séance annulée et ajoutée aux heures à rattraper.", "warning");
                }}
              >
                Signaler une absence
              </Button>
              <Button
                variant="success"
                icon={CircleCheck}
                onClick={() => {
                  updateDaily(s.id, { status: "realisee" });
                  addLog(`${s.course} (${s.kind}) ${s.group} clôturé : réalisé.`);
                  showToast("Séance clôturée comme réalisée.");
                }}
              >
                Clôturer la séance
              </Button>
            </div>
          </div>
        )}

        {!["annulee", "en_cours"].includes(s.status) && <p className="rounded-lg bg-surface px-3 py-2.5 text-sm text-muted">Aucune action requise pour cette séance.</p>}
      </div>
    </Card>
  );
}

function RetakeModal({ id, onClose }: { id: string; onClose: () => void }) {
  const retakes = useStore((s) => s.retakes);
  const r = retakes.find((x) => x.id === id);
  const [slot, setSlot] = useState(REPLAN_SLOTS[0].id);
  if (!r) return null;
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Planifier le rattrapage"
      description={`${r.label} · ${r.hours} h`}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            icon={Check}
            onClick={() => {
              const sl = REPLAN_SLOTS.find((x) => x.id === slot)!;
              removeRetake(r.id);
              if (r.sessionId) updateDaily(r.sessionId, { status: "reprogrammee", reason: `Rattrapage le ${sl.label} (${sl.time}, ${sl.room})` });
              addLog(`Rattrapage planifié : ${r.label}, ${sl.label} ${sl.time} en ${sl.room}.`);
              showToast(`Rattrapage planifié le ${sl.label}.`);
              onClose();
            }}
          >
            Confirmer
          </Button>
        </>
      }
    >
      <fieldset className="space-y-1.5">
        <legend className="mb-2 text-[13px] font-semibold text-ink">Créneaux compatibles (groupe, enseignant et salle libres)</legend>
        {REPLAN_SLOTS.map((p) => (
          <label key={p.id} className={cn("flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm", slot === p.id ? "border-brand-600 bg-brand-50" : "border-line")}>
            <input type="radio" name="rt" checked={slot === p.id} onChange={() => setSlot(p.id)} className="size-4 accent-brand-600" />
            <span className="flex-1">
              {p.label} · {p.time} · {p.room}
            </span>
            {p.best && <Badge tone="green">Optimal</Badge>}
          </label>
        ))}
      </fieldset>
    </Modal>
  );
}
