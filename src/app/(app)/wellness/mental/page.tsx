import type { Metadata } from "next";

import ModuleLanding from "@/components/shared/ModuleLanding";

export const metadata: Metadata = {
  title: "Mental Wellness",
};

export default function MentalWellnessPage() {
  return (
    <ModuleLanding moduleId="mental-wellness" />
  );
}