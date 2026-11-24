import type { Metadata } from "next";
import { ReglesScreen } from "@/components/screens/regles";

export const metadata: Metadata = { title: "Règles et validation" };

export default function Page() {
  return <ReglesScreen />;
}
