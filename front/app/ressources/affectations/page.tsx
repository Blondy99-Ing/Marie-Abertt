import type { Metadata } from "next";
import { AffectationsScreen } from "@/components/screens/affectations";

export const metadata: Metadata = { title: "Affectations pédagogiques" };

export default function Page() {
  return <AffectationsScreen />;
}
