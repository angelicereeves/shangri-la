import type { Metadata } from "next";

import RelationshipWorkspace from "@/features/relationship/components/RelationshipWorkspace";

export const metadata: Metadata = {
  title: "Relationship",
  description:
    "Nurture meaningful relationships, stay connected, and grow together.",
};

export default function RelationshipPage() {
  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <RelationshipWorkspace />
    </div>
  );
}
