import type { Metadata } from "next";
import { OrganisationScreen } from "@/components/screens/organisation";

export const metadata: Metadata = { title: "Organisation" };

export default function Page() {
  return <OrganisationScreen />;
}
