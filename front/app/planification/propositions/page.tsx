import type { Metadata } from "next";
import { PropositionsScreen } from "@/components/screens/propositions";

export const metadata: Metadata = { title: "Propositions d'emploi du temps" };

export default function Page() {
  return <PropositionsScreen />;
}
