import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LivePropositions } from "@/components/live/propositions";
import { PropositionsScreen } from "@/components/screens/propositions";

export const metadata: Metadata = { title: "Propositions d'emploi du temps" };

export default function Page() {
  return <Switch live={<LivePropositions />} demo={<PropositionsScreen />} />;
}
