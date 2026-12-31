"use client";

import { ClipboardCheck, Clock, Pencil, TriangleAlert, UserCheck, UserX } from "lucide-react";
import { useState } from "react";
import { Badge, Button, ButtonLink, Callout, Card, CardHeader, EmptyState, Field, Kpi, Modal, PageHeader, Select, type Tone } from "@/components/ui";
import { useSession } from "@/lib/session";
import { addDays, delay, hours, local, longDate, monday, today } from "@/lib/time";
import { useApi } from "@/lib/use-api";
import { Failure, Loading, type Occurrence } from "./common";
import { Attendance, type AttendanceData } from "./teacher-portal";
import { WeekNav } from "./week-grid";

type State = "done" | "open" | "missing" | "upcoming" | "empty" | "cancelled";
interface Session extends Occurrence {
  expected: number;
  present: number;
  absent: number;
  attendance: State;
}
interface Overview {
  sessions: Session[];
  absences: Array<{ id: string; registration_number: string; last_name: string; first_name: string; sessions: number; absent: number; missed_minutes: number }>;
}

const LABEL: Record<State, [string, Tone]> = {
  open: ["Appel ouvert", "blue"],
  missing: ["Appel non fait", "red"],
  done: ["Appel fait", "green"],
  upcoming: ["À venir", "gray"],
  empty: ["Aucun inscrit", "orange"],
  cancelled: ["Annulée", "navy"],
};

export function LivePresences() {
  const { me } = useSession();
  const tz = me!.timezone;
  const [week, setWeek] = useState(monday(today(tz)));
  const [filter, setFilter] = useState<State | "">("");
  const [open, setOpen] = useState<Session | null>(null);
  const [fixing, setFixing] = useState(false);
  const [clock] = useState(() => Date.now());
  // le serveur reste juge ; ici on choisit seulement la fenêtre à ouvrir
  const started = (s: Session) => Date.parse(s.starts_at) - 15 * 60_000 <= clock;
  const late = (s: Session) => clock > Date.parse(s.ends_at) + 120 * 60_000;
  const close = () => (setOpen(null), setFixing(false), data.reload());
  const data = useApi<Overview>(`attendance?from=${week}&to=${addDays(week, 6)}`);
  const all = data.data?.sessions ?? [];
  const n = (s: State) => all.filter((x) => x.attendance === s).length;
  const present = all.reduce((s, x) => s + x.present, 0);
  const marked = present + all.reduce((s, x) => s + x.absent, 0);
  const shown = all.filter((x) => !filter || x.attendance === filter);
  const days = [...new Set(shown.map((x) => local(x.starts_at, tz).date))];
  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader icon={UserCheck} title="Présences" subtitle="L'appel est fait par l'enseignant sur son téléphone. Ici, vous voyez où il manque et qui s'absente." actions={<WeekNav week={week} onChange={setWeek} />} />
      {data.error && <Failure error={data.error} retry={data.reload} />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi icon={Clock} value={String(all.length)} label="Séances de la semaine" />
        <Kpi icon={ClipboardCheck} tone="green" value={String(n("done"))} label="Appels faits" />
        <Kpi icon={TriangleAlert} tone={n("missing") ? "red" : "green"} value={String(n("missing"))} label="Appels non faits" />
        <Kpi icon={UserCheck} tone="violet" value={marked ? `${Math.round((present / marked) * 100)} %` : "–"} label="Taux de présence" />
      </div>
      {n("empty") > 0 && (
        <Callout tone="orange" icon={TriangleAlert} title={`${n("empty")} séance${n("empty") > 1 ? "s" : ""} sans étudiant inscrit`}>
          <p>L&apos;enseignant y verra une feuille d&apos;appel vide.</p>
          <ButtonLink href="/ressources/etudiants/" size="sm" className="mt-2">
            Inscrire les étudiants
          </ButtonLink>
        </Callout>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="min-w-0">
          <CardHeader
            icon={ClipboardCheck}
            title="Séances"
            right={
              <Field label="État de l'appel" htmlFor="pf" className="w-48">
                <Select id="pf" value={filter} onChange={(e) => setFilter(e.target.value as State | "")}>
                  <option value="">Tous</option>
                  {(Object.keys(LABEL) as State[]).map((s) => (
                    <option key={s} value={s}>
                      {LABEL[s][0]} ({n(s)})
                    </option>
                  ))}
                </Select>
              </Field>
            }
          />
          {data.loading && !data.data && <Loading />}
          {data.data && shown.length === 0 && (
            <div className="p-5">
              <EmptyState icon={Clock} title="Aucune séance" text={all.length ? "Aucune séance dans cet état." : "Rien de publié cette semaine."} />
            </div>
          )}
          {days.map((d) => (
            <section key={d} aria-label={longDate(d)}>
              <h3 className="border-b border-line bg-surface/60 px-5 py-2 text-[13px] font-bold capitalize text-ink">{longDate(d)}</h3>
              <ul className="divide-y divide-line">
                {shown
                  .filter((x) => local(x.starts_at, tz).date === d)
                  .map((x) => (
                    <li key={x.id}>
                      <button type="button" onClick={() => setOpen(x)} className="flex w-full cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-left text-sm hover:bg-brand-50/50">
                        <span className="w-24 shrink-0 tabular-nums text-muted">
                          {local(x.starts_at, tz).time} – {local(x.ends_at, tz).time}
                        </span>
                        <span className="min-w-48 flex-1">
                          <span className="block font-semibold text-ink">
                            {x.course} ({x.modality})
                          </span>
                          <span className="block text-[13px] text-muted">
                            {x.teachers.map((t) => t.name).join(", ")} · {x.groups.map((g) => g.code).join(", ")} · {x.rooms.map((r) => r.code).join(", ") || "sans salle"}
                          </span>
                        </span>
                        {x.attendance === "done" && (
                          <span className="tabular-nums text-ink">
                            {x.present} / {x.expected}
                          </span>
                        )}
                        <Badge tone={LABEL[x.attendance][1]}>{LABEL[x.attendance][0]}</Badge>
                      </button>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </Card>
        <Card>
          <CardHeader icon={UserX} title="Absents de la semaine" />
          <ul className="divide-y divide-line">
            {(data.data?.absences ?? []).map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-ink">
                    {a.last_name} {a.first_name}
                  </span>
                  <span className="text-[13px] text-muted">{a.registration_number}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-bold text-red-700">{hours(a.missed_minutes)}</span>
                  <span className="text-[13px] text-muted">
                    {a.absent} sur {a.sessions} appel{a.sessions > 1 ? "s" : ""}
                  </span>
                </span>
              </li>
            ))}
            {data.data?.absences.length === 0 && <li className="px-5 py-4 text-sm text-muted">Aucune absence relevée.</li>}
          </ul>
        </Card>
      </div>
      {open && (open.attendance === "open" || fixing ? <Attendance occurrence={open} correction={late(open)} onClose={close} /> : <Roster o={open} tz={tz} onClose={close} onFix={started(open) && ["done", "missing"].includes(open.attendance) ? () => setFixing(true) : undefined} />)}
    </div>
  );
}

function Roster({ o, tz, onClose, onFix }: { o: Session; tz: string; onClose: () => void; onFix?: () => void }) {
  const live = o.attendance !== "cancelled";
  const { opens, closes } = useSession().me?.attendance ?? { opens: 15, closes: 120 };
  const data = useApi<AttendanceData>(live ? `occurrences/${o.id}/attendance` : null);
  const sorted = [...(data.data?.students ?? [])].sort((a, b) => a.last_name.localeCompare(b.last_name));
  return (
    <Modal open onClose={onClose} title={`${o.course} (${o.modality})`} description={`${longDate(local(o.starts_at, tz).date)}, ${local(o.starts_at, tz).time}`} footer={<><Button onClick={onClose}>Fermer</Button>{onFix && <Button variant="primary" icon={Pencil} onClick={onFix}>{o.attendance === "done" ? "Corriger l'appel" : "Faire l'appel"}</Button>}</>}>
      <Badge tone={LABEL[o.attendance][1]}>{LABEL[o.attendance][0]}</Badge>
      {o.attendance === "upcoming" && <p className="mt-2 text-sm text-muted">L&apos;appel s&apos;ouvre {delay(opens)} avant le cours. Voici la liste attendue.</p>}
      {o.attendance === "missing" && <p className="mt-2 text-sm text-muted">L&apos;enseignant ne peut plus faire l&apos;appel ({delay(closes)} après le cours). Vous pouvez le faire à sa place, avec un motif.</p>}
      {data.error && <Failure error={data.error} retry={data.reload} />}
      {data.loading && !data.data && <Loading />}
      <ul className="mt-3 divide-y divide-line rounded-lg border border-line empty:hidden">
        {sorted.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
            <span>
              <span className="font-semibold text-ink">
                {s.last_name} {s.first_name}
              </span>{" "}
              <span className="text-muted">
                {s.registration_number} · {s.group}
              </span>
            </span>
            {s.status && <Badge tone={s.status === "present" ? "green" : "red"}>{s.status === "present" ? "Présent" : "Absent"}</Badge>}
          </li>
        ))}
      </ul>
      {data.data && sorted.length === 0 && <p className="mt-3 text-sm text-muted">Aucun étudiant inscrit dans les groupes de cette séance.</p>}
    </Modal>
  );
}
