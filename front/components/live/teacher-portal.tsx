"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowLeftRight, BookText, CalendarDays, CalendarX, Check, Clock3, GraduationCap, Inbox, Save, UserCheck, UserRound, X } from "lucide-react";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { addDays, delay, local, longDate, today } from "@/lib/time";
import { useAction, useApi } from "@/lib/use-api";
import { Avatar, Badge, Button, Card, CardHeader, Field, Modal, PageHeader, Tabs, inputClass } from "@/components/ui";
import { LessonLog } from "./cahier";
import { AskChange, MyChanges } from "./changements";
import { Failure, Loading, type Occurrence } from "./common";
import { Blocks } from "./suivi";

interface Profile { id: string; employee_code: string | null; title: string | null; first_name: string; last_name: string; grade: string | null; email: string | null; phone: string | null; status: string }
interface Slot { id: string; weekday: number; start: string; end: string; label: string | null }
interface AvailabilityData { note: string; available: Array<{ weekday: number; start: string; end: string }>; preferences: Array<{ weekday: number; start: string; end: string; weight: number }>; slots: Slot[] }
type Choice = "none" | "available" | "preferred";
export interface Student { id: string; registration_number: string; first_name: string; last_name: string; group: string; status: "present" | "absent" | null; note: string }
export interface AttendanceData { occurrence: string; starts_at: string; ends_at: string; students: Student[]; closed: boolean }

const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const hm = (x: string) => x.slice(0, 5);
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const name = (p: Profile) => [p.title, p.last_name, p.first_name].filter(Boolean).join(" ");

export function TeacherPortal() {
  const profile = useApi<Profile>("me/profile");
  const tz = useSession().me?.timezone ?? "Africa/Douala";
  // l'onglet est dans l'adresse : une notification peut y mener
  const router = useRouter();
  const tab = useSearchParams().get("onglet") ?? "planning";
  const setTab = (id: string) => router.replace(`/enseignant/?onglet=${id}`, { scroll: false });
  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-20 md:pb-6">
      <PageHeader icon={GraduationCap} title="Mon espace enseignant" subtitle="Planning, demandes, absences, disponibilités et appel des étudiants." />
      <Tabs label="Sections de l'espace enseignant" value={tab} onChange={setTab} tabs={[
        { id: "planning", label: "Mes cours", icon: CalendarDays },
        { id: "changes", label: "Mes demandes", icon: Inbox },
        { id: "absences", label: "Mes absences", icon: CalendarX },
        { id: "availability", label: "Disponibilités", icon: Clock3 },
        { id: "profile", label: "Mon profil", icon: UserRound },
      ]} />
      {profile.loading && <Loading />}
      {profile.error && <Failure error={profile.error} retry={profile.reload} />}
      {profile.data && tab === "planning" && <MyClasses />}
      {profile.data && tab === "changes" && <MyChanges />}
      {profile.data && tab === "absences" && <Blocks tz={tz} />}
      {profile.data && tab === "availability" && <MyAvailability />}
      {profile.data && tab === "profile" && <MyProfile profile={profile.data} />}
    </div>
  );
}

function MyProfile({ profile }: { profile: Profile }) {
  return <Card className="p-5"><div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start"><Avatar name={name(profile)} size="xl" /><div className="min-w-0"><h2 className="text-xl font-extrabold text-ink">{name(profile)}</h2><p className="text-muted">{profile.grade ?? "Enseignant"}</p><dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2"><div><dt className="text-muted">Matricule</dt><dd className="font-semibold">{profile.employee_code ?? "Non renseigné"}</dd></div><div><dt className="text-muted">Statut</dt><dd><Badge tone="green">{profile.status === "active" ? "Actif" : profile.status}</Badge></dd></div><div><dt className="text-muted">Courriel</dt><dd className="font-semibold">{profile.email ?? "Non renseigné"}</dd></div><div><dt className="text-muted">Téléphone</dt><dd className="font-semibold">{profile.phone ?? "Non renseigné"}</dd></div></dl></div></div></Card>;
}

function MyAvailability() {
  const saved = useApi<AvailabilityData>("me/availability");
  const [draft, setDraft] = useState<Record<string, Choice> | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const action = useAction();
  const teaching = [...new Map((saved.data?.slots ?? []).map((s) => [`${s.weekday}-${hm(s.start)}-${hm(s.end)}`, s])).values()]
    .sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start));
  const values = draft ?? Object.fromEntries(teaching.map((s) => {
    const preferred = saved.data?.preferences.some((p) => p.weekday === s.weekday && hm(p.start) <= hm(s.start) && hm(p.end) >= hm(s.end));
    const available = saved.data?.available.some((p) => p.weekday === s.weekday && hm(p.start) <= hm(s.start) && hm(p.end) >= hm(s.end));
    return [s.id, preferred ? "preferred" : available ? "available" : "none"];
  }));
  if (saved.loading && !saved.data) return <Loading />;
  if (saved.error) return <Failure error={saved.error} retry={saved.reload} />;
  return <Card><CardHeader icon={Clock3} title="Mes disponibilités et préférences" subtitle="Les créneaux proviennent de la configuration pédagogique de votre établissement." /><div className="space-y-4 p-4 md:p-5">
    <div className="flex flex-wrap gap-3 text-xs"><Badge tone="gray">Indisponible</Badge><Badge tone="green">Disponible</Badge><Badge tone="violet">Préféré</Badge></div>
    {!teaching.length && <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">Aucun créneau d’enseignement n’est configuré.</p>}
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{teaching.map((s) => { const v = values[s.id] ?? "none"; return <button key={s.id} type="button" onClick={() => setDraft({ ...values, [s.id]: v === "none" ? "available" : v === "available" ? "preferred" : "none" })} className={`rounded-xl border p-3 text-left transition ${v === "preferred" ? "border-violet-300 bg-violet-50" : v === "available" ? "border-emerald-300 bg-emerald-50" : "border-line bg-slate-50"}`}><span className="block font-bold text-ink">{DAYS[s.weekday - 1]} · {hm(s.start)}–{hm(s.end)}</span><span className="text-xs text-muted">{s.label || "Cours"} · {v === "preferred" ? "Préféré" : v === "available" ? "Disponible" : "Indisponible"}</span></button>; })}</div>
    <Field label="Précision pour la scolarité" htmlFor="av-note" optional><textarea id="av-note" rows={2} maxLength={500} className={inputClass} value={note ?? saved.data?.note ?? ""} onChange={(e) => setNote(e.target.value)} placeholder="Ex. : pas avant 9 h le lundi" /></Field>
    <Button variant="primary" icon={Save} disabled={action.busy || !teaching.length} onClick={() => action.run(async () => { const selected = teaching.filter((s) => values[s.id] !== "none"); await api("me/availability", "PUT", { valid_from: ymd(new Date()), ...(note === null ? {} : { note: note.trim() }), available: selected.map((s) => ({ weekday: s.weekday, start: hm(s.start), end: hm(s.end) })), preferences: selected.filter((s) => values[s.id] === "preferred").map((s) => ({ weekday: s.weekday, start: hm(s.start), end: hm(s.end), weight: 5 })) }); setDraft(null); setNote(null); saved.reload(); showToast("Disponibilités et préférences enregistrées."); })}>Enregistrer</Button>
  </div></Card>;
}

function MyClasses() {
  const { me } = useSession();
  const tz = me?.timezone ?? "Africa/Douala";
  const now = today(tz);
  const classes = useApi<Occurrence[]>(`timetable?from=${addDays(now, -1)}&to=${addDays(now, 14)}`);
  const [selected, setSelected] = useState<Occurrence | null>(null);
  const [asking, setAsking] = useState<Occurrence | null>(null);
  const [log, setLog] = useState<Occurrence | null>(null);
  // même fenêtre que le serveur, qui reste juge
  const { opens, closes } = me?.attendance ?? { opens: 15, closes: 120 };
  const [clock] = useState(() => Date.now());
  const canCall = (o: Occurrence) => Date.parse(o.starts_at) - opens * 60_000 <= clock && clock <= Date.parse(o.ends_at) + closes * 60_000;
  if (classes.loading) return <Loading />;
  if (classes.error) return <Failure error={classes.error} retry={classes.reload} />;
  return <><Card><CardHeader icon={CalendarDays} title="Mes prochains cours" subtitle="Planning publié des deux prochaines semaines." /><div className="divide-y divide-line">{(classes.data ?? []).map((o) => { const start = local(o.starts_at, tz); const end = local(o.ends_at, tz); return <article key={o.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center"><div className="min-w-0 flex-1"><p className="font-bold text-ink">{o.course} <Badge tone="blue">{o.modality}</Badge>{o.status === "cancelled" && <> <Badge tone="red">Annulé</Badge></>}</p><p className="mt-1 text-sm text-muted">{longDate(start.date)} · {start.time}–{end.time}</p><p className="text-xs text-muted">{o.groups.map((g) => g.code).join(", ")} · {o.rooms.map((r) => r.code).join(", ") || "Salle à confirmer"}</p></div><Button icon={UserCheck} variant={canCall(o) ? "primary" : "ghost"} onClick={() => setSelected(o)}>{canCall(o) ? "Faire l’appel" : "Voir la liste"}</Button>{o.status !== "cancelled" && Date.parse(o.starts_at) <= clock && <Button icon={BookText} onClick={() => setLog(o)}>Cahier de texte</Button>}{(Date.parse(o.starts_at) > clock || o.status === "cancelled" || o.execution_status === "not_delivered") && <Button icon={ArrowLeftRight} onClick={() => setAsking(o)}>{o.status === "cancelled" || o.execution_status === "not_delivered" ? "Rattraper" : "Changer"}</Button>}</article>; })}{!classes.data?.length && <p className="p-5 text-sm text-muted">Aucun cours publié sur cette période.</p>}</div></Card>{selected && <Attendance occurrence={selected} readOnly={!canCall(selected)} onClose={() => setSelected(null)} />}{asking && <AskChange session={asking.session_id} onClose={() => setAsking(null)} onDone={() => setAsking(null)} />}{log && <LessonLog o={log} onClose={() => setLog(null)} />}</>;
}

/** `correction` : délai passé, la scolarité modifie l’appel en donnant un motif. */
export function Attendance({ occurrence, readOnly = false, correction = false, onClose }: { occurrence: Occurrence; readOnly?: boolean; correction?: boolean; onClose: () => void }) {
  const data = useApi<AttendanceData>(`occurrences/${occurrence.id}/attendance`);
  const [draft, setDraft] = useState<Record<string, "present" | "absent">>({});
  const action = useAction();
  const [reason, setReason] = useState("");
  const { opens, closes } = useSession().me?.attendance ?? { opens: 15, closes: 120 };
  const statuses = useMemo(() => Object.fromEntries((data.data?.students ?? []).map((s) => [s.id, draft[s.id] ?? s.status ?? "present"])), [data.data, draft]);
  return <Modal open title={`${correction ? "Corriger l’appel" : "Appel"} — ${occurrence.course}`} onClose={onClose} footer={<><Button onClick={onClose}>Fermer</Button>{!readOnly && <Button variant="primary" icon={Save} disabled={action.busy || !data.data?.students.length || (correction && reason.trim().length < 3)} onClick={() => action.run(async () => { const students = data.data!.students.map((s) => ({ student: s.id, status: statuses[s.id], note: s.note })); await api(`occurrences/${occurrence.id}/attendance`, "PUT", correction ? { students, reason: reason.trim() } : students); showToast(correction ? "Appel corrigé." : "Appel enregistré."); onClose(); })}>{correction ? "Enregistrer la correction" : "Enregistrer l’appel"}</Button>}</>}>
    {data.loading && <Loading />}{data.error && <Failure error={data.error} retry={data.reload} />}{data.data && <div className="space-y-3">{correction && <Field label="Motif de la correction" htmlFor="motif" required hint="Conservé dans le journal avec votre nom."><input id="motif" className={inputClass} maxLength={250} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex. justificatif remis à la scolarité"/></Field>}<p className="text-sm text-muted">{data.data.students.length} étudiant(s) inscrit(s). {readOnly ? `L’appel s’ouvre ${delay(opens)} avant le cours et se ferme ${delay(closes)} après.` : "Touchez un statut pour le modifier."}</p>{data.data.students.map((s) => { const present = statuses[s.id] === "present"; return <div key={s.id} className="flex items-center gap-3 rounded-xl border border-line p-3"><Avatar name={`${s.first_name} ${s.last_name}`} size="sm"/><div className="min-w-0 flex-1"><p className="truncate font-semibold text-ink">{s.last_name} {s.first_name}</p><p className="text-xs text-muted">{s.registration_number} · {s.group}</p></div>{(!readOnly || s.status) && <button type="button" disabled={readOnly} onClick={() => setDraft({ ...draft, [s.id]: present ? "absent" : "present" })} className={`inline-flex min-h-10 items-center gap-1 rounded-lg px-3 text-sm font-bold ${present ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{present ? <Check className="size-4"/> : <X className="size-4"/>}{present ? "Présent" : "Absent"}</button>}</div>; })}{!data.data.students.length && <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">Aucun étudiant inscrit dans les groupes de cette séance.</p>}</div>}
  </Modal>;
}
