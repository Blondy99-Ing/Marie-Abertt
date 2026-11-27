"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarCheck,
  ChevronUp,
  CircleCheck,
  CircleX,
  ExternalLink,
  Info,
  Layers,
  Lightbulb,
  Pencil,
  Play,
  Save,
  TriangleAlert,
  Users,
  Wrench,
  Building2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { campaignSummary } from "@/lib/campaign";
import { BASE_COVERAGE, COVERAGE_LABELS, DIAG_ISSUES, type CoverageKey, type DiagIssue, type IssueLevel } from "@/lib/data";
import { formatDate } from "@/lib/format";
import { resolveIssue, showToast, useStore } from "@/lib/store";
import { ActionBar, Button, Callout, Card, CardHeader, CheckList, Gauge, Modal, PageHeader, ProgressBar } from "@/components/ui";
import { PlanStepper } from "./steppers";

const LEVELS: Record<IssueLevel, { label: string; sub: string; tone: string; head: string; icon: typeof CircleX }> = {
  bloquant: { label: "Bloquants", sub: "Empêchent la génération", tone: "text-red-700", head: "bg-red-50 border-red-200", icon: CircleX },
  completer: { label: "À compléter", sub: "Recommandé pour un meilleur résultat", tone: "text-amber-800", head: "bg-amber-50 border-amber-200", icon: TriangleAlert },
  verifier: { label: "À vérifier", sub: "À confirmer avant de générer", tone: "text-brand-700", head: "bg-brand-50 border-brand-200", icon: Info },
};
const WEIGHT: Record<IssueLevel, number> = { bloquant: 3.5, completer: 0.6, verifier: 0.25 };
const COV_ICON: Record<CoverageKey, typeof Users> = { teachers: Users, volumes: Layers, groups: Users, rooms: Building2 };

export function DiagnosticScreen() {
  const router = useRouter();
  const resolved = useStore((s) => s.diagResolved);
  const c = useStore((s) => s.campaign);
  const subjects = useStore((s) => s.subjects);
  const assignments = useStore((s) => s.assignments);
  const teachers = useStore((s) => s.teachers);
  const sum = campaignSummary(c, subjects, assignments, teachers);
  const [collapsed, setCollapsed] = useState<IssueLevel[]>([]);
  const [fixing, setFixing] = useState<DiagIssue | null>(null);
  const [generating, setGenerating] = useState(false);

  const open = DIAG_ISSUES.filter((i) => !resolved.includes(i.id));
  const count = (l: IssueLevel) => open.filter((i) => i.level === l).length;
  // Arrondi inférieur : 100 % n'apparaît que lorsqu'il ne reste vraiment plus rien à vérifier.
  const score = Math.floor(100 - (["bloquant", "completer", "verifier"] as IssueLevel[]).reduce((n, l) => n + count(l) * WEIGHT[l], 0));
  const coverage = Object.fromEntries(
    (Object.keys(BASE_COVERAGE) as CoverageKey[]).map((k) => [
      k,
      Math.min(100, BASE_COVERAGE[k] + DIAG_ISSUES.filter((i) => resolved.includes(i.id) && i.impact?.key === k).reduce((n, i) => n + (i.impact?.delta ?? 0), 0)),
    ]),
  ) as Record<CoverageKey, number>;
  const blockers = count("bloquant");
  const fixable = count("bloquant") + count("completer");

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <PageHeader icon={CalendarCheck} title="Planification des emplois du temps" subtitle="Vérifiez la cohérence des données et corrigez les anomalies avant de générer les emplois du temps." />
      <PlanStepper current={1} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex gap-3">
            <CalendarCheck aria-hidden className="mt-0.5 size-7 shrink-0 text-brand-600" />
            <div>
              <h2 className="text-lg font-bold text-ink">Diagnostic de la campagne</h2>
              <p className="max-w-md text-sm text-muted">Détectez et corrigez les problèmes qui peuvent empêcher une planification optimale.</p>
            </div>
          </div>
          <Gauge value={score} caption={blockers ? "Bloquants à lever" : "Prêt pour la génération"} />
        </Card>
        <Card className="flex items-center gap-4 p-5">
          <CalendarCheck aria-hidden className="size-8 shrink-0 text-brand-600" />
          <div className="min-w-0 text-sm">
            <p className="font-bold text-ink">{c.name}</p>
            <p className="mt-1 text-muted">
              Douala · {sum.scopeLabel || "aucun périmètre"} · Période : {formatDate(c.start)} – {formatDate(c.end)}
            </p>
            <Link href="/planification/campagne/" className="mt-1 inline-flex min-h-8 items-center gap-1 text-[13px] font-semibold text-brand-700 hover:underline">
              <Pencil aria-hidden className="size-3.5" /> Modifier les paramètres
            </Link>
          </div>
        </Card>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Pill tone="red" icon={CircleX} n={blockers} label="Bloquants" sub="(à corriger obligatoirement)" />
        <Pill tone="orange" icon={TriangleAlert} n={count("completer")} label="À compléter" sub="(recommandé)" />
        <Pill tone="blue" icon={Info} n={count("verifier")} label="À vérifier" sub="(informations à confirmer)" />
        <Pill tone="green" icon={CircleCheck} n={`${score} %`} label="Taux de planification estimé" />
      </div>

      <div className="grid gap-5 2xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader
            icon={CalendarCheck}
            title={`Détail des problèmes détectés (${open.length})`}
            right={
              <Button size="sm" variant="ghost" onClick={() => setCollapsed(collapsed.length ? [] : ["bloquant", "completer", "verifier"])}>
                {collapsed.length ? "Tout déplier" : "Tout replier"}
              </Button>
            }
          />
          <div className="space-y-3 p-4">
            {open.length === 0 && (
              <Callout tone="green" icon={CircleCheck} title="Aucun problème restant">
                Toutes les anomalies ont été corrigées. Vous pouvez générer les propositions d&apos;emploi du temps.
              </Callout>
            )}
            {(["bloquant", "completer", "verifier"] as IssueLevel[]).map((l) => {
              const list = open.filter((i) => i.level === l);
              if (list.length === 0) return null;
              const L = LEVELS[l];
              const isCol = collapsed.includes(l);
              return (
                <section key={l} className="overflow-hidden rounded-xl border border-line">
                  <button
                    type="button"
                    aria-expanded={!isCol}
                    onClick={() => setCollapsed(isCol ? collapsed.filter((x) => x !== l) : [...collapsed, l])}
                    className={cn("flex w-full cursor-pointer items-center gap-2 border-b px-4 py-2.5 text-left", L.head)}
                  >
                    <L.icon aria-hidden className={cn("size-5", L.tone)} />
                    <span className={cn("flex-1 font-bold", L.tone)}>
                      {L.label} ({list.length}) – <span className="font-semibold">{L.sub}</span>
                    </span>
                    <ChevronUp aria-hidden className={cn("size-4 transition-transform", isCol && "rotate-180")} />
                  </button>
                  {!isCol && (
                    <ul className="divide-y divide-line">
                      {list.map((i) => (
                        <li key={i.id} className="grid items-center gap-3 px-4 py-3 md:grid-cols-[minmax(0,1fr)_auto_auto]">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-ink">{i.title}</p>
                            <p className="text-[13px] text-muted">{i.detail}</p>
                          </div>
                          <span className={cn("w-fit rounded-md px-2 py-0.5 text-xs font-semibold", l === "bloquant" ? "bg-red-50 text-red-700" : l === "completer" ? "bg-amber-50 text-amber-800" : "bg-brand-50 text-brand-700")}>{i.tag}</span>
                          <Button size="sm" icon={Pencil} onClick={() => setFixing(i)}>
                            {i.action}
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader icon={CalendarCheck} title="Impact sur la planification" />
            <table className="w-full text-sm">
              <thead className="bg-surface text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th scope="col" className="px-5 py-2.5 font-semibold">Élément</th>
                  <th scope="col" className="px-5 py-2.5 font-semibold">Couverture</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(Object.keys(coverage) as CoverageKey[]).map((k) => {
                  const I = COV_ICON[k];
                  return (
                    <tr key={k}>
                      <th scope="row" className="px-5 py-3 text-left font-normal text-ink">
                        <span className="flex items-center gap-2">
                          <I aria-hidden className="size-4 text-muted" />
                          {COVERAGE_LABELS[k]}
                        </span>
                      </th>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <span className="w-10 text-right font-bold text-emerald-700">{coverage[k]} %</span>
                          <ProgressBar value={coverage[k]} label={COVERAGE_LABELS[k]} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
          <Callout tone="green" icon={Lightbulb} title="Recommandations">
            <CheckList
              items={[
                blockers ? `Corrigez les ${blockers} bloquant${blockers > 1 ? "s" : ""} pour pouvoir générer un emploi du temps.` : "Les bloquants sont levés : la génération est possible.",
                count("completer") ? `Complétez les ${count("completer")} éléments recommandés pour améliorer la qualité du planning.` : "Les éléments recommandés sont complets.",
                "Vous pouvez générer un brouillon même si des éléments « À vérifier » subsistent.",
              ]}
            />
          </Callout>
          <Callout tone="blue" icon={Info} title="Rappel">
            La génération prend en compte toutes les contraintes (enseignants, salles, groupes, volumes) et applique vos règles de priorisation. Dans ce prototype, elle est <strong>simulée</strong> : les propositions sont
            préparées à l&apos;avance et ne prouvent aucune optimalité.
          </Callout>
        </div>
      </div>

      <ActionBar
        left={
          <Button icon={ArrowLeft} onClick={() => router.push("/planification/campagne/")}>
            Retour aux paramètres
          </Button>
        }
        right={
          <>
            <Button
              icon={Save}
              onClick={() => {
                showToast("Diagnostic enregistré. Reprenez-le quand vous voulez.");
                router.push("/");
              }}
            >
              Enregistrer et quitter
            </Button>
            <Button
              variant="soft"
              icon={Wrench}
              disabled={fixable === 0}
              onClick={() => {
                DIAG_ISSUES.filter((i) => i.level !== "verifier" && !resolved.includes(i.id)).forEach((i) => resolveIssue(i.id));
                showToast(`${fixable} problème(s) corrigé(s). Les écrans concernés sont à jour.`);
              }}
            >
              Résoudre les problèmes ({fixable})
            </Button>
            <Button variant="primary" icon={Play} iconRight={ArrowRight} disabled={blockers > 0} onClick={() => setGenerating(true)} aria-describedby={blockers ? "gen-why" : undefined}>
              Générer un brouillon
            </Button>
            {blockers > 0 && (
              <span id="gen-why" className="sr-only">
                Corrigez d&apos;abord les problèmes bloquants.
              </span>
            )}
          </>
        }
      />

      {fixing && (
        <Modal
          open
          onClose={() => setFixing(null)}
          size="sm"
          title={`${fixing.action} — ${fixing.title}`}
          footer={
            <>
              {fixing.link && (
                <Link href={fixing.link.href} className="mr-auto inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline">
                  <ExternalLink aria-hidden className="size-4" />
                  {fixing.link.label}
                </Link>
              )}
              <Button onClick={() => setFixing(null)}>Annuler</Button>
              <Button
                variant="primary"
                icon={CircleCheck}
                onClick={() => {
                  resolveIssue(fixing.id);
                  showToast(`« ${fixing.title} » corrigé.`);
                  setFixing(null);
                }}
              >
                Appliquer la correction
              </Button>
            </>
          }
        >
          <div className="space-y-3 text-sm">
            <p className="text-muted">{fixing.detail}</p>
            <div className="rounded-lg bg-surface p-3">
              <p className="font-semibold text-ink">Ce que fait la correction</p>
              <p className="mt-1 text-ink">{fixing.fix}</p>
            </div>
          </div>
        </Modal>
      )}

      {generating && <GenerationModal onDone={() => router.push("/planification/propositions/")} onClose={() => setGenerating(false)} />}
    </div>
  );
}

function Pill({ tone, icon: Icon, n, label, sub }: { tone: "red" | "orange" | "blue" | "green"; icon: typeof Info; n: number | string; label: string; sub?: string }) {
  const t = { red: "border-red-200 bg-red-50 text-red-700", orange: "border-amber-200 bg-amber-50 text-amber-800", blue: "border-brand-200 bg-brand-50 text-brand-700", green: "border-emerald-200 bg-emerald-50 text-emerald-700" }[tone];
  return (
    <div className={cn("flex items-center gap-3 rounded-xl border px-4 py-3", t)}>
      <Icon aria-hidden className="size-7 shrink-0" />
      <span className="text-2xl font-extrabold">{n}</span>
      <span className="text-sm">
        <span className="block font-bold text-ink">{label}</span>
        {sub && <span className="block text-xs text-muted">{sub}</span>}
      </span>
    </div>
  );
}

const PHASES = ["Analyse des contraintes", "Placement des séances", "Prise en compte des préférences", "Contrôle des conflits", "Préparation des 3 propositions"];

function GenerationModal({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const [p, setP] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setP((x) => Math.min(100, x + 4)), 90);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (p >= 100) {
      const t = setTimeout(onDone, 500);
      return () => clearTimeout(t);
    }
  }, [p, onDone]);
  const phase = Math.min(PHASES.length - 1, Math.floor((p / 100) * PHASES.length));
  return (
    <Modal open onClose={onClose} size="sm" title="Génération en cours (simulée)" description="Les propositions affichées ensuite sont des données de démonstration.">
      <div className="space-y-4" role="status" aria-live="polite">
        <div className="flex items-center gap-3">
          <ProgressBar value={p} tone="blue" label="Avancement de la génération" />
          <span className="w-12 text-right text-sm font-bold text-ink">{p} %</span>
        </div>
        <ol className="space-y-2 text-sm">
          {PHASES.map((ph, i) => (
            <li key={ph} className={cn("flex items-center gap-2", i < phase || p >= 100 ? "text-emerald-700" : i === phase ? "font-semibold text-ink" : "text-muted")}>
              {i < phase || p >= 100 ? <CircleCheck aria-hidden className="size-4" /> : <BookOpen aria-hidden className="size-4" />}
              {ph}
            </li>
          ))}
        </ol>
      </div>
    </Modal>
  );
}
