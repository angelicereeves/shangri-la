import { features } from "@/config/features";

import type {
  FeatureId,
  FeatureDefinition,
} from "@/types/features";

export const MAIN_MODULE_IDS = [
  "schedule",
  "physical-wellness",
  "mental-wellness",
  "professional-growth",
  "personal-growth",
  "habits",
  "goals",
  "journal",
  "insights",
  "relationship",
] as const satisfies readonly FeatureId[];

const mainModuleIds = new Set<FeatureId>(
  MAIN_MODULE_IDS
);

export const FEATURE_SETTING_GROUPS = [
  {
    id: "modules",
    title: "Main modules",
    description:
      "Choose which main areas appear in your personalized sanctuary.",
    features: features.filter(
      (feature) => mainModuleIds.has(feature.id)
    ),
  },
  {
    id: "tools",
    title: "Additional tools",
    description:
      "Save your preferences for specialized tools as their functionality becomes available.",
    features: features.filter(
      (feature) => !mainModuleIds.has(feature.id)
    ),
  },
] satisfies {
  id: string;
  title: string;
  description: string;
  features: FeatureDefinition[];
}[];
