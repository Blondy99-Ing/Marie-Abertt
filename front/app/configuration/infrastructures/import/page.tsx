import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LiveImport } from "@/components/live/import";

export const metadata: Metadata = { title: "Importer des salles" };

export default function Page() {
  return <Switch live={<LiveImport kind="rooms" />} demo={<p className="text-sm text-muted">Disponible une fois connecté à un établissement.</p>} />;
}
