import type {
  ResourceDefinition,
} from "@/types/relationship/resources";

export const GOAL_RESOURCE_DEFINITIONS = {
  goal: {
    module: "goals",
    resourceType: "goal",
    singularLabel: "Goal",
    pluralLabel: "Goals",

    supportedModes: [
      "associated",
      "shared",
      "collaborative",
    ],

    collaborativeCapabilities: [
      {
        id: "progress.add",
        label: "Record Goal progress",
        description:
          "Record eligible Goal progress without changing measurement configuration, lifecycle, or private writing.",
      },
      {
        id: "history.edit",
        label: "Correct Goal progress history",
        description:
          "Correct eligible existing Goal progress records without changing measurement configuration or accessing private writing.",
      },
      {
        id: "configuration.edit",
        label: "Edit Goal configuration",
        description:
          "Update the Goal title, description, and priority.",
      },
      {
        id: "children.manage",
        label: "Manage Goal milestones and actions",
        description:
          "Create, edit, and reorder eligible milestones and actions without modifying private writing or Goal measurement configuration.",
      },
      {
        id: "children.progress",
        label: "Update milestone and action progress",
        description:
          "Perform eligible milestone and action status transitions without changing private writing or Goal measurement configuration.",
      },
    ],
  },
} as const satisfies Record<string, ResourceDefinition>;
