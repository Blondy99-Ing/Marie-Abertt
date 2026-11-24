"use client";

import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  CircleHelp,
  Layers,
  MapPin,
  Pencil,
  Plus,
  Settings2,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { emptyFiliere, subjectTotal } from "@/lib/data";
import { pathTo } from "@/lib/org";
import { markStep, showToast, updatePedagogy, usePersisted, useStore } from "@/lib/store";
import { DEFAULT_PERIOD } from "@/lib/defaults";
import type { ClassRow, FiliereData, Group, Level, Subject } from "@/lib/types";
import {
  ActionBar,
  Badge,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  CheckList,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  SectionNumber,
  Select,
  Tabs,
  inputClass,
} from "@/components/ui";
import { ConfigStepper } from "./steppers";
import { OrgTree } from "./org-tree";

let gid = 100;
/** Identifiant unique, y compris après rechargement d'une simulation enregistrée. */
const nextId = (p: string) => `${p}-${Date.now().toString(36)}-${++gid}`;
const DEFAULT_YEARS = [{ label: "2026 – 2027", active: true }];
const DEFAULT_PARAMS = { maxTd: 40, maxTp: 20, maxDay: 6 };

export function PedagogieScreen() {
  const router = useRouter();
  const org = useStore((s) => s.org);
  const pedagogy = useStore((s) => s.pedagogy);
  const subjects = useStore((s) => s.subjects);
  const [filiereId, setFiliereId] = useState("fgl");
  const [expanded, setExpanded] = useState<string[]>(["gma", "cdla", "fsc", "dinf", "dmat"]);
  const [tab, setTab] = useState("orga");
  const [help, setHelp] = useState(false);

  const filiere = org.find((n) => n.id === filiereId && n.type === "Filière");
  const fallback = useMemo(() => emptyFiliere(filiereId), [filiereId]);
  const data: FiliereData = pedagogy[filiereId] ?? fallback;
  const path = filiere ? pathTo(org, filiere.id) : [];
  const campus = path.find((n) => n.type === "Campus");
  const parent = path[path.length - 2];
  const cycles = [...new Set(data.levels.map((l) => l.cycle))];
  const update = (fn: (d: FiliereData) => FiliereData) => updatePedagogy(filiereId, fn, fallback);

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader
        icon={BookOpen}
        title="Configurer l'organisation pédagogique"
        subtitle="Définissez les années académiques, les niveaux, les classes et les groupes (TD/TP) de vos filières."
        actions={
          <Button icon={CircleHelp} onClick={() => setHelp(true)}>
            Aide
          </Button>
        }
      />
      <ConfigStepper current={2} />

      <div className="grid gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
        <Card className="self-start">
          <CardHeader icon={Layers} title="Arborescence de l'établissement" subtitle="Sélectionnez une filière." />
          <div className="max-h-[620px] overflow-y-auto p-3">
            <OrgTree
              org={org}
              selected={filiereId}
              expanded={expanded}
              onSelect={(id) => {
                const n = org.find((x) => x.id === id);
                if (n?.type === "Filière") setFiliereId(id);
                else setExpanded((e) => (e.includes(id) ? e.filter((x) => x !== id) : [...e, id]));
              }}
              onToggle={(id) => setExpanded((e) => (e.includes(id) ? e.filter((x) => x !== id) : [...e, id]))}
              hideTypes={["Niveau", "Classe", "Groupe personnalisé", "Option / Série"]}
              label="Arborescence pédagogique"
              compact
            />
          </div>
        </Card>

        {!filiere ? (
          <EmptyState icon={BookOpen} title="Choisissez une filière" text="Sélectionnez une filière dans l'arborescence pour configurer ses niveaux et ses classes." />
        ) : (
          <div className="min-w-0 space-y-5">
            <Card className="p-5">
              <div className="flex flex-wrap items-center gap-3">
                <BookOpen aria-hidden className="size-6 text-brand-600" />
                <h2 className="text-xl font-extrabold text-ink">Filière : {filiere.name.replace(/^Filière\s+/, "")}</h2>
              </div>
              <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm">
                <div className="flex items-center gap-2">
                  <Layers aria-hidden className="size-4 text-muted" />
                  <dt className="text-muted">Rattachement :</dt>
                  <dd className="font-semibold text-ink">{parent?.name ?? "—"}</dd>
                </div>
                <div className="flex items-center gap-2">
                  <MapPin aria-hidden className="size-4 text-muted" />
                  <dt className="text-muted">Campus :</dt>
                  <dd className="font-semibold text-ink">{campus?.name.replace("Campus ", "") ?? "—"}</dd>
                </div>
                <div className="flex items-center gap-2">
                  <Users aria-hidden className="size-4 text-muted" />
                  <dt className="text-muted">Cycles :</dt>
                  <dd className="font-semibold text-ink">{cycles.length ? cycles.map((c) => (c === "Licence" ? "Licence (L)" : "Master (M)")).join(", ") : "—"}</dd>
                </div>
              </dl>
            </Card>

            <Card>
              <Tabs
                className="px-4"
                label="Sections de la filière"
                value={tab}
                onChange={setTab}
                tabs={[
                  { id: "orga", label: "Organisation pédagogique", icon: Users },
                  { id: "ue", label: "Unités d'enseignement", icon: BookOpen },
                  { id: "params", label: "Paramètres de la filière", icon: Settings2 },
                ]}
              />
              <div className="p-5">
                {tab === "orga" && <OrgaTab key={filiereId} data={data} update={update} />}
                {tab === "ue" && <UeTab subjects={subjects.filter((s) => s.filiereId === filiereId)} />}
                {tab === "params" && <ParamsTab key={filiereId} filiereId={filiereId} />}
              </div>
            </Card>
          </div>
        )}
      </div>

      <ActionBar
        left={
          <ButtonLink href="/configuration/organisation/" icon={ArrowLeft}>
            Précédent
          </ButtonLink>
        }
        right={
          <Button variant="primary" iconRight={ArrowRight} onClick={() => router.push("/configuration/infrastructures/")}>
            Suivant : Infrastructures
          </Button>
        }
      />

      <Modal open={help} onClose={() => setHelp(false)} title="Aide — organisation pédagogique" size="sm" footer={<Button variant="primary" onClick={() => setHelp(false)}>J&apos;ai compris</Button>}>
        <CheckList
          items={[
            "Un niveau (Licence 2) regroupe des classes ; une classe se divise en groupes de TD et de TP.",
            "L'effectif d'une classe est la somme de ses groupes.",
            "Les groupes servent d'unité de planification : chaque TD ou TP est placé pour un groupe.",
          ]}
        />
      </Modal>
    </div>
  );
}

/* ═══ Onglet « Organisation pédagogique » ═══════════════════ */

function OrgaTab({ data, update }: { data: FiliereData; update: (fn: (d: FiliereData) => FiliereData) => void }) {
  const [years, setYears] = usePersisted("pedagogie.years", DEFAULT_YEARS);
  const [year, setYear] = usePersisted("pedagogie.year", "2026 – 2027");
  const [period, setPeriod] = usePersisted("pedagogie.period", DEFAULT_PERIOD);
  const [levelModal, setLevelModal] = useState<Level | "new" | null>(null);
  const [classModal, setClassModal] = useState<ClassRow | "new" | null>(null);
  const [groupModal, setGroupModal] = useState(false);
  const [levelId, setLevelId] = useState(data.levels.find((l) => data.classes.some((c) => c.levelId === l.id))?.id ?? data.levels[0]?.id ?? "");
  const level = data.levels.find((l) => l.id === levelId);
  const classes = data.classes.filter((c) => c.levelId === levelId);
  const groupCount = classes.reduce((n, c) => n + c.groups.length, 0);
  const effectif = (c: ClassRow) => c.groups.reduce((n, g) => n + g.size, 0);
  const total = classes.reduce((n, c) => n + effectif(c), 0);

  return (
    <div className="space-y-6">
      {/* 1. Année académique */}
      <section className="rounded-xl border border-line p-4" aria-labelledby="sec-annee">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="sec-annee" className="flex items-center gap-2.5 font-bold text-ink">
            <SectionNumber n={1} /> Année académique
          </h3>
          <Button
            size="sm"
            variant="soft"
            icon={Plus}
            onClick={() => {
              const last = years[years.length - 1].label;
              const start = Number(last.slice(0, 4)) + 1;
              const label = `${start} – ${start + 1}`;
              setYears([...years, { label, active: false }]);
              showToast(`Année ${label} créée en brouillon.`);
            }}
          >
            Nouvelle année
          </Button>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Field label="Année académique en cours" required htmlFor="ped-year">
            <Select id="ped-year" value={year} onChange={(e) => setYear(e.target.value)}>
              {years.map((y) => (
                <option key={y.label} value={y.label}>
                  {y.label} {y.active ? "— Active" : "— Brouillon"}
                </option>
              ))}
            </Select>
          </Field>
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-ink">Période de planification</p>
            <div className="flex items-center gap-2">
              <CalendarDays aria-hidden className="size-4 shrink-0 text-muted" />
              <input type="date" aria-label="Début de la période" className={inputClass} value={period.start} onChange={(e) => setPeriod({ ...period, start: e.target.value })} />
              <ArrowRight aria-hidden className="size-4 shrink-0 text-muted" />
              <input type="date" aria-label="Fin de la période" className={inputClass} value={period.end} onChange={(e) => setPeriod({ ...period, end: e.target.value })} />
            </div>
            {period.end < period.start && <p className="mt-1.5 text-[13px] font-medium text-red-700">La fin de période précède son début.</p>}
          </div>
        </div>
      </section>

      {/* 2. Niveaux */}
      <section className="rounded-xl border border-line p-4" aria-labelledby="sec-niveaux">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="sec-niveaux" className="flex items-center gap-2.5 font-bold text-ink">
            <SectionNumber n={2} /> Niveaux de la filière
          </h3>
          <Button size="sm" variant="soft" icon={Plus} onClick={() => setLevelModal("new")}>
            Ajouter un niveau
          </Button>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-surface text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-semibold">Niveau</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Cycle</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Volume horaire prévu</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Statut</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.levels.map((l) => (
                <tr key={l.id}>
                  <th scope="row" className="px-4 py-3 text-left font-semibold text-ink">{l.name}</th>
                  <td className="px-4 py-3"><Badge tone="green">{l.cycle}</Badge></td>
                  <td className="px-4 py-3 text-ink">{l.hours} h</td>
                  <td className="px-4 py-3"><Badge tone={l.active ? "green" : "gray"}>{l.active ? "Actif" : "Inactif"}</Badge></td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <IconBtn label={`Modifier ${l.name}`} icon={Pencil} onClick={() => setLevelModal(l)} />
                      <IconBtn
                        label={`Supprimer ${l.name}`}
                        icon={Trash2}
                        danger
                        onClick={() => {
                          update((d) => ({ levels: d.levels.filter((x) => x.id !== l.id), classes: d.classes.filter((c) => c.levelId !== l.id) }));
                          showToast(`${l.name} supprimé avec ses classes.`, "warning");
                        }}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.levels.length === 0 && <p className="py-6 text-center text-sm text-muted">Aucun niveau : ajoutez le premier niveau de la filière.</p>}
        </div>
      </section>

      {/* 3. Classes et groupes */}
      <section className="rounded-xl border border-line p-4" aria-labelledby="sec-classes">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="sec-classes" className="flex items-center gap-2.5 font-bold text-ink">
            <SectionNumber n={3} /> Classes et groupes {level && <span className="font-semibold text-muted">({level.name.replace(/\s\(.*\)/, "")})</span>}
          </h3>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="soft" icon={Plus} disabled={!level} onClick={() => setClassModal("new")}>
              Ajouter une classe
            </Button>
            <Button size="sm" variant="soft" icon={Plus} disabled={classes.length === 0} onClick={() => setGroupModal(true)}>
              Ajouter un groupe
            </Button>
          </div>
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
          <div className="space-y-3">
            <Field label="Niveau" htmlFor="ped-level">
              <Select id="ped-level" value={levelId} onChange={(e) => setLevelId(e.target.value)}>
                {data.levels.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-800">
              <p className="flex items-center gap-2 font-semibold">
                <Users aria-hidden className="size-4" />
                {classes.length} classe{classes.length > 1 ? "s" : ""} • {groupCount} groupe{groupCount > 1 ? "s" : ""}
              </p>
              <p className="mt-0.5">Effectif total : {total} étudiants</p>
            </div>
          </div>
          {classes.length === 0 ? (
            <EmptyState
              icon={Users}
              title="Aucune classe pour ce niveau"
              text="Créez une classe, puis découpez-la en groupes de TD et de TP."
              action={
                level && (
                  <Button variant="primary" icon={Plus} onClick={() => setClassModal("new")}>
                    Ajouter une classe
                  </Button>
                )
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead className="bg-surface text-left text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Classe</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Groupes</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Effectif</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {classes.map((c) => (
                    <tr key={c.id}>
                      <th scope="row" className="px-4 py-3 text-left font-semibold text-ink">{c.name}</th>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {c.groups.map((g) => (
                            <Badge key={g.id} tone={g.kind === "TD" ? "blue" : "violet"}>
                              {g.label} ({g.size})
                            </Badge>
                          ))}
                          {c.groups.length === 0 && <span className="text-muted">Aucun groupe</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-ink">{effectif(c)}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <IconBtn label={`Modifier ${c.name}`} icon={Pencil} onClick={() => setClassModal(c)} />
                          <IconBtn
                            label={`Supprimer ${c.name}`}
                            icon={Trash2}
                            danger
                            onClick={() => {
                              update((d) => ({ ...d, classes: d.classes.filter((x) => x.id !== c.id) }));
                              showToast(`${c.name} supprimée.`, "warning");
                            }}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {levelModal && (
        <LevelModal
          level={levelModal === "new" ? null : levelModal}
          onClose={() => setLevelModal(null)}
          onSave={(l) => {
            update((d) => ({ ...d, levels: d.levels.some((x) => x.id === l.id) ? d.levels.map((x) => (x.id === l.id ? l : x)) : [...d.levels, l] }));
            if (!levelId) setLevelId(l.id);
            showToast(`${l.name} enregistré.`);
          }}
        />
      )}
      {classModal && level && (
        <ClassModal
          row={classModal === "new" ? null : classModal}
          levelId={level.id}
          levelName={level.name}
          onClose={() => setClassModal(null)}
          onSave={(c) => {
            update((d) => ({ ...d, classes: d.classes.some((x) => x.id === c.id) ? d.classes.map((x) => (x.id === c.id ? c : x)) : [...d.classes, c] }));
            showToast(`${c.name} enregistrée (${c.groups.length} groupe(s)).`);
          }}
        />
      )}
      {groupModal && (
        <GroupModal
          classes={classes}
          onClose={() => setGroupModal(false)}
          onSave={(classId, g) => {
            update((d) => ({ ...d, classes: d.classes.map((c) => (c.id === classId ? { ...c, groups: [...c.groups, g] } : c)) }));
            showToast(`Groupe ${g.label} ajouté.`);
          }}
        />
      )}
    </div>
  );
}

function IconBtn({ label, icon: Icon, onClick, danger }: { label: string; icon: typeof Pencil; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`inline-flex size-9 cursor-pointer items-center justify-center rounded-lg ${danger ? "text-red-600 hover:bg-red-50" : "text-brand-600 hover:bg-brand-50"}`}
    >
      <Icon aria-hidden className="size-4" />
    </button>
  );
}

function LevelModal({ level, onClose, onSave }: { level: Level | null; onClose: () => void; onSave: (l: Level) => void }) {
  const [f, setF] = useState<Level>(level ?? { id: nextId("lvl"), name: "", cycle: "Licence", hours: 600, active: true });
  const [err, setErr] = useState("");
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={level ? `Modifier ${level.name}` : "Ajouter un niveau"}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            onClick={() => {
              if (!f.name.trim()) return setErr("Indiquez le nom du niveau.");
              if (!(f.hours > 0)) return setErr("Le volume horaire doit être supérieur à 0.");
              onSave({ ...f, name: f.name.trim() });
              onClose();
            }}
          >
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Nom du niveau" required htmlFor="lv-name" error={err}>
          <input id="lv-name" autoFocus className={inputClass} placeholder="Master 1 (M1)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Cycle" htmlFor="lv-cycle">
            <Select id="lv-cycle" value={f.cycle} onChange={(e) => setF({ ...f, cycle: e.target.value as Level["cycle"] })}>
              <option>Licence</option>
              <option>Master</option>
            </Select>
          </Field>
          <Field label="Volume horaire (h)" htmlFor="lv-hours">
            <input id="lv-hours" type="number" min={1} className={inputClass} value={f.hours} onChange={(e) => setF({ ...f, hours: Number(e.target.value) })} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}

function ClassModal({ row, levelId, levelName, onClose, onSave }: { row: ClassRow | null; levelId: string; levelName: string; onClose: () => void; onSave: (c: ClassRow) => void }) {
  const short = levelName.match(/\((.*)\)/)?.[1] ?? "L";
  const [name, setName] = useState(row?.name ?? `${short} – Groupe `);
  const [groups, setGroups] = useState<Group[]>(row?.groups ?? [{ id: nextId("g"), label: "TD 1", kind: "TD", size: 30 }]);
  const [err, setErr] = useState("");
  const total = groups.reduce((n, g) => n + (g.size || 0), 0);
  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      title={row ? `Modifier ${row.name}` : `Ajouter une classe — ${levelName}`}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            onClick={() => {
              if (!name.trim() || name.trim().endsWith("Groupe")) return setErr("Indiquez le nom complet de la classe.");
              if (groups.some((g) => !g.label.trim() || !(g.size > 0))) return setErr("Chaque groupe doit avoir un nom et un effectif supérieur à 0.");
              onSave({ id: row?.id ?? nextId("cl"), levelId, name: name.trim(), groups });
              onClose();
            }}
          >
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Nom de la classe" required htmlFor="cl-name" error={err}>
          <input id="cl-name" autoFocus className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div>
          <p className="mb-2 text-[13px] font-semibold text-ink">Groupes de la classe</p>
          <ul className="space-y-2">
            {groups.map((g, i) => (
              <li key={g.id} className="grid grid-cols-[1fr_90px_90px_40px] items-center gap-2">
                <input aria-label={`Nom du groupe ${i + 1}`} className={inputClass} value={g.label} onChange={(e) => setGroups(groups.map((x) => (x.id === g.id ? { ...x, label: e.target.value } : x)))} />
                <Select aria-label={`Type du groupe ${i + 1}`} value={g.kind} onChange={(e) => setGroups(groups.map((x) => (x.id === g.id ? { ...x, kind: e.target.value as Group["kind"] } : x)))}>
                  <option>TD</option>
                  <option>TP</option>
                </Select>
                <input aria-label={`Effectif du groupe ${i + 1}`} type="number" min={1} className={inputClass} value={g.size} onChange={(e) => setGroups(groups.map((x) => (x.id === g.id ? { ...x, size: Number(e.target.value) } : x)))} />
                <button type="button" aria-label={`Retirer le groupe ${g.label}`} onClick={() => setGroups(groups.filter((x) => x.id !== g.id))} className="inline-flex size-10 cursor-pointer items-center justify-center rounded-lg text-red-600 hover:bg-red-50">
                  <X aria-hidden className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-center justify-between">
            <Button size="sm" variant="ghost" icon={Plus} onClick={() => setGroups([...groups, { id: nextId("g"), label: `TP ${groups.length + 1}`, kind: "TP", size: 20 }])}>
              Ajouter un groupe
            </Button>
            <p className="text-sm text-muted">
              Effectif de la classe : <strong className="text-ink">{total}</strong> étudiants
            </p>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function GroupModal({ classes, onClose, onSave }: { classes: ClassRow[]; onClose: () => void; onSave: (classId: string, g: Group) => void }) {
  const [classId, setClassId] = useState(classes[0]?.id ?? "");
  const [g, setG] = useState<Group>({ id: nextId("g"), label: "", kind: "TD", size: 20 });
  const [err, setErr] = useState("");
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Ajouter un groupe"
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            onClick={() => {
              if (!g.label.trim()) return setErr("Indiquez le nom du groupe.");
              if (!(g.size > 0)) return setErr("L'effectif doit être supérieur à 0.");
              onSave(classId, { ...g, label: g.label.trim() });
              onClose();
            }}
          >
            Ajouter
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Classe" htmlFor="gr-class">
          <Select id="gr-class" value={classId} onChange={(e) => setClassId(e.target.value)}>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Nom du groupe" required htmlFor="gr-label" error={err}>
          <input id="gr-label" autoFocus className={inputClass} placeholder="TP A2" value={g.label} onChange={(e) => setG({ ...g, label: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Type" htmlFor="gr-kind">
            <Select id="gr-kind" value={g.kind} onChange={(e) => setG({ ...g, kind: e.target.value as Group["kind"] })}>
              <option>TD</option>
              <option>TP</option>
            </Select>
          </Field>
          <Field label="Effectif" htmlFor="gr-size">
            <input id="gr-size" type="number" min={1} className={inputClass} value={g.size} onChange={(e) => setG({ ...g, size: Number(e.target.value) })} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}

/* ═══ Autres onglets ═════════════════════════════════════════ */

function UeTab({ subjects }: { subjects: Subject[] }) {
  if (subjects.length === 0) {
    return <EmptyState icon={BookOpen} title="Aucune unité d'enseignement" text="Les matières de cette filière se créent dans « Matières et affectations »." action={<ButtonLink href="/ressources/matieres/" variant="primary">Ouvrir les matières</ButtonLink>} />;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[600px] text-sm">
        <thead className="bg-surface text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-semibold">Code</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Matière</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Niveau</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">CM / TD / TP</th>
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {subjects.map((s) => (
            <tr key={s.id}>
              <td className="px-4 py-3 font-mono text-xs text-muted">{s.code}</td>
              <th scope="row" className="px-4 py-3 text-left font-semibold text-ink">{s.name}</th>
              <td className="px-4 py-3 text-ink">{s.levelLabel}</td>
              <td className="px-4 py-3 text-ink">
                {s.cm} h / {s.td} h / {s.tp} h
              </td>
              <td className="px-4 py-3 text-right font-semibold text-ink">{subjectTotal(s)} h</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ParamsTab({ filiereId }: { filiereId: string }) {
  const [saved, setSaved] = usePersisted(`pedagogie.params.${filiereId}`, DEFAULT_PARAMS);
  const [f, setF] = useState(saved);
  const dirty = f.maxTd !== saved.maxTd || f.maxTp !== saved.maxTp || f.maxDay !== saved.maxDay;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Effectif maximal d'un TD" htmlFor="pf-td">
          <input id="pf-td" type="number" min={1} className={inputClass} value={f.maxTd} onChange={(e) => setF({ ...f, maxTd: Number(e.target.value) })} />
        </Field>
        <Field label="Effectif maximal d'un TP" htmlFor="pf-tp">
          <input id="pf-tp" type="number" min={1} className={inputClass} value={f.maxTp} onChange={(e) => setF({ ...f, maxTp: Number(e.target.value) })} />
        </Field>
        <Field label="Heures de cours max. par jour" htmlFor="pf-day">
          <input id="pf-day" type="number" min={1} max={12} className={inputClass} value={f.maxDay} onChange={(e) => setF({ ...f, maxDay: Number(e.target.value) })} />
        </Field>
      </div>
      <div className="flex items-center justify-end gap-3">
        {dirty && <span className="text-[13px] font-medium text-amber-800">Modifications non enregistrées</span>}
        <Button
          variant="primary"
          disabled={!dirty || f.maxTd < 1 || f.maxTp < 1 || f.maxDay < 1}
          onClick={() => {
            setSaved(f);
            markStep("pedagogie");
            showToast("Paramètres de la filière enregistrés.");
          }}
        >
          Enregistrer
        </Button>
      </div>
    </div>
  );
}
