"use client";

import { CircleAlert, LoaderCircle, RefreshCw } from "lucide-react";
import { Suspense, type ReactNode } from "react";
import { Badge, Button, Callout, Card, Field, Select, type Tone } from "@/components/ui";
import type { ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { useCampaign } from "@/lib/use-api";

/** Écran relié en mode connecté, écran simulé en mode démonstration. */
export function Switch({ live, demo }: { live: ReactNode; demo: ReactNode }) {
  // Suspense : les écrans reliés lisent les paramètres de l'adresse
  return useSession().status === "ready" ? <Suspense fallback={<Loading />}>{live}</Suspense> : demo;
}

export function Loading({ label = "Chargement…" }: { label?: string }) {
  return (
    <p role="status" className="flex items-center gap-2 p-5 text-sm text-muted">
      <LoaderCircle aria-hidden className="size-4 animate-spin" /> {label}
    </p>
  );
}

export function Failure({ error, retry }: { error: ApiError; retry?: () => void }) {
  return (
    <Callout tone="orange" icon={CircleAlert} title={error.status === 403 ? "Accès refusé" : "Lecture impossible"}>
      <p>{error.message}</p>
      {retry && error.status !== 403 && (
        <Button size="sm" icon={RefreshCw} className="mt-2" onClick={retry}>
          Réessayer
        </Button>
      )}
    </Callout>
  );
}

export const STATE: Record<string, [string, Tone]> = {
  draft: ["Brouillon", "gray"],
  submitted: ["Soumise", "orange"],
  approved: ["Approuvée", "violet"],
  rejected: ["Refusée", "red"],
  published: ["Publiée", "green"],
  superseded: ["Remplacée", "navy"],
};

export function StateBadge({ state }: { state: string }) {
  const [label, tone] = STATE[state] ?? [state, "gray"];
  return <Badge tone={tone}>{label}</Badge>;
}

export function CampaignBar({ c }: { c: ReturnType<typeof useCampaign> }) {
  if (c.error) return <Failure error={c.error} retry={c.reload} />;
  if (c.loading) return <Loading />;
  if (!c.campaign) return null;
  return (
    <Card as="div" className="flex flex-wrap items-end gap-4 px-5 py-4">
      <Field label="Campagne" htmlFor="campaign" className="min-w-64 flex-1">
        <Select id="campaign" value={c.campaign.id} onChange={(e) => c.choose(e.target.value)}>
          {c.campaigns.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </Select>
      </Field>
    </Card>
  );
}

export interface Version {
  id: string;
  version_no: number;
  label: string | null;
  state: string;
  campaign: string;
  run: string | null;
  based_on_version: string | null;
  objective_value: number | null;
  published_at: string | null;
  /** indicateurs du calcul ; soft.moved : séances déplacées par rapport à la version de base */
  coverage?: {
    soft?: { moved?: number; base_sessions?: number };
    absences?: { moved: number; unresolved: number };
    optimality?: { status: "optimal" | "feasible" | string; objective: number; best_bound: number; relative_gap: number };
  } | null;
}

export interface Occurrence {
  id: string;
  session_id: string;
  demand_id: string;
  starts_at: string;
  ends_at: string;
  status: "planned" | "cancelled";
  is_locked: boolean;
  execution_status: "planned" | "delivered" | "not_delivered";
  origin: string;
  course_code: string;
  course: string;
  modality: string;
  teachers: Array<{ id: string; name: string; role: string }>;
  rooms: Array<{ id: string; code: string }>;
  groups: Array<{ id: string; code: string }>;
}

export interface Conflict {
  id: string;
  constraint_code: string;
  severity: "error" | "warning";
  occurrence_id: string | null;
  demand_id: string | null;
  details: Record<string, unknown>;
  resolved_at: string | null;
  starts_at: string | null;
  subject: string | null;
  resource: string | null;
}

export const CONFLICT: Record<string, string> = {
  resource_overlap: "Ressource occupée deux fois dans cette version",
  official_overlap: "Ressource déjà réservée par une autre campagne",
  resource_blocked: "Absence, maintenance ou fermeture",
  room_capacity: "Salle trop petite",
  demand_unplaced: "Volume incomplet",
};
