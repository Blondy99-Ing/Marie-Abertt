import type { Metadata } from "next";
import { Suspense } from "react";
import { SalleScreen } from "@/components/screens/salle";

export const metadata: Metadata = { title: "Ajouter / modifier une salle" };

export default function Page() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-muted">Chargement de la salle…</p>}>
      <SalleScreen />
    </Suspense>
  );
}
