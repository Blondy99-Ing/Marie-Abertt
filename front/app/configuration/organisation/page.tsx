import type { Metadata } from "next";
import { Switch } from "@/components/live/common";
import { LiveOrganisation } from "@/components/live/organisation";
import { OrganisationScreen } from "@/components/screens/organisation";

export const metadata: Metadata = { title: "Organisation" };

export default function Page() {
  return <Switch live={<LiveOrganisation />} demo={<OrganisationScreen />} />;
}
