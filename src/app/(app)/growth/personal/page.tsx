import type { Metadata } from "next";

import ModuleLanding from "@/components/shared/ModuleLanding";

export const metadata: Metadata = {
  title: "Personal Development",
};

export default function PersonalGrowthPage() {
  return (
    <ModuleLanding moduleId="personal-growth" />
  );
}