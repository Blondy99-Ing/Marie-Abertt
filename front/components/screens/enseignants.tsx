"use client";

import Link from "next/link";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock,
  Download,
  GraduationCap,
  Layers,
  Lightbulb,
  Link2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Search,
  UserCheck,
  UserRound,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { DAYS_SHORT, DEFAULT_GRID, DEPARTMENTS, gridCounts } from "@/lib/data";
import { downloadText, pct, teacherName } from "@/lib/format";
import { showToast, updateTeacher, useStore } from "@/lib/store";
import type { Teacher } from "@/lib/types";
import { Avatar, Badge, Button, ButtonLink, Card, Field, Kpi, Modal, PageHeader, Select, Tabs, inputClass } from "@/components/ui";
import { AvailabilityGrid, AvailabilityLegend, dayRange } from "./availability-grid";

const PAGE = 8;

export function EnseignantsScreen() {
  const teachers = useStore((s) => s.teachers);
  const assignments = useStore((s) => s.assignments);
  const subjects = useStore((s) => s.subjects);
  const [tab, setTab] = useState("liste");
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState(teachers[0].id.startsWith("new") ? teachers[0].id : "t1");
  const [checked, setChecked] = useState<string[]>([]);
  const [editOpen, setEditOpen] = useState(false);
  const [gridOpen, setGridOpen] = useState(false);

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    return teachers.filter(
      (t) =>
        (dept === "all" || t.department === dept) &&
        (status === "all" || t.status === status) &&
        (!n || teacherName(t).toLowerCase().includes(n) || t.email.includes(n) || t.subjects.some((s) => s.toLowerCase().includes(n))),
    );
  }, [teachers, q, dept, status]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const visible = filtered.slice(cur * PAGE, cur * PAGE + PAGE);
  const selected = teachers.find((t) => t.id === selectedId) ?? teachers[0];

  const active = teachers.filter((t) => t.status === "actif").length;
  const pending = teachers.length - active;
  const withAvail = teachers.filter((t) => t.availability).length;
  const completion = pct(withAvail, teachers.length);
  const added = teachers.filter((t) => t.id.startsWith("new")).length;

  const assignmentsOf = (id: string) =>
    assignments.flatMap((a) =>
      (Object.entries(a.teachers) as Array<[string, string]>)
        .filter(([, tid]) => tid === id)
        .map(([kind]) => ({ subject: subjects.find((s) => s.id === a.subjectId)!, kind, hours: a.volumes[kind as "CM"] })),
    );

  const exportCsv = (list: Teacher[]) => {
    const rows = [["Nom", "Grade", "Département", "Matières", "Courriel", "Téléphone", "Statut"], ...list.map((t) => [teacherName(t), t.grade, t.department, t.subjects.join(" / "), t.email, t.phone, t.status === "actif" ? "Actif" : "En attente"])];
    downloadText("enseignants-marie-albert.csv", rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(";")).join("\n"));
    showToast(`${list.length} enseignant(s) exporté(s) en CSV.`);
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <Card className="flex flex-wrap items-center justify-between gap-4 bg-brand-50/50 p-5">
        <PageHeader icon={Users} title="Gestion des enseignants" subtitle="Gérez les enseignants, leurs disponibilités, leurs affectations et suivez leur activité." />
        <ButtonLink href="/ressources/enseignants/nouveau/" variant="primary" icon={Plus}>
          Ajouter un enseignant
        </ButtonLink>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Users} value={teachers.length} label="Total enseignants" extra={added > 0 && <span className="text-xs font-semibold text-emerald-700">+{added} pendant la visite</span>} />
        <Kpi icon={UserCheck} tone="violet" value={active} label="Enseignants actifs" extra={<Badge tone="green">{pct(active, teachers.length)} %</Badge>} />
        <Kpi icon={Users} tone="orange" value={pending} label="Enseignants en attente" extra={<Badge tone="orange">{pct(pending, teachers.length)} %</Badge>} />
        <Kpi icon={CalendarDays} tone="green" value={`${completion} %`} label="Taux de complétude des disponibilités" extra={completion === 100 ? <Badge tone="green" icon={CircleCheck}>Parfait</Badge> : <Badge tone="orange">{teachers.length - withAvail} manquante(s)</Badge>} />
      </div>

      <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_420px]">
        <Card className="min-w-0">
          <Tabs
            className="px-4"
            label="Vues des enseignants"
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "liste", label: "Liste des enseignants", icon: Users },
              { id: "dispo", label: "Disponibilités", icon: CalendarDays },
              { id: "affect", label: "Affectations", icon: Link2 },
            ]}
          />

          {tab === "liste" && (
            <>
              <div className="flex flex-wrap gap-3 p-4">
                <div className="relative min-w-56 flex-1">
                  <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                  <input
                    className={cn(inputClass, "pl-9")}
                    placeholder="Rechercher un enseignant, une matière…"
                    aria-label="Rechercher un enseignant"
                    value={q}
                    onChange={(e) => {
                      setQ(e.target.value);
                      setPage(0);
                    }}
                  />
                </div>
                <div className="w-52">
                  <Select aria-label="Filtrer par département" value={dept} onChange={(e) => (setDept(e.target.value), setPage(0))}>
                    <option value="all">Tous les départements</option>
                    {DEPARTMENTS.map((d) => (
                      <option key={d}>{d}</option>
                    ))}
                  </Select>
                </div>
                <div className="w-44">
                  <Select aria-label="Filtrer par statut" value={status} onChange={(e) => (setStatus(e.target.value), setPage(0))}>
                    <option value="all">Tous les statuts</option>
                    <option value="actif">Actifs</option>
                    <option value="attente">En attente</option>
                  </Select>
                </div>
              </div>

              {checked.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-y border-line bg-brand-50 px-4 py-2 text-sm">
                  <span className="font-semibold text-brand-800">{checked.length} sélectionné(s)</span>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      icon={UserCheck}
                      onClick={() => {
                        checked.forEach((id) => updateTeacher(id, { status: "actif" }));
                        showToast(`${checked.length} enseignant(s) activé(s).`);
                        setChecked([]);
                      }}
                    >
                      Activer
                    </Button>
                    <Button size="sm" icon={Download} onClick={() => exportCsv(teachers.filter((t) => checked.includes(t.id)))}>
                      Exporter (CSV)
                    </Button>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <caption className="sr-only">Liste des enseignants</caption>
                  <thead className="bg-surface text-left text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th scope="col" className="w-10 px-4 py-2.5">
                        <input
                          type="checkbox"
                          aria-label="Sélectionner la page"
                          className="size-4 cursor-pointer accent-brand-600"
                          checked={visible.length > 0 && visible.every((t) => checked.includes(t.id))}
                          onChange={(e) => setChecked(e.target.checked ? [...new Set([...checked, ...visible.map((t) => t.id)])] : checked.filter((id) => !visible.some((t) => t.id === id)))}
                        />
                      </th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">Nom & prénom</th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">Matières principales</th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">Département</th>
                      <th scope="col" className="px-2 py-2.5 font-semibold">Statut</th>
                      <th scope="col" className="px-4 py-2.5 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {visible.map((t) => {
                      const sel = t.id === selected.id;
                      return (
                        <tr key={t.id} className={cn("cursor-pointer", sel ? "bg-brand-50/70" : "hover:bg-surface")} onClick={() => setSelectedId(t.id)}>
                          <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              aria-label={`Sélectionner ${teacherName(t)}`}
                              className="size-4 cursor-pointer accent-brand-600"
                              checked={checked.includes(t.id)}
                              onChange={(e) => setChecked(e.target.checked ? [...checked, t.id] : checked.filter((x) => x !== t.id))}
                            />
                          </td>
                          <td className="px-2 py-2.5">
                            <button type="button" className="flex cursor-pointer items-center gap-3 text-left" onClick={() => setSelectedId(t.id)} aria-pressed={sel}>
                              <Avatar name={teacherName(t)} />
                              <span>
                                <span className="block font-semibold text-ink">{teacherName(t)}</span>
                                <span className="block text-xs text-muted">{t.email}</span>
                              </span>
                            </button>
                          </td>
                          <td className="px-2 py-2.5">
                            <div className="flex flex-wrap gap-1">
                              {t.subjects.map((s) => (
                                <Badge key={s} tone="gray">
                                  {s}
                                </Badge>
                              ))}
                            </div>
                          </td>
                          <td className="px-2 py-2.5 text-ink">{t.department}</td>
                          <td className="px-2 py-2.5">{t.status === "actif" ? <Badge tone="green" icon={CircleCheck}>Actif</Badge> : <Badge tone="orange" icon={Clock}>En attente</Badge>}</td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              aria-label={`Modifier ${teacherName(t)}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedId(t.id);
                                setEditOpen(true);
                              }}
                              className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-line text-ink hover:bg-brand-50"
                            >
                              <Pencil aria-hidden className="size-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {visible.length === 0 && <p className="px-5 py-10 text-center text-sm text-muted">Aucun enseignant ne correspond à ces filtres.</p>}
              </div>
              <Pagination count={filtered.length} page={cur} pages={pages} setPage={setPage} onExport={() => exportCsv(filtered)} />
            </>
          )}

          {tab === "dispo" && <DispoTab teachers={filtered} />}
          {tab === "affect" && (
            <ul className="divide-y divide-line">
              {teachers
                .map((t) => ({ t, list: assignmentsOf(t.id) }))
                .filter((x) => x.list.length > 0)
                .map(({ t, list }) => (
                  <li key={t.id} className="flex flex-wrap items-start gap-4 px-5 py-4">
                    <Avatar name={teacherName(t)} />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-ink">{teacherName(t)}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {list.map((a) => (
                          <Badge key={a.subject.id + a.kind} tone={a.kind === "CM" ? "blue" : a.kind === "TD" ? "green" : "violet"}>
                            {a.subject.name} · {a.kind} {a.hours} h
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <span className="text-sm font-bold text-ink">{list.reduce((n, a) => n + a.hours, 0)} h</span>
                  </li>
                ))}
            </ul>
          )}
        </Card>

        <TeacherPanel teacher={selected} assignments={assignmentsOf(selected.id)} onEdit={() => setEditOpen(true)} onGrid={() => setGridOpen(true)} />
      </div>

      <Card as="div" className="flex items-center gap-3 px-5 py-3 text-sm">
        <Lightbulb aria-hidden className="size-5 shrink-0 text-amber-500" />
        <p>
          <strong className="text-brand-700">Conseil :</strong> un enseignant peut être affecté à plusieurs matières et plusieurs départements. Vous pouvez modifier ses affectations à tout moment.
        </p>
      </Card>

      {editOpen && <EditModal key={selected.id} teacher={selected} onClose={() => setEditOpen(false)} />}
      {gridOpen && <GridModal key={selected.id} teacher={selected} onClose={() => setGridOpen(false)} />}
    </div>
  );
}

function Pagination({ count, page, pages, setPage, onExport }: { count: number; page: number; pages: number; setPage: (n: number) => void; onExport: () => void }) {
  const shown = Math.min(PAGE, count - page * PAGE);
  const nums = pages <= 7 ? Array.from({ length: pages }, (_, i) => i) : [0, 1, 2, 3, 4, -1, pages - 1];
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm">
      <span className="text-muted">
        {Math.max(0, shown)} enseignants sur {count}
      </span>
      <nav aria-label="Pagination" className="flex items-center gap-1">
        <button type="button" aria-label="Page précédente" disabled={page === 0} onClick={() => setPage(page - 1)} className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-surface disabled:opacity-40">
          <ChevronLeft aria-hidden className="size-4" />
        </button>
        {nums.map((n, i) =>
          n === -1 ? (
            <span key={`gap-${i}`} className="px-1 text-muted">
              …
            </span>
          ) : (
            <button key={n} type="button" aria-current={n === page ? "page" : undefined} onClick={() => setPage(n)} className={cn("inline-flex size-9 cursor-pointer items-center justify-center rounded-full font-semibold", n === page ? "bg-brand-600 text-white" : "text-ink hover:bg-surface")}>
              {n + 1}
            </button>
          ),
        )}
        <button type="button" aria-label="Page suivante" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-surface disabled:opacity-40">
          <ChevronRight aria-hidden className="size-4" />
        </button>
      </nav>
      <Button size="sm" variant="ghost" icon={Download} onClick={onExport}>
        Exporter la liste
      </Button>
    </div>
  );
}

function DispoTab({ teachers }: { teachers: Teacher[] }) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(teachers.length / PAGE));
  const list = teachers.slice(page * PAGE, page * PAGE + PAGE);
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-surface text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-semibold">Enseignant</th>
              <th scope="col" className="px-2 py-2.5 font-semibold">Disponible</th>
              <th scope="col" className="px-2 py-2.5 font-semibold">Préférence</th>
              <th scope="col" className="px-2 py-2.5 font-semibold">Indisponible</th>
              <th scope="col" className="px-4 py-2.5 text-right font-semibold">État</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {list.map((t) => {
              const c = gridCounts(t.availability);
              return (
                <tr key={t.id}>
                  <th scope="row" className="px-4 py-2.5 text-left font-semibold text-ink">{teacherName(t)}</th>
                  <td className="px-2 py-2.5">{t.availability ? `${c.dispo} créneaux` : "—"}</td>
                  <td className="px-2 py-2.5">{t.availability ? c.pref : "—"}</td>
                  <td className="px-2 py-2.5">{t.availability ? c.indispo : "—"}</td>
                  <td className="px-4 py-2.5 text-right">
                    {t.availability ? (
                      <Badge tone="green">Renseignées</Badge>
                    ) : (
                      <Button
                        size="sm"
                        variant="soft"
                        onClick={() => {
                          updateTeacher(t.id, { availability: DEFAULT_GRID });
                          showToast(`Grille standard appliquée à ${teacherName(t)}.`);
                        }}
                      >
                        Renseigner
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-line px-4 py-3">
        <Button size="sm" icon={ChevronLeft} disabled={page === 0} onClick={() => setPage(page - 1)}>
          Précédente
        </Button>
        <span className="text-sm text-muted">
          {page + 1} / {pages}
        </span>
        <Button size="sm" iconRight={ChevronRight} disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
          Suivante
        </Button>
      </div>
    </>
  );
}

function TeacherPanel({
  teacher: t,
  assignments,
  onEdit,
  onGrid,
}: {
  teacher: Teacher;
  assignments: Array<{ subject: { id: string; name: string }; kind: string; hours: number }>;
  onEdit: () => void;
  onGrid: () => void;
}) {
  const [tab, setTab] = useState("info");
  return (
    <Card className="self-start">
      <div className="flex items-start gap-4 p-5">
        <Avatar name={teacherName(t)} size="xl" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold text-ink">{teacherName(t)}</h2>
              <p className="text-sm text-muted">{t.grade}</p>
            </div>
            {t.status === "actif" ? <Badge tone="green" icon={CircleCheck}>Actif</Badge> : <Badge tone="orange">En attente</Badge>}
          </div>
          <ul className="mt-2 space-y-1 text-sm text-ink">
            <li className="flex items-center gap-2">
              <Mail aria-hidden className="size-4 text-muted" />
              <span className="truncate">{t.email}</span>
            </li>
            <li className="flex items-center gap-2">
              <Phone aria-hidden className="size-4 text-muted" />
              {t.phone}
            </li>
            <li className="flex items-center gap-2">
              <MapPin aria-hidden className="size-4 text-muted" />
              {t.city}
            </li>
          </ul>
        </div>
      </div>
      <Tabs
        className="px-4"
        label="Fiche de l'enseignant"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "info", label: "Informations" },
          { id: "dispo", label: "Disponibilités" },
          { id: "affect", label: "Affectations", count: assignments.length || undefined },
          { id: "hist", label: "Historique" },
        ]}
      />
      <div className="space-y-3 p-5">
        {tab === "info" && (
          <>
            <Section icon={UserRound} title="Matières principales">
              <div className="flex flex-wrap gap-1.5">
                {t.subjects.map((s) => (
                  <Badge key={s} tone="blue">
                    {s}
                  </Badge>
                ))}
              </div>
            </Section>
            <Section icon={Layers} title="Département">
              <p className="text-sm text-ink">{t.department}</p>
            </Section>
            <Section icon={GraduationCap} title="Qualifications">
              <ul className="list-disc space-y-1 pl-4 text-sm text-ink">
                {t.qualifications.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ul>
            </Section>
            <Section icon={CalendarDays} title="Disponibilités (aperçu)">
              {t.availability ? (
                <div className="grid grid-cols-5 gap-1.5 text-center">
                  {DAYS_SHORT.slice(0, 5).map((d, i) => (
                    <div key={d} className="rounded-lg bg-surface px-1 py-2">
                      <p className="text-xs font-bold text-ink">{d}</p>
                      <p className="mt-0.5 text-[11px] text-muted">{dayRange(t.availability, i)}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm font-medium text-amber-800">Disponibilités non renseignées.</p>
              )}
            </Section>
          </>
        )}
        {tab === "dispo" &&
          (t.availability ? (
            <AvailabilityGrid grid={t.availability} readOnly />
          ) : (
            <p className="text-sm text-muted">Aucune disponibilité. Utilisez « Gérer les disponibilités ».</p>
          ))}
        {tab === "affect" &&
          (assignments.length ? (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {assignments.map((a) => (
                <li key={a.subject.id + a.kind} className="flex justify-between px-4 py-2.5 text-sm">
                  <span className="text-ink">
                    {a.subject.name} <span className="text-muted">({a.kind})</span>
                  </span>
                  <span className="font-semibold text-ink">{a.hours} h</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">
              Aucune affectation pour le moment.{" "}
              <Link href="/ressources/matieres/" className="font-semibold text-brand-700 underline">
                Affecter une matière
              </Link>
            </p>
          ))}
        {tab === "hist" && (
          <ul className="space-y-2 text-sm">
            <li className="flex gap-2"><span className="w-28 shrink-0 text-muted">08 nov. 2026</span> Profil créé lors de l&apos;import initial.</li>
            <li className="flex gap-2"><span className="w-28 shrink-0 text-muted">10 nov. 2026</span> Disponibilités mises à jour.</li>
            <li className="flex gap-2"><span className="w-28 shrink-0 text-muted">12 nov. 2026</span> Affectations du semestre 1 confirmées.</li>
          </ul>
        )}
      </div>
      <div className="flex flex-wrap gap-2 border-t border-line p-4">
        <Button size="sm" icon={CalendarDays} onClick={onGrid}>
          Gérer les disponibilités
        </Button>
        <Button size="sm" icon={Link2} onClick={() => setTab("affect")}>
          Voir les affectations
        </Button>
        <Button size="sm" variant="primary" icon={Pencil} onClick={onEdit}>
          Modifier
        </Button>
      </div>
    </Card>
  );
}

function Section({ icon: Icon, title, children }: { icon: typeof Users; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-line p-4">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-ink">
        <Icon aria-hidden className="size-4 text-brand-600" />
        {title}
      </h3>
      {children}
    </section>
  );
}

function EditModal({ teacher, onClose }: { teacher: Teacher; onClose: () => void }) {
  const [f, setF] = useState({ grade: teacher.grade, status: teacher.status, phone: teacher.phone, department: teacher.department });
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={`Modifier ${teacherName(teacher)}`}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            onClick={() => {
              updateTeacher(teacher.id, f);
              showToast(`Fiche de ${teacherName(teacher)} enregistrée.`);
              onClose();
            }}
          >
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Grade / titre" htmlFor="ed-grade">
          <Select id="ed-grade" value={f.grade} onChange={(e) => setF({ ...f, grade: e.target.value })}>
            {["Assistant", "Chargé de cours", "Maître de conférences", "Professeur"].map((g) => (
              <option key={g}>{g}</option>
            ))}
          </Select>
        </Field>
        <Field label="Statut" htmlFor="ed-status">
          <Select id="ed-status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Teacher["status"] })}>
            <option value="actif">Actif</option>
            <option value="attente">En attente</option>
          </Select>
        </Field>
        <Field label="Département" htmlFor="ed-dept">
          <Select id="ed-dept" value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })}>
            {DEPARTMENTS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </Select>
        </Field>
        <Field label="Téléphone" htmlFor="ed-phone">
          <input id="ed-phone" className={inputClass} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

function GridModal({ teacher, onClose }: { teacher: Teacher; onClose: () => void }) {
  const [grid, setGrid] = useState(teacher.availability ?? DEFAULT_GRID.map((r) => r.map(() => "vide" as const)));
  const c = gridCounts(grid);
  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={`Disponibilités — ${teacherName(teacher)}`}
      description="Cliquez sur une case : non renseigné → disponible → préférence → indisponible."
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            onClick={() => {
              updateTeacher(teacher.id, { availability: grid });
              showToast(`Disponibilités de ${teacherName(teacher)} enregistrées (${c.dispo} créneaux).`);
              onClose();
            }}
          >
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <AvailabilityLegend />
        <AvailabilityGrid grid={grid} onChange={setGrid} />
        <p className="text-sm text-muted">
          {c.dispo} disponibles · {c.pref} préférences · {c.indispo} indisponibles
        </p>
      </div>
    </Modal>
  );
}
