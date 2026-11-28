import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LiveEnseignantNouveau } from "@/components/live/enseignants";
import { EnseignantNouveauScreen } from "@/components/screens/enseignant-nouveau";

export const metadata: Metadata = { title: "Ajouter un enseignant" };

export default function Page() {
  return <Switch live={<LiveEnseignantNouveau />} demo={<EnseignantNouveauScreen />} />;
}
