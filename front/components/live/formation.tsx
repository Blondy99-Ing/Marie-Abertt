"use client";

/* Assistant « Nouvelle formation » : quatre questions simples, puis tout est créé d'un coup. */

import { ArrowLeft, ArrowRight, BookOpen, Check, CircleAlert, CircleCheck, ClipboardList, GraduationCap, Plus, Sparkles, Trash2, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button, ButtonLink, Callout, Card, CardHeader, Checkbox, Field, PageHeader, Select, Stepper, Tabs, inputClass } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { can, useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { hours, today } from "@/lib/time";
import { useAction, useApi } from "@/lib/use-api";
import { LevelDialog, YearDialog } from "./annee";
import { Failure, Loading } from "./common";

interface OrgNode { id: string; name: string; is_root: boolean; archived_at: string | null }
interface Level { id: string; code: string; label: string; sort_order: number }
interface Year { id: string; code: string; starts_on: string; ends_on: string }
interface Term { id: string; academic_year: string; code: string; label: string; starts_on: string; ends_on: string }
interface Modality { id: string; code: string; name: string }
interface RoomType { id: string; code: string; label: string }
interface Room { id: string; room_type: string; capacity: number; status: string }
interface Program { id: string; name: string; code: string }
interface Cohort { id: string; label: string; program_version: string; academic_year: string; level: string; owner_node: string; estimated_size: number }
interface PVersion { id: string; program: string; status: string }

interface Line { key: number; name: string; unit: string; hours: Record<string, string> }
interface Draft {
  name: string;
  node: string;
  level: string;
  year: string;
  lines: Record<string, Line[]>;
  units: boolean;
  students: string;
  groups: string;
  whole: Record<string, boolean>;
  rooms: Record<string, string>;
  lo: string;
  hi: string;
  later: boolean;
}
interface Result { code: string; status: string; cohort_label: string; groups: string[]; courses: number; demands: number; periods: string[]; without_period: string[] }

const STEPS = [{ label: "La formation" }, { label: "Les matières" }, { label: "Les étudiants" }, { label: "Vérifier" }];
export const KEEP = "eduplan-nouvelle-formation";
const EMPTY: Draft = { name: "", node: "", level: "", year: "", lines: {}, units: false, students: "", groups: "1", whole: {}, rooms: {}, lo: "60", hi: "120", later: true };
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^0-9a-z]+/g, " ").trim();
const num = (s: string | undefined) => Number((s ?? "").replace(",", ".").replace(/\s*h$/i, "")) || 0;
const minutes = (s: string | undefined) => Math.round(num(s) * 60);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;
let nextKey = 1;
const blank = (n: number): Line[] => Array.from({ length: n }, () => ({ key: nextKey++, name: "", unit: "", hours: {} }));

function restore(): Draft {
  try {
    const d = { ...EMPTY, ...(JSON.parse(window.sessionStorage.getItem(KEEP) ?? "{}") as Partial<Draft>) };
    for (const ls of Object.values(d.lines)) for (const l of ls) l.key = nextKey++;
    return d;
  } catch {
    return EMPTY;
  }
}

export function LiveNouvelleFormation() {
  const { me } = useSession();
  const act = useAction();
  const nodes = useApi<OrgNode[]>("nodes", true);
  const levels = useApi<Level[]>("levels", true);
  const years = useApi<Year[]>("academic-years", true);
  const terms = useApi<Term[]>("academic-terms", true);
  const mods = useApi<Modality[]>("modalities", true);
  const programs = useApi<Program[]>("programs", true);
  const versions = useApi<PVersion[]>("program-versions", true);
  const cohorts = useApi<Cohort[]>("cohorts", true);
  const courses = useApi<{ id: string; name: string }[]>("courses", true);
  const semesters = useApi<{ program_version: string; semester_no: number }[]>("semesters", true);
  const atomic = useApi<{ cohort: string }[]>("atomic-groups", true);
  const seeRooms = can(me, "resources.read");
  const types = useApi<RoomType[]>(seeRooms ? "room-types" : null, true);
  const rooms = useApi<Room[]>(seeRooms ? "rooms" : null, true);
  const [step, setStep] = useState(0);
  const [d, setD] = useState<Draft>(() => (typeof window === "undefined" ? EMPTY : restore()));
  const [term, setTerm] = useState("");
  const [adding, setAdding] = useState<"level" | "year" | "terms" | null>(null);
  const [asked, setAsked] = useState(false);
  const [refused, setRefused] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  // un rechargement de la page ne fait rien perdre
  useEffect(() => {
    try {
      if (result) window.sessionStorage.removeItem(KEEP);
      else window.sessionStorage.setItem(KEEP, JSON.stringify(d));
    } catch {
      /* sans effet */
    }
  }, [d, result]);
  const set = (p: Partial<Draft>) => { setD((x) => ({ ...x, ...p })); setRefused(""); };
  const go = (n: number) => { setStep(n); setAsked(false); window.scrollTo({ top: 0 }); };

  const now = today(me?.timezone ?? "Africa/Douala");
  const sortedLevels = useMemo(() => [...(levels.data ?? [])].sort((a, b) => a.sort_order - b.sort_order), [levels.data]);
  const reads = [nodes, levels, years, terms, mods, programs, versions, cohorts, courses, semesters, atomic];
  const failed = reads.find((r) => r.error)?.error;
  if (!can(me, "academics.manage"))
    return <div className="mx-auto max-w-2xl"><Callout tone="orange" icon={CircleAlert} title="Accès refusé">Votre compte ne peut pas créer de formation. Demandez à un administrateur.</Callout></div>;
  if (failed) return <Failure error={failed} retry={() => reads.forEach((r) => r.reload())} />;
  if (reads.some((r) => !r.data)) return <Loading />;

  const node = d.node || nodes.data!.find((n) => n.is_root)?.id || nodes.data![0]?.id || "";
  const year = years.data!.find((y) => y.id === d.year) ?? years.data!.find((y) => y.starts_on <= now && now <= y.ends_on) ?? years.data!.at(-1);
  const level = sortedLevels.find((l) => l.id === d.level);
  const yearTerms = terms.data!.filter((t) => t.academic_year === year?.id).sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const ms = mods.data!;
  const existing = programs.data!.find((p) => plain(p.name) === plain(d.name) && d.name.trim());
  const same = cohorts.data!.filter((c) => existing && c.level === level?.id && c.academic_year === year?.id && versions.data!.some((v) => v.id === c.program_version && v.program === existing.id));
  // promotion inachevée : l'assistant la complète au lieu d'en créer une autre
  const resume = same.find((c) => versions.data!.some((v) => v.id === c.program_version && v.status === "draft"));
  const open = yearTerms.filter((_, i) => !resume || !semesters.data!.some((x) => x.program_version === resume.program_version && x.semester_no === i + 1));
  const already = same.length > 0 && (!resume || !open.length);

  const shown = open.find((t) => t.id === term) ?? open[0];

  // matières
  const linesOf = (t: string) => d.lines[t] ?? [];
  const total = (l: Line) => ms.reduce((s, m) => s + minutes(l.hours[m.id]), 0);
  const used = (l: Line) => Boolean(l.name.trim() || total(l));
  const problems = (t: string) => {
    const seen = new Set<string>();
    return new Map(linesOf(t).filter(used).flatMap((l) => {
      const n = plain(l.name);
      const why = !n ? "Donnez un nom à cette matière." : seen.has(n) ? "Cette matière figure déjà dans ce semestre." : !total(l) ? "Indiquez au moins un volume d'heures." : "";
      seen.add(n);
      return why ? [[l.key, why] as const] : [];
    }));
  };
  const filled = open.filter((t) => linesOf(t.id).some(used));
  const missingTerms = open.filter((t) => !filled.includes(t));
  const broken = filled.find((t) => problems(t.id).size);
  const usedMods = ms.filter((m) => filled.some((t) => linesOf(t.id).some((l) => minutes(l.hours[m.id]))));
  const setLines = (t: string, fn: (ls: Line[]) => Line[]) => setD((x) => ({ ...x, lines: { ...x.lines, [t]: fn(x.lines[t] ?? []) } }));

  // étudiants
  const students = resume ? resume.estimated_size : Math.floor(num(d.students));
  const groups = resume ? atomic.data!.filter((g) => g.cohort === resume.id).length : Math.floor(num(d.groups));
  const isWhole = (m: Modality) => d.whole[m.id] ?? m.code === "CM";
  const groupSize = groups ? Math.ceil(students / groups) : 0;
  const publish = missingTerms.length === 0 || !d.later;

  const faults = [
    [!d.name.trim() && "Donnez un nom à la formation.", !level && "Choisissez un niveau.", !year && "Créez l'année scolaire.", year && !yearTerms.length && `Découpez l'année ${year.code} en semestres ou en trimestres.`, already && (resume ? "Tous les semestres de cette promotion sont déjà remplis. Publiez-la dans Pédagogie, onglet « Cursus et matières »." : "Cette formation a déjà une promotion de ce niveau cette année, et son programme est figé : choisissez un autre niveau ou un autre nom.")],
    [!filled.length && "Ajoutez au moins une matière avec ses heures.", broken && `Corrigez les lignes signalées (${broken.label}).`],
    [!resume && students < 1 && "Indiquez le nombre d'étudiants.", groups < 1 && (resume ? "Cette promotion n'a aucun groupe : créez-en dans Pédagogie." : "Indiquez le nombre de groupes (1 au moins)."), !resume && students > 0 && groups > students && "Il y a plus de groupes que d'étudiants.", groups > 60 && "60 groupes au plus.", (num(d.lo) < 15 || num(d.hi) > 600 || num(d.hi) < num(d.lo)) && "Durée des séances : la plus longue doit dépasser la plus courte (15 minutes à 10 heures)."],
    [],
  ].map((x) => x.filter(Boolean) as string[]);
  const next = () => {
    if (faults[step].length) return setAsked(true);
    if (step === 0 && year) for (const t of open) if (!d.lines[t.id]) setLines(t.id, (ls) => (ls.length ? ls : blank(5)));
    go(step + 1);
  };

  const again = (draft: Draft) => { setD(draft); setResult(null); setTerm(""); reads.forEach((x) => x.reload()); go(0); };
  const create = () =>
    act.run(async () => {
      try {
        const r = await api<Result>("training-setup", "POST", {
          ...(resume ? { cohort: resume.id } : { name: d.name.trim(), program: existing?.id ?? null, owner_node: node, level: level!.id, academic_year: year!.id, students, groups }),
          semesters: filled.map((t) => ({
            term: t.id,
            courses: linesOf(t.id).filter(used).map((l) => ({ name: l.name.trim(), unit: d.units ? l.unit.trim() : "", minutes: Object.fromEntries(ms.filter((m) => minutes(l.hours[m.id])).map((m) => [m.id, minutes(l.hours[m.id])])) })),
          })),
          modalities: usedMods.map((m) => ({ modality: m.id, whole: isWhole(m), room_types: d.rooms[m.id] ? [d.rooms[m.id]] : [] })),
          min_session: Math.round(num(d.lo)),
          max_session: Math.round(num(d.hi)),
          publish,
        });
        setResult(r);
        window.scrollTo({ top: 0 });
      } catch (e) {
        setRefused(e instanceof ApiError ? e.message : "Erreur inattendue.");
      }
    });

  if (result)
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <Card className="p-6 text-center md:p-8">
          <CircleCheck aria-hidden className="mx-auto size-12 text-emerald-600" />
          <h1 className="mt-3 text-xl font-bold text-ink">{result.cohort_label} est prête</h1>
          <p className="mx-auto mt-1 max-w-lg text-sm text-muted">
            {plural(result.courses, "matière")}, {plural(result.groups.length, "groupe")} ({result.groups[0]}{result.groups.length > 1 && ` à ${result.groups.at(-1)}`}) et {plural(result.demands, "cours à planifier", "cours à planifier")}{result.periods.length > 0 && ` sur ${result.periods.join(" et ")}`}.
          </p>
          {result.without_period.length > 0 && <Callout tone="orange" icon={CircleAlert} title="Cours à planifier non créés" className="mt-4 text-left">Aucune période de planification ne couvre {result.without_period.join(" et ")}. Demandez à un administrateur de la créer, puis utilisez « Générer les besoins » dans Pédagogie, onglet Cursus.</Callout>}
          {result.status === "draft" && <Callout tone="blue" title="Il reste un semestre à compléter" className="mt-4 text-left">Vous pouvez déjà planifier ce qui est saisi. Revenez ici pour le reste, ou utilisez « Compléter les matières » dans Pédagogie.</Callout>}
          <div className="mt-6 grid gap-3 text-left sm:grid-cols-2">
            <ButtonLink href="/ressources/affectations/" variant="primary" icon={ClipboardList}>Choisir les enseignants</ButtonLink>
            <ButtonLink href="/ressources/etudiants/" icon={Users}>Ajouter les étudiants</ButtonLink>
            {result.status === "draft"
              ? <Button icon={BookOpen} onClick={() => again({ ...EMPTY, name: d.name, level: d.level, year: d.year, whole: d.whole, rooms: d.rooms, units: d.units, lo: d.lo, hi: d.hi })}>Compléter l&apos;autre semestre</Button>
              : <Button icon={Plus} onClick={() => again(EMPTY)}>Créer une autre formation</Button>}
            <ButtonLink href="/configuration/pedagogie/" icon={GraduationCap}>Voir le détail dans Pédagogie</ButtonLink>
          </div>
        </Card>
      </div>
    );

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader icon={Sparkles} title="Nouvelle formation" subtitle="Répondez à quelques questions : EduPlan prépare la promotion, les groupes et les cours à planifier." actions={<ButtonLink href="/configuration/pedagogie/" icon={ArrowLeft}>Pédagogie</ButtonLink>} />
      <Stepper steps={STEPS} current={step} onStep={(i) => { if (i < step) go(i); }} />

      {step === 0 && (
        <Card>
          <CardHeader icon={GraduationCap} title="Quelle formation voulez-vous ouvrir ?" />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Nom de la formation" htmlFor="fn" required className="sm:col-span-2" hint="Par exemple : Génie logiciel, Comptabilité, Terminale C. Le niveau se choisit en dessous.">
              <input id="fn" list="formations" autoComplete="off" maxLength={220} className={inputClass} value={d.name} onChange={(e) => set({ name: e.target.value })} />
              <datalist id="formations">{programs.data!.map((p) => <option key={p.id} value={p.name} />)}</datalist>
            </Field>
            {resume && !already && <Callout tone="blue" className="sm:col-span-2" title={`${resume.label} n'est pas terminée`}>Continuez pour lui ajouter : {open.map((t) => t.label).join(" et ")}. Ses groupes et ses étudiants ne changent pas.</Callout>}
            {existing && !same.length && <Callout tone="blue" className="sm:col-span-2" title={`« ${existing.name} » existe déjà`}>Le niveau choisi lui sera ajouté. Ses autres promotions ne changent pas.</Callout>}
            <Field label="Niveau" htmlFor="fl" required>
              <Select id="fl" value={d.level} onChange={(e) => set({ level: e.target.value })}><option value="">Choisir…</option>{sortedLevels.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</Select>
              <Button size="sm" variant="soft" icon={Plus} className="mt-2" onClick={() => setAdding("level")}>Nouveau niveau</Button>
            </Field>
            <Field label="Année scolaire" htmlFor="fy" required>
              <Select id="fy" value={year?.id ?? ""} onChange={(e) => { set({ year: e.target.value }); setTerm(""); }}>{!year && <option value="">Aucune année</option>}{years.data!.map((y) => <option key={y.id} value={y.id}>{y.code}</option>)}</Select>
              <div className="mt-2 flex flex-wrap gap-2">
                {year && !yearTerms.length && <Button size="sm" variant="primary" icon={Plus} onClick={() => setAdding("terms")}>Découper {year.code}</Button>}
                <Button size="sm" variant="soft" icon={Plus} onClick={() => setAdding("year")}>Nouvelle année</Button>
              </div>
            </Field>
            {!resume && <Field label="Qui la gère ?" htmlFor="fo" className="sm:col-span-2" hint="Le département ou la filière responsable. L'établissement entier convient aussi.">
              <Select id="fo" value={node} onChange={(e) => set({ node: e.target.value })}>{nodes.data!.filter((n) => !n.archived_at).map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</Select>
            </Field>}
          </div>
        </Card>
      )}

      {step === 1 && (
        <Card className="min-w-0">
          <CardHeader icon={BookOpen} title="Quelles matières, et combien d'heures ?" subtitle="Heures totales sur le semestre, pour un étudiant. Vous pouvez coller un tableau depuis Excel dans la première case." />
          {!shown ? <div className="p-5"><Callout tone="orange" icon={CircleAlert} title="Aucun semestre">L&apos;année {year?.code} n&apos;a pas encore de semestre. Créez-les dans Pédagogie, onglet « Formations et niveaux ».</Callout></div> : (
            <div className="space-y-4 p-5">
              {open.length > 1 && <Tabs label="Semestres" value={shown.id} onChange={setTerm} tabs={open.map((t) => { const n = linesOf(t.id).filter(used).length; return { id: t.id, label: n ? `${t.label} (${n})` : t.label }; })} />}
              <Matieres key={shown.id} lines={linesOf(shown.id)} units={d.units} mods={ms} catalog={courses.data!.map((c) => c.name)} errors={asked ? problems(shown.id) : new Map()} total={total} onChange={(fn) => setLines(shown.id, fn)} />
              <Checkbox checked={d.units} onChange={(v) => set({ units: v })} label="Regrouper les matières par unité d'enseignement (UE)" />
            </div>
          )}
        </Card>
      )}

      {step === 2 && (
        <div className="space-y-5">
          <Card>
            <CardHeader icon={Users} title={resume ? `${plural(students, "étudiant")} en ${plural(groups, "groupe")}` : "Combien d'étudiants ?"} subtitle={resume ? "Déjà enregistrés pour cette promotion." : undefined} />
            {!resume && <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field label="Nombre d'étudiants" htmlFor="fs" required hint="Une estimation suffit : elle sert à choisir des salles assez grandes."><input id="fs" type="number" min={1} className={inputClass} value={d.students} onChange={(e) => set({ students: e.target.value })} /></Field>
              <Field label="Répartis en combien de groupes ?" htmlFor="fg" required hint={students > 0 && groups > 0 && groups <= students ? (groups === 1 ? "Toute la promotion reste ensemble." : `Environ ${groupSize} étudiants par groupe.`) : "1 si la promotion n'est jamais divisée."}><input id="fg" type="number" min={1} max={60} className={inputClass} value={d.groups} onChange={(e) => set({ groups: e.target.value })} /></Field>
            </div>}
          </Card>
          <Card>
            <CardHeader icon={BookOpen} title="Comment se déroulent les séances ?" subtitle="Les réponses habituelles sont déjà choisies." />
            <div className="space-y-4 p-5">
              {usedMods.map((m) => {
                const size = isWhole(m) || groups < 2 ? students : groupSize;
                const fits = (rooms.data ?? []).filter((r) => r.status === "active" && (!d.rooms[m.id] || r.room_type === d.rooms[m.id]) && r.capacity >= size);
                return (
                  <div key={m.id} className="rounded-lg border border-line p-4">
                    <p className="text-sm font-bold text-ink">{m.name} <span className="font-normal text-muted">({m.code})</span></p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <Field label="Qui assiste à une séance ?" htmlFor={`w-${m.id}`}>
                        <Select id={`w-${m.id}`} disabled={groups < 2} value={isWhole(m) || groups < 2 ? "1" : "0"} onChange={(e) => set({ whole: { ...d.whole, [m.id]: e.target.value === "1" } })}><option value="1">Toute la promotion ensemble</option><option value="0">Un groupe à la fois</option></Select>
                      </Field>
                      {types.data && (
                        <Field label="Dans quelle salle ?" htmlFor={`r-${m.id}`}>
                          <Select id={`r-${m.id}`} value={d.rooms[m.id] ?? ""} onChange={(e) => set({ rooms: { ...d.rooms, [m.id]: e.target.value } })}><option value="">N&apos;importe quelle salle assez grande</option>{types.data.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select>
                        </Field>
                      )}
                    </div>
                    {rooms.data && size > 0 && fits.length === 0 && <p className="mt-3 flex items-start gap-2 text-[13px] font-medium text-amber-800"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />Aucune salle{d.rooms[m.id] ? " de ce type" : ""} ne contient {size} étudiants. Vous pouvez continuer, mais il faudra une salle plus grande{!isWhole(m) || groups < 2 ? " ou plus de groupes" : ""} avant de calculer l&apos;emploi du temps.</p>}
                  </div>
                );
              })}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Séance la plus courte (minutes)" htmlFor="flo"><input id="flo" type="number" min={15} max={600} step={15} className={inputClass} value={d.lo} onChange={(e) => set({ lo: e.target.value })} /></Field>
                <Field label="Séance la plus longue (minutes)" htmlFor="fhi"><input id="fhi" type="number" min={15} max={600} step={15} className={inputClass} value={d.hi} onChange={(e) => set({ hi: e.target.value })} /></Field>
              </div>
            </div>
          </Card>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-5">
          <Card>
            <CardHeader icon={GraduationCap} title={`${d.name.trim()} — ${level?.label}`} subtitle={`${year?.code} · ${nodes.data!.find((n) => n.id === (resume?.owner_node ?? node))?.name ?? ""}`} right={<Button size="sm" variant="soft" onClick={() => go(0)}>Modifier</Button>} />
            <dl className="grid gap-4 p-5 text-sm sm:grid-cols-3">
              <div><dt className="text-[13px] text-muted">Étudiants</dt><dd className="mt-0.5 font-bold text-ink">{plural(students, "étudiant")} en {plural(groups, "groupe")}</dd></div>
              <div><dt className="text-[13px] text-muted">Séances</dt><dd className="mt-0.5 font-bold text-ink">de {d.lo} à {d.hi} minutes</dd></div>
              <div><dt className="text-[13px] text-muted">En promotion entière</dt><dd className="mt-0.5 font-bold text-ink">{(groups < 2 ? usedMods : usedMods.filter(isWhole)).map((m) => m.code).join(", ") || "aucune séance"}</dd></div>
            </dl>
          </Card>
          {filled.map((t) => {
            const ls = linesOf(t.id).filter(used);
            const sum = ls.reduce((s, l) => s + total(l), 0);
            const weeks = Math.max(1, Math.round((Date.parse(t.ends_on) - Date.parse(t.starts_on)) / 6048e5));
            return (
              <Card key={t.id} className="min-w-0">
                <CardHeader icon={BookOpen} title={t.label} subtitle={`${plural(ls.length, "matière")}, ${hours(sum)} au total, soit environ ${hours(Math.round(sum / weeks / 30) * 30)} de cours par semaine et par étudiant`} right={<Button size="sm" variant="soft" onClick={() => { setTerm(t.id); go(1); }}>Modifier</Button>} />
                <ul className="divide-y divide-line">
                  {ls.map((l) => <li key={l.key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-2.5 text-sm"><span className="font-semibold text-ink">{l.name.trim()}{d.units && l.unit.trim() && <span className="font-normal text-muted"> · {l.unit.trim()}</span>}</span><span className="tabular-nums text-muted">{ms.filter((m) => minutes(l.hours[m.id])).map((m) => `${m.code} ${hours(minutes(l.hours[m.id]))}`).join(" · ")}</span></li>)}
                </ul>
                {sum / weeks > 40 * 60 && <div className="p-5 pt-3"><Callout tone="orange" icon={CircleAlert} title="Semaine très chargée">Plus de 40 heures de cours par semaine : vérifiez que vous avez bien saisi les heures de tout le semestre.</Callout></div>}
              </Card>
            );
          })}
          {missingTerms.length > 0 && (
            <Card className="space-y-2 p-5">
              <p className="text-sm font-bold text-ink">{missingTerms.map((t) => t.label).join(" et ")} : aucune matière</p>
              <Checkbox checked={d.later} onChange={(v) => set({ later: v })} label="Je compléterai plus tard : garder la formation modifiable" />
              {!d.later && <p className="text-[13px] text-muted">Sinon, le programme sera figé avec {plural(filled.length, "semestre")}. Pour le changer ensuite, il faudra en créer une nouvelle version.</p>}
            </Card>
          )}
          {refused && <Callout tone="red" icon={CircleAlert} title={resume ? "Les matières n'ont pas été ajoutées" : "La formation n'a pas été créée"}>{refused} Rien n&apos;a été enregistré : corrigez, puis recommencez.</Callout>}
        </div>
      )}

      {adding === "level" && <LevelDialog levels={levels.data!} onClose={() => setAdding(null)} onDone={(id) => { levels.reload(); set({ level: id }); setAdding(null); }} />}
      {(adding === "year" || adding === "terms") && <YearDialog years={years.data!} year={adding === "terms" ? year : undefined} timezone={me?.timezone ?? "Africa/Douala"} onClose={() => setAdding(null)} onDone={(id) => { years.reload(); terms.reload(); set({ year: id }); setTerm(""); setAdding(null); }} />}

      {asked && faults[step].length > 0 && <Callout tone="red" icon={CircleAlert} title="À compléter avant de continuer"><ul>{faults[step].map((x) => <li key={x}>{x}</li>)}</ul></Callout>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {step > 0 ? <Button icon={ArrowLeft} disabled={act.busy} onClick={() => go(step - 1)}>Retour</Button> : <Button onClick={() => { setD(EMPTY); setAsked(false); showToast("Formulaire vidé."); }}>Tout effacer</Button>}
        {step < 3 ? <Button variant="primary" iconRight={ArrowRight} onClick={next}>Continuer</Button> : <Button variant="primary" icon={Check} disabled={act.busy} onClick={create}>{act.busy ? "Enregistrement…" : resume ? "Ajouter ces matières" : "Créer la formation"}</Button>}
      </div>
    </div>
  );
}

/** Tableau de saisie d'un semestre ; accepte un collage depuis un tableur. */
function Matieres({ lines, units, mods, catalog, errors, total, onChange }: { lines: Line[]; units: boolean; mods: Modality[]; catalog: string[]; errors: Map<number, string>; total: (l: Line) => number; onChange: (fn: (ls: Line[]) => Line[]) => void }) {
  const edit = (key: number, p: Partial<Line>) => onChange((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const paste = (key: number, text: string) => {
    const got = text.split(/\r?\n/).map((r) => r.split("\t").map((c) => c.trim())).filter((r) => r.some(Boolean));
    const numeric = (c: string) => /^\d+([.,]\d+)?\s*h?$/i.test(c);
    // une première ligne sans aucun nombre, suivie de lignes qui en ont, porte les titres des colonnes
    const head = got.length > 1 && !got[0].some(numeric) && got[1].some(numeric) ? got.shift()! : null;
    const col = head ? mods.map((m) => head.findIndex((c) => plain(c).split(" ").includes(plain(m.code)) || plain(c).includes(plain(m.name)))) : [];
    const mapped = col.some((c) => c > 0);
    const added = got.map((r): Line => {
      const cells = r.slice(1);
      const word = units ? cells.findIndex((c) => c && !numeric(c)) : -1;
      const values = cells.filter((_, i) => i !== word);
      return { key: nextKey++, name: r[0], unit: word >= 0 ? cells[word] : "", hours: Object.fromEntries(mods.map((m, i) => [m.id, (mapped ? (col[i] > 0 ? r[col[i]] : "") : values[i]) ?? ""]).filter(([, v]) => numeric(v))) };
    });
    onChange((ls) => {
      const at = ls.findIndex((l) => l.key === key);
      const rest = ls.slice(at + 1);
      // les lignes vides qui suivent laissent la place au tableau collé
      while (rest.length && !rest[0].name.trim() && !total(rest[0])) rest.shift();
      return [...ls.slice(0, at), ...added, ...rest];
    });
    showToast(`${plural(added.length, "matière")} ${added.length > 1 ? "collées" : "collée"}.`);
  };
  const sum = lines.reduce((s, l) => s + total(l), 0);
  return (
    <div>
      <datalist id="catalogue">{[...new Set(catalog)].map((c) => <option key={c} value={c} />)}</datalist>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] text-left text-sm">
          <thead className="text-[13px] text-muted">
            <tr>
              <th scope="col" className="pb-2 pr-2 font-semibold">Matière</th>
              {units && <th scope="col" className="w-44 px-1 pb-2 font-semibold">Unité</th>}
              {mods.map((m) => <th key={m.id} scope="col" className="w-24 px-1 pb-2 font-semibold"><abbr title={m.name} className="no-underline">{m.code} (h)</abbr></th>)}
              <th scope="col" className="w-20 px-2 pb-2 text-right font-semibold">Total</th>
              <th scope="col" className="w-10"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const why = errors.get(l.key);
              return (
                <tr key={l.key} className="align-top">
                  <td className="py-1 pr-2">
                    <input aria-label={`Matière ${i + 1}`} aria-invalid={Boolean(why)} list="catalogue" autoComplete="off" maxLength={220} className={inputClass} value={l.name} onChange={(e) => edit(l.key, { name: e.target.value })}
                      onPaste={(e) => { const t = e.clipboardData.getData("text/plain"); if (/[\t\n]/.test(t.trim())) { e.preventDefault(); paste(l.key, t); } }} />
                    {why && <p className="mt-1 text-[13px] font-medium text-red-700">{why}</p>}
                  </td>
                  {units && <td className="px-1 py-1"><input aria-label={`Unité de la matière ${i + 1}`} className={inputClass} maxLength={200} value={l.unit} onChange={(e) => edit(l.key, { unit: e.target.value })} /></td>}
                  {mods.map((m) => <td key={m.id} className="px-1 py-1"><input aria-label={`Heures de ${m.name}, matière ${i + 1}`} inputMode="decimal" placeholder="0" className={cn(inputClass, "text-right tabular-nums")} value={l.hours[m.id] ?? ""} onChange={(e) => edit(l.key, { hours: { ...l.hours, [m.id]: e.target.value.replace(/[^\d.,]/g, "") } })} /></td>)}
                  <td className="px-2 py-3.5 text-right tabular-nums text-muted">{total(l) ? hours(total(l)) : "—"}</td>
                  <td className="py-1"><button type="button" aria-label={`Retirer la ligne ${i + 1}`} onClick={() => onChange((ls) => ls.filter((x) => x.key !== l.key))} className="inline-flex size-10 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-red-50 hover:text-red-700"><Trash2 aria-hidden className="size-4" /></button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <Button variant="soft" icon={Plus} onClick={() => onChange((ls) => [...ls, ...blank(1)])}>Ajouter une matière</Button>
        {sum > 0 && <p className="text-sm text-muted">Total du semestre : <span className="font-bold tabular-nums text-ink">{hours(sum)}</span></p>}
      </div>
    </div>
  );
}
