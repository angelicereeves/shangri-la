import type { Metadata } from "next";

import ModuleOverview from "@/components/shared/ModuleOverview";

export const metadata: Metadata = {
  title: "Growth",
};

export default function GrowthPage() {
  return <ModuleOverview category="growth" />;
}