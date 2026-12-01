import type { Metadata } from "next";

import ModuleLanding from "@/components/shared/ModuleLanding";

export const metadata: Metadata = {
  title: "Insights",
};

export default function InsightsPage() {
  return <ModuleLanding moduleId="insights" />;
}