"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Images, MonitorPlay, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { ALL_MOCKUPS, PHASES, type PhaseId } from "@/lib/journey";
import { Button, ButtonLink, Callout, Modal, PageHeader } from "@/components/ui";

export function MockupGallery() {
  const [phase, setPhase] = useState<PhaseId | "all">("all");
  const [open, setOpen] = useState<number | null>(null);
  const list = useMemo(() => (phase === "all" ? ALL_MOCKUPS : ALL_MOCKUPS.filter((m) => m.screen.phase === phase)), [phase]);
  const current = open === null ? null : list[open];

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setOpen((i) => (i === null ? i : Math.min(list.length - 1, i + 1)));
      if (e.key === "ArrowLeft") setOpen((i) => (i === null ? i : Math.max(0, i - 1)));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, list.length]);

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        icon={Images}
        title="Maquettes d'origine"
        subtitle={`Les ${ALL_MOCKUPS.length} maquettes du dossier MAQUETTE/, dans l'ordre du parcours. Chacune ouvre l'écran qui la reproduit.`}
      />

      <Callout tone="orange" icon={TriangleAlert} title="Deux fichiers du dossier ne sont pas repris">
        « Assistant de configuration académique structurée.png » contient du texte illisible (généré automatiquement), et
        « Configuration pédagogique EduPlan en français (1).png » est un doublon exact de sa version sans « (1) ».
      </Callout>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer par phase">
        {[{ id: "all" as const, label: "Toutes" }, ...PHASES.map((p) => ({ id: p.id, label: p.label }))].map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={phase === p.id}
            onClick={() => setPhase(p.id)}
            className={cn(
              "min-h-10 cursor-pointer rounded-full border px-4 text-sm font-semibold transition-colors",
              phase === p.id ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-white text-ink hover:border-brand-200",
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {list.map((m, i) => (
          <li key={m.slug} className="overflow-hidden rounded-xl border border-line bg-white shadow-card">
            <button type="button" onClick={() => setOpen(i)} className="block w-full cursor-zoom-in overflow-hidden bg-surface" aria-label={`Agrandir la maquette « ${m.title} »`}>
              <Image src={`/maquettes/${m.slug}.webp`} alt="" width={1672} height={941} className="aspect-[16/10] h-auto w-full object-cover object-top transition-transform duration-300 hover:scale-[1.02]" />
            </button>
            <div className="space-y-1 px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">{PHASES.find((p) => p.id === m.screen.phase)!.label}</p>
              <h2 className="text-sm font-bold text-ink">{m.title}</h2>
              <p className="truncate text-xs text-muted" title={m.source}>
                {m.source}
              </p>
              <Link href={m.screen.href} className="inline-flex min-h-9 items-center gap-1.5 text-[13px] font-semibold text-brand-700 hover:underline">
                <MonitorPlay aria-hidden className="size-4" />
                Ouvrir l&apos;écran reproduit
              </Link>
            </div>
          </li>
        ))}
      </ul>

      <Modal
        open={current !== null}
        onClose={() => setOpen(null)}
        size="xl"
        title={current?.title ?? ""}
        description={current ? `${open! + 1} / ${list.length} · MAQUETTE/${current.source}` : undefined}
        footer={
          current && (
            <>
              <Button icon={ArrowLeft} disabled={open === 0} onClick={() => setOpen((i) => Math.max(0, (i ?? 0) - 1))}>
                Précédente
              </Button>
              <Button iconRight={ArrowRight} disabled={open === list.length - 1} onClick={() => setOpen((i) => Math.min(list.length - 1, (i ?? 0) + 1))}>
                Suivante
              </Button>
              <ButtonLink href={current.screen.href} variant="primary" icon={MonitorPlay}>
                Ouvrir l&apos;écran reproduit
              </ButtonLink>
            </>
          )
        }
      >
        {current && <Image src={`/maquettes/${current.slug}.webp`} alt={`Maquette : ${current.title}`} width={1672} height={941} className="h-auto w-full rounded-lg border border-line" />}
      </Modal>
    </div>
  );
}
