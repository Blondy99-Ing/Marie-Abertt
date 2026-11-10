import type { Metadata } from "next";
import "./globals.css";
import "./ux.css";
import "./explorer.css";
import "./auth-fix.css";
import "./refonte.css";
export const metadata: Metadata = {
  title: "EduPlan Studio — Simulation SaaS",
  description:
    "Prototype interactif de configuration et de planification académique",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
