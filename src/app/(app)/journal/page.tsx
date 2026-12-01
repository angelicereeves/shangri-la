import type { Metadata } from "next";

import ModuleLanding from "@/components/shared/ModuleLanding";

export const metadata: Metadata = {
  title: "Journal",
};

export default function JournalPage() {
  return <ModuleLanding moduleId="journal" />;
}