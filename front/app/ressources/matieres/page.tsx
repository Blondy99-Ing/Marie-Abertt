import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LiveMatieres } from "@/components/live/matieres";
import { MatieresScreen } from "@/components/screens/matieres";

export const metadata: Metadata = { title: "Matières et affectations" };

export default function Page() {
  return <Switch live={<LiveMatieres />} demo={<MatieresScreen />} />;
}
