export const FEATURE_IDS = [
  "schedule",
  "physical-wellness",
  "mental-wellness",
  "growth",
  "habits",
  "goals",
  "journal",
  "insights",
  "relationship",
  "hydration",
  "sleep",
  "reading",
  "hobbies",
  "job-search",
  "projects",
  "learning",
] as const;

export type FeatureId =
  (typeof FEATURE_IDS)[number];

export const LEGACY_GROWTH_FEATURE_IDS = [
  "professional-growth",
  "personal-growth",
] as const;

export type LegacyGrowthFeatureId =
  (typeof LEGACY_GROWTH_FEATURE_IDS)[number];

export const SCHEDULE_LINKED_FEATURE_IDS = [
  ...FEATURE_IDS,
  ...LEGACY_GROWTH_FEATURE_IDS,
  "library",
] as const;

export type FeaturePreferences = Record<
  FeatureId,
  boolean
>;

export interface FeatureDefinition {
  id: FeatureId;
  name: string;
  description: string;
  enabledByDefault: boolean;
  category:
    | "wellness"
    | "growth"
    | "productivity"
    | "reflection"
    | "relationship";
}
