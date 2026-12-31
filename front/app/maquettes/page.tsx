import type { Metadata } from "next";
import { MockupGallery } from "@/components/screens/mockup-gallery";

export const metadata: Metadata = { title: "Maquettes d'origine" };

export default function Page() {
  return <MockupGallery />;
}
