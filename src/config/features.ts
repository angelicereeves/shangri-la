import type {
  FeatureDefinition,
  FeaturePreferences,
} from "@/types/features";

export const features: FeatureDefinition[] = [
  {
    id: "schedule",
    name: "Daily Schedule",
    description:
      "Build and manage intentional daily routines.",
    enabledByDefault: true,
    category: "productivity",
  },
  {
    id: "physical-wellness",
    name: "Physical Wellness",
    description:
      "Exercise, mobility, recovery and physical health.",
    enabledByDefault: true,
    category: "wellness",
  },
  {
    id: "mental-wellness",
    name: "Mental Wellness",
    description:
      "Emotional awareness, education and mental development.",
    enabledByDefault: true,
    category: "wellness",
  },
  {
    id: "professional-growth",
    name: "Professional Growth",
    description:
      "Develop skills and pursue meaningful career goals.",
    enabledByDefault: true,
    category: "growth",
  },
  {
    id: "personal-growth",
    name: "Personal Growth",
    description:
      "Explore interests, creativity and personal fulfillment.",
    enabledByDefault: true,
    category: "growth",
  },
  {
    id: "habits",
    name: "Habits",
    description:
      "Build supportive habits and change unwanted patterns.",
    enabledByDefault: true,
    category: "productivity",
  },
  {
    id: "goals",
    name: "Goals",
    description:
      "Define aspirations and celebrate meaningful milestones.",
    enabledByDefault: true,
    category: "growth",
  },
  {
    id: "journal",
    name: "Journal",
    description:
      "Reflect, express yourself and document your experiences.",
    enabledByDefault: true,
    category: "reflection",
  },
  {
    id: "insights",
    name: "Insights",
    description:
      "Understand your progress and recognize patterns.",
    enabledByDefault: true,
    category: "reflection",
  },
  {
    id: "relationship",
    name: "Relationship",
    description:
      "Connect with another person and grow together.",
    enabledByDefault: false,
    category: "relationship",
  },
  {
    id: "library",
    name: "Library",
    description:
      "Explore educational content and helpful resources.",
    enabledByDefault: true,
    category: "resources",
  },
  {
    id: "hydration",
    name: "Hydration",
    description:
      "Record and monitor daily water consumption.",
    enabledByDefault: true,
    category: "wellness",
  },
  {
    id: "sleep",
    name: "Sleep",
    description:
      "Understand your sleep habits and recovery.",
    enabledByDefault: true,
    category: "wellness",
  },
  {
    id: "reading",
    name: "Reading",
    description:
      "Track books, reading sessions and discoveries.",
    enabledByDefault: true,
    category: "growth",
  },
  {
    id: "hobbies",
    name: "Hobbies",
    description:
      "Make time for activities that bring you enjoyment.",
    enabledByDefault: true,
    category: "growth",
  },
  {
    id: "job-search",
    name: "Job Search",
    description:
      "Organize applications and career opportunities.",
    enabledByDefault: false,
    category: "growth",
  },
  {
    id: "projects",
    name: "Projects",
    description:
      "Organize meaningful personal and professional projects.",
    enabledByDefault: true,
    category: "productivity",
  },
  {
    id: "learning",
    name: "Learning",
    description:
      "Build knowledge through intentional learning.",
    enabledByDefault: true,
    category: "growth",
  },
];

export function createDefaultFeaturePreferences():
  FeaturePreferences {
  return Object.fromEntries(
    features.map((feature) => [
      feature.id,
      feature.enabledByDefault,
    ])
  ) as FeaturePreferences;
}