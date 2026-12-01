import type { Metadata } from "next";

import ModuleLanding from "@/components/shared/ModuleLanding";

export const metadata: Metadata = {
  title: "Goals",
};

export default function GoalsPage() {
  return <ModuleLanding moduleId="goals" />;
}