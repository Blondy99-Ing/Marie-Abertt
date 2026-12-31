import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LiveMessagerie } from "@/components/live/messagerie";

export const metadata: Metadata = { title: "Messagerie" };

export default function Page() {
  return <Switch live={<LiveMessagerie />} demo={<p className="text-sm text-muted">Disponible une fois connecté à un établissement.</p>} />;
}
