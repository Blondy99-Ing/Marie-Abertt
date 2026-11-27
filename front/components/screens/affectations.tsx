"use client";

import {
  BarChart3,
  BookOpen,
  CircleAlert,
  CircleCheck,
  Clock,
  Layers,
  ListChecks,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  TriangleAlert,
  Users,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { FILIERE_NAMES, subjectTotal } from "@/lib/data";
import { teacherName } from "@/lib/format";
import { markStep, showToast, upsertAssignment, useStore } from "@/lib/store";
import type { Assignment, Kind, Subject, Teacher } from "@/lib/types";
import { Avatar, Badge, Button, ButtonLink, Callout, Card, CheckList, IconTile, Kpi, Modal, PageHeader, ProgressBar, Select, Tabs, inputClass } from "@/components/ui";
import { subjectVisual } from "./subject-icon";

const KINDS: Kind[] = ["CM", "TD", "TP"];
const MAX_LOAD = 120;

function blank(subject: Subject): Assignment {
  return {
    subjectId: subject.id,
    volumes: { CM: subject.cm, TD: subject.td, TP: subject.tp },
    groups: { CM: subject.cm ? 1 : 0, TD: subject.td ? 2 : 0, TP: subject.tp ? 2 : 0 },
    teachers: {},
  };
}

function isComplete(a: Assignment) {
  return KINDS.every((k) => a.volumes[k] === 0 || (!!a.teachers[k] && a.groups[k] > 0));
}

export function AffectationsScreen() {
  const subjects = useStore((s) => s.subjects);
  const assignments = useStore((s) => s.assignments);
  const teachers = useStore((s) => s.teachers);
  const [year, setYear] = useState("2026 – 2027");
  const [filiere, setFiliere] = useState("fgl");
  const [level, setLevel] = useState("Licence 2");
  const [tab, setTab] = useState("programme");
  const [filter, setFilter] = useState<"tous" | "todo" | "ok">("tous");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<string | null>(null);

  const rows = useMemo(
    () =>
      subjects
        .filter((s) => s.filiereId === filiere && s.levelLabel === level)
        .map((s) => {
          const a = assignments.find((x) => x.subjectId === s.id);
          return { s, a: a ?? blank(s), configured: !!a, complete: a ? isComplete(a) : false };
        }),
    [subjects, assignments, filiere, level],
  );
  const shown = rows.filter((r) => (filter === "tous" || (filter === "ok" ? r.complete : !r.complete)) && (!q.trim() || r.s.name.toLowerCase().includes(q.trim().toLowerCase())));
  const done = rows.filter((r) => r.complete).length;
  const mobilised = new Set(rows.flatMap((r) => Object.values(r.a.teachers)).filter((t): t is string => !!t && t !== "team"));
  const hours = rows.reduce((n, r) => n + r.a.volumes.CM + r.a.volumes.TD + r.a.volumes.TP, 0);
  const tName = (id?: string, a?: Assignment) => (id === "team" ? a?.teamLabel ?? "Équipe pédagogique" : teachers.find((t) => t.id === id) ? teacherName(teachers.find((t) => t.id === id)!) : undefined);

  const loads = [...mobilised]
    .map((id) => ({
      t: teachers.find((x) => x.id === id)!,
      h: rows.reduce((n, r) => n + KINDS.reduce((m, k) => m + (r.a.teachers[k] === id ? r.a.volumes[k] : 0), 0), 0),
    }))
    .filter((x) => x.t)
    .sort((a, b) => b.h - a.h);

  const issues = [
    ...rows.filter((r) => !r.complete).map((r) => ({ tone: "orange" as const, text: `${r.s.name} : ${KINDS.filter((k) => r.a.volumes[k] > 0 && !r.a.teachers[k]).join(", ") || "groupes"} sans enseignant.` })),
    ...loads.filter((l) => !l.t.availability).map((l) => ({ tone: "red" as const, text: `${teacherName(l.t)} est affecté(e) mais n'a pas renseigné ses disponibilités.` })),
    ...loads.filter((l) => l.h > MAX_LOAD).map((l) => ({ tone: "red" as const, text: `${teacherName(l.t)} dépasse ${MAX_LOAD} h sur ce niveau (${l.h} h).` })),
  ];

  const edited = rows.find((r) => r.s.id === editing);

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader icon={Layers} title="Affectations pédagogiques" subtitle="Affectez les enseignements aux enseignants, groupes et périodes." />

      <Card className="grid gap-4 p-4 md:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.3fr)]">
        <label className="text-[13px] font-semibold text-ink">
          Année académique
          <Select className="mt-1.5" value={year} onChange={(e) => setYear(e.target.value)}>
            <option>2026 – 2027</option>
            <option>2025 – 2026</option>
          </Select>
        </label>
        <label className="text-[13px] font-semibold text-ink">
          Filière
          <Select className="mt-1.5" value={filiere} onChange={(e) => setFiliere(e.target.value)}>
            {Object.entries(FILIERE_NAMES).map(([id, n]) => (
              <option key={id} value={id}>
                {n}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-[13px] font-semibold text-ink">
          Niveau
          <Select className="mt-1.5" value={level} onChange={(e) => setLevel(e.target.value)}>
            <option>Licence 1</option>
            <option>Licence 2</option>
            <option>Licence 3</option>
          </Select>
        </label>
        <div className="rounded-xl border border-line px-4 py-3">
          <p className="text-[13px] font-semibold text-ink">Avancement du programme</p>
          <div className="mt-2 flex items-center gap-3">
            <ProgressBar value={rows.length ? (done / rows.length) * 100 : 0} label="Avancement du programme" />
            <span className="text-sm font-bold text-emerald-700">{rows.length ? Math.round((done / rows.length) * 100) : 0} %</span>
          </div>
          <p className="mt-1 text-xs text-muted">
            {done} / {rows.length} matières complètes
          </p>
        </div>
      </Card>

      <Tabs
        label="Vues"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "programme", label: "Programme du niveau", icon: BookOpen },
          { id: "charges", label: "Charges des enseignants", icon: BarChart3 },
          { id: "verif", label: "Vérification & conflits", icon: ShieldCheck, count: issues.length || undefined },
        ]}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={BookOpen} value={rows.length} label="Matières" />
        <Kpi icon={Layers} tone="green" value={rows.filter((r) => r.configured).length} label="Affectations configurées" />
        <Kpi icon={Users} tone="orange" value={mobilised.size} label="Enseignants mobilisés" />
        <Kpi icon={Clock} tone="violet" value={`${hours} h`} label="Heures de séances à planifier" />
      </div>

      {tab === "programme" && (
        <Card className="min-w-0">
          <div className="flex flex-wrap items-center gap-3 p-4">
            <div className="relative min-w-56 flex-1">
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input className={cn(inputClass, "pl-9")} placeholder="Rechercher une matière…" aria-label="Rechercher une matière" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="flex gap-2" role="group" aria-label="Filtrer par statut">
              {(
                [
                  ["tous", "Tous", rows.length],
                  ["todo", "À compléter", rows.length - done],
                  ["ok", "Validées", done],
                ] as const
              ).map(([id, label, n]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filter === id}
                  onClick={() => setFilter(id)}
                  className={cn("inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-semibold", filter === id ? "border-brand-600 bg-brand-50 text-brand-700" : "border-line text-ink hover:border-brand-200")}
                >
                  {label}
                  {id !== "tous" && <span className={cn("rounded-full px-1.5 text-xs text-white", id === "todo" ? "bg-amber-700" : "bg-emerald-700")}>{n}</span>}
                </button>
              ))}
            </div>
            <ButtonLink href="/ressources/matieres/" variant="primary" icon={Plus}>
              Ajouter une matière
            </ButtonLink>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <caption className="sr-only">Programme du niveau {level}</caption>
              <thead className="bg-surface text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-semibold">#</th>
                  <th scope="col" className="px-2 py-2.5 font-semibold">Matière (code)</th>
                  <th scope="col" className="px-2 py-2.5 font-semibold">Type & volume horaire</th>
                  <th scope="col" className="px-2 py-2.5 font-semibold">Groupes</th>
                  <th scope="col" className="px-2 py-2.5 font-semibold">Enseignant(s)</th>
                  <th scope="col" className="px-2 py-2.5 font-semibold">Statut</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((r) => {
                  const v = subjectVisual(r.s.name);
                  const total = r.a.volumes.CM + r.a.volumes.TD + r.a.volumes.TP;
                  const names = KINDS.filter((k) => r.a.volumes[k] > 0).map((k) => ({ k, n: tName(r.a.teachers[k], r.a) }));
                  return (
                    <tr key={r.s.id} className={editing === r.s.id ? "bg-brand-50/60" : "hover:bg-surface/60"}>
                      <td className="px-4 py-3 text-muted">{rows.indexOf(r) + 1}</td>
                      <td className="px-2 py-3">
                        <div className="flex items-center gap-3">
                          <IconTile icon={v.icon} tone={v.tone} size="sm" />
                          <span>
                            <span className="block font-bold text-ink">{r.s.name}</span>
                            <span className="block text-xs text-muted">{r.s.code}</span>
                          </span>
                        </div>
                      </td>
                      <td className="px-2 py-3">
                        <div className="flex flex-wrap gap-1">
                          {KINDS.filter((k) => r.a.volumes[k] > 0).map((k) => (
                            <span key={k} className="rounded-md border border-line px-1.5 py-0.5 text-xs font-semibold text-ink">
                              {k} {r.a.volumes[k]} h
                            </span>
                          ))}
                        </div>
                        <p className="mt-1 text-xs text-muted">Total programme : {total} h</p>
                      </td>
                      <td className="px-2 py-3 text-xs text-ink">
                        {KINDS.filter((k) => r.a.volumes[k] > 0).map((k) => (
                          <p key={k}>
                            {k} : {r.a.groups[k]}
                          </p>
                        ))}
                      </td>
                      <td className="px-2 py-3">
                        <ul className="space-y-0.5 text-xs">
                          {names.map(({ k, n }) => (
                            <li key={k} className={n ? "text-ink" : "font-semibold text-amber-800"}>
                              {n ?? "Non affecté"} <span className="text-muted">({k})</span>
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="px-2 py-3">{r.complete ? <Badge tone="green" icon={CircleCheck}>Complète</Badge> : <Badge tone="orange" icon={CircleAlert}>À compléter</Badge>}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <button type="button" aria-label={`Configurer ${r.s.name}`} onClick={() => setEditing(r.s.id)} className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-line text-ink hover:bg-brand-50">
                            <Pencil aria-hidden className="size-4" />
                          </button>
                          <button type="button" aria-label={`Détails de ${r.s.name}`} onClick={() => setEditing(r.s.id)} className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-brand-50">
                            <MoreVertical aria-hidden className="size-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {shown.length === 0 && (
              <p className="px-5 py-10 text-center text-sm text-muted">
                {rows.length === 0 ? "Aucune matière pour ce niveau. Créez-en une dans « Matières et affectations »." : "Aucune matière ne correspond à ce filtre."}
              </p>
            )}
          </div>
          <p className="border-t border-line px-4 py-3 text-sm text-muted">
            1 – {shown.length} sur {rows.length} matières
          </p>
        </Card>
      )}

      {tab === "charges" && (
        <Card className="p-5">
          <p className="mb-4 text-sm text-muted">Heures affectées sur ce niveau, comparées au plafond indicatif de {MAX_LOAD} h par semestre.</p>
          <ul className="space-y-4">
            {loads.map((l) => (
              <li key={l.t.id} className="grid items-center gap-3 sm:grid-cols-[260px_minmax(0,1fr)_70px]">
                <span className="flex items-center gap-3">
                  <Avatar name={teacherName(l.t)} size="sm" />
                  <span className="text-sm font-semibold text-ink">{teacherName(l.t)}</span>
                </span>
                <ProgressBar value={(l.h / MAX_LOAD) * 100} tone={l.h > MAX_LOAD ? "orange" : "blue"} label={`Charge de ${teacherName(l.t)}`} />
                <span className="text-right text-sm font-bold text-ink">{l.h} h</span>
              </li>
            ))}
            {loads.length === 0 && <li className="text-sm text-muted">Aucun enseignant affecté sur ce niveau.</li>}
          </ul>
        </Card>
      )}

      {tab === "verif" && (
        <Card className="space-y-3 p-5">
          {issues.length === 0 ? (
            <Callout tone="green" icon={CircleCheck} title="Aucun conflit détecté">
              Toutes les matières du niveau ont leurs enseignants, et ces derniers ont renseigné leurs disponibilités.
            </Callout>
          ) : (
            issues.map((i, n) => (
              <Callout key={n} tone={i.tone} icon={i.tone === "red" ? TriangleAlert : CircleAlert}>
                {i.text}
              </Callout>
            ))
          )}
        </Card>
      )}

      {edited && <EditPanel key={edited.s.id} subject={edited.s} assignment={edited.a} teachers={teachers} onClose={() => setEditing(null)} />}
    </div>
  );
}

function EditPanel({ subject, assignment, teachers, onClose }: { subject: Subject; assignment: Assignment; teachers: Teacher[]; onClose: () => void }) {
  const [a, setA] = useState<Assignment>(() => structuredClone(assignment));
  const [tab, setTab] = useState("affectation");
  const programme = subjectTotal(subject);
  const total = a.volumes.CM + a.volumes.TD + a.volumes.TP;
  const options = teachers.filter((t) => t.status === "actif" || KINDS.some((k) => a.teachers[k] === t.id));
  const groupText: Record<Kind, string> = {
    CM: `Promotion ${subject.levelLabel.replace("Licence ", "L")} (80 étud.)`,
    TD: Array.from({ length: a.groups.TD }, (_, i) => `TD${i + 1}`).join(", ") || "—",
    TP: Array.from({ length: a.groups.TP }, (_, i) => `TP${i + 1}`).join(", ") || "—",
  };

  const checks: Array<{ ok: boolean; text: string }> = [
    { ok: total === programme, text: total === programme ? `Le volume horaire correspond au programme (${programme} h).` : `Le volume saisi (${total} h) diffère du programme (${programme} h).` },
    { ok: KINDS.every((k) => a.volumes[k] === 0 || a.groups[k] > 0), text: `Les groupes sont définis (${KINDS.filter((k) => a.volumes[k] > 0).map((k) => `${a.groups[k]} ${k}`).join(", ")}).` },
    {
      ok: KINDS.every((k) => a.volumes[k] === 0 || !!a.teachers[k]),
      text: KINDS.every((k) => a.volumes[k] === 0 || !!a.teachers[k]) ? "Chaque type d'enseignement a son enseignant." : `Enseignant manquant : ${KINDS.filter((k) => a.volumes[k] > 0 && !a.teachers[k]).join(", ")}.`,
    },
    {
      ok: KINDS.every((k) => !a.teachers[k] || a.teachers[k] === "team" || teachers.find((t) => t.id === a.teachers[k])?.availability),
      text: "Les enseignants affectés ont renseigné leurs disponibilités.",
    },
  ];
  const ready = checks.every((c) => c.ok);
  const v = subjectVisual(subject.name);

  return (
    <Modal
      open
      drawer
      size="md"
      onClose={onClose}
      title={
        <span className="flex items-center gap-3">
          <IconTile icon={v.icon} tone={v.tone} />
          <span>
            {subject.name} <span className="font-semibold text-muted">({subject.code})</span>
          </span>
        </span>
      }
      description="Configurer l'affectation de cette matière."
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            icon={CircleCheck}
            onClick={() => {
              upsertAssignment(a);
              markStep("affectations");
              showToast(`Affectation de « ${subject.name} » enregistrée${isComplete(a) ? " — complète" : " — encore à compléter"}.`, isComplete(a) ? "success" : "warning");
              onClose();
            }}
          >
            Enregistrer
          </Button>
        </>
      }
    >
      <Tabs
        label="Configuration"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "affectation", label: "Affectation", icon: Users },
          { id: "groupes", label: "Groupes", icon: Layers },
          { id: "details", label: "Détails", icon: ListChecks },
        ]}
      />
      <div className="space-y-5 pt-5">
        {tab === "affectation" && (
          <>
            <section className="rounded-xl border border-line p-4">
              <h3 className="font-bold text-ink">
                1. Volumes horaires <span className="font-normal text-muted">(programme étudiant)</span>
              </h3>
              <div className="mt-3 grid grid-cols-4 gap-3">
                {KINDS.map((k) => (
                  <label key={k} className="text-[13px] font-semibold text-ink">
                    {k}
                    <div className="relative mt-1.5">
                      <input type="number" min={0} className={cn(inputClass, "pr-7")} value={a.volumes[k]} onChange={(e) => setA({ ...a, volumes: { ...a.volumes, [k]: Math.max(0, Number(e.target.value)) } })} />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">h</span>
                    </div>
                  </label>
                ))}
                <div className="rounded-lg bg-surface px-3 py-2 text-center">
                  <p className="text-xs font-semibold text-muted">Total</p>
                  <p className="text-xl font-extrabold text-ink">{total} h</p>
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-line p-4">
              <h3 className="font-bold text-ink">2. Groupes concernés</h3>
              <ul className="mt-3 space-y-2">
                {KINDS.filter((k) => a.volumes[k] > 0).map((k) => (
                  <li key={k} className="grid grid-cols-[48px_minmax(0,1fr)_100px] items-center gap-3">
                    <span className="rounded-md bg-surface py-1.5 text-center text-xs font-bold text-ink">{k}</span>
                    <span className="truncate text-sm text-ink">{groupText[k]}</span>
                    <label className="sr-only" htmlFor={`gr-${k}`}>
                      Nombre de groupes de {k}
                    </label>
                    <input id={`gr-${k}`} type="number" min={0} max={8} className={inputClass} value={a.groups[k]} onChange={(e) => setA({ ...a, groups: { ...a.groups, [k]: Math.max(0, Math.min(8, Number(e.target.value))) } })} />
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-xl border border-line p-4">
              <h3 className="font-bold text-ink">3. Affectation des enseignants</h3>
              <ul className="mt-3 space-y-2">
                {KINDS.filter((k) => a.volumes[k] > 0).map((k) => (
                  <li key={k} className="grid grid-cols-[48px_minmax(0,1fr)_64px_40px] items-center gap-2">
                    <span className="rounded-md bg-surface py-1.5 text-center text-xs font-bold text-ink">{k}</span>
                    <Select aria-label={`Enseignant du ${k}`} value={a.teachers[k] ?? ""} onChange={(e) => setA({ ...a, teachers: { ...a.teachers, [k]: e.target.value || undefined } })}>
                      <option value="">— Choisir un enseignant —</option>
                      {a.teachers[k] === "team" && <option value="team">{a.teamLabel ?? "Équipe pédagogique"}</option>}
                      {options.map((t) => (
                        <option key={t.id} value={t.id}>
                          {teacherName(t)}
                        </option>
                      ))}
                    </Select>
                    <span className="rounded-md bg-brand-50 py-1.5 text-center text-xs font-bold text-brand-700">{a.volumes[k]} h</span>
                    <button type="button" aria-label={`Retirer l'enseignant du ${k}`} onClick={() => setA({ ...a, teachers: { ...a.teachers, [k]: undefined } })} className="inline-flex size-10 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-red-50 hover:text-red-600">
                      <X aria-hidden className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <Callout tone={ready ? "green" : "orange"} icon={ready ? ShieldCheck : TriangleAlert} title={ready ? "Tout est prêt !" : "Encore quelques points"}>
              <ul className="space-y-1.5">
                {checks.map((c) => (
                  <li key={c.text} className="flex gap-2">
                    {c.ok ? <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-600" />}
                    {c.text}
                  </li>
                ))}
              </ul>
            </Callout>
          </>
        )}
        {tab === "groupes" && (
          <ul className="divide-y divide-line rounded-xl border border-line text-sm">
            {KINDS.map((k) => (
              <li key={k} className="flex justify-between px-4 py-3">
                <span className="font-semibold text-ink">{k}</span>
                <span className="text-muted">{a.volumes[k] > 0 ? `${a.groups[k]} groupe(s) · ${groupText[k]}` : "Non concerné"}</span>
              </li>
            ))}
          </ul>
        )}
        {tab === "details" && (
          <CheckList
            items={[
              `Filière : ${FILIERE_NAMES[subject.filiereId]}`,
              `Niveau : ${subject.levelLabel}`,
              `Programme : CM ${subject.cm} h · TD ${subject.td} h · TP ${subject.tp} h`,
              "Période : semestre 1 (04 nov. 2026 → 28 févr. 2027)",
            ]}
          />
        )}
      </div>
    </Modal>
  );
}
