import type { Metadata } from "next";
import { EnseignantNouveauScreen } from "@/components/screens/enseignant-nouveau";

export const metadata: Metadata = { title: "Ajouter un enseignant" };

export default function Page() {
  return <EnseignantNouveauScreen />;
}
