import type {
  SharedResourceValue,
} from "@/types/relationship/sharedResources";

import type {
  StoredGoal,
} from "./goalAdapterUtilities";

export function projectGoalPlanning(
  planning: StoredGoal["planning"],
): SharedResourceValue {
  const base = {
    type: planning.type,
    plannedStartDate:
      planning.plannedStartDate ?? null,
    targetDate:
      planning.targetDate ?? null,
    linearPacingEnabled:
      planning.linearPacingEnabled,
  };

  if (planning.type === "open_ended") {
    return base;
  }

  const bounded = {
    ...base,
    periodStartDate: planning.periodStartDate,
    periodEndDate: planning.periodEndDate,
  };

  if (planning.type === "weekly") {
    return {
      ...bounded,
      weekStartsOn: planning.weekStartsOn,
    };
  }

  return bounded;
}
