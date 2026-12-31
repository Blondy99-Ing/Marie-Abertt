import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LiveInfrastructures } from "@/components/live/infrastructures";
import { InfrastructuresScreen } from "@/components/screens/infrastructures";

export const metadata: Metadata = { title: "Infrastructures" };

export default function Page() {
  return <Switch live={<LiveInfrastructures />} demo={<InfrastructuresScreen />} />;
}
