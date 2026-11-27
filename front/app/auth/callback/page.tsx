import type { Metadata } from "next";

export const metadata: Metadata = { title: "Connexion" };

/** Le retour de Keycloak est traité par la session (lib/session.ts), avant tout affichage. */
export default function Page() {
  return null;
}
