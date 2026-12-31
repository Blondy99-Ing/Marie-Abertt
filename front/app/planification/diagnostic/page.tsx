import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LiveDiagnostic } from "@/components/live/diagnostic";
import { DiagnosticScreen } from "@/components/screens/diagnostic";

export const metadata: Metadata = { title: "Diagnostic de la campagne" };

export default function Page() {
  return <Switch live={<LiveDiagnostic />} demo={<DiagnosticScreen />} />;
}
