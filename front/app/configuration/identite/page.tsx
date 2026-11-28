import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LiveIdentite } from "@/components/live/organisation";
import { IdentiteScreen } from "@/components/screens/identite";

export const metadata: Metadata = { title: "Identité de l'établissement" };

export default function Page() {
  return <Switch live={<LiveIdentite />} demo={<IdentiteScreen />} />;
}
