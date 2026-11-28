"use client";

import { ArrowRight, BookOpen, Clock, Plus, Save, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge, Button, ButtonLink, Card, CardHeader, Checkbox, EmptyState, Field, Kpi, Modal, PageHeader, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { can, useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { hours } from "@/lib/time";
import { useAction } from "@/lib/use-api";
import { Failure, Loading } from "./common";
import { teacherName, useReference, type Course } from "./resources";

export function LiveMatieres() {
  const { me } = useSession();
  const ref = useReference();
  const manage = can(me, "academics.manage");
  const [query, setQuery] = useState("");
  const [inactive, setInactive] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const live = useMemo(() => (ref.assignments.data ?? []).filter((a) => a.status !== "replaced"), [ref.assignments.data]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (ref.courses.data ?? [])
      .filter((c) => (inactive || c.is_active) && (!q || `${c.code} ${c.name}`.toLowerCase().includes(q)))
      .map((c) => {
        const ds = (ref.demands.data ?? []).filter((d) => d.course === c.id);
        const volume = ds.reduce((s, d) => s + d.required_minutes - d.delivered_before_minutes, 0);
        const missing = ds.filter((d) => !live.some((a) => a.demand === d.id)).length;
        return { c, ds, volume, missing };
      });
  }, [ref.courses.data, ref.demands.data, live, query, inactive]);
  const current = rows.find((r) => r.c.id === picked) ?? null;
  const total = (ref.demands.data ?? []).reduce((s, d) => s + d.required_minutes - d.delivered_before_minutes, 0);

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        icon={BookOpen}
        title="Matières"
        subtitle="Le catalogue des matières et les besoins d'enseignement qui en découlent."
        actions={
          manage && (
            <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
              Nouvelle matière
            </Button>
          )
        }
      />
      {ref.error && <Failure error={ref.error} retry={ref.reload} />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Kpi icon={BookOpen} tone="blue" value={String((ref.courses.data ?? []).filter((c) => c.is_active).length)} label="Matières actives" />
        <Kpi icon={Clock} tone="violet" value={hours(total)} label="Volume à enseigner" />
        <Kpi icon={BookOpen} tone={rows.some((r) => r.missing) ? "orange" : "green"} value={String(rows.filter((r) => r.missing).length)} label="Matières avec un besoin sans enseignant" />
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_440px]">
        <Card className="min-w-0">
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Rechercher une matière</span>
              <Search aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input className={cn(inputClass, "pl-9")} placeholder="Code ou nom" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <Checkbox label="Afficher les inactives" checked={inactive} onChange={setInactive} />
          </div>
          {ref.loading ? (
            <Loading />
          ) : rows.length === 0 ? (
            <div className="p-5">
              <EmptyState icon={BookOpen} title="Aucune matière" text={query ? "Modifiez la recherche." : "Ajoutez la première matière."} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead className="border-b border-line bg-surface/60 text-[12px] uppercase tracking-wide text-muted">
                  <tr>
                    <th scope="col" className="px-5 py-2.5 font-semibold">Matière</th>
                    <th scope="col" className="px-3 py-2.5 font-semibold">Besoins</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-semibold">Volume</th>
                    <th scope="col" className="px-3 py-2.5 font-semibold">État</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map(({ c, ds, volume, missing }) => (
                    <tr key={c.id} className={cn("cursor-pointer hover:bg-brand-50/50", picked === c.id && "bg-brand-50")} onClick={() => setPicked(c.id)}>
                      <td className="px-5 py-3">
                        <button type="button" aria-pressed={picked === c.id} className="cursor-pointer text-left font-semibold text-ink hover:underline" onClick={() => setPicked(c.id)}>
                          {c.name}
                        </button>
                        <p className="text-[12px] text-muted">{c.code}</p>
                      </td>
                      <td className="px-3 py-3 text-[13px] text-muted">{[...new Set(ds.map((d) => ref.by.modality.get(d.modality)?.code))].join(", ") || "—"}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{volume ? hours(volume) : "—"}</td>
                      <td className="px-3 py-3">
                        {!c.is_active ? <Badge tone="gray">Inactive</Badge> : missing ? <Badge tone="orange">{missing} sans enseignant</Badge> : ds.length ? <Badge tone="green">Prête</Badge> : <Badge tone="gray">Sans besoin</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        {current ? (
          <CoursePanel key={current.c.id + current.c.is_active} c={current.c} manage={manage} ref_={ref} live={live} onChanged={ref.reload} onDeleted={() => (setPicked(null), ref.reload())} />
        ) : (
          <Card className="hidden p-5 text-sm text-muted xl:block">Sélectionnez une matière pour voir ses besoins d&apos;enseignement et la modifier.</Card>
        )}
      </div>
      {creating && (
        <CreateCourse
          onClose={() => setCreating(false)}
          onDone={(c) => {
            setCreating(false);
            ref.reload();
            setPicked(c.id);
          }}
        />
      )}
    </div>
  );
}

function CoursePanel({ c, manage, ref_, live, onChanged, onDeleted }: { c: Course; manage: boolean; ref_: ReturnType<typeof useReference>; live: { demand: string; teacher: string }[]; onChanged: () => void; onDeleted: () => void }) {
  const act = useAction();
  const [code, setCode] = useState(c.code);
  const [name, setName] = useState(c.name);
  const [confirm, setConfirm] = useState(false);
  const ds = (ref_.demands.data ?? []).filter((d) => d.course === c.id);
  const dirty = code.trim() !== c.code || name.trim() !== c.name;
  return (
    <Card>
      <CardHeader icon={BookOpen} title={c.name} subtitle={c.code} right={!c.is_active ? <Badge tone="gray">Inactive</Badge> : undefined} />
      <div className="space-y-5 p-5">
        <div className="grid grid-cols-[120px_1fr] gap-3">
          <Field label="Code" htmlFor="cc" required>
            <input id="cc" className={inputClass} maxLength={80} value={code} onChange={(e) => setCode(e.target.value)} disabled={!manage} />
          </Field>
          <Field label="Nom" htmlFor="cn" required>
            <input id="cn" className={inputClass} maxLength={220} value={name} onChange={(e) => setName(e.target.value)} disabled={!manage} />
          </Field>
        </div>
        {manage && (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              icon={Save}
              disabled={act.busy || !dirty || !code.trim() || !name.trim()}
              onClick={() =>
                act.run(async () => {
                  await api(`courses/${c.id}`, "PATCH", { code: code.trim(), name: name.trim() });
                  showToast("Matière enregistrée.");
                  onChanged();
                })
              }
            >
              Enregistrer
            </Button>
            <Button
              size="sm"
              disabled={act.busy}
              onClick={() =>
                act.run(async () => {
                  await api(`courses/${c.id}`, "PATCH", { is_active: !c.is_active });
                  showToast(c.is_active ? "Matière désactivée." : "Matière réactivée.");
                  onChanged();
                })
              }
            >
              {c.is_active ? "Désactiver" : "Réactiver"}
            </Button>
            <Button size="sm" variant="danger" icon={Trash2} disabled={act.busy} onClick={() => setConfirm(true)}>
              Supprimer
            </Button>
          </div>
        )}
        <section aria-labelledby={`b-${c.id}`} className="space-y-2 border-t border-line pt-4">
          <h3 id={`b-${c.id}`} className="text-sm font-bold text-ink">
            Besoins d&apos;enseignement
          </h3>
          {ds.length === 0 ? (
            <p className="text-sm text-muted">Aucun besoin pour cette matière.</p>
          ) : (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {ds.map((d) => {
                const who = live.filter((a) => a.demand === d.id).map((a) => ref_.by.teacher.get(a.teacher));
                return (
                  <li key={d.id} className="px-3 py-2.5 text-[13px]">
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold text-ink">
                        {ref_.by.modality.get(d.modality)?.name} · {d.groups.map((g) => ref_.by.group.get(g)?.code).join(", ") || "—"}
                      </span>
                      <span className="flex-none tabular-nums text-muted">{hours(d.required_minutes - d.delivered_before_minutes)}</span>
                    </div>
                    <p className={cn(who.length ? "text-muted" : "font-semibold text-red-700")}>{who.length ? who.map((t) => (t ? teacherName(t) : "?")).join(", ") : "Sans enseignant"}</p>
                  </li>
                );
              })}
            </ul>
          )}
          <ButtonLink href="/ressources/affectations/" size="sm" variant="soft" iconRight={ArrowRight}>
            Gérer les affectations
          </ButtonLink>
        </section>
      </div>
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        size="sm"
        title={`Supprimer ${c.name} ?`}
        footer={
          <>
            <Button onClick={() => setConfirm(false)}>Annuler</Button>
            <Button
              variant="danger"
              disabled={act.busy}
              onClick={() =>
                act.run(async () => {
                  await api(`courses/${c.id}`, "DELETE");
                  showToast("Matière supprimée.");
                  setConfirm(false);
                  onDeleted();
                })
              }
            >
              Supprimer
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">Impossible si la matière a des besoins ou figure dans une maquette : désactivez-la plutôt.</p>
      </Modal>
    </Card>
  );
}

function CreateCourse({ onClose, onDone }: { onClose: () => void; onDone: (c: Course) => void }) {
  const act = useAction();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Nouvelle matière"
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            disabled={act.busy || !code.trim() || !name.trim()}
            onClick={() =>
              act.run(async () => {
                const c = await api<Course>("courses", "POST", { code: code.trim().toUpperCase(), name: name.trim(), is_active: true });
                showToast("Matière créée.");
                onDone(c);
              })
            }
          >
            Créer
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Code" htmlFor="nc" required hint="Par exemple INF210.">
          <input id="nc" className={inputClass} maxLength={80} value={code} onChange={(e) => setCode(e.target.value)} />
        </Field>
        <Field label="Nom" htmlFor="nn" required>
          <input id="nn" className={inputClass} maxLength={220} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
