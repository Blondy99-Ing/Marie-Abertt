import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LivePublication } from "@/components/live/publication";
import { PublicationScreen } from "@/components/screens/publication";

export const metadata: Metadata = { title: "Validation et publication" };

export default function Page() {
  return <Switch live={<LivePublication />} demo={<PublicationScreen />} />;
}
