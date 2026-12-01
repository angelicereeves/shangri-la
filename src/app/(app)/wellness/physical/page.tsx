import type { Metadata } from "next";

import ModuleLanding from "@/components/shared/ModuleLanding";

export const metadata: Metadata = {
  title: "Physical Wellness",
};

export default function PhysicalWellnessPage() {
  return (
    <ModuleLanding moduleId="physical-wellness" />
  );
}