import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LiveImport } from "@/components/live/import";

export const metadata: Metadata = { title: "Importer des enseignants" };

export default function Page() {
  return <Switch live={<LiveImport kind="teachers" />} demo={<p className="text-sm text-muted">Disponible une fois connecté à un établissement.</p>} />;
}
