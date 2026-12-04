import type { Metadata } from "next";

import ScheduleWorkspace from "@/features/schedule/components/ScheduleWorkspace";

export const metadata: Metadata = {
  title: "Daily Schedule",
  description:
    "Organize your day, build intentional routines, and track your personal progress.",
};

export default function SchedulePage() {
  return (
    <div className="min-w-0 px-4 py-4 sm:px-6 sm:py-6 xl:px-8">
      <ScheduleWorkspace />
    </div>
  );
}