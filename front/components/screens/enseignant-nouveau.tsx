"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CalendarDays,
  CalendarRange,
  Camera,
  Check,
  CircleCheck,
  Info,
  Lightbulb,
  Mail,
  Plus,
  Save,
  Send,
  Settings2,
  Star,
  Target,
  Trash2,
  UserRound,
  X,
  Zap,
  CircleOff,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { CAMPUSES, DEFAULT_GRID, DEPARTMENTS, emptyGrid, gridCounts } from "@/lib/data";
import { teacherName } from "@/lib/format";
import { addTeacher, readMemo, setMemo, showToast, useStore } from "@/lib/store";
import type { AvailabilityGrid as Grid, Teacher } from "@/lib/types";
import { ActionBar, Avatar, Button, Callout, Card, CardHeader, Checkbox, CheckList, Field, Menu, Select, Stepper, Tabs, inputClass } from "@/components/ui";
import { AvailabilityGrid, AvailabilityLegend } from "./availability-grid";

const STEPS = [
  { label: "Informations" },
  { label: "Spécialités & affectations" },
  { label: "Disponibilités" },
  { label: "Récapitulatif" },
];

interface Period {
  id: number;
  from: string;
  to: string;
  reason: string;
}

const DRAFT_KEY = "enseignant.draft";
interface Draft {
  step: number;
  f: { last: string; first: string; sex: string; phone: string; email: string; grade: string; statut: string; notes: string };
  sites: string[];
  dept: string;
  specs: string[];
  quals: string;
  grid: Grid;
  evening: boolean;
  saturday: boolean;
  tempOff: boolean;
  periods: Period[];
}

export function EnseignantNouveauScreen() {
  const router = useRouter();
  const teachers = useStore((s) => s.teachers);
  const subjects = useStore((s) => s.subjects);
  // Brouillon éventuel, enregistré lors d'une visite précédente.
  const [draft] = useState(() => readMemo<Draft | null>(DRAFT_KEY, null));
  const [step, setStep] = useState(draft?.step ?? 0);
  const [touched, setTouched] = useState(false);
  const [f, setF] = useState(
    draft?.f ?? {
      last: "Njoya",
      first: "Rose",
      sex: "Féminin",
      phone: "6 97 45 12 80",
      email: "njoya.rose@marie-albert.cm",
      grade: "Maître de conférences",
      statut: "Permanent",
      notes: "",
    },
  );
  const [sites, setSites] = useState<string[]>(draft?.sites ?? ["Marie-Albert – Douala"]);
  const [dept, setDept] = useState(draft?.dept ?? "Informatique");
  const [specs, setSpecs] = useState<string[]>(draft?.specs ?? ["Génie logiciel", "Base de données"]);
  const [quals, setQuals] = useState(draft?.quals ?? "Doctorat en Informatique (Université de Douala)\nMaster en Génie logiciel (ENSP Douala)");
  const [grid, setGrid] = useState<Grid>(() => draft?.grid ?? DEFAULT_GRID.map((r) => [...r]));
  const [gridTab, setGridTab] = useState("grille");
  const [evening, setEvening] = useState(draft?.evening ?? true);
  const [saturday, setSaturday] = useState(draft?.saturday ?? false);
  const [tempOff, setTempOff] = useState(draft?.tempOff ?? false);
  const [periods, setPeriods] = useState<Period[]>(draft?.periods ?? []);
  const [invited, setInvited] = useState(false);

  const saveDraft = () => {
    const d: Draft = { step, f, sites, dept, specs, quals, grid, evening, saturday, tempOff, periods };
    setMemo(DRAFT_KEY, d);
    showToast("Brouillon enregistré : vous le retrouverez en revenant sur cet écran.", "info");
  };

  const name = `${f.last} ${f.first}`.trim();
  const title = f.grade === "Professeur" ? "Pr." : f.grade === "Maître de conférences" ? "Dr." : f.sex === "Féminin" ? "Mme." : "M.";
  const emailTaken = teachers.some((t) => t.email.toLowerCase() === f.email.trim().toLowerCase());
  const errors = {
    last: !f.last.trim() ? "Indiquez le nom." : "",
    first: !f.first.trim() ? "Indiquez le ou les prénoms." : "",
    email: !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim()) ? "Saisissez une adresse courriel valide, par ex. nom.prenom@marie-albert.cm." : emailTaken ? "Un enseignant utilise déjà cette adresse courriel." : "",
  };
  const stepValid = [!errors.last && !errors.first && !errors.email, specs.length > 0, true, true];
  const counts = gridCounts(grid);

  const next = () => {
    setTouched(true);
    if (!stepValid[step]) return;
    setTouched(false);
    setStep(step + 1);
  };

  const create = () => {
    const t: Teacher = {
      id: `new-${Date.now().toString(36)}`,
      title,
      first: f.first.trim(),
      last: f.last.trim(),
      grade: f.grade,
      status: "actif",
      email: f.email.trim(),
      phone: `+237 ${f.phone}`,
      city: sites[0]?.split("– ")[1] ?? "Douala",
      department: dept,
      subjects: specs,
      qualifications: quals.split("\n").map((q) => q.trim()).filter(Boolean),
      availability: grid,
    };
    addTeacher(t);
    setMemo(DRAFT_KEY, undefined);
    showToast(`${teacherName(t)} a été ajouté(e) aux enseignants.`);
    router.push("/ressources/enseignants/");
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex items-start gap-4">
        <Link href="/ressources/enseignants/" aria-label="Retour à la liste des enseignants" className="inline-flex size-11 items-center justify-center rounded-xl border border-line bg-white text-ink hover:bg-brand-50">
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">Ajouter un enseignant</h1>
          <p className="mt-1 text-[15px] text-muted">Créez le profil de l&apos;enseignant, définissez ses spécialités et ses disponibilités.</p>
        </div>
      </div>

      <Stepper steps={STEPS} current={step} onStep={(i) => i < step && setStep(i)} />

      {step === 0 && (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="space-y-5">
            <Card>
              <CardHeader icon={UserRound} title="Informations personnelles" />
              <div className="grid gap-5 p-5 md:grid-cols-[150px_minmax(0,1fr)]">
                <div className="relative mx-auto h-fit">
                  <Avatar name={name || "?"} size="xl" />
                  <span className="absolute -bottom-1 -right-1 inline-flex size-8 items-center justify-center rounded-full border-2 border-white bg-brand-600 text-white" title="La photo n'est pas importable dans ce prototype.">
                    <Camera aria-hidden className="size-4" />
                  </span>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nom" required htmlFor="t-last" error={touched ? errors.last : ""}>
                    <input id="t-last" className={inputClass} value={f.last} onChange={(e) => setF({ ...f, last: e.target.value })} aria-invalid={touched && !!errors.last} />
                  </Field>
                  <Field label="Prénom(s)" required htmlFor="t-first" error={touched ? errors.first : ""}>
                    <input id="t-first" className={inputClass} value={f.first} onChange={(e) => setF({ ...f, first: e.target.value })} aria-invalid={touched && !!errors.first} />
                  </Field>
                  <Field label="Sexe" htmlFor="t-sex">
                    <Select id="t-sex" value={f.sex} onChange={(e) => setF({ ...f, sex: e.target.value })}>
                      <option>Féminin</option>
                      <option>Masculin</option>
                    </Select>
                  </Field>
                  <Field label="Téléphone" htmlFor="t-phone">
                    <div className="flex">
                      <span className="inline-flex items-center gap-1.5 rounded-l-lg border border-r-0 border-line bg-surface px-3 text-sm font-semibold text-ink" aria-hidden>
                        <span className="flex h-3.5 w-5 overflow-hidden rounded-sm">
                          <span className="w-1/3 bg-green-700" />
                          <span className="w-1/3 bg-red-600" />
                          <span className="w-1/3 bg-yellow-400" />
                        </span>
                        +237
                      </span>
                      <input id="t-phone" className={cn(inputClass, "rounded-l-none")} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
                    </div>
                  </Field>
                  <Field label="Courriel" required htmlFor="t-email" error={touched ? errors.email : ""} className="sm:col-span-2">
                    <div className="relative">
                      <Mail aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                      <input id="t-email" type="email" className={cn(inputClass, "pl-9")} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} aria-invalid={touched && !!errors.email} />
                    </div>
                  </Field>
                </div>
              </div>
            </Card>
            <Card>
              <CardHeader icon={UserRound} title="Profil professionnel" />
              <div className="grid gap-4 p-5 md:grid-cols-2">
                <Field label="Grade / Titre" htmlFor="t-grade">
                  <Select id="t-grade" value={f.grade} onChange={(e) => setF({ ...f, grade: e.target.value })}>
                    {["Assistant", "Chargé de cours", "Maître de conférences", "Professeur"].map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Statut" htmlFor="t-statut">
                  <Select id="t-statut" value={f.statut} onChange={(e) => setF({ ...f, statut: e.target.value })}>
                    <option>Permanent</option>
                    <option>Vacataire</option>
                    <option>Contractuel</option>
                  </Select>
                </Field>
                <div className="md:col-span-2">
                  <p className="mb-1.5 text-[13px] font-semibold text-ink">Établissement(s) d&apos;intervention</p>
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line p-2">
                    {sites.map((s) => (
                      <span key={s} className="inline-flex items-center gap-1.5 rounded-md bg-brand-50 px-2.5 py-1.5 text-sm font-semibold text-brand-800">
                        {s}
                        <button type="button" aria-label={`Retirer ${s}`} onClick={() => setSites(sites.filter((x) => x !== s))} className="cursor-pointer rounded hover:bg-brand-100">
                          <X aria-hidden className="size-3.5" />
                        </button>
                      </span>
                    ))}
                    <Menu
                      label="Ajouter"
                      icon={Plus}
                      size="sm"
                      buttonVariant="ghost"
                      align="left"
                      items={CAMPUSES.map((c) => `Marie-Albert – ${c.name.replace("Campus ", "")}`)
                        .filter((s) => !sites.includes(s))
                        .map((s) => ({ label: s, onSelect: () => setSites([...sites, s]) }))}
                    />
                  </div>
                </div>
                <Field label="Notes" optional htmlFor="t-notes" className="md:col-span-2">
                  <textarea id="t-notes" rows={3} className={inputClass} placeholder="Ex. : Responsable du module Algorithmique" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
                </Field>
              </div>
            </Card>
          </div>
          <div className="space-y-5">
            <Card className="p-5">
              <h2 className="flex items-center gap-2 text-[15px] font-bold text-ink">
                <Target aria-hidden className="size-5 text-brand-600" /> Étapes rapides
              </h2>
              <p className="mt-1 text-sm text-muted">Ce formulaire se fait en 4 étapes simples :</p>
              <ol className="mt-3 space-y-2.5 text-sm">
                {[
                  ["Informations", "identité et contacts"],
                  ["Spécialités", "matières enseignées et affectations"],
                  ["Disponibilités", "jours et plages horaires"],
                  ["Récapitulatif", "vérification et enregistrement"],
                ].map(([a, b], i) => (
                  <li key={a} className="flex items-center gap-3">
                    <span className={cn("inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold", i === 0 ? "bg-brand-600 text-white" : "bg-surface text-muted")}>{i + 1}</span>
                    <span>
                      <strong className="text-ink">{a}</strong> : {b}
                    </span>
                  </li>
                ))}
              </ol>
            </Card>
            <Callout tone="green" icon={Lightbulb} title="Bon à savoir">
              <CheckList
                items={[
                  "Un enseignant a un seul profil, même s'il intervient dans plusieurs départements.",
                  "Les disponibilités ne sont pas des cours, mais les plages où l'enseignant peut être planifié.",
                  "Vous pourrez modifier ces informations à tout moment.",
                ]}
              />
            </Callout>
          </div>
        </div>
      )}

      {step === 1 && (
        <Card>
          <CardHeader icon={Target} title="Spécialités & affectations" subtitle="Les matières indiquées servent à proposer l'enseignant lors des affectations." />
          <div className="grid gap-5 p-5 lg:grid-cols-2">
            <div className="space-y-4">
              <Field label="Département de rattachement" required htmlFor="t-dept">
                <Select id="t-dept" value={dept} onChange={(e) => setDept(e.target.value)}>
                  {DEPARTMENTS.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Qualifications" optional htmlFor="t-quals" hint="Une qualification par ligne.">
                <textarea id="t-quals" rows={5} className={inputClass} value={quals} onChange={(e) => setQuals(e.target.value)} />
              </Field>
            </div>
            <div>
              <p className="mb-1.5 text-[13px] font-semibold text-ink">
                Matières principales <span className="text-red-600">*</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {[...new Set(subjects.map((s) => s.name))].map((s) => {
                  const on = specs.includes(s);
                  return (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setSpecs(on ? specs.filter((x) => x !== s) : [...specs, s])}
                      className={cn("inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold", on ? "border-brand-600 bg-brand-50 text-brand-700" : "border-line text-muted hover:border-brand-200")}
                    >
                      {on ? <Check aria-hidden className="size-3.5" /> : <Plus aria-hidden className="size-3.5" />}
                      {s}
                    </button>
                  );
                })}
              </div>
              {touched && specs.length === 0 && <p className="mt-2 text-[13px] font-medium text-red-700">Choisissez au moins une matière.</p>}
            </div>
          </div>
        </Card>
      )}

      {step === 2 && (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          <Card className="min-w-0">
            <CardHeader icon={CalendarDays} title="Définir les disponibilités" subtitle="Indiquez quand l'enseignant peut assurer des cours, ses indisponibilités et ses préférences." />
            <Tabs
              className="px-4"
              label="Mode de saisie"
              value={gridTab}
              onChange={setGridTab}
              tabs={[
                { id: "grille", label: "Grille hebdomadaire", icon: CalendarDays },
                { id: "periodes", label: "Par périodes (optionnel)", icon: CalendarRange },
              ]}
            />
            {gridTab === "grille" ? (
              <div className="space-y-4 p-5">
                <Callout tone="blue" icon={Info}>
                  Cliquez sur les créneaux pour définir la disponibilité. Vous pouvez aussi utiliser les actions rapides.
                </Callout>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <AvailabilityLegend />
                  <Menu
                    label="Actions rapides"
                    icon={Zap}
                    buttonVariant="soft"
                    items={[
                      { label: "Semaine standard (8 h – 17 h)", icon: CalendarDays, onSelect: () => setGrid(DEFAULT_GRID.map((r) => [...r])) },
                      { label: "Copier le lundi sur toute la semaine", icon: CalendarRange, onSelect: () => setGrid(grid.map((r) => r.map((_, d) => (d < 5 ? r[0] : r[d])))) },
                      { label: "Tout effacer", icon: Trash2, danger: true, onSelect: () => setGrid(emptyGrid()) },
                    ]}
                  />
                </div>
                <AvailabilityGrid grid={grid} onChange={setGrid} />
              </div>
            ) : (
              <div className="space-y-4 p-5">
                <p className="text-sm text-muted">Déclarez des périodes ponctuelles d&apos;indisponibilité (congé, mission, formation).</p>
                {periods.map((p) => (
                  <div key={p.id} className="grid items-end gap-3 rounded-xl border border-line p-3 sm:grid-cols-[1fr_1fr_1.4fr_auto]">
                    <Field label="Du" htmlFor={`p-from-${p.id}`}>
                      <input id={`p-from-${p.id}`} type="date" className={inputClass} value={p.from} onChange={(e) => setPeriods(periods.map((x) => (x.id === p.id ? { ...x, from: e.target.value } : x)))} />
                    </Field>
                    <Field label="Au" htmlFor={`p-to-${p.id}`}>
                      <input id={`p-to-${p.id}`} type="date" className={inputClass} value={p.to} onChange={(e) => setPeriods(periods.map((x) => (x.id === p.id ? { ...x, to: e.target.value } : x)))} />
                    </Field>
                    <Field label="Motif" htmlFor={`p-r-${p.id}`}>
                      <Select id={`p-r-${p.id}`} value={p.reason} onChange={(e) => setPeriods(periods.map((x) => (x.id === p.id ? { ...x, reason: e.target.value } : x)))}>
                        <option>Congé</option>
                        <option>Mission</option>
                        <option>Formation</option>
                      </Select>
                    </Field>
                    <button type="button" aria-label="Supprimer la période" onClick={() => setPeriods(periods.filter((x) => x.id !== p.id))} className="inline-flex size-11 cursor-pointer items-center justify-center rounded-lg text-red-600 hover:bg-red-50">
                      <Trash2 aria-hidden className="size-4" />
                    </button>
                  </div>
                ))}
                <Button variant="soft" icon={Plus} onClick={() => setPeriods([...periods, { id: Date.now(), from: "2026-12-14", to: "2026-12-18", reason: "Mission" }])}>
                  Ajouter une période
                </Button>
              </div>
            )}
          </Card>

          <div className="space-y-5">
            <Card className="flex items-center gap-4 p-5">
              <Avatar name={`${title} ${name}`} size="lg" />
              <div>
                <p className="font-bold text-ink">
                  {title} {name}
                </p>
                <p className="text-sm text-muted">{f.grade}</p>
              </div>
            </Card>
            <Card>
              <CardHeader icon={BarChart3} title="Résumé des disponibilités" />
              <ul className="divide-y divide-line">
                <SummaryRow icon={CircleCheck} tone="text-emerald-600 bg-emerald-50" title={`Disponible : ${counts.dispo} créneaux`} sub={`(≈ ${counts.dispo} h / semaine)`} />
                <SummaryRow icon={Star} tone="text-brand-600 bg-brand-50" title={`Préférence : ${counts.pref} créneaux`} sub="(à privilégier lors de la planification)" />
                <SummaryRow icon={CircleOff} tone="text-red-600 bg-red-50" title={`Indisponible : ${counts.indispo} créneaux`} sub="(à exclure de la planification)" />
              </ul>
            </Card>
            <Card>
              <CardHeader icon={Settings2} title="Options supplémentaires" />
              <div className="space-y-4 p-5">
                <Checkbox checked={evening} onChange={setEvening} label="Autoriser des cours en soirée (après 18h)" />
                <Checkbox checked={saturday} onChange={setSaturday} label="Autoriser des cours le samedi" />
                <Checkbox
                  checked={tempOff}
                  onChange={(v) => {
                    setTempOff(v);
                    if (v) setGridTab("periodes");
                  }}
                  label="Période d'indisponibilité temporaire (congé, mission, etc.)"
                />
                <Button
                  variant="secondary"
                  icon={Plus}
                  className="w-full"
                  onClick={() => {
                    setGridTab("periodes");
                    setPeriods([...periods, { id: Date.now(), from: "2026-12-14", to: "2026-12-18", reason: "Congé" }]);
                  }}
                >
                  Ajouter une période
                </Button>
              </div>
            </Card>
          </div>

          <Card as="div" className="flex flex-wrap items-center justify-between gap-4 p-5 xl:col-span-2">
            <div className="flex items-center gap-4">
              <span className="inline-flex size-12 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                <Mail aria-hidden className="size-6" />
              </span>
              <div>
                <p className="font-bold text-ink">Ou recueillir les disponibilités auprès de l&apos;enseignant ?</p>
                <p className="text-sm text-muted">Vous pouvez lui envoyer une invitation. Il renseignera ses disponibilités lui-même depuis son espace.</p>
              </div>
            </div>
            <Button
              variant="soft"
              icon={invited ? Check : Send}
              disabled={invited}
              onClick={() => {
                setInvited(true);
                showToast(`Invitation simulée pour ${f.email}. Aucun courriel réel n'est envoyé.`, "info");
              }}
            >
              {invited ? "Invitation préparée" : "Envoyer une invitation"}
            </Button>
          </Card>
        </div>
      )}

      {step === 3 && (
        <div className="grid gap-5 lg:grid-cols-3">
          <RecapCard title="Informations" onEdit={() => setStep(0)}>
            <p className="font-semibold text-ink">
              {title} {name}
            </p>
            <p>{f.email}</p>
            <p>+237 {f.phone}</p>
            <p>
              {f.grade} · {f.statut}
            </p>
            <p>{sites.join(", ") || "Aucun établissement"}</p>
          </RecapCard>
          <RecapCard title="Spécialités" onEdit={() => setStep(1)}>
            <p className="font-semibold text-ink">{dept}</p>
            <div className="flex flex-wrap gap-1.5">
              {specs.map((s) => (
                <span key={s} className="rounded-md bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">
                  {s}
                </span>
              ))}
            </div>
          </RecapCard>
          <RecapCard title="Disponibilités" onEdit={() => setStep(2)}>
            <p>
              <strong className="text-ink">{counts.dispo}</strong> créneaux disponibles, <strong className="text-ink">{counts.pref}</strong> préférences, <strong className="text-ink">{counts.indispo}</strong> indisponibilités.
            </p>
            <p>
              Soirée : {evening ? "oui" : "non"} · Samedi : {saturday ? "oui" : "non"}
            </p>
            {periods.length > 0 && <p>{periods.length} période(s) d&apos;indisponibilité</p>}
          </RecapCard>
          <Callout tone="green" icon={CircleCheck} title="Tout est prêt" className="lg:col-span-3">
            Le profil sera créé avec le statut « Actif » et apparaîtra immédiatement dans la liste des enseignants et dans l&apos;assistant d&apos;affectation.
          </Callout>
        </div>
      )}

      <ActionBar
        left={
          <>
            <Button
              icon={X}
              onClick={() => {
                if (draft) setMemo(DRAFT_KEY, undefined);
                router.push("/ressources/enseignants/");
              }}
            >
              {draft ? "Abandonner le brouillon" : "Annuler"}
            </Button>
            {step > 0 && (
              <Button icon={ArrowLeft} onClick={() => setStep(step - 1)}>
                Précédent
              </Button>
            )}
          </>
        }
        right={
          <>
            <Button icon={Save} onClick={saveDraft}>
              Enregistrer comme brouillon
            </Button>
            {step < 3 ? (
              <Button variant="primary" iconRight={ArrowRight} onClick={next}>
                Suivant
              </Button>
            ) : (
              <Button variant="primary" icon={Check} onClick={create}>
                Créer l&apos;enseignant
              </Button>
            )}
          </>
        }
      />
    </div>
  );
}

function SummaryRow({ icon: Icon, tone, title, sub }: { icon: typeof Star; tone: string; title: string; sub: string }) {
  return (
    <li className="flex items-center gap-3 px-5 py-3">
      <span className={cn("inline-flex size-10 shrink-0 items-center justify-center rounded-full", tone)}>
        <Icon aria-hidden className="size-5" />
      </span>
      <span>
        <span className="block text-sm font-bold text-ink">{title}</span>
        <span className="block text-xs text-muted">{sub}</span>
      </span>
    </li>
  );
}

function RecapCard({ title, onEdit, children }: { title: string; onEdit: () => void; children: React.ReactNode }) {
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-bold text-ink">{title}</h2>
        <Button size="sm" variant="ghost" onClick={onEdit}>
          Modifier
        </Button>
      </div>
      <div className="space-y-1.5 text-sm text-muted">{children}</div>
    </Card>
  );
}
