import type { ResourceDefinition } from "@/types/relationship/resources";

export const HABIT_RESOURCE_DEFINITIONS = {
  habit: {
    module: "habits",
    resourceType: "habit",
    singularLabel: "Habit",
    pluralLabel: "Habits",
    supportedModes: ["associated", "shared", "collaborative"],
    collaborativeCapabilities: [
      {
        id: "progress.edit",
        label: "Record current-day progress",
        description:
          "Record eligible progress for the current day without changing habit configuration or history.",
      },
      {
        id: "history.edit",
        label: "Correct historical progress",
        description:
          "Correct existing historical Habit progress without changing private notes or configuration.",
      },
      {
        id: "configuration.edit",
        label: "Edit Habit presentation",
        description:
          "Edit the Habit name, description, category, color and icon without changing tracking or recurrence.",
      },
    ],
  },
} as const satisfies Record<string, ResourceDefinition>;
