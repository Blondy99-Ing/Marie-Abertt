import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LiveNouvelleFormation } from "@/components/live/formation";

export const metadata: Metadata = { title: "Nouvelle formation" };

export default function Page() {
  return <Switch live={<LiveNouvelleFormation />} demo={<p className="text-sm text-muted">Disponible une fois connecté à un établissement.</p>} />;
}
