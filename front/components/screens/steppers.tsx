"use client";

import { Stepper } from "@/components/ui";

const CONFIG_STEPS = [
  { label: "Établissement", sub: "Identité", href: "/configuration/identite/" },
  { label: "Organisation", sub: "Arborescence", href: "/configuration/organisation/" },
  { label: "Pédagogie", sub: "Niveaux et classes", href: "/configuration/pedagogie/" },
  { label: "Infrastructures", sub: "Bâtiments et salles", href: "/configuration/infrastructures/" },
  { label: "Règles & validation", sub: "Horaires et contrôle", href: "/configuration/regles/" },
];

export function ConfigStepper({ current }: { current: number }) {
  return <Stepper steps={CONFIG_STEPS} current={current} />;
}

const PLAN_STEPS = [
  { label: "Paramètres", href: "/planification/campagne/" },
  { label: "Diagnostic", href: "/planification/diagnostic/" },
  { label: "Propositions", href: "/planification/propositions/" },
  { label: "Validation & publication", href: "/planification/publication/" },
];

export function PlanStepper({ current }: { current: number }) {
  return <Stepper steps={PLAN_STEPS} current={current} />;
}
