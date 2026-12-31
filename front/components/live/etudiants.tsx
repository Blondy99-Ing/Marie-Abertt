"use client";

import { ClipboardPaste, GraduationCap, Pencil, Plus, Search, Split, UserPlus, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge, Button, ButtonLink, Callout, Card, CardHeader, EmptyState, Field, Kpi, Modal, PageHeader, Select, inputClass } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { can, useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { addDays, today } from "@/lib/time";
import { useAction, useApi } from "@/lib/use-api";
import { Failure, Loading } from "./common";

interface Student {
  id: string;
  registration_number: string;
  first_name: string;
  last_name: string;
  email: string | null;
  status: "active" | "inactive";
}
interface Enrollment {
  id: string;
  student: string;
  atomic_group: string;
  valid_from: string;
  valid_to: string | null;
}
interface Group {
  id: string;
  cohort: string;
  code: string;
  size_estimate: number;
}
interface Cohort {
  id: string;
  code: string;
  label: string;
}

export function LiveEtudiants() {
  const { me } = useSession();
  const day = today(me?.timezone ?? "Africa/Douala");
  const manage = can(me, "academics.manage");
  const students = useApi<Student[]>("students", true);
  const enrollments = useApi<Enrollment[]>("student-enrollments", true);
  const groups = useApi<Group[]>("atomic-groups", true);
  const cohorts = useApi<Cohort[]>("cohorts", true);
  const [group, setGroup] = useState("");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState<"one" | "list" | null>(null);
  const [editing, setEditing] = useState<Student | null>(null);
  // inscription en cours ou à venir, une par étudiant
  const where = useMemo(() => new Map((enrollments.data ?? []).filter((e) => !e.valid_to || e.valid_to >= day).map((e) => [e.student, e])), [enrollments.data, day]);
  const active = (students.data ?? []).filter((s) => s.status === "active");
  const count = (g: string) => active.filter((s) => where.get(s.id)?.atomic_group === g).length;
  const q = query.trim().toLowerCase();
  const rows = (students.data ?? [])
    .filter((s) => (!group || (group === "none" ? !where.has(s.id) : where.get(s.id)?.atomic_group === group)) && (!q || `${s.last_name} ${s.first_name} ${s.registration_number}`.toLowerCase().includes(q)))
    .sort((a, b) => a.last_name.localeCompare(b.last_name) || a.first_name.localeCompare(b.first_name));
  const reload = () => (students.reload(), enrollments.reload());
  const error = students.error ?? enrollments.error ?? groups.error;
  const sorted = [...(groups.data ?? [])].sort((a, b) => a.code.localeCompare(b.code));
  const orphans = active.filter((s) => !where.has(s.id)).length;
  const code = (id: string | undefined) => groups.data?.find((g) => g.id === id)?.code;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        icon={GraduationCap}
        title="Étudiants"
        subtitle="Inscrits par groupe : c'est la liste que l'enseignant voit au moment de l'appel."
        actions={
          manage && sorted.length > 0 && (
            <>
              <Button icon={UserPlus} onClick={() => setAdding("one")}>
                Ajouter un étudiant
              </Button>
              <Button variant="primary" icon={ClipboardPaste} onClick={() => setAdding("list")}>
                Coller une liste
              </Button>
            </>
          )
        }
      />
      {error && <Failure error={error} retry={reload} />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Kpi icon={Users} value={students.data ? String(active.length) : "–"} label="Étudiants actifs" />
        <Kpi icon={Split} tone="violet" value={groups.data ? `${sorted.filter((g) => count(g.id) > 0).length} / ${sorted.length}` : "–"} label="Groupes avec une liste" />
        <Kpi icon={GraduationCap} tone={orphans ? "orange" : "green"} value={String(orphans)} label="Sans groupe" />
      </div>
      {groups.data && sorted.length === 0 ? (
        <EmptyState icon={Split} title="Aucun groupe" text="Les étudiants s'inscrivent dans un groupe. Créez d'abord une promotion et ses groupes." action={<ButtonLink href="/configuration/pedagogie/" variant="primary">Ouvrir la pédagogie</ButtonLink>} />
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
          <Card>
            <CardHeader icon={Split} title="Groupes" subtitle="Inscrits / effectif prévu" />
            <ul className="p-2">
              {[{ id: "", code: "Tous", n: active.length, size: 0 }, ...sorted.map((g) => ({ id: g.id, code: g.code, n: count(g.id), size: g.size_estimate })), ...(orphans ? [{ id: "none", code: "Sans groupe", n: orphans, size: 0 }] : [])].map((g) => (
                <li key={g.id}>
                  <button type="button" aria-pressed={group === g.id} onClick={() => setGroup(g.id)} className={cn("flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 text-sm", group === g.id ? "bg-brand-50 font-semibold text-brand-700" : "text-ink hover:bg-surface")}>
                    {g.code}
                    <span className={cn("tabular-nums", g.size && g.n === 0 ? "font-semibold text-amber-700" : "text-muted")}>
                      {g.n}
                      {g.size ? ` / ${g.size}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
          <Card className="min-w-0">
            <div className="border-b border-line px-5 py-4">
              <label className="relative block">
                <span className="sr-only">Rechercher un étudiant</span>
                <Search aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <input className={cn(inputClass, "pl-9")} placeholder="Nom ou matricule" value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
            </div>
            {!students.data || !enrollments.data ? (
              !error && <Loading />
            ) : rows.length === 0 ? (
              <div className="p-5">
                <EmptyState icon={Users} title="Aucun étudiant" text={query ? "Modifiez la recherche." : "Collez la liste de ce groupe depuis Excel : matricule, nom, prénom, courriel."} />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead className="border-b border-line bg-surface/60 text-[12px] uppercase tracking-wide text-muted">
                    <tr>
                      <th scope="col" className="px-5 py-2.5 font-semibold">Étudiant</th>
                      <th scope="col" className="px-3 py-2.5 font-semibold">Matricule</th>
                      <th scope="col" className="px-3 py-2.5 font-semibold">Groupe</th>
                      <th scope="col" className="w-14 px-3 py-2.5"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {rows.slice(0, 300).map((s) => (
                      <tr key={s.id} className={s.status === "inactive" ? "opacity-60" : ""}>
                        <td className="px-5 py-2.5">
                          <span className="font-semibold text-ink">
                            {s.last_name} {s.first_name}
                          </span>
                          {s.email && <span className="block text-[12px] text-muted">{s.email}</span>}
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-muted">{s.registration_number}</td>
                        <td className="px-3 py-2.5">{s.status === "inactive" ? <Badge tone="gray">Inactif</Badge> : <Badge tone={where.has(s.id) ? "blue" : "orange"}>{code(where.get(s.id)?.atomic_group) ?? "Aucun"}</Badge>}</td>
                        <td className="px-3 py-2.5">
                          {manage && (
                            <button type="button" aria-label={`Modifier ${s.last_name} ${s.first_name}`} onClick={() => setEditing(s)} className="inline-flex size-9 cursor-pointer items-center justify-center rounded text-brand-600 hover:bg-brand-50">
                              <Pencil aria-hidden className="size-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {rows.length > 300 && <p className="border-t border-line px-5 py-3 text-[13px] text-muted">300 premiers sur {rows.length} : choisissez un groupe ou cherchez un nom.</p>}
              </div>
            )}
          </Card>
        </div>
      )}
      {adding && <Enroll mode={adding} groups={sorted} cohorts={cohorts.data ?? []} start={group && group !== "none" ? group : sorted.find((g) => count(g.id) === 0)?.id ?? sorted[0]?.id ?? ""} day={day} onClose={() => setAdding(null)} onDone={(g) => (setAdding(null), setGroup(g), reload())} />}
      {editing && <Edit s={editing} enrollment={where.get(editing.id)} groups={sorted} day={day} onClose={() => setEditing(null)} onDone={() => (setEditing(null), reload())} />}
    </div>
  );
}

interface Row {
  registration_number: string;
  last_name: string;
  first_name: string;
  email: string;
}

/** Lignes collées depuis un tableur (tabulations) ou un CSV ; une ligne d'en-tête est ignorée. */
export function parseList(text: string): Row[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.split(l.includes("\t") ? "\t" : l.includes(";") ? ";" : ",").map((c) => c.trim().replace(/^"(.*)"$/, "$1")))
    .filter((c, i) => c.some(Boolean) && !(i === 0 && /^(matricule|n°|numéro)/i.test(c[0])))
    .map(([registration_number = "", last_name = "", first_name = "", email = ""]) => ({ registration_number, last_name, first_name, email }));
}

function Enroll({ mode, groups, cohorts, start, day, onClose, onDone }: { mode: "one" | "list"; groups: Group[]; cohorts: Cohort[]; start: string; day: string; onClose: () => void; onDone: (group: string) => void }) {
  const act = useAction();
  const [group, setGroup] = useState(start);
  const [from, setFrom] = useState(day);
  const [text, setText] = useState("");
  const [one, setOne] = useState<Row>({ registration_number: "", last_name: "", first_name: "", email: "" });
  const [bad, setBad] = useState<Array<{ row: number; registration_number: string; errors: string[] }>>([]);
  const list = mode === "one" ? [one] : parseList(text);
  const ok = group && from && list.length > 0 && (mode === "list" || (one.registration_number.trim() && one.last_name.trim() && one.first_name.trim()));
  const set = (k: keyof Row) => (e: { target: { value: string } }) => setOne({ ...one, [k]: e.target.value });
  const target = groups.find((g) => g.id === group);
  return (
    <Modal
      open
      onClose={onClose}
      size={mode === "one" ? "md" : "lg"}
      title={mode === "one" ? "Ajouter un étudiant" : "Coller une liste d'étudiants"}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            icon={Plus}
            disabled={!ok || act.busy}
            onClick={() =>
              act.run(async () => {
                setBad([]);
                try {
                  const r = await api<{ enrolled: number }>("students/import", "POST", { group, valid_from: from, rows: list });
                  showToast(`${r.enrolled} étudiant${r.enrolled > 1 ? "s inscrits" : " inscrit"} dans ${target?.code}.`);
                  onDone(group);
                } catch (e) {
                  if (e instanceof ApiError && e.code === "rows") setBad((e.details as { rows: typeof bad }).rows);
                  throw e;
                }
              })
            }
          >
            {mode === "one" ? "Inscrire" : `Inscrire ${list.length || ""} étudiant${list.length > 1 ? "s" : ""}`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Groupe" htmlFor="eg" required>
            <Select id="eg" value={group} onChange={(e) => setGroup(e.target.value)}>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.code} — {cohorts.find((c) => c.id === g.cohort)?.label ?? ""}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Inscrits à partir du" htmlFor="ef" required>
            <input id="ef" type="date" className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
        </div>
        {mode === "one" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Matricule" htmlFor="em" required>
              <input id="em" className={inputClass} value={one.registration_number} onChange={set("registration_number")} />
            </Field>
            <Field label="Courriel" htmlFor="ee" optional>
              <input id="ee" type="email" className={inputClass} value={one.email} onChange={set("email")} />
            </Field>
            <Field label="Nom" htmlFor="en" required>
              <input id="en" className={inputClass} value={one.last_name} onChange={set("last_name")} />
            </Field>
            <Field label="Prénom" htmlFor="ep" required>
              <input id="ep" className={inputClass} value={one.first_name} onChange={set("first_name")} />
            </Field>
          </div>
        ) : (
          <Field label="Liste" htmlFor="el" required hint="Copiez les colonnes dans Excel, dans cet ordre : matricule, nom, prénom, courriel (facultatif). Une ligne par étudiant.">
            <textarea id="el" rows={9} className={cn(inputClass, "font-mono text-[13px]")} placeholder={"26-GL-001\tAbessolo\tKevin\n26-GL-002\tBiloa\tEsther"} value={text} onChange={(e) => (setText(e.target.value), setBad([]))} />
          </Field>
        )}
        {bad.length > 0 && (
          <Callout tone="orange" title="Rien n'a été enregistré : corrigez ces lignes">
            <ul className="list-disc pl-4">
              {bad.slice(0, 15).map((b) => (
                <li key={b.row}>
                  {mode === "list" && `Ligne ${b.row} `}
                  {b.registration_number && `(${b.registration_number}) `}: {b.errors.join(", ")}
                </li>
              ))}
              {bad.length > 15 && <li>et {bad.length - 15} autres</li>}
            </ul>
          </Callout>
        )}
      </div>
    </Modal>
  );
}

function Edit({ s, enrollment, groups, day, onClose, onDone }: { s: Student; enrollment?: Enrollment; groups: Group[]; day: string; onClose: () => void; onDone: () => void }) {
  const act = useAction();
  const [f, setF] = useState({ registration_number: s.registration_number, last_name: s.last_name, first_name: s.first_name, email: s.email ?? "", status: s.status });
  const [group, setGroup] = useState(enrollment?.atomic_group ?? "");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const moved = group !== (enrollment?.atomic_group ?? "");
  return (
    <Modal
      open
      onClose={onClose}
      title={`${s.last_name} ${s.first_name}`}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            disabled={act.busy || !f.registration_number.trim() || !f.last_name.trim() || !f.first_name.trim() || (moved && !group)}
            onClick={() =>
              act.run(async () => {
                await api(`students/${s.id}`, "PATCH", { ...f, email: f.email.trim() || null });
                if (moved) {
                  // l'ancienne inscription est close, pas effacée : les appels déjà faits restent justes
                  if (enrollment && enrollment.valid_from >= day) await api(`student-enrollments/${enrollment.id}`, "PATCH", { atomic_group: group });
                  else {
                    if (enrollment) await api(`student-enrollments/${enrollment.id}`, "PATCH", { valid_to: addDays(day, -1) });
                    await api("student-enrollments", "POST", { student: s.id, atomic_group: group, valid_from: day });
                  }
                }
                showToast("Étudiant enregistré.");
                onDone();
              })
            }
          >
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Matricule" htmlFor="xm" required>
          <input id="xm" className={inputClass} value={f.registration_number} onChange={set("registration_number")} />
        </Field>
        <Field label="Courriel" htmlFor="xe" optional>
          <input id="xe" type="email" className={inputClass} value={f.email} onChange={set("email")} />
        </Field>
        <Field label="Nom" htmlFor="xn" required>
          <input id="xn" className={inputClass} value={f.last_name} onChange={set("last_name")} />
        </Field>
        <Field label="Prénom" htmlFor="xp" required>
          <input id="xp" className={inputClass} value={f.first_name} onChange={set("first_name")} />
        </Field>
        <Field label="Groupe" htmlFor="xg" hint={moved && enrollment ? "Changement effectif aujourd'hui." : undefined}>
          <Select id="xg" value={group} onChange={(e) => setGroup(e.target.value)}>
            {!enrollment && <option value="">Aucun</option>}
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.code}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Statut" htmlFor="xs" hint="Inactif : n'apparaît plus à l'appel.">
          <Select id="xs" value={f.status} onChange={set("status")}>
            <option value="active">Actif</option>
            <option value="inactive">Inactif</option>
          </Select>
        </Field>
      </div>
    </Modal>
  );
}
