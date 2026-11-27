import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LiveCampagne } from "@/components/live/campagne";
import { CampagneScreen } from "@/components/screens/campagne";

export const metadata: Metadata = { title: "Campagne de planification" };

export default function Page() {
  return <Switch live={<LiveCampagne />} demo={<CampagneScreen />} />;
}
