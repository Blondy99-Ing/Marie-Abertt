import type { Metadata } from "next";
import { PedagogieScreen } from "@/components/screens/pedagogie";

export const metadata: Metadata = { title: "Organisation pédagogique" };

export default function Page() {
  return <PedagogieScreen />;
}
