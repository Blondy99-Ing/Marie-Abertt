import type { Metadata } from "next";
import "@fontsource-variable/inter";
import { AppShell } from "@/components/shell/app-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "EduPlan — parcours des maquettes",
    template: "%s · EduPlan",
  },
  description:
    "Prototype statique et cliquable d'EduPlan : création, configuration et gestion des emplois du temps, reconstruit à partir des maquettes.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" data-scroll-behavior="smooth" className="h-full">
      <body className="min-h-full">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
