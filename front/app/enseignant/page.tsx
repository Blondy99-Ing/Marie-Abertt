import type { Metadata } from "next";
import { Suspense } from "react";
import { TeacherPortal } from "@/components/live/teacher-portal";

export const metadata: Metadata = { title: "Espace enseignant" };

export default function Page() {
  return (
    <Suspense>
      <TeacherPortal />
    </Suspense>
  );
}
