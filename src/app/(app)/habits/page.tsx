import type { Metadata } from "next";

import ModuleLanding from "@/components/shared/ModuleLanding";

export const metadata: Metadata = {
  title: "Habits",
};

export default function HabitsPage() {
  return <ModuleLanding moduleId="habits" />;
}