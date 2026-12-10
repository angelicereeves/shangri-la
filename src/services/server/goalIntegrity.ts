import { isDeepStrictEqual } from "node:util";
import {
  validateGoalDocumentRevisionConsistency,
  validateGoalHistoricalRevisionCollectionReferences,
  validateGoalRevisionHistory,
} from "@/features/goals/utils/goalRevisionIntegrity";
import {
  listGoalConfigurationRevisions,
  listGoalHistoryEvents,
  listGoalPlanningRevisions,
  loadGoalProgressHistory,
} from "../goalHistoryService";
import { loadGoalChildren } from "../goalChildService";
import { rebuildPersistedGoalProjection } from "../goalProjectionService";
import { GoalOperationError } from "../goalService";

export async function assertPersistedGoalHistory(uid: string, goalId: string) {
  const [history, configuration, planning, events, children] = await Promise.all([
    loadGoalProgressHistory(uid, goalId),
    listGoalConfigurationRevisions(uid, goalId),
    listGoalPlanningRevisions(uid, goalId),
    listGoalHistoryEvents(uid, goalId),
    loadGoalChildren(uid, goalId),
  ]);
  const { goal } = history;
  const context = { userId: uid, goalId };

  const revisions = [
    ...configuration, ...history.measurementRevisions, ...planning, ...history.structuralRevisions,
  ];
  const revisionTypes = ["configuration", "measurement", "planning", "structure"] as const;
  if (
    configuration.length !== goal.configurationRevision ||
    history.measurementRevisions.length !== goal.measurementRevision ||
    planning.length !== goal.planningRevision ||
    history.structuralRevisions.length !== goal.structuralVersion ||
    revisionTypes.some((type) =>
      !validateGoalRevisionHistory(type, revisions.filter((entry) => entry.type === type), context).valid
    ) ||
    !validateGoalDocumentRevisionConsistency(goal, revisions, context).valid ||
    !validateGoalHistoricalRevisionCollectionReferences(revisions, context).valid ||
    events.some((event) => event.sequence > goal.version ||
      event.configurationRevision > goal.configurationRevision ||
      event.measurementRevision > goal.measurementRevision ||
      event.planningRevision > goal.planningRevision ||
      event.structuralVersion > goal.structuralVersion ||
      event.historyVersion > goal.historyVersion)
  ) {
    throw new GoalOperationError("invalid_persisted_goal_history");
  }

  const rebuilt = rebuildPersistedGoalProjection({
    goal,
    history,
    records: history.records,
    revisions: history.revisions,
    milestones: children.milestones,
    timestamp: goal.updatedAt,
  });

  const persisted = goal.measurementProjection;
  const canonical = rebuilt.measurementProjection;
  if (persisted.status !== "ready" || canonical.status !== "ready" ||
      !isDeepStrictEqual(persisted.state, canonical.state) ||
      persisted.latestEffectiveRecordId !== canonical.latestEffectiveRecordId) {
    throw new GoalOperationError("invalid_persisted_goal_projection");
  }
}
