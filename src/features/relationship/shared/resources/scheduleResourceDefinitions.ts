import type {
  ResourceDefinition,
} from "@/types/relationship/resources";

export const SCHEDULE_RESOURCE_DEFINITIONS = {
  template: {
    module: "schedule",
    resourceType: "template",
    singularLabel: "Schedule template",
    pluralLabel: "Schedule templates",
    supportedModes: [
      "associated",
      "shared",
    ],
    collaborativeCapabilities: [],
  },

  assignment: {
    module: "schedule",
    resourceType: "assignment",
    singularLabel: "Schedule assignment",
    pluralLabel: "Schedule assignments",
    supportedModes: [
      "associated",
      "shared",
    ],
    collaborativeCapabilities: [],
  },

  dailyRecord: {
    module: "schedule",
    resourceType: "daily-record",
    singularLabel: "Daily schedule",
    pluralLabel: "Daily schedules",
    supportedModes: [
      "associated",
      "shared",
    ],
    collaborativeCapabilities: [],
  },
} as const satisfies Record<
  string,
  ResourceDefinition
>;
