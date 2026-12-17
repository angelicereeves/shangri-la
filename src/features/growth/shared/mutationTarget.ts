import { GrowthDomainError } from "./mutationError";

// Creation IDs are server-assigned. Finishing a timer creates a session,
// while other versioned timer operations return the timer itself.
export function assertGrowthMutationTarget(
  operationType: string,
  payload: unknown,
  result: object,
): void {
  if (!payload || typeof payload !== "object") return;

  if (
    ("entityId" in payload &&
      (!("entityId" in result) || payload.entityId !== result.entityId)) ||
    ("pathId" in payload &&
      (!("pathId" in result) || payload.pathId !== result.pathId)) ||
    ("timerId" in payload && operationType !== "practice.finishTimer" &&
      (!("entityId" in result) || payload.timerId !== result.entityId))
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Growth mutation result does not match the requested target.",
    );
  }
}
