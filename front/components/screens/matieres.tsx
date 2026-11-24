"use client";

import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  FlaskConical,
  GraduationCap,
  Layers,
  Lightbulb,
  MoreHorizontal,
  Plus,
  Presentation,
  Search,
  Target,
  UserRound,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { FILIERE_NAMES, subjectTotal } from "@/lib/data";
import { teacherName } from "@/lib/format";
import { markStep, setState, showToast, upsertAssignment, useStore } from "@/lib/store";
import type { Assignment, FiliereData, Kind, Subject, Teacher } from "@/lib/types";
import {
  Button,
  Callout,
  Card,
  CardHeader,
  Checkbox,
  CheckList,
  ChoiceCard,
  Field,
  IconTile,
  Kpi,
  Modal,
  PageHeader,
  Select,
  Stepper,
  Tabs,
  inputClass,
} from "@/components/ui";
import { subjectVisual } from "./subject-icon";

const PAGE = 6;
const KIND_LABEL: Record<Kind, string> = { CM: "Cours magistral (CM)", TD: "Travaux dirigés (TD)", TP: "Travaux pratiques (TP)" };
const LEVELS = ["Licence 1", "Licence 2", "Licence 3"];

export function MatieresScreen() {
  const subjects = useStore((s) => s.subjects);
  const assignments = useStore((s) => s.assignments);
  const teachers = useStore((s) => s.teachers);
  const pedagogy = useStore((s) => s.pedagogy);

  const [tab, setTab] = useState("matieres");
  const [query, setQuery] = useState("");
  const [filiere, setFiliere] = useState("all");
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState("s-inf210");
  const [newOpen, setNewOpen] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return subjects.filter((s) => (filiere === "all" || s.filiereId === filiere) && (!q || s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)));
  }, [subjects, query, filiere]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * PAGE, current * PAGE + PAGE);
  const selected = subjects.find((s) => s.id === selectedId) ?? subjects[0];

  const active = assignments.filter((a) => Object.values(a.teachers).some(Boolean));
  const teacherIds = new Set(assignments.flatMap((a) => Object.values(a.teachers)).filter((t): t is string => !!t && t !== "team"));
  const hours = subjects.reduce((n, s) => n + subjectTotal(s), 0);

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader
        icon={BookOpen}
        title="Matières et affectations"
        subtitle="Définissez les matières de votre établissement et affectez-les aux enseignants, classes et périodes."
        actions={
          <Button variant="primary" icon={Plus} onClick={() => setNewOpen(true)}>
            Nouvelle matière
          </Button>
        }
      />

      <Tabs
        label="Sections"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "matieres", label: "Matières", icon: BookOpen },
          { id: "affectations", label: "Affectations", icon: GraduationCap },
          { id: "volumes", label: "Volumes horaires", icon: BarChart3 },
        ]}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={BookOpen} value={subjects.length} label="Matières" />
        <Kpi icon={Layers} tone="green" value={active.length} label="Affectations actives" />
        <Kpi icon={UserRound} tone="violet" value={teacherIds.size} label="Enseignants concernés" />
        <Kpi icon={Clock} tone="orange" value={`${hours.toLocaleString("fr-FR")} h`} label="Volume horaire (période)" />
      </div>

      {tab === "matieres" && (
        <div className="grid gap-5 xl:grid-cols-[320px_minmax(0,1fr)] min-[1700px]:grid-cols-[320px_minmax(0,1fr)_340px]">
          <Card className="flex flex-col self-start">
            <CardHeader title={`Liste des matières (${filtered.length})`} />
            <div className="space-y-2 px-4 pt-4">
              <div className="relative">
                <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <input
                  className={cn(inputClass, "pl-9")}
                  placeholder="Rechercher une matière…"
                  aria-label="Rechercher une matière"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(0);
                  }}
                />
              </div>
              <Select
                aria-label="Filtrer par filière"
                value={filiere}
                onChange={(e) => {
                  setFiliere(e.target.value);
                  setPage(0);
                }}
              >
                <option value="all">Toutes les filières</option>
                {Object.entries(FILIERE_NAMES).map(([id, n]) => (
                  <option key={id} value={id}>
                    {n}
                  </option>
                ))}
              </Select>
            </div>
            <ul className="space-y-1 p-3">
              {visible.map((s) => {
                const v = subjectVisual(s.name);
                const sel = s.id === selected?.id;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      aria-pressed={sel}
                      onClick={() => setSelectedId(s.id)}
                      className={cn("flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left", sel ? "bg-brand-50 ring-1 ring-brand-200" : "hover:bg-surface")}
                    >
                      <IconTile icon={v.icon} tone={v.tone} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-ink">{s.name}</span>
                        <span className="block text-xs text-muted">
                          {s.code} · {subjectTotal(s)} h · {s.levelLabel}
                        </span>
                      </span>
                      <MoreHorizontal aria-hidden className="size-4 text-muted" />
                    </button>
                  </li>
                );
              })}
              {visible.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">Aucune matière ne correspond à votre recherche.</li>}
            </ul>
            {pages > 1 && (
              <nav aria-label="Pagination des matières" className="flex items-center justify-center gap-1 border-t border-line p-3">
                <button type="button" aria-label="Page précédente" disabled={current === 0} onClick={() => setPage(current - 1)} className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-surface disabled:opacity-40">
                  <ChevronLeft aria-hidden className="size-4" />
                </button>
                {Array.from({ length: pages }, (_, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-current={i === current ? "page" : undefined}
                    onClick={() => setPage(i)}
                    className={cn("inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-sm font-semibold", i === current ? "bg-brand-600 text-white" : "text-ink hover:bg-surface")}
                  >
                    {i + 1}
                  </button>
                ))}
                <button type="button" aria-label="Page suivante" disabled={current === pages - 1} onClick={() => setPage(current + 1)} className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-surface disabled:opacity-40">
                  <ChevronRight aria-hidden className="size-4" />
                </button>
              </nav>
            )}
          </Card>

          {selected && <AssignWizard key={selected.id} subject={selected} subjects={subjects} assignments={assignments} teachers={teachers} pedagogy={pedagogy} onPick={setSelectedId} />}
        </div>
      )}

      {tab === "affectations" && (
        <Card className="p-6">
          <p className="text-sm text-muted">Le détail des affectations par niveau — volumes, groupes et enseignants — a son propre écran.</p>
          <Link href="/ressources/affectations/" className="mt-3 inline-flex min-h-10 items-center gap-2 font-semibold text-brand-700 hover:underline">
            Ouvrir les affectations pédagogiques <ArrowRight aria-hidden className="size-4" />
          </Link>
        </Card>
      )}

      {tab === "volumes" && <VolumesTab subjects={subjects} />}

      {newOpen && <NewSubjectModal onClose={() => setNewOpen(false)} onCreated={(id) => setSelectedId(id)} />}
    </div>
  );
}

/* ═══ Assistant « Affecter une matière » ════════════════════ */

function AssignWizard({
  subject,
  subjects,
  assignments,
  teachers,
  pedagogy,
  onPick,
}: {
  subject: Subject;
  subjects: Subject[];
  assignments: Assignment[];
  teachers: Teacher[];
  pedagogy: Record<string, FiliereData>;
  onPick: (id: string) => void;
}) {
  const existing = assignments.find((a) => a.subjectId === subject.id);
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<Kind>("CM");
  const [teacher, setTeacher] = useState(existing?.teachers[kind] ?? "");
  const [groups, setGroups] = useState<string[]>([]);
  const [vol, setVol] = useState({ CM: subject.cm, TD: subject.td, TP: subject.tp });
  const total = vol.CM + vol.TD + vol.TP;
  const programme = subjectTotal(subject);

  const levelId = { "Licence 1": "1", "Licence 2": "2", "Licence 3": "3" }[subject.levelLabel] ?? "2";
  const data = pedagogy[subject.filiereId];
  const groupOptions =
    kind === "CM"
      ? [{ id: "promo", label: `Promotion ${subject.levelLabel}` }]
      : (data?.classes ?? [])
          .filter((c) => c.levelId.endsWith(levelId))
          .flatMap((c) => c.groups.filter((g) => g.kind === kind).map((g) => ({ id: `${c.id}-${g.id}`, label: `${c.name} · ${g.label} (${g.size})` })));
  const teacherList = teachers.filter((t) => t.status === "actif").slice(0, 16);
  const t = teachers.find((x) => x.id === teacher);
  const canNext = [vol[kind] > 0, !!teacher, groups.length > 0 || groupOptions.length === 0, total > 0][step];

  const save = () => {
    const base: Assignment = existing ?? { subjectId: subject.id, volumes: { CM: 0, TD: 0, TP: 0 }, groups: { CM: 0, TD: 0, TP: 0 }, teachers: {} };
    markStep("matieres");
    upsertAssignment({
      ...base,
      volumes: { ...vol },
      groups: { ...base.groups, [kind]: Math.max(1, groups.length) },
      teachers: { ...base.teachers, [kind]: teacher },
    });
    showToast(`${subject.name} : ${kind} affecté à ${t ? teacherName(t) : "l'enseignant"}.`);
    setStep(0);
  };

  const steps = [{ label: "Enseignement" }, { label: "Enseignant" }, { label: "Classes & groupes" }, { label: "Volume" }];

  return (
    <>
      <Card className="min-w-0">
        <div className="flex items-start gap-3 border-b border-line px-5 py-4">
          <Target aria-hidden className="mt-0.5 size-6 text-brand-600" />
          <div>
            <h2 className="text-lg font-bold text-ink">Affecter une matière</h2>
            <p className="text-sm text-muted">Associez cette matière à un enseignant, une classe et un volume horaire.</p>
          </div>
        </div>
        <div className="space-y-5 p-5">
          <Stepper steps={steps} current={step} onStep={(i) => i <= step && setStep(i)} className="border-none p-0 shadow-none md:px-0" />

          {step === 0 && (
            <>
              <section className="rounded-xl border border-line p-4">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
                  <BookOpen aria-hidden className="size-4 text-brand-600" /> Informations sur l&apos;enseignement
                </h3>
                <div className="grid gap-4 md:grid-cols-2">
                  <Field label="Matière" required htmlFor="aw-subject">
                    <Select id="aw-subject" value={subject.id} onChange={(e) => onPick(e.target.value)}>
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Code" optional htmlFor="aw-code">
                    <input id="aw-code" className={inputClass} value={subject.code} readOnly />
                  </Field>
                  <Field label="Filière" required htmlFor="aw-fil">
                    <Select id="aw-fil" value={subject.filiereId} disabled>
                      {Object.entries(FILIERE_NAMES).map(([id, n]) => (
                        <option key={id} value={id}>
                          {n}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Niveau" required htmlFor="aw-lvl">
                    <Select id="aw-lvl" value={subject.levelLabel} disabled>
                      {LEVELS.map((l) => (
                        <option key={l}>{l}</option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <fieldset className="mt-4">
                  <legend className="mb-1.5 text-[13px] font-semibold text-ink">
                    Type d&apos;enseignement <span className="text-red-600">*</span>
                  </legend>
                  <div className="grid grid-cols-3 gap-2">
                    {(["CM", "TD", "TP"] as Kind[]).map((k) => (
                      <ChoiceCard
                        key={k}
                        name="aw-kind"
                        selected={kind === k}
                        onSelect={() => {
                          setKind(k);
                          setTeacher(existing?.teachers[k] ?? "");
                          setGroups([]);
                        }}
                        icon={k === "CM" ? Presentation : k === "TD" ? Users : FlaskConical}
                        title={KIND_LABEL[k]}
                      />
                    ))}
                  </div>
                </fieldset>
              </section>
              <section className="rounded-xl border border-line p-4">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
                  <Clock aria-hidden className="size-4 text-brand-600" /> Volume horaire
                </h3>
                <div className="flex flex-wrap items-end gap-4">
                  <div>
                    <p className="mb-1.5 text-[13px] font-semibold text-ink">Volume total</p>
                    <p className="flex min-h-11 w-28 items-center rounded-lg border border-line bg-surface px-3 text-sm font-bold text-ink">{total} h</p>
                  </div>
                  <fieldset className="flex flex-wrap items-end gap-3">
                    <legend className="mb-1.5 text-[13px] font-semibold text-ink">
                      Répartition <span className="font-normal text-muted">(programme : {programme} h)</span>
                    </legend>
                    {(["CM", "TD", "TP"] as Kind[]).map((k) => (
                      <label key={k} className="flex items-center gap-2 text-sm font-semibold text-ink">
                        {k}
                        <input type="number" min={0} className={cn(inputClass, "w-20")} value={vol[k]} onChange={(e) => setVol({ ...vol, [k]: Math.max(0, Number(e.target.value)) })} />
                        <span className="text-muted">h</span>
                      </label>
                    ))}
                  </fieldset>
                </div>
                {total !== programme && (
                  <p className="mt-3 text-[13px] font-medium text-amber-800">
                    Le total ({total} h) diffère du programme de la filière ({programme} h).
                  </p>
                )}
                {vol[kind] === 0 && <p className="mt-2 text-[13px] font-medium text-red-700">Le volume de {kind} est nul : choisissez un autre type ou saisissez un volume.</p>}
              </section>
            </>
          )}

          {step === 1 && (
            <section className="rounded-xl border border-line p-4">
              <h3 className="mb-3 text-sm font-bold text-ink">Enseignant du {KIND_LABEL[kind]}</h3>
              <ul className="grid gap-2 sm:grid-cols-2">
                {teacherList.map((x) => (
                  <li key={x.id}>
                    <label className={cn("flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5", teacher === x.id ? "border-brand-600 bg-brand-50" : "border-line hover:border-brand-200")}>
                      <input type="radio" name="aw-teacher" checked={teacher === x.id} onChange={() => setTeacher(x.id)} className="size-4 accent-brand-600" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-ink">{teacherName(x)}</span>
                        <span className="block truncate text-xs text-muted">
                          {x.department} · {x.subjects.join(", ")}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {step === 2 && (
            <section className="rounded-xl border border-line p-4">
              <h3 className="mb-3 text-sm font-bold text-ink">Classes et groupes concernés ({kind})</h3>
              {groupOptions.length === 0 ? (
                <p className="text-sm text-muted">
                  Aucun groupe de {kind} n&apos;est défini pour ce niveau.{" "}
                  <Link href="/configuration/pedagogie/" className="font-semibold text-brand-700 underline">
                    Créer des groupes
                  </Link>
                  . Vous pouvez poursuivre : les groupes seront ajoutés plus tard.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {groupOptions.map((g) => (
                    <Checkbox key={g.id} checked={groups.includes(g.id)} onChange={(v) => setGroups(v ? [...groups, g.id] : groups.filter((x) => x !== g.id))} label={g.label} />
                  ))}
                </div>
              )}
            </section>
          )}

          {step === 3 && (
            <section className="space-y-3 rounded-xl border border-line p-4">
              <h3 className="text-sm font-bold text-ink">Vérifiez et enregistrez</h3>
              <CheckList
                items={[
                  `${subject.name} (${subject.code}) — ${subject.levelLabel}`,
                  `${KIND_LABEL[kind]} : ${vol[kind]} h`,
                  `Enseignant : ${t ? teacherName(t) : "—"}`,
                  `Groupes : ${groups.length || "à définir"}`,
                ]}
              />
            </section>
          )}

          <div className="flex justify-between gap-2">
            <Button icon={ArrowLeft} disabled={step === 0} onClick={() => setStep(step - 1)}>
              Précédent
            </Button>
            {step < 3 ? (
              <Button variant="primary" iconRight={ArrowRight} disabled={!canNext} onClick={() => setStep(step + 1)}>
                Suivant
              </Button>
            ) : (
              <Button variant="primary" icon={Check} onClick={save}>
                Enregistrer l&apos;affectation
              </Button>
            )}
          </div>
        </div>
      </Card>

      <div className="grid content-start gap-5 md:grid-cols-2 xl:col-span-2 min-[1700px]:col-span-1 min-[1700px]:grid-cols-1">
        <Card>
          <CardHeader icon={BookOpen} title="Aperçu de l'affectation" />
          <ul className="space-y-3 p-5 text-sm">
            <li className="flex items-center gap-3">
              <BookOpen aria-hidden className="size-4 text-muted" />
              {subject.name} ({subject.code})
            </li>
            <li className="flex items-center gap-3">
              <Layers aria-hidden className="size-4 text-muted" />
              {FILIERE_NAMES[subject.filiereId]} – {subject.levelLabel}
            </li>
            <li className="flex items-center gap-3">
              <Presentation aria-hidden className="size-4 text-muted" />
              {KIND_LABEL[kind]}
            </li>
            <li className="flex items-center gap-3">
              <UserRound aria-hidden className="size-4 text-muted" />
              {t ? teacherName(t) : <span className="text-muted">Enseignant à choisir</span>}
            </li>
            <li className="flex items-center gap-3">
              <Clock aria-hidden className="size-4 text-muted" />
              {total} h (CM : {vol.CM} h, TD : {vol.TD} h, TP : {vol.TP} h)
            </li>
          </ul>
        </Card>
        <Callout tone="green" icon={Lightbulb} title="Bonnes pratiques">
          <CheckList
            items={[
              "Vérifiez que le volume horaire correspond au programme de la filière.",
              "Associez la matière aux bons groupes (TD/TP) selon les effectifs.",
              "Un enseignant peut être affecté à plusieurs matières et classes.",
            ]}
          />
        </Callout>
      </div>
    </>
  );
}

function VolumesTab({ subjects }: { subjects: Subject[] }) {
  const rows = Object.entries(FILIERE_NAMES).flatMap(([fid, fname]) =>
    LEVELS.map((lvl) => {
      const list = subjects.filter((s) => s.filiereId === fid && s.levelLabel === lvl);
      return { key: `${fid}-${lvl}`, fname, lvl, n: list.length, cm: list.reduce((a, s) => a + s.cm, 0), td: list.reduce((a, s) => a + s.td, 0), tp: list.reduce((a, s) => a + s.tp, 0) };
    }).filter((r) => r.n > 0),
  );
  return (
    <Card className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <caption className="sr-only">Volumes horaires par filière et niveau</caption>
        <thead className="bg-surface text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th scope="col" className="px-5 py-3 font-semibold">Filière</th>
            <th scope="col" className="px-5 py-3 font-semibold">Niveau</th>
            <th scope="col" className="px-5 py-3 font-semibold">Matières</th>
            <th scope="col" className="px-5 py-3 font-semibold">CM</th>
            <th scope="col" className="px-5 py-3 font-semibold">TD</th>
            <th scope="col" className="px-5 py-3 font-semibold">TP</th>
            <th scope="col" className="px-5 py-3 text-right font-semibold">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row" className="px-5 py-3 text-left font-semibold text-ink">{r.fname}</th>
              <td className="px-5 py-3">{r.lvl}</td>
              <td className="px-5 py-3">{r.n}</td>
              <td className="px-5 py-3">{r.cm} h</td>
              <td className="px-5 py-3">{r.td} h</td>
              <td className="px-5 py-3">{r.tp} h</td>
              <td className="px-5 py-3 text-right font-bold text-ink">{r.cm + r.td + r.tp} h</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function NewSubjectModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [f, setF] = useState({ name: "", code: "", filiereId: "fgl", levelLabel: "Licence 2", cm: 20, td: 20, tp: 0 });
  const [err, setErr] = useState("");
  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      title="Nouvelle matière"
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            icon={Plus}
            onClick={() => {
              if (!f.name.trim()) return setErr("Indiquez le nom de la matière.");
              if (!/^[A-Z]{2,4}\d{3}$/.test(f.code.trim())) return setErr("Le code suit le format « INF210 » (lettres puis 3 chiffres).");
              if (f.cm + f.td + f.tp <= 0) return setErr("Le volume horaire total doit être supérieur à 0.");
              const id = `s-${f.code.toLowerCase()}`;
              setState((s) => (s.subjects.some((x) => x.id === id) ? {} : { subjects: [...s.subjects, { id, ...f, name: f.name.trim(), code: f.code.trim() }] }));
              onCreated(id);
              markStep("matieres");
              showToast(`Matière « ${f.name.trim()} » créée.`);
              onClose();
            }}
          >
            Créer la matière
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nom" required htmlFor="ns-name" error={err} className="sm:col-span-2">
          <input id="ns-name" autoFocus className={inputClass} placeholder="Développement web" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="Code" required htmlFor="ns-code">
          <input id="ns-code" className={inputClass} placeholder="INF360" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} />
        </Field>
        <Field label="Filière" required htmlFor="ns-fil">
          <Select id="ns-fil" value={f.filiereId} onChange={(e) => setF({ ...f, filiereId: e.target.value })}>
            {Object.entries(FILIERE_NAMES).map(([id, n]) => (
              <option key={id} value={id}>
                {n}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Niveau" required htmlFor="ns-lvl">
          <Select id="ns-lvl" value={f.levelLabel} onChange={(e) => setF({ ...f, levelLabel: e.target.value })}>
            {LEVELS.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </Select>
        </Field>
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-[13px] font-semibold text-ink">Volume horaire du programme</legend>
          <div className="flex flex-wrap gap-4">
            {(["cm", "td", "tp"] as const).map((k) => (
              <label key={k} className="flex items-center gap-2 text-sm font-semibold uppercase text-ink">
                {k}
                <input type="number" min={0} className={cn(inputClass, "w-24")} value={f[k]} onChange={(e) => setF({ ...f, [k]: Math.max(0, Number(e.target.value)) })} />
                <span className="normal-case text-muted">h</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </Modal>
  );
}
