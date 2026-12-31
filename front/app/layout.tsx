import type { Metadata } from "next";
import "@fontsource-variable/inter";
import { AppShell } from "@/components/shell/app-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "EduPlan",
    template: "%s · EduPlan",
  },
  description:
    "Emplois du temps, enseignants, salles et présences de votre établissement.",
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
