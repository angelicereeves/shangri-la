import type { Metadata } from "next";

import ScheduleWorkspace from "@/features/schedule/components/ScheduleWorkspace";

export const metadata: Metadata = {
  title: "Daily Schedule",
  description:
    "Organize your day, build intentional routines, and track your personal progress.",
};

export default function SchedulePage() {
  return <ScheduleWorkspace />;
}