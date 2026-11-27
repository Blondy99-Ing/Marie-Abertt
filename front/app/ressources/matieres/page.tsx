import type { Metadata } from "next";
import { MatieresScreen } from "@/components/screens/matieres";

export const metadata: Metadata = { title: "Matières et affectations" };

export default function Page() {
  return <MatieresScreen />;
}
