"use client";

import Link from "next/link";
import { ArrowRight, CircleCheck, Circle, PlayCircle } from "lucide-react";
import { cn } from "@/lib/cn";
import { PHASES, findScreen } from "@/lib/journey";
import { useProgress } from "@/lib/progress";
import { useStore } from "@/lib/store";
import { ButtonLink, Card, ProgressBar } from "@/components/ui";

/** Liste des jalons de la simulation, groupés par phase, avec « Reprendre ». */
export function ProgressPanel() {
  const list = useProgress();
  const lastPath = useStore((s) => s.lastPath);
  const done = list.filter((m) => m.done).length;
  const next = list.find((m) => !m.done);
  const pct = Math.round((done / list.length) * 100);
  const last = lastPath ? findScreen(lastPath.split("?")[0]) : undefined;

  return (
    <section id="progression" aria-labelledby="progression-titre" className="scroll-mt-24">
      <Card className="overflow-hidden">
        <div className="grid gap-5 border-b border-line p-5 md:grid-cols-[1fr_auto] md:items-center">
          <div>
            <h2 id="progression-titre" className="text-lg font-bold text-ink">
              Progression de la simulation
            </h2>
            <p className="mt-1 text-sm text-muted">
              {done === list.length
                ? "Toutes les étapes sont accomplies : l'emploi du temps est configuré, planifié, publié et exploité."
                : `${done} étape${done > 1 ? "s" : ""} accomplie${done > 1 ? "s" : ""} sur ${list.length}. Vos saisies sont enregistrées dans ce navigateur.`}
            </p>
            <div className="mt-3 flex max-w-md items-center gap-3">
              <ProgressBar value={pct} label="Progression de la simulation" />
              <span className="shrink-0 whitespace-nowrap text-sm font-bold text-ink">{pct} %</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {last && lastPath && (
              <ButtonLink href={lastPath} icon={PlayCircle}>
                Reprendre : {last.title}
              </ButtonLink>
            )}
            {next && (
              <ButtonLink href={next.href} variant="primary" iconRight={ArrowRight}>
                Étape suivante
              </ButtonLink>
            )}
          </div>
        </div>
        <div className="grid divide-y divide-line md:grid-cols-2 md:divide-x md:divide-y-0 2xl:grid-cols-4">
          {PHASES.map((phase) => {
            const items = list.filter((m) => m.phase === phase.id);
            return (
              <div key={phase.id} className="p-4">
                <p className="px-1 text-xs font-semibold uppercase tracking-wider text-muted">{phase.label}</p>
                <ol className="mt-2 space-y-1">
                  {items.map((m) => {
                    const isNext = m.id === next?.id;
                    return (
                      <li key={m.id}>
                        <Link
                          href={m.href}
                          className={cn(
                            "flex items-start gap-2.5 rounded-lg px-2 py-2 hover:bg-brand-50",
                            isNext && "bg-brand-50 ring-1 ring-brand-200",
                          )}
                        >
                          {m.done ? (
                            <CircleCheck aria-hidden className="mt-0.5 size-[18px] shrink-0 text-emerald-600" />
                          ) : (
                            <Circle aria-hidden className={cn("mt-0.5 size-[18px] shrink-0", isNext ? "text-brand-600" : "text-slate-300")} />
                          )}
                          <span className="min-w-0">
                            <span className={cn("block text-sm font-semibold", m.done ? "text-ink" : "text-ink")}>
                              {m.label}
                              <span className="sr-only">{m.done ? " (accomplie)" : " (à faire)"}</span>
                            </span>
                            <span className="block text-xs text-muted">{m.done ? (m.at ? `Fait à ${m.at}` : "Fait") : m.hint}</span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              </div>
            );
          })}
        </div>
      </Card>
    </section>
  );
}
