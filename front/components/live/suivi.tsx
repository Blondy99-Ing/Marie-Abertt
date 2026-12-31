"use client";

import { ArrowLeftRight, BookText, CalendarCheck, CalendarX, Check, Download, Plus, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Modal, PageHeader, Select, inputClass } from "@/components/ui";
import { api, download } from "@/lib/api";
import { can, useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { addDays, instant, local, longDate, monday, today } from "@/lib/time";
import { useAction, useApi } from "@/lib/use-api";
import { LessonLog } from "./cahier";
import { AskChange } from "./changements";
import { Failure, Loading, type Occurrence } from "./common";
import { WeekGrid, WeekNav } from "./week-grid";

interface Block {
  id: string;
  kind: string;
  from: string;
  to: string;
  reason: string;
  state: "declared" | "active";
  impacted?: Occurrence[];
}

const BLOCK: Record<string, string> = { absence: "Absence", maintenance: "Maintenance", closure: "Fermeture", other: "Autre" };

export function LiveSuivi() {
  const { me } = useSession();
  const tz = me!.timezone;
  const params = useSearchParams();
  const [week, setWeek] = useState(() => { const asked = params.get("semaine") ?? ""; return monday(/^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked)) ? asked : today(tz)); });
  const q = `from=${week}&to=${addDays(week, 6)}`;
  const staff = can(me, "timetable.read");
  const groups = useApi<Array<{ id: string; code: string }>>(staff && can(me, "academics.read") ? "atomic-groups" : null, true);
  const [group, setGroup] = useState("");
  const tt = useApi<Occurrence[]>(`timetable?${q}${group ? `&group=${group}` : ""}`);
  const [sel, setSel] = useState<Occurrence | null>(null);
  const act = useAction();
  const blocks = can(me, "operations.manage") || can(me, "availability.self");
  const next = useApi<Occurrence[]>(tt.data?.length === 0 ? `timetable?from=${week}&to=${addDays(week, 70)}${group ? `&group=${group}` : ""}` : null);
  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        icon={CalendarCheck}
        title={staff ? "Planning officiel" : "Mon planning"}
        subtitle="Uniquement ce qui est publié."
        actions={
          <Button icon={Download} disabled={act.busy} onClick={() => act.run(() => download(`timetable.csv?${q}${group ? `&group=${group}` : ""}`, "emploi-du-temps.csv"))}>
            Exporter en CSV
          </Button>
        }
      />
      <Card className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-5 py-4">
          {groups.data ? (
            <Field label="Groupe" htmlFor="tg" className="w-56">
              <Select id="tg" value={group} onChange={(e) => (setGroup(e.target.value), setSel(null))}>
                <option value="">Tous</option>
                {groups.data.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.code}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <span />
          )}
          <WeekNav week={week} onChange={(w) => (setWeek(w), setSel(null))} />
        </div>
        <div className="p-4">
          {tt.error && <Failure error={tt.error} retry={tt.reload} />}
          {tt.loading && !tt.data && <Loading />}
          {tt.data && tt.data.length > 0 && <WeekGrid week={week} items={tt.data} tz={tz} selected={sel?.id} onSelect={(o) => setSel(sel?.id === o.id ? null : o)} />}
          {tt.data?.length === 0 && (
            <EmptyState
              icon={CalendarX}
              title="Aucune séance publiée cette semaine"
              text={next.data?.[0] ? `Prochaine séance : ${longDate(local(next.data[0].starts_at, tz).date)}.` : "Rien de publié dans les dix semaines qui suivent."}
              action={
                next.data?.[0] && (
                  <Button variant="primary" onClick={() => setWeek(monday(local(next.data![0].starts_at, tz).date))}>
                    Y aller
                  </Button>
                )
              }
            />
          )}
        </div>
      </Card>
      {sel && <Session o={sel} tz={tz} onDone={() => (setSel(null), tt.reload())} />}
      {blocks && <Blocks tz={tz} />}
    </div>
  );
}

function Session({ o, tz, onDone }: { o: Occurrence; tz: string; onDone: () => void }) {
  const { me } = useSession();
  const act = useAction();
  const a = local(o.starts_at, tz);
  const mine = o.teachers.some((t) => t.id === me?.teacher) || can(me, "operations.manage");
  // comparé au chargement du détail : le serveur reste juge
  const [begun] = useState(() => Date.parse(o.starts_at) <= Date.now());
  const [asking, setAsking] = useState(false);
  const [log, setLog] = useState(false);
  const lost = o.status === "cancelled" || o.execution_status === "not_delivered";
  const mark = (status: string) =>
    act.run(async () => {
      await api(`sessions/${o.session_id}/execution`, "POST", { status });
      showToast("Constat enregistré.");
      onDone();
    });
  return (
    <Card>
      <CardHeader title={`${o.course} (${o.modality})`} subtitle={`${longDate(a.date)}, ${a.time} – ${local(o.ends_at, tz).time}, salle ${o.rooms.map((r) => r.code).join(", ") || "aucune"}`} right={o.status === "cancelled" ? <Badge tone="red">Annulée</Badge> : o.execution_status !== "planned" ? <Badge tone={o.execution_status === "delivered" ? "green" : "red"}>{o.execution_status === "delivered" ? "Faite" : "Non faite"}</Badge> : undefined} />
      <div className="flex flex-wrap items-center gap-2 p-5 text-sm">
        <span className="mr-auto text-muted">
          {o.teachers.map((t) => t.name).join(", ")} · {o.groups.map((g) => g.code).join(", ")}
        </span>
        {mine && o.status === "planned" && begun && (
          <>
            <Button size="sm" variant="success" icon={Check} disabled={act.busy} onClick={() => mark("delivered")}>
              Séance faite
            </Button>
            <Button size="sm" variant="danger" icon={X} disabled={act.busy} onClick={() => mark("not_delivered")}>
              Non faite
            </Button>
          </>
        )}
        {mine && o.status === "planned" && !begun && <span className="text-muted">Le constat sera possible une fois la séance commencée.</span>}
        {mine && !lost && begun && (
          <Button size="sm" icon={BookText} onClick={() => setLog(true)}>
            Cahier de texte
          </Button>
        )}
        {mine && can(me, "changes.request") && (lost || !begun) && (
          <Button size="sm" icon={ArrowLeftRight} onClick={() => setAsking(true)}>
            {lost ? "Demander un rattrapage" : "Demander un changement"}
          </Button>
        )}
      </div>
      {log && <LessonLog o={o} onClose={() => setLog(false)} />}
      {asking && <AskChange session={o.session_id} onClose={() => setAsking(false)} onDone={() => setAsking(false)} />}
    </Card>
  );
}

export function Blocks({ tz }: { tz: string }) {
  const { me } = useSession();
  const list = useApi<Block[]>("resource-blocks");
  const [adding, setAdding] = useState(false);
  const act = useAction();
  const manage = can(me, "operations.manage");
  const send = (b: Block, action: string) =>
    act.run(async () => {
      await api(`resource-blocks/${b.id}/${action}`, "POST", {});
      showToast(action === "activate" ? "Indisponibilité effective." : "Indisponibilité annulée.");
      list.reload();
    });
  const fr = (date: string) => date.split("-").reverse().join("/");
  const span = (b: Block) => {
    const [a, z] = [local(b.from, tz), local(b.to, tz)];
    if (a.minutes || z.minutes) return `du ${fr(a.date)} ${a.time} au ${fr(z.date)} ${z.time}`;
    const last = addDays(z.date, -1); // journées entières : de minuit à minuit
    return a.date === last ? `le ${fr(a.date)}` : `du ${fr(a.date)} au ${fr(last)}`;
  };
  return (
    <Card>
      <CardHeader
        icon={CalendarX}
        title="Absences et indisponibilités"
        subtitle="Déclarée : bloque toute nouvelle publication sur la plage. Effective : une fois les séances traitées."
        right={
          <Button size="sm" variant="soft" icon={Plus} onClick={() => setAdding(true)}>
            Déclarer
          </Button>
        }
      />
      {list.error && <Failure error={list.error} retry={list.reload} />}
      {list.loading && !list.data && <Loading />}
      <ul className="divide-y divide-line">
        {(list.data ?? []).map((b) => (
          <li key={b.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
            <Badge tone={b.state === "active" ? "red" : "orange"}>{b.state === "active" ? "Effective" : "Déclarée"}</Badge>
            <span className="font-semibold text-ink">{BLOCK[b.kind] ?? b.kind}</span>
            <span className="text-muted">
              {span(b)} · {b.reason}
            </span>
            <span className="ml-auto flex gap-2">
              {manage && b.state === "declared" && (
                <Button size="sm" disabled={act.busy} onClick={() => send(b, "activate")}>
                  Rendre effective
                </Button>
              )}
              {(manage || b.state === "declared") && (
                <Button size="sm" variant="danger" disabled={act.busy} onClick={() => send(b, "cancel")}>
                  Annuler
                </Button>
              )}
            </span>
          </li>
        ))}
        {list.data?.length === 0 && <li className="px-5 py-4 text-sm text-muted">Aucune indisponibilité.</li>}
      </ul>
      {adding && (
        <Declare
          tz={tz}
          onClose={() => setAdding(false)}
          onDone={(n) => {
            setAdding(false);
            list.reload();
            showToast(n ? `Déclarée. ${n} séance${n > 1 ? "s" : ""} publiée${n > 1 ? "s" : ""} à traiter.` : "Déclarée, aucune séance publiée touchée.", n ? "warning" : "success");
          }}
        />
      )}
    </Card>
  );
}

function Declare({ tz, onClose, onDone }: { tz: string; onClose: () => void; onDone: (n: number) => void }) {
  const { me } = useSession();
  const manage = can(me, "operations.manage");
  const teachers = useApi<Array<{ id: string; title: string | null; last_name: string; first_name: string }>>(manage && can(me, "resources.read") ? "teachers" : null, true);
  const rooms = useApi<Array<{ id: string; code: string }>>(manage && can(me, "resources.read") ? "rooms" : null, true);
  const day = today(tz);
  const [target, setTarget] = useState(manage ? "" : `teacher:${me?.teacher ?? ""}`);
  const [from, setFrom] = useState(`${day}T07:00`);
  const [to, setTo] = useState(`${day}T18:30`);
  const [reason, setReason] = useState("");
  const act = useAction();
  const ok = target.split(":")[1] && from && to && to > from && reason.trim();
  return (
    <Modal
      open
      onClose={onClose}
      title="Déclarer une indisponibilité"
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            disabled={!ok || act.busy}
            onClick={() =>
              act.run(async () => {
                const [kind, id] = target.split(":");
                const b = await api<Block>("resource-blocks", "POST", { [kind]: id, from: instant(from.slice(0, 10), from.slice(11, 16), tz), to: instant(to.slice(0, 10), to.slice(11, 16), tz), reason: reason.trim() });
                onDone(b.impacted?.length ?? 0);
              })
            }
          >
            Déclarer
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {manage && (
          <Field label="Enseignant ou salle" htmlFor="bt" required>
            <Select id="bt" value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Choisir…</option>
              <optgroup label="Enseignants">
                {(teachers.data ?? []).map((t) => (
                  <option key={t.id} value={`teacher:${t.id}`}>
                    {[t.title, t.last_name, t.first_name].filter(Boolean).join(" ")}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Salles">
                {(rooms.data ?? []).map((r) => (
                  <option key={r.id} value={`room:${r.id}`}>
                    {r.code}
                  </option>
                ))}
              </optgroup>
            </Select>
          </Field>
        )}
        {!manage && !me?.teacher && <p className="text-sm text-amber-800">Votre compte n&apos;est pas encore lié à une fiche d&apos;enseignant.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Du" htmlFor="bf" required>
            <input id="bf" type="datetime-local" className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="Au" htmlFor="be" required error={to && from && to <= from ? "La fin doit suivre le début." : ""}>
            <input id="be" type="datetime-local" className={inputClass} value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
        <Field label="Motif" htmlFor="br" required>
          <input id="br" className={inputClass} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
