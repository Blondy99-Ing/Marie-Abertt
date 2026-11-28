import type { Metadata } from "next";
import { Suspense } from "react";
import { SalleScreen } from "@/components/screens/salle";
import { Switch } from "@/components/live/common";
import { LiveSalle } from "@/components/live/infrastructures";

export const metadata: Metadata = { title: "Ajouter / modifier une salle" };

export default function Page() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-muted">Chargement de la salle…</p>}>
      <Switch live={<LiveSalle />} demo={<SalleScreen />} />
    </Suspense>
  );
}
