export const FEATURE_IDS = [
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
  "library",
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
    | "relationship"
    | "resources";
}