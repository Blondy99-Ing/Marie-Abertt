"use client";

import { ArrowLeft, ArrowRight, CalendarX, CircleCheck, Play, RefreshCw, ShieldCheck, TriangleAlert, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ActionBar, Badge, Button, ButtonLink, Callout, Card, CardHeader, Checkbox, Field, Kpi, Modal, PageHeader, Select } from "@/components/ui";
import { PlanStepper } from "@/components/screens/steppers";
import { api } from "@/lib/api";
import { can, useSession } from "@/lib/session";
import { showToast } from "@/lib/store";
import { hours, longDate } from "@/lib/time";
import { useAction, useApi, useCampaign } from "@/lib/use-api";
import { CampaignBar, Failure, Loading, type Version } from "./common";
import { useCalendarShape } from "./resources";

interface Finding {
  code: string;
  severity: "error" | "warning";
  subject: string;
  message: string;
}
interface Diagnostic {
  demands: number;
  groups: number;
  weeks: number;
  effective_from: string;
  started: boolean;
  blocking: number;
  findings: Finding[];
  labels: Record<string, { label: string; minutes: number }>;
}
interface Run {
  id: string;
  status: string;
  diagnostic: { error?: string } | null;
  versions: Array<{ id: string; label: string }>;
}
interface Teacher {
  id: string;
  title: string | null;
  first_name: string;
  last_name: string;
}

const PROFILES = [
  ["equilibre", "Équilibre"],
  ["etudiants", "Confort des étudiants"],
  ["enseignants", "Préférences des enseignants"],
] as const;

export function LiveDiagnostic() {
  const { me } = useSession();
  const c = useCampaign();
  const d = useApi<Diagnostic>(c.campaign ? `campaigns/${c.campaign.id}/diagnostic` : null);
  const [fix, setFix] = useState<Finding | null>(null);
  const canAssign = can(me, "assignments.manage") && can(me, "resources.read");
  const canFree = can(me, "resources.manage");
  const manage = can(me, "planning.manage");
  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <PageHeader icon={ShieldCheck} title="Diagnostic et calcul" subtitle="Corrigez ce qui empêche de planifier, puis générez des propositions." />
      <PlanStepper current={1} />
      <CampaignBar c={c} />
      {d.error && <Failure error={d.error} retry={d.reload} />}
      {d.loading && !d.data && <Loading label="Analyse en cours…" />}
      {d.data && c.campaign && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi icon={CircleCheck} tone="blue" value={String(d.data.demands)} label="Besoins à planifier" />
            <Kpi icon={CircleCheck} tone="violet" value={String(d.data.groups)} label="Groupes" />
            <Kpi icon={CircleCheck} tone="green" value={String(d.data.weeks)} label="Semaines utiles" />
            <Kpi icon={TriangleAlert} tone={d.data.blocking ? "red" : "green"} value={String(d.data.blocking)} label="Points bloquants" />
          </div>
          {d.data.started && (
            <Callout tone="orange" icon={CalendarX} title="Date d'effet à choisir">
              La période a commencé : le calcul est refusé tant que la campagne n&apos;a pas de date d&apos;effet future.{" "}
              <ButtonLink href="/planification/campagne/" size="sm" className="mt-2">
                Choisir la date
              </ButtonLink>
            </Callout>
          )}
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
            <Card>
              <CardHeader
                title="Constats"
                subtitle={`Planification à partir du ${longDate(d.data.effective_from)}`}
                right={
                  <Button size="sm" icon={RefreshCw} onClick={d.reload} disabled={d.loading}>
                    Actualiser
                  </Button>
                }
              />
              {d.data.findings.length === 0 ? (
                <p className="flex items-center gap-2 p-5 text-sm font-semibold text-emerald-700">
                  <CircleCheck aria-hidden className="size-5" /> Aucun problème détecté.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {d.data.findings.map((f) => (
                    <li key={f.code + f.subject} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                      <Badge tone={f.severity === "error" ? "red" : "orange"}>{f.severity === "error" ? "Bloquant" : "Tension"}</Badge>
                      <p className="min-w-0 flex-1 text-sm text-ink">{f.message}</p>
                      {canAssign && f.code === "demand_without_teacher" && (
                        <Button size="sm" variant="soft" icon={UserPlus} onClick={() => setFix(f)}>
                          Affecter
                        </Button>
                      )}
                      {canFree && f.code === "teacher_without_availability" && (
                        <Button size="sm" variant="soft" onClick={() => setFix(f)}>
                          Renseigner
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {!canAssign && !canFree && d.data.blocking > 0 && <p className="border-t border-line px-5 py-3 text-[13px] text-muted">Votre compte ne peut pas corriger ces points : transmettez-les à un administrateur.</p>}
            </Card>
            <RunPanel key={c.campaign.id} campaign={c.campaign.id} blocking={d.data.blocking} disabled={!manage || d.data.started || d.data.demands === 0} manage={manage} />
          </div>
        </>
      )}
      {fix?.code === "demand_without_teacher" && (
        <Assign
          finding={fix}
          minutes={d.data?.labels[fix.subject]?.minutes ?? 60}
          onClose={() => setFix(null)}
          onDone={() => {
            setFix(null);
            d.reload();
          }}
        />
      )}
      {fix?.code === "teacher_without_availability" && (
        <Availability
          finding={fix}
          from={d.data!.effective_from}
          onClose={() => setFix(null)}
          onDone={() => {
            setFix(null);
            d.reload();
          }}
        />
      )}
      <ActionBar
        left={
          <ButtonLink href="/planification/campagne/" icon={ArrowLeft}>
            Campagne
          </ButtonLink>
        }
        right={
          <ButtonLink href="/planification/propositions/" iconRight={ArrowRight}>
            Propositions
          </ButtonLink>
        }
      />
    </div>
  );
}

function RunPanel({ campaign, blocking, disabled, manage }: { campaign: string; blocking: number; disabled: boolean; manage: boolean }) {
  const router = useRouter();
  const runs = useApi<Run[]>(`campaigns/${campaign}/runs`);
  const [profiles, setProfiles] = useState<string[]>(PROFILES.map((p) => p[0]));
  const [limit, setLimit] = useState(60);
  const versions = useApi<Version[]>(`versions?campaign=${campaign}`, true);
  const published = versions.data?.find((v) => v.state === "published");
  const drafts = (versions.data ?? []).filter((v) => v.state === "draft").sort((a, b) => b.version_no - a.version_no);
  // "" : la version publiée (défaut côté serveur) ; "fresh" : sans référence ; sinon l'identifiant d'un brouillon
  const [base, setBase] = useState("");
  const act = useAction();
  const last = runs.data?.[0];
  const active = last && (last.status === "queued" || last.status === "running");
  const { reload } = runs;
  useEffect(() => {
    if (!active) return;
    const t = setInterval(reload, 2500);
    return () => clearInterval(t);
  }, [active, reload]);
  return (
    <Card>
      <CardHeader icon={Play} title="Générer des propositions" />
      <div className="space-y-4 p-5">
        <fieldset className="space-y-2.5">
          <legend className="mb-1.5 text-[13px] font-semibold text-ink">Profils</legend>
          {PROFILES.map(([id, label]) => (
            <Checkbox key={id} label={label} checked={profiles.includes(id)} onChange={(on) => setProfiles(on ? [...profiles, id] : profiles.filter((x) => x !== id))} />
          ))}
        </fieldset>
        <Field label="Durée de calcul" htmlFor="lim">
          <Select id="lim" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
            <option value={30}>30 secondes</option>
            <option value={60}>1 minute</option>
            <option value={180}>3 minutes</option>
            <option value={600}>10 minutes</option>
          </Select>
        </Field>
        {(published || drafts.length > 0) && (
          <Field label="Partir de" htmlFor="base" hint={base === "fresh" ? "Tout est recalculé : les séances peuvent toutes changer de créneau." : "Les séances verrouillées restent en place ; les autres bougent le moins possible."}>
            <Select id="base" value={base} onChange={(e) => setBase(e.target.value)}>
              {published ? <option value="">Version publiée (v{published.version_no})</option> : <option value="">Aucune version publiée</option>}
              {drafts.map((v) => (
                <option key={v.id} value={v.id}>
                  Brouillon v{v.version_no}
                </option>
              ))}
              <option value="fresh">Rien : tout recalculer</option>
            </Select>
          </Field>
        )}
        {blocking > 0 && <p className="text-[13px] text-amber-800">Les besoins bloqués ne seront pas placés. La version devra être complétée ou faire l&apos;objet d&apos;une dérogation.</p>}
        {manage && (
          <Button
            variant="primary"
            icon={Play}
            className="w-full"
            disabled={disabled || act.busy || !!active || profiles.length === 0}
            onClick={() =>
              act.run(async () => {
                await api(`campaigns/${campaign}/runs`, "POST", { idempotency_key: `ui-${Date.now()}-${Math.random().toString(36).slice(2)}`, time_limit: limit, profiles, ...(base === "fresh" ? { fresh: true } : base ? { base_version: base } : {}) });
                reload();
              })
            }
          >
            {active ? "Calcul en cours…" : "Lancer le calcul"}
          </Button>
        )}
        <div aria-live="polite" className="text-sm">
          {active && <Loading label={last.status === "queued" ? "En attente du calculateur…" : "Le solveur travaille. Vous pouvez quitter cet écran."} />}
          {last?.status === "error" && <p className="font-medium text-red-700">Le dernier calcul a échoué. Réessayez ; si cela persiste, prévenez l&apos;administrateur.</p>}
          {last?.status === "infeasible" && <p className="font-medium text-red-700">Aucune solution : des séances verrouillées se contredisent.</p>}
          {last && last.versions.length > 0 && !active && (
            <div className="space-y-2">
              <p className="font-semibold text-emerald-700">
                {last.versions.length} proposition{last.versions.length > 1 ? "s" : ""} prête{last.versions.length > 1 ? "s" : ""}.
              </p>
              <Button iconRight={ArrowRight} onClick={() => router.push("/planification/propositions/")}>
                Voir les propositions
              </Button>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

function Assign({ finding, minutes, onClose, onDone }: { finding: Finding; minutes: number; onClose: () => void; onDone: () => void }) {
  const teachers = useApi<Teacher[]>("teachers", true);
  const [id, setId] = useState("");
  const act = useAction();
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Affecter un enseignant"
      description={finding.message}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            disabled={!id || act.busy}
            onClick={() =>
              act.run(async () => {
                await api("assignments", "POST", { demand: finding.subject, teacher: id, assigned_minutes: minutes, status: "confirmed" });
                showToast(`Affectation enregistrée (${hours(minutes)}).`);
                onDone();
              })
            }
          >
            Affecter
          </Button>
        </>
      }
    >
      <Field label="Enseignant" htmlFor="ft" required>
        <Select id="ft" value={id} onChange={(e) => setId(e.target.value)}>
          <option value="">Choisir…</option>
          {(teachers.data ?? []).map((t) => (
            <option key={t.id} value={t.id}>
              {[t.title, t.last_name, t.first_name].filter(Boolean).join(" ")}
            </option>
          ))}
        </Select>
      </Field>
    </Modal>
  );
}

function Availability({ finding, from, onClose, onDone }: { finding: Finding; from: string; onClose: () => void; onDone: () => void }) {
  const shape = useCalendarShape();
  // null : tout cocher par défaut, une fois la forme de la semaine connue
  const [picked, setPicked] = useState<string[] | null>(null);
  const act = useAction();
  const all = shape ? shape.days.flatMap((_, i) => shape.halves.map((h) => `${i + 1}${h.key}`)) : [];
  const halves = picked ?? all;
  const toggle = (k: string, on: boolean) => setPicked(on ? [...halves, k] : halves.filter((x) => x !== k));
  return (
    <Modal
      open
      onClose={onClose}
      title="Renseigner les disponibilités"
      description={finding.message.split(" : ")[0]}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            disabled={act.busy || !shape || halves.length === 0}
            onClick={() =>
              act.run(async () => {
                for (const k of halves) {
                  const h = shape!.halves.find((x) => k.endsWith(x.key))!;
                  await api("availability", "POST", { teacher: finding.subject, weekday: Number(k.slice(0, -h.key.length)), time_start: h.start, time_end: h.end, effect: "available", valid_from: from });
                }
                showToast("Disponibilités enregistrées.");
                onDone();
              })
            }
          >
            Enregistrer
          </Button>
        </>
      }
    >
      {!shape ? <Loading /> : (
        <div className="grid gap-3 sm:grid-cols-2">
          {shape.days.map((d, i) => (
            <fieldset key={d} className="rounded-lg border border-line p-3">
              <legend className="px-1 text-[13px] font-semibold text-ink">{d}</legend>
              <div className="space-y-2">
                {shape.halves.map((h) => (
                  <Checkbox key={h.key} label={`${h.label} (${h.start} – ${h.end})`} checked={halves.includes(`${i + 1}${h.key}`)} onChange={(on) => toggle(`${i + 1}${h.key}`, on)} />
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      )}
    </Modal>
  );
}
