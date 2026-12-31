import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LiveRegles } from "@/components/live/regles";
import { ReglesScreen } from "@/components/screens/regles";

export const metadata: Metadata = { title: "Règles et validation" };

export default function Page() {
  return <Switch live={<LiveRegles />} demo={<ReglesScreen />} />;
}
