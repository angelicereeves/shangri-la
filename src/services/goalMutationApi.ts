import { auth } from "@/lib/firebase/client";
import { encodeGoalOperation } from "@/lib/firebase/goalOperationPayload";
import type { GoalOperation } from "@/services/server/goalOperations";
import { GoalConflictError, GoalNotFoundError, GoalOperationError } from "./goalService";
import { GoalOrganizationNotFoundError } from "./goalOrganizationService";
import { GoalPersonalWritingNotFoundError, GoalProgressLinkError } from "./goalPersonalWritingService";
import { GoalOccurrenceUnavailableError } from "./goalRecurringOccurrenceService";

type ServiceMethods =
  & typeof import("./goalService")
  & typeof import("./goalChildMutationService")
  & typeof import("./goalOrganizationService")
  & typeof import("./goalPersonalWritingService")
  & typeof import("./goalRecurringDefinitionService")
  & typeof import("./goalRecurringOccurrenceService")
  & typeof import("./goalMeasurementEditingService")
  & typeof import("./goalProgressService");

export async function callGoalOperation(
  action: GoalOperation,
  uid: string,
  args: unknown[],
  endpoint = "/api/goals/mutations",
): Promise<unknown> {
  const user = auth.currentUser;
  if (!user || user.uid !== uid) throw new Error("The Goals session has changed.");

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${await user.getIdToken()}`,
      "Content-Type": "application/json",
    },
    body: encodeGoalOperation({ action, args }),
  });
  const result = await response.json();
  if (response.ok && result.success === true) return result.data;
  switch (result.code) {
    case "conflict": throw new GoalConflictError();
    case "GoalNotFoundError": throw new GoalNotFoundError();
    case "GoalOrganizationNotFoundError": throw new GoalOrganizationNotFoundError();
    case "GoalPersonalWritingNotFoundError": throw new GoalPersonalWritingNotFoundError();
    case "GoalProgressLinkError": throw new GoalProgressLinkError();
    case "GoalOccurrenceUnavailableError": throw new GoalOccurrenceUnavailableError();
    default:
      if (response.status === 422 && result.code !== "GoalAssociationReferenceError") {
        throw new GoalOperationError(result.code);
      }
      throw new Error(result.message ?? "Unable to complete the Goals operation.");
  }
}

export function goalMutation<Operation extends GoalOperation>(
  action: Operation,
  endpoint?: string,
): ServiceMethods[Operation] {
  // The endpoint dispatches these exact operations and applies their request
  // schemas. Keep the existing generic return types at the call sites.
  return ((uid: string, ...args: unknown[]) =>
    callGoalOperation(action, uid, args, endpoint)) as ServiceMethods[Operation];
}

export const createGoal = goalMutation("createGoal");
export const updateGoal = goalMutation("updateGoal");
export const transitionGoalLifecycle = goalMutation("transitionGoalLifecycle");
export const transitionGoalArchival = goalMutation("transitionGoalArchival");
export const updateGoalMeasurement = goalMutation("updateGoalMeasurement");
export const persistGoalProgress = goalMutation("persistGoalProgress");
export const createGoalMilestone = goalMutation("createGoalMilestone");
export const mutateGoalMilestone = goalMutation("mutateGoalMilestone");
export const createGoalAction = goalMutation("createGoalAction");
export const mutateGoalAction = goalMutation("mutateGoalAction");
export const reorderGoalChildren = goalMutation("reorderGoalChildren");
export const updateGoalMilestoneWeighting = goalMutation("updateGoalMilestoneWeighting");
export const createGoalOrganizationEntity = goalMutation("createGoalOrganizationEntity");
export const updateGoalOrganizationEntity = goalMutation("updateGoalOrganizationEntity");
export const transitionGoalOrganizationArchival = goalMutation("transitionGoalOrganizationArchival");
export const reorderGoalOrganizationEntities = goalMutation("reorderGoalOrganizationEntities");
export const createGoalPersonalWriting = goalMutation("createGoalPersonalWriting");
export const updateGoalPersonalWriting = goalMutation("updateGoalPersonalWriting");
export const transitionGoalPersonalWritingArchival = goalMutation("transitionGoalPersonalWritingArchival");
export const createGoalRecurringDefinition = goalMutation("createGoalRecurringDefinition");
export const updateGoalRecurringDefinition = goalMutation("updateGoalRecurringDefinition");
export const transitionGoalRecurringDefinitionArchival = goalMutation("transitionGoalRecurringDefinitionArchival");
export const generateGoalRecurringOccurrence = goalMutation("generateGoalRecurringOccurrence");
