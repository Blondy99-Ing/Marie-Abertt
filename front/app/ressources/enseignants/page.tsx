import type { Metadata } from "next";
import { EnseignantsScreen } from "@/components/screens/enseignants";

export const metadata: Metadata = { title: "Gestion des enseignants" };

export default function Page() {
  return <EnseignantsScreen />;
}
