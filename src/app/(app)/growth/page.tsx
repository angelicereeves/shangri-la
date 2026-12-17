import type { Metadata } from "next";

import GrowthWorkspace from "@/features/growth/components/GrowthWorkspace";

export const metadata: Metadata = {
  title: "Growth",
  description:
    "Develop your skills, expand your knowledge, and pursue meaningful personal and professional growth.",
};

export default function GrowthPage() {
  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <GrowthWorkspace />
    </div>
  );
}
