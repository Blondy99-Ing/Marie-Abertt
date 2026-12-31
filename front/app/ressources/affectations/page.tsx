import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LiveAffectations } from "@/components/live/affectations";
import { AffectationsScreen } from "@/components/screens/affectations";

export const metadata: Metadata = { title: "Affectations pédagogiques" };

export default function Page() {
  return <Switch live={<LiveAffectations />} demo={<AffectationsScreen />} />;
}
