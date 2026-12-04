import type { Metadata } from "next";

import HabitsWorkspace from "@/features/habits/components/HabitsWorkspace";

export const metadata: Metadata = {
  title: "Habits",
  description:
    "Build meaningful habits, track your progress, and create lasting change.",
};

export default function HabitsPage() {
  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <HabitsWorkspace />
    </div>
  );
}