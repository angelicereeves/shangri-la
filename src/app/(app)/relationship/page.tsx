import type { Metadata } from "next";

import ModuleLanding from "@/components/shared/ModuleLanding";

export const metadata: Metadata = {
  title: "Relationship",
};

export default function RelationshipPage() {
  return <ModuleLanding moduleId="relationship" />;
}