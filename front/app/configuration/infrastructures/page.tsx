import type { Metadata } from "next";
import { InfrastructuresScreen } from "@/components/screens/infrastructures";

export const metadata: Metadata = { title: "Infrastructures" };

export default function Page() {
  return <InfrastructuresScreen />;
}
