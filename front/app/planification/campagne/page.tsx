import type { Metadata } from "next";
import { CampagneScreen } from "@/components/screens/campagne";

export const metadata: Metadata = { title: "Campagne de planification" };

export default function Page() {
  return <CampagneScreen />;
}
