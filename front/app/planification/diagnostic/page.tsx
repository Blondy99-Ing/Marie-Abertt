import type { Metadata } from "next";
import { DiagnosticScreen } from "@/components/screens/diagnostic";

export const metadata: Metadata = { title: "Diagnostic de la campagne" };

export default function Page() {
  return <DiagnosticScreen />;
}
