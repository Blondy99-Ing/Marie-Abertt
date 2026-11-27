import type { Metadata } from "next";
import { AppShell } from "@/components/shell/app-shell";
import { AuthBoundary, AuthProvider } from "@/components/auth-provider";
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
        <AuthProvider>
          <AuthBoundary>
            <AppShell>{children}</AppShell>
          </AuthBoundary>
        </AuthProvider>
      </body>
    </html>
  );
}
