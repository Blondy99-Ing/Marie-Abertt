"use client";

import Link from "next/link";
import {
  BarChart3,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  Check,
  CircleCheck,
  CircleX,
  Clock,
  Copy,
  FileText,
  Fingerprint,
  GraduationCap,
  MapPin,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  ShieldCheck,
  Smartphone,
  Timer,
  TriangleAlert,
  UserCheck,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { INITIAL_ABSENT, PRESENCE_HISTORY, STUDENTS } from "@/lib/data";
import { addLog, markStep, showToast, updateDaily, usePersisted, useStore } from "@/lib/store";
import { Badge, Button, Card, CardHeader, Kpi, PageHeader, ProgressBar, Select, Tabs, inputClass } from "@/components/ui";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function newCode() {
  return Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
}

/** QR code de démonstration : motif déterministe avec repères d'angle, non scannable. */
function DemoQr({ value, size = 132 }: { value: string; size?: number }) {
  const n = 25;
  let seed = 0;
  for (const ch of value) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) >>> 0;
    return (seed >>> 16) & 1;
  };
  const inFinder = (x: number, y: number) => (x < 8 && y < 8) || (x >= n - 8 && y < 8) || (x < 8 && y >= n - 8);
  const cells: Array<[number, number]> = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!inFinder(x, y) && rand()) cells.push([x, y]);
  const finder = (ox: number, oy: number) => (
    <g key={`${ox}-${oy}`}>
      <rect x={ox} y={oy} width={7} height={7} fill="#0f1b3d" />
      <rect x={ox + 1} y={oy + 1} width={5} height={5} fill="#fff" />
      <rect x={ox + 2} y={oy + 2} width={3} height={3} fill="#0f1b3d" />
    </g>
  );
  return (
    <svg viewBox={`-1 -1 ${n + 2} ${n + 2}`} width={size} height={size} role="img" aria-label={`QR code de démonstration pour le code ${value} (non scannable)`} shapeRendering="crispEdges">
      <rect x={-1} y={-1} width={n + 2} height={n + 2} fill="#fff" />
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="#0f1b3d" />
      ))}
      {finder(0, 0)}
      {finder(n - 7, 0)}
      {finder(0, n - 7)}
    </svg>
  );
}

function Phone({ children, caption }: { children: React.ReactNode; caption: string }) {
  return (
    <figure className="flex flex-col items-center gap-2">
      <div className="flex h-36 w-24 flex-col items-center justify-center gap-1.5 rounded-2xl border-[3px] border-navy-900 bg-white p-2 text-center shadow-card">{children}</div>
      <figcaption className="text-center text-xs font-medium text-ink">{caption}</figcaption>
    </figure>
  );
}

type JustifState = "attente" | "valide" | "refuse";
const INITIAL_ANOMALIES = [
  { id: "a1", text: "Pointage hors de la zone du campus — Ngassa Brice (L2-GL-TD1)", done: false },
  { id: "a2", text: "Double pointage depuis le même téléphone — Onana Cédric / Manga Ruth", done: false },
];
const INITIAL_JUSTIFS: Array<{ id: string; who: string; what: string; state: JustifState }> = [
  { id: "j1", who: "Mbekou Thomas", what: "Certificat médical — 10 nov. 2026", state: "attente" },
  { id: "j2", who: "Onana Cédric", what: "Convocation administrative — 06 nov. 2026", state: "attente" },
];

export function PresencesScreen() {
  const daily = useStore((s) => s.daily);
  const retakes = useStore((s) => s.retakes);
  const liveNow = daily.find((d) => d.status === "en_cours");
  const [tab, setTab] = useState("suivi");
  const [code, setCode] = useState("8F4D7K");
  const [left, setLeft] = useState(452);
  const [closed, setClosed] = useState<string | null>(null);
  const [absent, setAbsent] = useState<number[]>(INITIAL_ABSENT);
  const [stamps, setStamps] = useState<Record<number, string>>(() => Object.fromEntries(STUDENTS.map((_, i) => [i, `13:${String(27 + Math.floor(i / 3)).padStart(2, "0")}`])));
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"tous" | "presents" | "absents">("tous");
  const [all, setAll] = useState(false);
  const [anomalies, setAnomalies] = usePersisted("presences.anomalies", INITIAL_ANOMALIES);
  const [justifs, setJustifs] = usePersisted("presences.justifs", INITIAL_JUSTIFS);

  const live = closed ? daily.find((d) => d.id === closed) : liveNow;
  const isClosed = closed !== null;
  const nextLive = isClosed ? daily.find((d) => d.status === "en_cours") : undefined;
  useEffect(() => {
    if (isClosed) return;
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [isClosed]);

  const presentCount = STUDENTS.length - absent.length;
  const expired = left === 0;
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  const doneSessions = daily.filter((d) => d.status === "realisee" || d.status === "remplacee").length;
  const openAnomalies = anomalies.filter((a) => !a.done).length;
  const retakeHours = retakes.reduce((n, r) => n + r.hours, 0);

  const students = STUDENTS.map((name, i) => ({ name, i, present: !absent.includes(i) }))
    .filter((s) => (show === "tous" || (show === "presents" ? s.present : !s.present)) && (!q.trim() || s.name.toLowerCase().includes(q.trim().toLowerCase())));
  const visible = all || q || show !== "tous" ? students : students.slice(0, 6);

  const toggle = (i: number) => {
    if (isClosed) return;
    setAbsent((a) => (a.includes(i) ? a.filter((x) => x !== i) : [...a, i]));
    setStamps((s) => ({ ...s, [i]: new Date().toTimeString().slice(0, 5) }));
  };

  const close = () => {
    if (!live) return;
    setClosed(live.id);
    updateDaily(live.id, { status: "realisee" });
    markStep("presences");
    addLog(`Présences clôturées : ${live.course} (${live.kind}) ${live.group}, ${presentCount}/${STUDENTS.length} présents.`);
    showToast(`Séance clôturée : ${presentCount} présents sur ${STUDENTS.length}.`);
  };

  return (
    <div className="mx-auto max-w-[1600px] space-y-5">
      <PageHeader icon={CalendarCheck} title="Gestion des présences" subtitle="Suivez la présence des enseignants et des étudiants, validez les séances et gérez les cas particuliers." />

      <Tabs
        label="Vues des présences"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "suivi", label: "Suivi des présences", icon: CalendarDays },
          { id: "justif", label: "Justificatifs", icon: FileText },
          { id: "anomalies", label: "Anomalies", icon: TriangleAlert, count: openAnomalies || undefined },
          { id: "rattrapages", label: "Rattrapages", icon: RefreshCw },
          { id: "stats", label: "Statistiques", icon: BarChart3 },
        ]}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi icon={GraduationCap} tone="green" value={`${doneSessions} / ${daily.length}`} label={`Séances avec présence (${Math.round((doneSessions / daily.length) * 100)} %)`} />
        <Kpi icon={UserRound} value={`${342 + presentCount} / 368`} label={`Présences étudiants (${(((342 + presentCount) / 368) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %)`} />
        <Kpi icon={UserCheck} tone="violet" value="18 / 20" label="Présences enseignants (90 %)" />
        <Kpi icon={TriangleAlert} tone="orange" value={openAnomalies} label="Anomalies à traiter" />
        <Kpi icon={Clock} value={`${retakeHours} h`} label="Heures à rattraper" />
      </div>

      {tab === "suivi" && (
        <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_420px]">
          <div className="min-w-0 space-y-5">
            <div className="grid gap-5 lg:grid-cols-2">
              <Card>
                <CardHeader icon={CalendarDays} title="Séance en cours" right={live && <Badge tone={isClosed ? "gray" : "green"}>{isClosed ? "Clôturée" : "En cours"}</Badge>} />
                {!live && !isClosed ? (
                  <div className="space-y-2 p-6 text-center">
                    <CircleCheck aria-hidden className="mx-auto size-8 text-emerald-600" />
                    <p className="font-semibold text-ink">Aucune séance en cours</p>
                    <p className="text-sm text-muted">
                      Toutes les séances du jour sont clôturées.{" "}
                      <Link className="font-semibold text-brand-700 underline" href="/exploitation/suivi/">
                        Voir le suivi des cours
                      </Link>
                    </p>
                  </div>
                ) : (
                  live && (
                    <div className="space-y-4 p-5">
                      <div className="flex items-start gap-3 rounded-xl bg-surface p-3">
                        <BookOpen aria-hidden className="mt-0.5 size-6 text-brand-600" />
                        <div>
                          <p className="font-bold text-ink">
                            {live.course} ({live.kind})
                          </p>
                          <p className="text-[13px] text-muted">
                            {live.group} | {live.teacher}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink">
                        <span className="flex items-center gap-1.5">
                          <CalendarDays aria-hidden className="size-4 text-muted" /> Mar. 10 nov. 2026
                        </span>
                        <span className="flex items-center gap-1.5">
                          <Clock aria-hidden className="size-4 text-muted" /> {live.time}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <MapPin aria-hidden className="size-4 text-muted" /> {live.room}
                        </span>
                      </div>
                      <ol className="grid grid-cols-3 items-start text-center text-xs">
                        <li>
                          <CircleCheck aria-hidden className="mx-auto size-7 text-emerald-600" />
                          <p className="mt-1 font-semibold text-ink">Ouverture</p>
                          <p className="text-muted">{live.time.split(" – ")[0].replace(/:(\d\d)$/, (_, m) => `:${String(Math.max(0, Number(m) - 5)).padStart(2, "0")}`)}</p>
                        </li>
                        <li>
                          <span className={cn("mx-auto inline-flex size-7 items-center justify-center rounded-full", isClosed ? "bg-emerald-600 text-white" : "bg-brand-600 text-white")}>
                            {isClosed ? <Check aria-hidden className="size-4" /> : <Users aria-hidden className="size-4" />}
                          </span>
                          <p className={cn("mt-1 font-semibold", isClosed ? "text-ink" : "text-brand-700")}>{isClosed ? "Pointage terminé" : "Pointage en cours"}</p>
                          <p className="text-muted">
                            ({presentCount} / {STUDENTS.length})
                          </p>
                        </li>
                        <li>
                          {isClosed ? <CircleCheck aria-hidden className="mx-auto size-7 text-emerald-600" /> : <span aria-hidden className="mx-auto block size-7 rounded-full border-2 border-line" />}
                          <p className="mt-1 font-semibold text-ink">Clôture</p>
                          <p className="text-muted">{isClosed ? "Validée" : "—"}</p>
                        </li>
                      </ol>
                      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-line p-3">
                        <div className={cn(expired || isClosed ? "opacity-30" : "")}>
                          <DemoQr value={code} />
                        </div>
                        <div className="min-w-0 flex-1 space-y-2">
                          <p className="text-sm font-bold text-ink">Code de présence</p>
                          <div className="flex items-center gap-2">
                            <span className="rounded-lg bg-brand-100 px-4 py-1.5 font-mono text-xl font-extrabold tracking-widest text-brand-700">{code}</span>
                            <button
                              type="button"
                              aria-label="Copier le code"
                              onClick={() => {
                                navigator.clipboard?.writeText(code).catch(() => {});
                                showToast(`Code ${code} copié.`, "info");
                              }}
                              className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-brand-700 hover:bg-brand-50"
                            >
                              <Copy aria-hidden className="size-4" />
                            </button>
                          </div>
                          <p className={cn("flex items-center gap-1.5 text-sm", expired ? "font-semibold text-red-700" : "text-ink")} aria-live="polite">
                            <Timer aria-hidden className="size-4" />
                            {isClosed ? "Pointage fermé" : expired ? "Code expiré" : `Expire dans : ${mm} min ${ss} s`}
                          </p>
                          {expired && !isClosed && (
                            <Button
                              size="sm"
                              variant="soft"
                              icon={RefreshCw}
                              onClick={() => {
                                setCode(newCode());
                                setLeft(600);
                              }}
                            >
                              Régénérer le code
                            </Button>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Button variant="soft" icon={Check} disabled={isClosed} onClick={close}>
                          Clôturer la séance
                        </Button>
                        <Button icon={Clock} disabled={isClosed} onClick={() => (setLeft((s) => s + 900), showToast("Pointage prolongé de 15 minutes.", "info"))}>
                          Prolonger (+15 min)
                        </Button>
                      </div>
                      {nextLive && (
                        <Button
                          variant="primary"
                          className="w-full"
                          icon={CalendarDays}
                          onClick={() => {
                            setClosed(null);
                            setAbsent(INITIAL_ABSENT);
                            setCode(newCode());
                            setLeft(452);
                          }}
                        >
                          Ouvrir la séance suivante : {nextLive.course} ({nextLive.time})
                        </Button>
                      )}
                    </div>
                  )
                )}
              </Card>

              <Card>
                <CardHeader
                  icon={CalendarDays}
                  title={`Liste de présence – Étudiants (${live?.group ?? "—"})`}
                  right={
                    <Badge tone="violet">
                      {presentCount} / {STUDENTS.length}
                    </Badge>
                  }
                />
                <div className="flex gap-2 px-4 pt-4">
                  <div className="relative flex-1">
                    <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                    <input className={cn(inputClass, "pl-9")} placeholder="Rechercher un étudiant…" aria-label="Rechercher un étudiant" value={q} onChange={(e) => setQ(e.target.value)} />
                  </div>
                  <div className="w-32">
                    <Select aria-label="Filtrer les étudiants" value={show} onChange={(e) => setShow(e.target.value as typeof show)}>
                      <option value="tous">Tous</option>
                      <option value="presents">Présents</option>
                      <option value="absents">Absents</option>
                    </Select>
                  </div>
                </div>
                <table className="mt-3 w-full text-sm">
                  <caption className="sr-only">Liste de présence</caption>
                  <thead className="bg-surface text-left text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th scope="col" className="px-4 py-2 font-semibold">#</th>
                      <th scope="col" className="px-2 py-2 font-semibold">Étudiant</th>
                      <th scope="col" className="px-2 py-2 font-semibold">Statut</th>
                      <th scope="col" className="px-4 py-2 text-right font-semibold">Pointage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {visible.map((s) => (
                      <tr key={s.name}>
                        <td className="px-4 py-2 text-muted">{s.i + 1}</td>
                        <th scope="row" className="px-2 py-2 text-left font-semibold text-ink">{s.name}</th>
                        <td className="px-2 py-2">
                          <button
                            type="button"
                            disabled={isClosed}
                            onClick={() => toggle(s.i)}
                            aria-label={`${s.name} : ${s.present ? "présent" : "absent"}. ${isClosed ? "" : "Cliquer pour changer."}`}
                            className="cursor-pointer disabled:cursor-default"
                          >
                            {s.present ? <Badge tone="green" icon={Check}>Présent</Badge> : <Badge tone="red" icon={X}>Absent</Badge>}
                          </button>
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-xs text-ink">{s.present ? stamps[s.i] : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!q && show === "tous" && (
                  <div className="border-t border-line px-4 py-2">
                    <Button size="sm" variant="ghost" onClick={() => setAll(!all)}>
                      {all ? "Réduire la liste" : `Afficher les ${STUDENTS.length} étudiants`}
                    </Button>
                  </div>
                )}
              </Card>
            </div>

            <Card>
              <CardHeader icon={FileText} title={`Historique des séances (${live?.group ?? "L2-GL"})`} />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-sm">
                  <thead className="bg-surface text-left text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Date</th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">Cours</th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">Enseignant</th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">Prés. ens.</th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">Prés. étud.</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {live && (
                      <tr>
                        <td className="px-4 py-2.5 text-ink">Mar. 10 nov. 2026</td>
                        <td className="px-2 py-2.5 text-ink">
                          {live.course} ({live.kind})
                        </td>
                        <td className="px-2 py-2.5 text-ink">{live.teacher}</td>
                        <td className="px-2 py-2.5">
                          <CircleCheck aria-label="Présent" className="size-5 text-emerald-600" />
                        </td>
                        <td className="px-2 py-2.5 text-ink">
                          {presentCount} / {STUDENTS.length} ({Math.round((presentCount / STUDENTS.length) * 100)} %)
                        </td>
                        <td className="px-4 py-2.5">{isClosed ? <Badge tone="green">Réalisée</Badge> : <Badge tone="blue">En cours</Badge>}</td>
                      </tr>
                    )}
                    {PRESENCE_HISTORY.slice(1).map((h) => (
                      <tr key={h.date + h.course}>
                        <td className="px-4 py-2.5 text-ink">{h.date}</td>
                        <td className="px-2 py-2.5 text-ink">{h.course}</td>
                        <td className="px-2 py-2.5 text-ink">{h.teacher}</td>
                        <td className="px-2 py-2.5">{h.ens === "present" ? <CircleCheck aria-label="Présent" className="size-5 text-emerald-600" /> : <CircleX aria-label="Absent" className="size-5 text-red-600" />}</td>
                        <td className="px-2 py-2.5 text-ink">{h.etu}</td>
                        <td className="px-4 py-2.5">{h.status === "realisee" ? <Badge tone="green">Réalisée</Badge> : <Badge tone="red">Annulée</Badge>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          <aside className="grid content-start gap-5 md:grid-cols-2 2xl:grid-cols-1">
            <Card>
              <CardHeader icon={ShieldCheck} title="Processus de présence" />
              <ol className="space-y-4 p-5">
                {[
                  ["Ouverture de la séance", "L'enseignant se connecte et démarre le cours."],
                  ["Pointage des étudiants", "Les étudiants scannent le QR code ou saisissent le code de présence depuis leur téléphone."],
                  ["Clôture et validation", "L'enseignant clôture la séance et confirme la présence."],
                ].map(([t, d], i) => (
                  <li key={t} className="flex gap-3">
                    <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">{i + 1}</span>
                    <span>
                      <span className="block text-sm font-bold text-ink">{t}</span>
                      <span className="block text-[13px] text-muted">{d}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </Card>
            <Card>
              <CardHeader icon={Smartphone} title="Côté enseignant (application mobile)" />
              <div className="flex justify-around gap-2 p-4">
                <Phone caption="1. Démarrer la séance">
                  <span className="text-[9px] font-bold text-brand-700">EduPlan</span>
                  <span className="rounded-md bg-brand-600 px-2 py-1.5 text-[10px] font-bold text-white">Démarrer le cours</span>
                </Phone>
                <Phone caption="2. Partager le QR code / code">
                  <DemoQr value={code} size={56} />
                  <span className="font-mono text-[9px] font-bold text-ink">Code : {code}</span>
                </Phone>
                <Phone caption="3. Clôturer et valider">
                  <CircleCheck aria-hidden className="size-8 text-emerald-600" />
                  <span className="text-[10px] font-bold text-ink">Séance validée</span>
                  <span className="text-[9px] text-muted">
                    {presentCount} / {STUDENTS.length} présents
                  </span>
                </Phone>
              </div>
            </Card>
            <Card>
              <CardHeader icon={Smartphone} title="Côté étudiant (application mobile)" />
              <div className="flex justify-around gap-2 p-4">
                <Phone caption="1. Ouvrir l'application">
                  <ScanLine aria-hidden className="size-8 text-brand-600" />
                  <span className="text-[10px] font-bold text-ink">Scanner le QR code</span>
                </Phone>
                <Phone caption="2. Scanner le QR code">
                  <span className="rounded-md border-2 border-emerald-500 p-1">
                    <QrCode aria-hidden className="size-10 text-ink" />
                  </span>
                </Phone>
                <Phone caption="3. Confirmation immédiate">
                  <CircleCheck aria-hidden className="size-8 text-emerald-600" />
                  <span className="text-[10px] font-bold text-ink">Présence enregistrée</span>
                  <span className="text-[9px] text-muted">13:28</span>
                </Phone>
              </div>
            </Card>
          </aside>
        </div>
      )}

      {tab === "justif" && (
        <Card>
          <ul className="divide-y divide-line">
            {justifs.map((j) => (
              <li key={j.id} className="flex flex-wrap items-center gap-3 px-5 py-4 text-sm">
                <FileText aria-hidden className="size-5 text-brand-600" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink">{j.who}</span>
                  <span className="block text-muted">{j.what}</span>
                </span>
                {j.state === "attente" ? (
                  <div className="flex gap-2">
                    <Button size="sm" variant="danger" icon={X} onClick={() => (setJustifs(justifs.map((x) => (x.id === j.id ? { ...x, state: "refuse" } : x))), showToast(`Justificatif de ${j.who} refusé.`, "warning"))}>
                      Refuser
                    </Button>
                    <Button size="sm" variant="success" icon={Check} onClick={() => (setJustifs(justifs.map((x) => (x.id === j.id ? { ...x, state: "valide" } : x))), showToast(`Justificatif de ${j.who} validé.`))}>
                      Valider
                    </Button>
                  </div>
                ) : (
                  <Badge tone={j.state === "valide" ? "green" : "red"}>{j.state === "valide" ? "Validé" : "Refusé"}</Badge>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {tab === "anomalies" && (
        <Card>
          <ul className="divide-y divide-line">
            {anomalies.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-4 text-sm">
                <Fingerprint aria-hidden className={cn("size-5", a.done ? "text-emerald-600" : "text-amber-600")} />
                <span className={cn("flex-1", a.done ? "text-muted line-through" : "text-ink")}>{a.text}</span>
                {a.done ? (
                  <Badge tone="green">Traitée</Badge>
                ) : (
                  <Button size="sm" variant="soft" icon={Check} onClick={() => (setAnomalies(anomalies.map((x) => (x.id === a.id ? { ...x, done: true } : x))), showToast("Anomalie marquée comme traitée."))}>
                    Marquer comme traitée
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {tab === "rattrapages" && (
        <Card className="p-5">
          {retakes.length === 0 ? (
            <p className="text-sm text-muted">Aucune heure à rattraper.</p>
          ) : (
            <ul className="space-y-2">
              {retakes.map((r) => (
                <li key={r.id} className="flex items-center justify-between rounded-lg bg-surface px-4 py-3 text-sm">
                  <span className="text-ink">{r.label}</span>
                  <span className="font-semibold text-ink">{r.hours} h</span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/exploitation/suivi/" className="mt-4 inline-flex min-h-10 items-center gap-2 font-semibold text-brand-700 hover:underline">
            Planifier les rattrapages dans le suivi des cours
          </Link>
        </Card>
      )}

      {tab === "stats" && (
        <Card className="space-y-4 p-5">
          {[
            ["Anglais technique (TD)", 92],
            ["Réseaux informatiques (TP)", 100],
            ["Génie logiciel (TD)", 64],
            ["Algorithmique (CM)", 96],
            ["Séance en cours", Math.round((presentCount / STUDENTS.length) * 100)],
          ].map(([k, v]) => (
            <div key={k as string} className="grid items-center gap-3 sm:grid-cols-[240px_minmax(0,1fr)_50px]">
              <span className="text-sm font-semibold text-ink">{k}</span>
              <ProgressBar value={v as number} tone={(v as number) < 75 ? "orange" : "green"} label={`Taux de présence : ${k}`} />
              <span className="text-right text-sm font-bold text-ink">{v} %</span>
            </div>
          ))}
        </Card>
      )}

      <Card as="div" className="flex flex-wrap items-center gap-x-8 gap-y-3 px-5 py-4">
        <span className="flex items-center gap-2 font-bold text-ink">
          <ShieldCheck aria-hidden className="size-6 text-brand-600" /> Sécurité et anti-fraude
        </span>
        {["QR code dynamique et limité dans le temps", "Géolocalisation (optionnelle)", "Horodatage et traçabilité", "Détection des doublons"].map((t) => (
          <span key={t} className="flex items-center gap-2 text-sm text-ink">
            <Check aria-hidden className="size-4 text-emerald-600" />
            {t}
          </span>
        ))}
      </Card>
    </div>
  );
}
