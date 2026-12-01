import type { Metadata } from "next";

import ModuleLanding from "@/components/shared/ModuleLanding";

export const metadata: Metadata = {
  title: "Professional Development",
};

export default function ProfessionalGrowthPage() {
  return (
    <ModuleLanding moduleId="professional-growth" />
  );
}