import type { Metadata } from "next";

import ModuleLanding from "@/components/shared/ModuleLanding";

export const metadata: Metadata = {
  title: "Library",
};

export default function LibraryPage() {
  return <ModuleLanding moduleId="library" />;
}