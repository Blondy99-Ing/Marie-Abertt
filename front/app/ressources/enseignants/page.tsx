import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LiveEnseignants } from "@/components/live/enseignants";
import { EnseignantsScreen } from "@/components/screens/enseignants";

export const metadata: Metadata = { title: "Gestion des enseignants" };

export default function Page() {
  return <Switch live={<LiveEnseignants />} demo={<EnseignantsScreen />} />;
}
