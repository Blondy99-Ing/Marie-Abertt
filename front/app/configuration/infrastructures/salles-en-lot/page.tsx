import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LiveSallesEnLot } from "@/components/live/infrastructures";
import { SallesLotScreen } from "@/components/screens/salles-lot";

export const metadata: Metadata = { title: "Création de salles en lot" };

export default function Page() {
  return <Switch live={<LiveSallesEnLot />} demo={<SallesLotScreen />} />;
}
