import type {
  ScheduleMutationMetadata,
} from "@/types/scheduleMutation";

import type {
  ScheduleCacheTarget,
} from "@/types/scheduleState";

/* =========================================================
   Determine affected cache resources
========================================================= */

export function getMutationRecoveryTargets(
  mutation: ScheduleMutationMetadata
): ScheduleCacheTarget[] {
  switch (mutation.type) {
    /* -----------------------------------------------------
       Templates
    ----------------------------------------------------- */

    case "create-template":
    case "update-template":
    case "duplicate-template":
    case "archive-template":
    case "restore-template":
    case "add-template-activity":
    case "update-template-activity":
    case "remove-template-activity":
    case "duplicate-template-activity":
    case "reorder-template-activities":
      return [
        {
          type: "templates",
        },
      ];

    /* -----------------------------------------------------
       Recurring assignments
    ----------------------------------------------------- */

    case "create-assignment":
    case "update-assignment":
    case "disable-assignment":
    case "enable-assignment":
    case "end-assignment":
    case "split-assignment":
      return [
        {
          type: "assignments",
        },
      ];

    /* -----------------------------------------------------
       Date overrides
    ----------------------------------------------------- */

    case "save-override":
    case "delete-override":
    case "add-day-activity":
    case "update-day-activity":
    case "remove-day-activity":
    case "restore-day-activity":
      return [
        {
          type: "overrides",

          dateKey: mutation.dateKey,
        },
      ];

    /* -----------------------------------------------------
       Daily records and activity progress
    ----------------------------------------------------- */

    case "initialize-daily-record":
    case "update-activity-progress":
    case "reset-activity-progress":
    case "update-daily-notes":
    case "finalize-daily-record":
      return [
        {
          type: "daily-records",

          dateKey: mutation.dateKey,
        },
      ];

    /* -----------------------------------------------------
       Unknown or future mutation types
    ----------------------------------------------------- */

    default:
      return [
        {
          type: "all",
        },
      ];
  }
}