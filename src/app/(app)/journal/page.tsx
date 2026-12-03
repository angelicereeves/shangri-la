import type { Metadata } from "next";

import JournalWorkspace from "@/features/journal/components/JournalWorkspace";

export const metadata: Metadata = {
  title: "Journal",
  description:
    "A private space for reflection, gratitude, personal growth and everyday thoughts.",
};

export default function JournalPage() {
  return (
    <div className="min-w-0 pt-4 sm:pt-6 [&>div:not(:has(#journal-entry-content))]:px-4 sm:[&>div:not(:has(#journal-entry-content))]:px-6 lg:[&>div:not(:has(#journal-entry-content))]:px-8">
      <JournalWorkspace />
    </div>
  );
}