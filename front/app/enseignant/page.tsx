import type { Metadata } from "next";
import { TeacherPortal } from "@/components/live/teacher-portal";

export const metadata: Metadata = { title: "Espace enseignant" };

export default function Page() {
  return <TeacherPortal />;
}
