import type {
  ResourceDefinition,
} from "@/types/relationship/resources";

const supportedModes = [
  "associated",
  "shared",
  "collaborative",
] as const;

const configurationCapability = {
  id: "configuration.edit",
  label: "Edit presentation",
  description:
    "Edit the title and description without changing private writing, associations, lifecycle, or ownership.",
} as const;

export const GROWTH_RESOURCE_DEFINITIONS = {
  skill: {
    module: "growth",
    resourceType: "skill",
    singularLabel: "Skill",
    pluralLabel: "Skills",
    supportedModes,
    collaborativeCapabilities: [
      configurationCapability,
    ],
  },

  learningItem: {
    module: "growth",
    resourceType: "learning-item",
    singularLabel: "Learning item",
    pluralLabel: "Learning items",
    supportedModes,
    collaborativeCapabilities: [
      configurationCapability,
      {
        id: "progress.edit",
        label: "Record learning progress",
        description:
          "Record eligible manual learning progress without changing measurement configuration or private writing.",
      },
      {
        id: "children.manage",
        label: "Manage learning units",
        description:
          "Create and edit eligible learning units without modifying private writing or protected associations.",
      },
      {
        id: "children.progress",
        label: "Update learning unit progress",
        description:
          "Perform eligible learning unit status transitions while preserving aggregate progress integrity.",
      },
    ],
  },

  path: {
    module: "growth",
    resourceType: "path",
    singularLabel: "Development path",
    pluralLabel: "Development paths",
    supportedModes,
    collaborativeCapabilities: [
      configurationCapability,
      {
        id: "children.manage",
        label: "Manage development path steps",
        description:
          "Create, edit, and reorder eligible path steps without changing protected dependencies, associations, or private writing.",
      },
      {
        id: "children.progress",
        label: "Update development path progress",
        description:
          "Perform eligible path step status transitions while preserving dependency and aggregate progress integrity.",
      },
    ],
  },

  interest: {
    module: "growth",
    resourceType: "interest",
    singularLabel: "Interest",
    pluralLabel: "Interests",
    supportedModes,
    collaborativeCapabilities: [
      configurationCapability,
    ],
  },

  developmentArea: {
    module: "growth",
    resourceType: "development-area",
    singularLabel: "Development area",
    pluralLabel: "Development areas",
    supportedModes,
    collaborativeCapabilities: [
      configurationCapability,
    ],
  },

  careerDirection: {
    module: "growth",
    resourceType: "career-direction",
    singularLabel: "Career direction",
    pluralLabel: "Career directions",
    supportedModes,
    collaborativeCapabilities: [
      configurationCapability,
    ],
  },

  careerRole: {
    module: "growth",
    resourceType: "career-role",
    singularLabel: "Career role",
    pluralLabel: "Career roles",
    supportedModes,
    collaborativeCapabilities: [
      configurationCapability,
    ],
  },
} as const satisfies Record<string, ResourceDefinition>;
