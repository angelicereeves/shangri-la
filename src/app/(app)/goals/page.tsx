import type { Metadata } from "next";

import GoalsWorkspace from "@/features/goals/components/GoalsWorkspace";

export const metadata: Metadata = {
  title: "Goals",
  description:
    "Set meaningful goals, track your progress, and turn your aspirations into achievements.",
};

export default function GoalsPage() {
  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <GoalsWorkspace />
    </div>
  );
}
