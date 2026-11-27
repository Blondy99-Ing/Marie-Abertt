"use client";

import { ArrowRight, CalendarCheck, CalendarRange, ListChecks, Send } from "lucide-react";
import { ButtonLink, Card, CardHeader, PageHeader } from "@/components/ui";
import { can, useSession } from "@/lib/session";
import { useApi, useCampaign } from "@/lib/use-api";
import { CampaignBar, Loading, StateBadge, type Version } from "./common";

export function LiveHome() {
  const { me } = useSession();
  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <PageHeader icon={CalendarRange} title={me?.tenant_name ?? ""} subtitle={`Connecté : ${me?.email}`} />
      {can(me, "planning.read") ? (
        <Staff />
      ) : (
        <Card className="p-5">
          <p className="text-sm text-muted">Votre planning publié est dans « Suivi des cours ».</p>
          <ButtonLink href="/exploitation/suivi/" variant="primary" icon={CalendarCheck} className="mt-3">
            Voir mon planning
          </ButtonLink>
        </Card>
      )}
    </div>
  );
}

function Staff() {
  const { me } = useSession();
  const c = useCampaign();
  const versions = useApi<Version[]>(c.campaign ? `versions?campaign=${c.campaign.id}` : null, true);
  const queue = useApi<unknown[]>(can(me, "planning.approve") ? "approval-steps" : null);
  const waiting = queue.data?.length ?? 0;
  const steps = [
    { href: "/planification/campagne/", icon: CalendarRange, title: "Campagne", text: "Période, date d'effet et périmètre." },
    { href: "/planification/diagnostic/", icon: ListChecks, title: "Diagnostic et calcul", text: "Corriger les blocages, générer des propositions." },
    { href: "/planification/propositions/", icon: CalendarRange, title: "Propositions", text: "Comparer, ajuster, soumettre." },
    { href: "/planification/publication/", icon: Send, title: "Validation et publication", text: waiting ? `${waiting} décision${waiting > 1 ? "s" : ""} vous attend${waiting > 1 ? "ent" : ""}.` : "Approuver et publier." },
  ];
  return (
    <>
      <CampaignBar c={c} />
      <div className="grid gap-4 md:grid-cols-2">
        {steps.map((s) => (
          <Card key={s.href} className="p-5">
            <div className="flex items-start gap-3">
              <s.icon aria-hidden className="mt-0.5 size-5 text-brand-600" />
              <div>
                <h2 className="font-bold text-ink">{s.title}</h2>
                <p className="text-sm text-muted">{s.text}</p>
              </div>
            </div>
            <ButtonLink href={s.href} size="sm" variant="soft" iconRight={ArrowRight} className="mt-3">
              Ouvrir
            </ButtonLink>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader title="Versions de la campagne" />
        {versions.loading && !versions.data ? (
          <Loading />
        ) : (
          <ul className="divide-y divide-line">
            {(versions.data ?? []).map((v) => (
              <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <span className="font-semibold text-ink">
                  v{v.version_no} {v.label ? `– ${v.label}` : ""}
                </span>
                <StateBadge state={v.state} />
              </li>
            ))}
            {versions.data?.length === 0 && <li className="px-5 py-4 text-sm text-muted">Aucune version. Lancez un calcul depuis le diagnostic.</li>}
          </ul>
        )}
      </Card>
    </>
  );
}
