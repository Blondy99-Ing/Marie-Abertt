"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BookOpen,
  CalendarDays,
  CircleCheck,
  CircleDot,
  Clock,
  FileText,
  GitCompare,
  Globe,
  Hourglass,
  Info,
  Layers,
  Lock,
  MessageSquareWarning,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Target,
  TriangleAlert,
  Trophy,
  UserRound,
  Users,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { campaignSummary } from "@/lib/campaign";
import { CAL_DAYS, CAL_ROWS, GROUPS_CAL, PROPOSITIONS, buildSessions } from "@/lib/data";
import { formatDate, weeksBetween } from "@/lib/format";
import { decide, publish, restoreVersion, saveVersion, submitPublication, updatePublication, useStore, type StepState } from "@/lib/store";
import { ActionBar, Badge, Button, Callout, Card, CardHeader, Checkbox, CheckList, Field, Modal, PageHeader, SectionNumber, Tabs, inputClass } from "@/components/ui";
import { CampaignChips } from "./campaign-banner";
import { PlanStepper } from "./steppers";

const STATUS_BADGE = {
  brouillon: { tone: "green" as const, label: "Planification générée" },
  en_validation: { tone: "orange" as const, label: "En validation" },
  valide: { tone: "blue" as const, label: "Validé — prêt à publier" },
  publie: { tone: "green" as const, label: "Publié" },
  corrections: { tone: "red" as const, label: "Corrections demandées" },
};

export function PublicationScreen() {
  const router = useRouter();
  const pub = useStore((s) => s.publication);
  const propId = useStore((s) => s.proposition);
  const versions = useStore((s) => s.versions);
  const currentVersion = useStore((s) => s.currentVersion);
  const c = useStore((s) => s.campaign);
  const subjects = useStore((s) => s.subjects);
  const assignments = useStore((s) => s.assignments);
  const teachers = useStore((s) => s.teachers);
  const prop = PROPOSITIONS.find((p) => p.id === propId)!;
  const version = versions.find((v) => v.id === currentVersion) ?? versions[0];
  const sum = campaignSummary(c, subjects, assignments, teachers);

  const [tab, setTab] = useState("validation");
  const [rejecting, setRejecting] = useState<"rp" | "da" | null>(null);
  const [derogation, setDerogation] = useState(false);
  const [compareWith, setCompareWith] = useState<1 | 2 | 3>(propId === 1 ? 2 : 1);

  const all = GROUPS_CAL.flatMap((g) => buildSessions(propId, g));
  const hours = all.reduce((n, s) => n + s.span, 0);
  const courses = new Set(all.map((s) => s.course));
  const rooms = new Set(all.map((s) => s.room));
  const staff = new Set(all.map((s) => s.teacher));
  const weeks = weeksBetween(c.start, c.end);
  const blocked = prop.conflicts > 0 && !derogation;

  const step = (label: string, sub: string, state: StepState | "valide-auto" | "optionnel", icon: typeof UserRound, active?: boolean) => {
    const done = state === "valide" || state === "valide-auto";
    return (
      <div className={cn("flex-1 rounded-xl border p-3", done ? "border-emerald-200 bg-emerald-50" : state === "corrections" ? "border-red-200 bg-red-50" : active ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600" : "border-line bg-white")}>
        <div className="flex items-start gap-2">
          {done ? <CircleCheck aria-hidden className="size-6 shrink-0 text-emerald-600" /> : state === "corrections" ? <MessageSquareWarning aria-hidden className="size-6 shrink-0 text-red-600" /> : (() => { const I = icon; return <I aria-hidden className="size-6 shrink-0 text-ink" />; })()}
          <div className="min-w-0">
            <p className="text-sm font-bold text-ink">{label}</p>
            <p className="text-xs text-muted">{sub}</p>
          </div>
        </div>
        <p className="mt-2">
          <Badge tone={done ? "green" : state === "corrections" ? "red" : state === "optionnel" ? "gray" : active ? "blue" : "gray"}>
            {done ? "Validé" : state === "corrections" ? "Corrections demandées" : state === "optionnel" ? "Optionnel" : active ? "Validation en attente" : "En attente"}
          </Badge>
        </p>
      </div>
    );
  };

  const diff = (() => {
    const a = buildSessions(propId, GROUPS_CAL[0]);
    const b = buildSessions(compareWith, GROUPS_CAL[0]);
    return a
      .map((s) => ({ s, o: b.find((x) => x.id === s.id)! }))
      .filter(({ s, o }) => o && (o.day !== s.day || o.row !== s.row))
      .map(({ s, o }) => `${s.course} (${s.kind}) : ${CAL_DAYS[o.day].toLowerCase()} ${CAL_ROWS[o.row].split(" – ")[0]} → ${CAL_DAYS[s.day].toLowerCase()} ${CAL_ROWS[s.row].split(" – ")[0]}`);
  })();

  const primary = (() => {
    if (pub.status === "brouillon" || pub.status === "corrections")
      return (
        <Button variant="primary" icon={Send} onClick={submitPublication}>
          {pub.status === "corrections" ? "Corriger et resoumettre" : "Soumettre pour validation"}
        </Button>
      );
    if (pub.status === "en_validation")
      return (
        <Button variant="primary" icon={Hourglass} disabled>
          En attente de validation
        </Button>
      );
    if (pub.status === "valide")
      return (
        <Button variant="primary" icon={pub.mode === "date" ? CalendarDays : Globe} disabled={blocked || pub.mode === "brouillon"} onClick={() => publish({ teachers: staff.size, groups: c.groupIds.length })}>
          {pub.mode === "date" ? "Programmer la publication" : "Publier maintenant"}
        </Button>
      );
    return (
      <Button variant="primary" iconRight={ArrowRight} onClick={() => router.push("/exploitation/suivi/")}>
        Passer au suivi quotidien
      </Button>
    );
  })();

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader icon={CalendarDays} title="Validation et publication des emplois du temps" subtitle="Validez la proposition retenue, obtenez les approbations et publiez l'emploi du temps auprès des enseignants et des étudiants." />
      <PlanStepper current={3} />
      <Card className="px-4 py-3">
        <CampaignChips extra={<Badge tone={STATUS_BADGE[pub.status].tone} icon={CircleCheck}>{STATUS_BADGE[pub.status].label}</Badge>} />
      </Card>

      {pub.status === "publie" && (
        <Callout tone="green" icon={Globe} title={pub.mode === "date" ? `Publication programmée le ${formatDate(pub.date)} à ${pub.time}` : `Version ${version.id} publiée`}>
          L&apos;emploi du temps est désormais en lecture seule. Toute modification créera une nouvelle version (v{Math.max(...versions.map((v) => v.n)) + 1}), soumise au même circuit. Aucune notification réelle n&apos;a été envoyée : voir le journal ci-contre.
        </Callout>
      )}

      <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_400px]">
        <Card className="min-w-0">
          <Tabs
            className="px-4"
            label="Sections"
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "validation", label: "Validation et publication", icon: ShieldCheck },
              { id: "versions", label: "Versions & historique", icon: Clock },
              { id: "diff", label: "Différences", icon: GitCompare },
            ]}
          />

          {tab === "validation" && (
            <div className="space-y-5 p-5">
              <section aria-labelledby="s1" className="rounded-xl border border-line p-4">
                <h2 id="s1" className="flex items-center gap-2.5 font-bold text-ink">
                  <SectionNumber n={1} /> <Trophy aria-hidden className="size-5 text-brand-600" /> Proposition à valider
                </h2>
                <div className="mt-3 grid items-center gap-4 md:grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,0.6fr))_auto]">
                  <div className="flex items-start gap-3 rounded-xl bg-emerald-50 p-3">
                    <Trophy aria-hidden className="mt-0.5 size-6 shrink-0 text-emerald-600" />
                    <div>
                      <p className="flex flex-wrap items-center gap-2 font-bold text-ink">
                        {prop.name} <Badge tone="green">{prop.badge}</Badge>
                      </p>
                      <p className="mt-0.5 text-[13px] text-muted">
                        Version {version.id} · {version.at}
                        <br />
                        Par le moteur de planification (simulé)
                      </p>
                    </div>
                  </div>
                  <Metric icon={Target} value={`${prop.quality} %`} label="Qualité globale" />
                  <Metric icon={Layers} value={`${prop.conflicts ? 98 : 100} %`} label="Heures planifiées" />
                  <Metric icon={TriangleAlert} value={String(prop.conflicts)} label="Conflit" warn={prop.conflicts > 0} />
                  <Link href="/planification/propositions/" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-brand-200 px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50">
                    <CalendarDays aria-hidden className="size-4" />
                    Voir le planning
                  </Link>
                </div>
              </section>

              <section aria-labelledby="s2" className="rounded-xl border border-line p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 id="s2" className="flex items-center gap-2.5 font-bold text-ink">
                    <SectionNumber n={2} /> Circuit de validation
                  </h2>
                  <span className="text-[13px] text-muted">Validation requise avant publication</span>
                </div>
                <div className="mt-3 flex flex-col gap-2 lg:flex-row lg:items-stretch">
                  {step("Planificateur", "Vous · 04 nov. 2026 – 11:02", "valide-auto", UserRound)}
                  <ArrowRight aria-hidden className="hidden size-5 shrink-0 self-center text-muted lg:block" />
                  {step("Responsable pédagogique", "Pr. Jean Kameni", pub.status === "brouillon" ? "attente" : pub.rp, UserRound, pub.status === "en_validation" && pub.rp === "attente")}
                  <ArrowRight aria-hidden className="hidden size-5 shrink-0 self-center text-muted lg:block" />
                  {step("Direction académique", "Dr. Hélène Abega", pub.status === "brouillon" ? "attente" : pub.da, Hourglass, pub.status === "en_validation" && pub.rp === "valide" && pub.da === "attente")}
                  <ArrowRight aria-hidden className="hidden size-5 shrink-0 self-center text-muted lg:block" />
                  {step("Direction générale", "Patrick Bika", "optionnel", Lock)}
                </div>

                {pub.status === "brouillon" && (
                  <p className="mt-3 flex gap-2 text-sm text-muted">
                    <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
                    Soumettez la proposition : le responsable pédagogique recevra une demande de validation (simulée).
                  </p>
                )}
                {pub.status === "en_validation" && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-brand-200 bg-brand-50/50 p-3">
                    <p className="text-sm text-ink">
                      <strong>Simulation :</strong> décision {pub.rp === "attente" ? "du responsable pédagogique" : "de la direction académique"}.
                    </p>
                    <div className="flex gap-2">
                      <Button size="sm" variant="danger" icon={MessageSquareWarning} onClick={() => setRejecting(pub.rp === "attente" ? "rp" : "da")}>
                        Demander des corrections
                      </Button>
                      <Button size="sm" variant="success" icon={CircleCheck} onClick={() => decide(pub.rp === "attente" ? "rp" : "da", true)}>
                        Approuver
                      </Button>
                    </div>
                  </div>
                )}
                {pub.status === "corrections" && (
                  <Callout tone="red" icon={MessageSquareWarning} title="Corrections demandées" className="mt-3">
                    « {pub.comment} » — ajustez la proposition si besoin, puis resoumettez-la.
                  </Callout>
                )}
              </section>

              <section aria-labelledby="s3" className="rounded-xl border border-line p-4">
                <h2 id="s3" className="flex items-center gap-2.5 font-bold text-ink">
                  <SectionNumber n={3} /> <Users aria-hidden className="size-5 text-brand-600" /> Récapitulatif avant publication
                </h2>
                <div className="mt-3 grid gap-4 md:grid-cols-2">
                  <dl className="divide-y divide-line text-sm">
                    {[
                      [BookOpen, "Filières concernées", sum.filieres.length ? sum.scopeLabel.replace(/\s\(.*?\)/g, "") : "—"],
                      [Layers, "Niveaux", sum.levels.map((l) => l.label).join(", ") || "—"],
                      [Users, "Groupes", `${c.groupIds.length} groupes`],
                      [CalendarDays, "Période", `${formatDate(c.start)} – ${formatDate(c.end)} (${weeks} semaines)`],
                    ].map(([I, k, v]) => {
                      const Icon = I as typeof Users;
                      return (
                        <div key={k as string} className="flex items-center gap-3 py-2.5">
                          <Icon aria-hidden className="size-4 text-muted" />
                          <dt className="w-36 shrink-0 font-semibold text-ink">{k as string}</dt>
                          <dd className="text-ink">{v as string}</dd>
                        </div>
                      );
                    })}
                  </dl>
                  <div className={cn("rounded-xl p-4", prop.conflicts ? "bg-amber-50" : "bg-emerald-50")}>
                    <CheckList
                      tone={prop.conflicts ? "orange" : "green"}
                      items={[
                        `${courses.size} matières planifiées`,
                        `${hours} h / ${hours} h de séances hebdomadaires placées`,
                        `${staff.size} enseignants mobilisés`,
                        `${rooms.size} salles utilisées`,
                        prop.conflicts ? `${prop.conflicts} conflit à arbitrer` : "Aucun conflit détecté",
                      ]}
                    />
                    {prop.conflicts > 0 && (
                      <div className="mt-3 border-t border-amber-200 pt-3">
                        <Checkbox checked={derogation} onChange={setDerogation} label="Publier malgré le conflit (dérogation tracée dans le journal)" />
                      </div>
                    )}
                  </div>
                </div>
              </section>

              <section aria-labelledby="s4" className="rounded-xl border border-line p-4">
                <h2 id="s4" className="flex items-center gap-2.5 font-bold text-ink">
                  <SectionNumber n={4} /> Mode de publication
                </h2>
                <div className="mt-3 grid gap-3 md:grid-cols-3">
                  {(
                    [
                      ["maintenant", Globe, "Publier maintenant", "Rendre l'emploi du temps disponible pour tous les concernés"],
                      ["date", CalendarDays, "Publier à une date", "Choisir une date et une heure de publication"],
                      ["brouillon", FileText, "Enregistrer en brouillon", "Conserver cette version sans la publier"],
                    ] as const
                  ).map(([id, Icon, title, sub]) => (
                    <label key={id} className={cn("flex cursor-pointer gap-3 rounded-xl border p-3", pub.mode === id ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600" : "border-line hover:border-brand-200")}>
                      <Icon aria-hidden className="mt-0.5 size-6 shrink-0 text-ink" />
                      <span className="flex-1">
                        <span className="block text-sm font-bold text-ink">{title}</span>
                        <span className="block text-[13px] text-muted">{sub}</span>
                      </span>
                      <input type="radio" name="mode" checked={pub.mode === id} disabled={pub.status === "publie"} onChange={() => updatePublication({ mode: id })} className="mt-1 size-4 accent-brand-600" />
                    </label>
                  ))}
                </div>
                {pub.mode === "date" && (
                  <div className="mt-3 grid max-w-md grid-cols-2 gap-3">
                    <Field label="Date" htmlFor="pub-date">
                      <input id="pub-date" type="date" className={inputClass} value={pub.date} onChange={(e) => updatePublication({ date: e.target.value })} />
                    </Field>
                    <Field label="Heure" htmlFor="pub-time">
                      <input id="pub-time" type="time" className={inputClass} value={pub.time} onChange={(e) => updatePublication({ time: e.target.value })} />
                    </Field>
                  </div>
                )}
                {pub.mode === "brouillon" && pub.status === "valide" && <p className="mt-3 text-sm text-muted">En mode brouillon, utilisez « Enregistrer comme version » : rien n&apos;est publié.</p>}
                {blocked && pub.status === "valide" && <p className="mt-3 text-[13px] font-medium text-red-700">Publication bloquée : un conflit subsiste. Cochez la dérogation ou choisissez une autre proposition.</p>}
              </section>
            </div>
          )}

          {tab === "versions" && (
            <ul className="divide-y divide-line">
              {versions.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                  <span className={cn("inline-flex size-11 items-center justify-center rounded-lg text-sm font-extrabold", v.id === currentVersion ? "bg-brand-600 text-white" : "bg-surface text-ink")}>{v.id}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">{v.label}</p>
                    <p className="text-[13px] text-muted">
                      {v.at} · Qualité : {v.quality} %
                    </p>
                  </div>
                  {v.id === currentVersion ? <Badge tone="green">Actuelle</Badge> : <Button size="sm" icon={RotateCcw} disabled={pub.status === "publie"} onClick={() => restoreVersion(v.id)}>Restaurer</Button>}
                </li>
              ))}
            </ul>
          )}

          {tab === "diff" && (
            <div className="space-y-4 p-5">
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className="font-semibold text-ink">Comparer la proposition {propId} avec :</span>
                {PROPOSITIONS.filter((p) => p.id !== propId).map((p) => (
                  <label key={p.id} className="flex cursor-pointer items-center gap-2">
                    <input type="radio" name="cmp" checked={compareWith === p.id} onChange={() => setCompareWith(p.id)} className="size-4 accent-brand-600" />
                    {p.name}
                  </label>
                ))}
              </div>
              {diff.length === 0 ? (
                <p className="text-sm text-muted">Aucune séance déplacée entre ces deux propositions pour {GROUPS_CAL[0]}.</p>
              ) : (
                <ul className="divide-y divide-line rounded-xl border border-line text-sm">
                  {diff.map((d) => (
                    <li key={d} className="flex items-center gap-2 px-4 py-3">
                      <CircleDot aria-hidden className="size-4 shrink-0 text-brand-600" />
                      {d}
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-[13px] text-muted">Différences calculées sur le groupe {GROUPS_CAL[0]}, semaine type.</p>
            </div>
          )}
        </Card>

        <aside className="grid content-start gap-5 md:grid-cols-2 2xl:grid-cols-1">
          <Card>
            <CardHeader icon={Clock} title="Versions de l'emploi du temps" />
            <ul className="space-y-2 p-4">
              {versions.slice(0, 4).map((v) => (
                <li key={v.id} className={cn("flex items-center gap-3 rounded-xl border px-3 py-2.5", v.id === currentVersion ? "border-brand-200 bg-brand-50" : "border-line")}>
                  <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-white text-sm font-extrabold text-brand-700 ring-1 ring-line">{v.id}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-ink">{v.label}</span>
                    <span className="block text-xs text-muted">
                      {v.at} · Qualité : {v.quality} %
                    </span>
                  </span>
                  {v.id === currentVersion && <Badge tone="green">Actuelle</Badge>}
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader icon={Bell} title="Notifications à l'issue de la publication" />
            <div className="space-y-3 p-5">
              <Checkbox checked={pub.notify.ens} onChange={(v) => updatePublication({ notify: { ...pub.notify, ens: v } })} label="Informer les enseignants" />
              <Checkbox checked={pub.notify.etu} onChange={(v) => updatePublication({ notify: { ...pub.notify, etu: v } })} label="Informer les étudiants (par classe/groupe)" />
              <Checkbox checked={pub.notify.resume} onChange={(v) => updatePublication({ notify: { ...pub.notify, resume: v } })} label="Envoyer un résumé des changements" />
              <p className="text-xs text-muted">Simulation : aucun courriel ni SMS réel n&apos;est envoyé.</p>
            </div>
          </Card>
          <Callout tone="blue" icon={Info} title="Et après la publication ?">
            <CheckList
              items={[
                "L'emploi du temps sera accessible dans l'espace enseignant et étudiant.",
                "Toute modification créera une nouvelle version (historique conservé).",
                "En cas d'ajustement, les personnes concernées seront notifiées.",
              ]}
            />
          </Callout>
          {pub.log.length > 0 && (
            <Card className="md:col-span-2 2xl:col-span-1">
              <CardHeader icon={FileText} title="Journal (notifications simulées)" />
              <ol className="space-y-2 p-5 text-sm">
                {pub.log.map((l) => (
                  <li key={l.id} className="flex gap-3">
                    <span className="w-12 shrink-0 font-mono text-xs text-muted">{l.at}</span>
                    <span className="text-ink">{l.text}</span>
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </aside>
      </div>

      <ActionBar
        left={
          <Button icon={ArrowLeft} onClick={() => router.push("/planification/propositions/")}>
            Retour aux propositions
          </Button>
        }
        right={
          <>
            <Button icon={Save} disabled={pub.status === "publie"} onClick={saveVersion}>
              Enregistrer comme version
            </Button>
            {primary}
          </>
        }
      />

      {rejecting && <RejectModal role={rejecting} onClose={() => setRejecting(null)} />}
    </div>
  );
}

function Metric({ icon: Icon, value, label, warn }: { icon: typeof Target; value: string; label: string; warn?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <Icon aria-hidden className={cn("size-6", warn ? "text-amber-600" : "text-brand-600")} />
      <div>
        <p className={cn("text-xl font-extrabold leading-none", warn ? "text-amber-700" : "text-ink")}>{value}</p>
        <p className="mt-0.5 text-xs text-muted">{label}</p>
      </div>
    </div>
  );
}

function RejectModal({ role, onClose }: { role: "rp" | "da"; onClose: () => void }) {
  const [comment, setComment] = useState("");
  const [err, setErr] = useState("");
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Demander des corrections"
      description={role === "rp" ? "Au nom du responsable pédagogique (simulation)." : "Au nom de la direction académique (simulation)."}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="danger"
            icon={MessageSquareWarning}
            onClick={() => {
              if (comment.trim().length < 5) return setErr("Expliquez la correction attendue (5 caractères minimum).");
              decide(role, false, comment.trim());
              onClose();
            }}
          >
            Envoyer la demande
          </Button>
        </>
      }
    >
      <Field label="Motif" required htmlFor="rej" error={err}>
        <textarea id="rej" rows={4} autoFocus className={inputClass} placeholder="Ex. : éviter deux TP consécutifs le jeudi pour L2-GL-TD1." value={comment} onChange={(e) => setComment(e.target.value)} />
      </Field>
    </Modal>
  );
}
