import type { Metadata } from "next";
import { IdentiteScreen } from "@/components/screens/identite";

export const metadata: Metadata = { title: "Identité de l'établissement" };

export default function Page() {
  return <IdentiteScreen />;
}
