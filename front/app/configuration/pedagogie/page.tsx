import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LivePedagogie } from "@/components/live/pedagogie";
import { PedagogieScreen } from "@/components/screens/pedagogie";

export const metadata: Metadata = { title: "Organisation pédagogique" };

export default function Page() {
  return <Switch live={<LivePedagogie />} demo={<PedagogieScreen />} />;
}
