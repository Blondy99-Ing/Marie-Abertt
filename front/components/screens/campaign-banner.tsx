"use client";

import { CalendarDays, Layers, MapPin } from "lucide-react";
import { campaignSummary } from "@/lib/campaign";
import { formatDate } from "@/lib/format";
import { useStore } from "@/lib/store";

export function CampaignChips({ extra }: { extra?: React.ReactNode }) {
  const c = useStore((s) => s.campaign);
  const subjects = useStore((s) => s.subjects);
  const assignments = useStore((s) => s.assignments);
  const teachers = useStore((s) => s.teachers);
  const sum = campaignSummary(c, subjects, assignments, teachers);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="flex items-center gap-2 font-bold text-ink">
        <CalendarDays aria-hidden className="size-5 text-brand-600" />
        Campagne : {c.name}
      </span>
      <Chip icon={MapPin}>Douala</Chip>
      <Chip icon={Layers}>{sum.scopeLabel || "Aucun périmètre"}</Chip>
      <Chip icon={CalendarDays}>
        {formatDate(c.start)} – {formatDate(c.end)}
      </Chip>
      {extra}
    </div>
  );
}

function Chip({ icon: Icon, children }: { icon: typeof MapPin; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1 text-[13px] font-medium text-ink">
      <Icon aria-hidden className="size-3.5 text-muted" />
      {children}
    </span>
  );
}
