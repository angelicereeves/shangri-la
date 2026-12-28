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
      "collaborative",
    ],
    collaborativeCapabilities: [
      {
        id: "template.edit",
        label: "Edit template details",
        description:
          "Change the template name, description, color, and icon.",
      },
      {
        id: "activities.add",
        label: "Add activities",
        description:
          "Add unlinked activities to templates without active schedule dependencies.",
      },
      {
        id: "activities.edit",
        label: "Edit activities",
        description:
          "Edit permitted activity details on templates without active schedule dependencies.",
      },
      {
        id: "activities.remove",
        label: "Remove activities",
        description:
          "Remove unprotected activities from templates without active schedule dependencies.",
      },
      {
        id: "activities.reorder",
        label: "Reorder activities",
        description:
          "Change activity ordering on templates without active schedule dependencies.",
      },
    ],
  },

  assignment: {
    module: "schedule",
    resourceType: "assignment",
    singularLabel: "Schedule assignment",
    pluralLabel: "Schedule assignments",
    supportedModes: [
      "associated",
      "shared",
      "collaborative",
    ],
    collaborativeCapabilities: [
      {
        id: "assignment.edit",
        label: "Edit assignment details",
        description:
          "Edit assignment labels and upcoming assignment priorities.",
      },
      {
        id: "recurrence.edit",
        label: "Edit assignment recurrence",
        description:
          "Modify recurrence settings for upcoming assignments.",
      },
    ],
  },

  dailyRecord: {
    module: "schedule",
    resourceType: "daily-record",
    singularLabel: "Daily schedule",
    pluralLabel: "Daily schedules",
    supportedModes: [
      "associated",
      "shared",
      "collaborative",
    ],
    collaborativeCapabilities: [
      {
        id: "progress.edit",
        label: "Update activity progress",
        description:
          "Start, complete, partially complete, skip, cancel, or return unlinked activities to pending.",
      },
      {
        id: "timing.edit",
        label: "Edit activity timing",
        description:
          "Change the timing of unlinked activities on the current daily schedule.",
      },
    ],
  },
} as const satisfies Record<
  string,
  ResourceDefinition
>;
