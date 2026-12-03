import type { Metadata } from "next";
import { TeacherPreview } from "@/components/live/teacher-preview";

export const metadata: Metadata = { title: "Aperçu mobile enseignant" };
export default function Page() { return <TeacherPreview />; }
