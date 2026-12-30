import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LiveUtilisateurs } from "@/components/live/utilisateurs";

export const metadata: Metadata = { title: "Utilisateurs et accès" };

export default function Page() {
  return <Switch live={<LiveUtilisateurs />} demo={<p className="text-sm text-muted">Disponible une fois connecté à un établissement.</p>} />;
}
