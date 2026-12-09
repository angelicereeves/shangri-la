import type { Metadata } from "next";

import GoalDetailWorkspace from "@/features/goals/components/GoalDetailWorkspace";

export const metadata: Metadata = {
  title: "Goal Details",
  description: "Manage your goal and track your progress.",
};

interface GoalPageProps {
  params: Promise<{
    goalId: string;
  }>;
}

export default async function GoalPage({
  params,
}: GoalPageProps) {
  const { goalId } = await params;

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <GoalDetailWorkspace goalId={goalId} />
    </div>
  );
}
