import type { Metadata } from "next";

import ModuleOverview from "@/components/shared/ModuleOverview";

export const metadata: Metadata = {
  title: "Wellness",
};

export default function WellnessPage() {
  return <ModuleOverview category="wellness" />;
}