/* =========================================================
   Growth persistence versions
========================================================= */

export const GROWTH_SCHEMA_VERSION = 1;

export const GROWTH_INITIAL_ENTITY_VERSION = 1;

export const GROWTH_INITIAL_REVISION_NUMBER = 1;

export const GROWTH_INITIAL_PROJECTION_VERSION = 1;

/* =========================================================
   Growth validation limits
========================================================= */

export const GROWTH_VALIDATION_LIMITS = Object.freeze({
  entityIdLength: 150,

  titleLength: 200,
  nameLength: 100,
  descriptionLength: 5000,
  notesLength: 10000,

  tagLength: 50,
  tagCount: 20,
  associationCount: 50,

  maximumOrganizationDepth: 3,

  maximumDocumentBytes: 500 * 1024,
  maximumDocumentDepth: 20,
  maximumMutationRequestBytes: 256 * 1024,

  maximumActiveTimers: 1,

  maximumVersion: Number.MAX_SAFE_INTEGER,
  maximumSequence: Number.MAX_SAFE_INTEGER,
});

/* =========================================================
   Growth pagination
========================================================= */

export const GROWTH_PAGINATION = Object.freeze({
  defaultPageSize: 20,

  skillsPageSize: 20,
  assessmentsPageSize: 20,

  learningPageSize: 20,
  resourcesPageSize: 20,

  pathsPageSize: 12,

  practicePageSize: 25,

  interestsPageSize: 20,
  developmentAreasPageSize: 20,

  careerPageSize: 20,

  companiesPageSize: 20,
  applicationsPageSize: 25,

  achievementsPageSize: 20,
  credentialsPageSize: 20,
  projectsPageSize: 12,

  historyPageSize: 25,
  selectorPageSize: 20,

  maximumPageSize: 100,
  lookaheadCount: 1,
  maximumQueryLimit: 101,
});

/* =========================================================
   Growth workspaces
========================================================= */

export const GROWTH_WORKSPACE_IDS = [
  "overview",
  "skills",
  "learning",
  "paths",
  "practice",
  "personal",
  "career",
  "job-search",
  "achievements",
  "analytics",
] as const;

export type GrowthWorkspaceId =
  (typeof GROWTH_WORKSPACE_IDS)[number];

export const GROWTH_DEFAULT_WORKSPACE: GrowthWorkspaceId =
  "overview";

export const GROWTH_WORKSPACE_LABELS = Object.freeze({
  overview: "Overview",
  skills: "Skills",
  learning: "Learning",
  paths: "Development Paths",
  practice: "Practice",
  personal: "Personal Development",
  career: "Career Development",
  "job-search": "Job Search",
  achievements: "Achievements",
  analytics: "Analytics",
} satisfies Record<GrowthWorkspaceId, string>);

/* =========================================================
   Skill proficiency
========================================================= */

export const GROWTH_PROFICIENCY_LEVELS = [
  0,
  1,
  2,
  3,
  4,
  5,
] as const;

export type GrowthProficiencyLevel =
  (typeof GROWTH_PROFICIENCY_LEVELS)[number];

export const GROWTH_ASSESSED_PROFICIENCY_LEVELS = [
  1,
  2,
  3,
  4,
  5,
] as const;

export type GrowthAssessedProficiencyLevel =
  (typeof GROWTH_ASSESSED_PROFICIENCY_LEVELS)[number];

export const GROWTH_PROFICIENCY_LABELS = Object.freeze({
  0: "Unassessed",
  1: "Novice",
  2: "Beginner",
  3: "Intermediate",
  4: "Advanced",
  5: "Expert",
} satisfies Record<GrowthProficiencyLevel, string>);

export const GROWTH_DEFAULT_PROFICIENCY:
  GrowthProficiencyLevel = 0;

/* =========================================================
   Growth organization
========================================================= */

export const GROWTH_ORGANIZATION_KINDS = [
  "domain",
  "category",
  "subcategory",
] as const;

export type GrowthOrganizationKind =
  (typeof GROWTH_ORGANIZATION_KINDS)[number];

export const GROWTH_SUGGESTED_DOMAINS = [
  "Professional",
  "Academic",
  "Intellectual",
  "Creative",
  "Personal",
  "Social",
  "Practical",
  "Cultural",
] as const;

/* =========================================================
   Growth singleton identifiers
========================================================= */

export const GROWTH_SINGLETON_IDS = Object.freeze({
  configuration: "configuration",
  skillGraph: "skillGraph",
  activePracticeTimer: "current",
});
