import type { Metadata } from "next";
import { PublicationScreen } from "@/components/screens/publication";

export const metadata: Metadata = { title: "Validation et publication" };

export default function Page() {
  return <PublicationScreen />;
}
