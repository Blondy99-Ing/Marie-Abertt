"use client";

import Link from "next/link";
import { ArrowRight, CalendarRange, Images, Keyboard, MousePointerClick, RotateCcw, Settings, Sun, Users } from "lucide-react";
import { ButtonLink, Card } from "@/components/ui";
import { ResetButton } from "@/components/reset-button";
import { ALL_MOCKUPS, PHASES, SCREENS } from "@/lib/journey";
import { ProgressPanel } from "./progress-panel";

const PHASE_ICONS = { configuration: Settings, ressources: Users, planification: CalendarRange, exploitation: Sun } as const;

export function HomeScreen() {
  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-navy-950 px-6 py-8 text-white md:px-10 md:py-10">
        <div aria-hidden className="absolute -right-24 -top-24 size-80 rounded-full bg-brand-600/25 blur-3xl" />
        <div className="relative grid gap-8 lg:grid-cols-[1.4fr_1fr] lg:items-end">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-brand-200">Simulation statique · Institut Marie-Albert</p>
            <h1 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight md:text-[40px]">
              De la création de l&apos;établissement à la publication des emplois du temps.
            </h1>
            <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-navy-200">
              Les maquettes EduPlan, reconstruites écran par écran et reliées dans l&apos;ordre où un établissement les traverse.
              Chaque écran fonctionne : vos saisies se propagent aux écrans suivants et restent enregistrées dans ce navigateur,
              même après un rechargement.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <ButtonLink href={SCREENS[0].href} variant="primary" size="lg" iconRight={ArrowRight}>
                Démarrer le parcours
              </ButtonLink>
              <Link href="/maquettes/" className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-white/25 px-5 text-[15px] font-semibold text-white hover:bg-white/10">
                <Images aria-hidden className="size-4" />
                Voir les maquettes d&apos;origine
              </Link>
            </div>
          </div>
          <dl className="grid grid-cols-3 gap-3">
            {[
              { n: SCREENS.length, l: "écrans reliés" },
              { n: ALL_MOCKUPS.length, l: "maquettes couvertes" },
              { n: PHASES.length, l: "phases" },
            ].map((s) => (
              <div key={s.l} className="rounded-xl border border-white/10 bg-white/5 px-4 py-4">
                <dt className="sr-only">{s.l}</dt>
                <dd>
                  <span className="block text-3xl font-extrabold">{s.n}</span>
                  <span className="mt-1 block text-[13px] text-navy-200">{s.l}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <ProgressPanel />

      <section aria-labelledby="parcours-titre">
        <h2 id="parcours-titre" className="mb-3 text-lg font-bold text-ink">
          Le parcours, en quatre phases
        </h2>
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
          {PHASES.map((phase, pi) => {
            const Icon = PHASE_ICONS[phase.id];
            const screens = SCREENS.map((s, i) => ({ s, n: i + 1 })).filter(({ s }) => s.phase === phase.id);
            return (
              <Card key={phase.id} className="flex flex-col">
                <div className="border-b border-line px-5 py-4">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                      <Icon aria-hidden className="size-5" />
                    </span>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted">Phase {pi + 1}</p>
                      <h3 className="text-[15px] font-bold text-ink">{phase.label}</h3>
                    </div>
                  </div>
                  <p className="mt-3 text-[13px] leading-relaxed text-muted">{phase.description}</p>
                </div>
                <ol className="flex-1 divide-y divide-line">
                  {screens.map(({ s, n }) => (
                    <li key={s.href}>
                      <Link href={s.href} className="group flex items-start gap-3 px-5 py-3 transition-colors hover:bg-brand-50">
                        <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-surface text-xs font-bold text-muted group-hover:bg-brand-600 group-hover:text-white">
                          {n}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-ink">{s.title}</span>
                          <span className="mt-0.5 block text-xs text-muted">
                            {s.inferred ? "Écran déduit, sans maquette" : `${s.mockups.length} maquette${s.mockups.length > 1 ? "s" : ""}`}
                          </span>
                        </span>
                        <ArrowRight aria-hidden className="mt-1 size-4 shrink-0 text-muted opacity-0 transition-opacity group-hover:opacity-100" />
                      </Link>
                    </li>
                  ))}
                </ol>
              </Card>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="mode-emploi" className="grid gap-4 lg:grid-cols-3">
        <h2 id="mode-emploi" className="sr-only">
          Mode d&apos;emploi
        </h2>
        {[
          {
            icon: Keyboard,
            title: "Naviguer",
            text: "Les flèches en haut à droite passent à l'écran précédent ou suivant du parcours. Ctrl + K ouvre la recherche d'écran.",
          },
          {
            icon: Images,
            title: "Comparer à la maquette",
            text: "Le bouton « Voir la maquette » de chaque écran ouvre l'image d'origine correspondante, en taille réelle si besoin.",
          },
          {
            icon: MousePointerClick,
            title: "Tout est cliquable",
            text: "Ajouter une filière, créer des salles, corriger le diagnostic, valider la publication : les effets se retrouvent dans les écrans suivants.",
          },
        ].map((t) => (
          <Card key={t.title} as="div" className="flex gap-4 p-5">
            <t.icon aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-600" />
            <div>
              <h3 className="font-bold text-ink">{t.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">{t.text}</p>
            </div>
          </Card>
        ))}
      </section>

      <Card as="div" className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex gap-4">
          <RotateCcw aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-600" />
          <div>
            <h2 className="font-bold text-ink">Une simulation sans serveur</h2>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted">
              Aucune donnée ne quitte le navigateur. La simulation est enregistrée automatiquement (localStorage) : vous pouvez
              recharger, fermer l&apos;onglet et reprendre plus tard. Le menu sous votre nom permet de l&apos;exporter en JSON
              pour la rejouer sur un autre poste. Les notifications, connexions et générations sont simulées, et présentées
              comme telles.
            </p>
          </div>
        </div>
        <ResetButton />
      </Card>
    </div>
  );
}
