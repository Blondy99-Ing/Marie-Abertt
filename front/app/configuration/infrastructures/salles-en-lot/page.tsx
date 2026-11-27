import type { Metadata } from "next";
import { SallesLotScreen } from "@/components/screens/salles-lot";

export const metadata: Metadata = { title: "Création de salles en lot" };

export default function Page() {
  return <SallesLotScreen />;
}
