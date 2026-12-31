import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LiveEtudiants } from "@/components/live/etudiants";

export const metadata: Metadata = { title: "Étudiants" };

export default function Page() {
  return <Switch live={<LiveEtudiants />} demo={<p className="text-sm text-muted">Disponible une fois connecté à un établissement.</p>} />;
}
