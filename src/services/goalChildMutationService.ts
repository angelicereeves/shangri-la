import {
  runTransaction,
  type DocumentReference,
} from "firebase/firestore";

import { db } from "@/lib/firebase/client";

import {
  goalDocument,
  goalChildDocument,
  newGoalChildDocument,
} from "@/lib/firebase/goalReferences";

import {
  serializeGoalData,
  serializeGoalDocument,
} from "@/lib/firebase/goalSerialization";

import {
  goalDocumentSchema,
} from "@/lib/validation/goalDocument";

import {
  goalMilestoneDocumentSchema,
} from "@/lib/validation/goalMilestone";

import {
  goalActionDocumentSchema,
} from "@/lib/validation/goalAction";

import {
  createGoalMilestone as planMilestoneCreation,
} from "@/features/goals/operations/goalMilestoneCreation";

import {
  mutateGoalMilestone as planMilestoneMutation,
} from "@/features/goals/operations/goalMilestoneMutation";

import {
  createGoalAction as planActionCreation,
  mutateGoalAction as planActionMutation,
} from "@/features/goals/operations/goalActionOperations";

import {
  updateGoalStructure,
} from "@/features/goals/operations/goalStructureUpdate";

import {
  buildGoalChildHistory,
  type GoalChildHistoryInput,
} from "@/features/goals/operations/goalChildHistory";

import {
  evaluateMilestoneReadiness,
} from "@/features/goals/utils/goalMilestoneReadiness";

import {
  requireGoal,
  readTransactionGoal,
  assertDocumentsAbsent,
  GoalConflictError,
  GoalOperationError,
} from "./goalService";

import {
  loadGoalChildren,
} from "./goalChildService";

import type {
  Goal,
  GoalMilestone,
  GoalAction,
} from "@/types/goals";

import type {
  GoalStructuralOperation,
  MilestoneCompletionRequirements,
} from "@/types/goalHistory";

/* =========================================================
   Public contracts
========================================================= */

interface SharedChildParameters {
  expectedGoalVersion: number;
  effectiveDateKey: string;
  input: unknown;
}

export interface GoalChildCreationParameters
  extends SharedChildParameters {
  order: number;
}

export interface GoalChildMutationParameters
  extends SharedChildParameters {
  entityId: string;
  expectedVersion: number;
}

export interface GoalChildMutationResult<T> {
  goal: Goal;
  entity: T;
  changed: boolean;
}

type ChildRequest =
  | {
      entityType: "milestone" | "action";
      kind: "create";
      parameters: GoalChildCreationParameters;
    }
  | {
      entityType: "milestone" | "action";
      kind: "mutate";
      parameters: GoalChildMutationParameters;
    };

/* =========================================================
   Structural history classification
========================================================= */

function classifyMilestoneChange(
  previous: GoalMilestone | null,
  current: GoalMilestone,
): GoalStructuralOperation | undefined {
  if (!previous) return "milestone_added";

  if (!previous.archivedAt && current.archivedAt) {
    return "milestone_archived";
  }

  if (previous.archivedAt && !current.archivedAt) {
    return "milestone_restored";
  }

  if (
    previous.status !== "cancelled" &&
    current.status === "cancelled"
  ) {
    return "milestone_cancelled";
  }

  if (
    previous.status === "cancelled" &&
    current.status !== "cancelled"
  ) {
    return "milestone_reinstated";
  }

  if (previous.weight !== current.weight) {
    return "milestone_weights_changed";
  }

  const before = new Set(previous.dependencyIds);
  const after = new Set(current.dependencyIds);

  const added = current.dependencyIds.some(
    (id) => !before.has(id),
  );

  const removed = previous.dependencyIds.some(
    (id) => !after.has(id),
  );

  if (added && removed) return "dependency_replaced";
  if (added) return "dependency_added";
  if (removed) return "dependency_removed";

  return undefined;
}

function classifyActionChange(
  previous: GoalAction | null,
  current: GoalAction,
): GoalStructuralOperation | undefined {
  if (!previous) return "action_added";

  if (!previous.archivedAt && current.archivedAt) {
    return "action_archived";
  }

  if (previous.archivedAt && !current.archivedAt) {
    return "action_restored";
  }

  if (previous.milestoneId !== current.milestoneId) {
    return "action_moved";
  }

  if (previous.isRequired !== current.isRequired) {
    return "action_requirement_changed";
  }

  return undefined;
}

/* =========================================================
   Completion requirements
========================================================= */

function getCompletionRequirements(
  goal: Goal,
  milestones: GoalMilestone[],
  actions: GoalAction[],
  previous: GoalMilestone | null,
  current: GoalMilestone,
  input: unknown,
): MilestoneCompletionRequirements | undefined {
  if (
    !previous ||
    previous.status === "completed" ||
    current.status !== "completed"
  ) {
    return undefined;
  }

  const confirmed =
    input !== null &&
    typeof input === "object" &&
    "successCriteriaConfirmed" in input &&
    input.successCriteriaConfirmed === true;

  const readiness = evaluateMilestoneReadiness({
    goal,
    milestones,
    actions,
    milestoneId: current.id,
    context: {
      userId: goal.userId,
      goalId: goal.id,
    },
    successCriteriaConfirmed: confirmed,
  });

  const satisfied = new Set(
    readiness.satisfiedPrerequisiteIds,
  );

  const completed = new Set(
    readiness.completedRequiredActionIds,
  );

  return {
    prerequisiteIds: [...readiness.prerequisiteIds],

    requiredActionIds: [...readiness.requiredActionIds],

    unsatisfiedPrerequisiteIds:
      readiness.prerequisiteIds.filter(
        (id) => !satisfied.has(id),
      ),

    unfinishedRequiredActionIds:
      readiness.requiredActionIds.filter(
        (id) => !completed.has(id),
      ),

    successCriteriaConfirmed: confirmed,

    overrideUsed:
      readiness.status === "override_required",
  };
}

/* =========================================================
   Shared child mutation transaction
========================================================= */

async function persistGoalChild(
  uid: string,
  goalId: string,
  request: ChildRequest,
): Promise<
  GoalChildMutationResult<GoalMilestone | GoalAction>
> {
  const { parameters, entityType } = request;

  const initialGoal = await requireGoal(uid, goalId);

  if (
    initialGoal.version !== parameters.expectedGoalVersion
  ) {
    throw new GoalConflictError();
  }

  const children = await loadGoalChildren(uid, goalId);

  const parentReference = goalDocument(uid, goalId);

  const collectionName =
    entityType === "milestone"
      ? "milestones"
      : "actions";

  const childReference =
    request.kind === "create"
      ? newGoalChildDocument(
          uid,
          goalId,
          collectionName,
        )
      : goalChildDocument(
          uid,
          goalId,
          collectionName,
          request.parameters.entityId,
        );

  const structuralReference = newGoalChildDocument(
    uid, goalId, "structuralRevisions",
  );

  const measurementReference = newGoalChildDocument(
    uid, goalId, "measurementRevisions",
  );

  const configurationReference = newGoalChildDocument(
    uid, goalId, "configurationRevisions",
  );

  const eventReference = newGoalChildDocument(
    uid, goalId, "historyEvents",
  );

  const evidenceReference = newGoalChildDocument(
    uid, goalId, "derivationEvidence",
  );

  return runTransaction(db, async (transaction) => {
    const goal = await readTransactionGoal(
      transaction,
      parentReference,
      uid,
      parameters.expectedGoalVersion,
    );

    const childSnapshot = await transaction.get(
      childReference,
    );

    if (
      request.kind === "create" &&
      childSnapshot.exists()
    ) {
      throw new GoalConflictError();
    }

    if (
      request.kind === "mutate" &&
      !childSnapshot.exists()
    ) {
      throw new GoalOperationError("child_not_found");
    }

    const timestamp = new Date().toISOString();

    const creationMetadata = {
      userId: uid,
      goalId,
      entityId: childReference.id,
      timestamp,
      order:
        request.kind === "create"
          ? request.parameters.order
          : 0,
    };

    const mutationMetadata = {
      userId: uid,
      goalId,
      entityId: childReference.id,
      timestamp,
      effectiveDateKey: parameters.effectiveDateKey,
      expectedVersion:
        request.kind === "mutate"
          ? request.parameters.expectedVersion
          : 1,
    };

    let milestones = [...children.milestones];
    let actions = [...children.actions];

    let entity: GoalMilestone | GoalAction;

    let historyDetails:
      | Pick<
          Extract<
            GoalChildHistoryInput,
            { entityType: "milestone" }
          >,
          "entityType" |
          "previous" |
          "current" |
          "completionRequirements"
        >
      | Pick<
          Extract<
            GoalChildHistoryInput,
            { entityType: "action" }
          >,
          "entityType" |
          "previous" |
          "current"
        >;

    let structuralOperation:
      GoalStructuralOperation | undefined;

    if (entityType === "milestone") {
      const previous =
        milestones.find(
          (item) => item.id === childReference.id,
        ) ?? null;

      if (request.kind === "mutate") {
        const persisted =
          goalMilestoneDocumentSchema.parse(
            childSnapshot.data(),
          );

        if (
          !previous ||
          persisted.id !== previous.id ||
          persisted.userId !== uid ||
          persisted.goalId !== goalId ||
          persisted.version !== previous.version ||
          persisted.version !==
            request.parameters.expectedVersion
        ) {
          throw new GoalConflictError();
        }
      }

      const result =
        request.kind === "create"
          ? planMilestoneCreation({
              goal,
              milestones,
              input: parameters.input,
              metadata: creationMetadata,
            })
          : planMilestoneMutation({
              goal,
              milestones,
              actions,
              input: parameters.input,
              metadata: mutationMetadata,
            });

      if (result.status !== "success") {
        throw new GoalOperationError(result.errorCode);
      }

      if (
        "changed" in result &&
        result.changed === false
      ) {
        return {
          goal,
          entity: result.milestone,
          changed: false,
        };
      }

      entity = result.milestone;

      historyDetails = {
        entityType: "milestone",
        previous,
        current: result.milestone,
        completionRequirements:
          getCompletionRequirements(
            goal,
            milestones,
            actions,
            previous,
            result.milestone,
            parameters.input,
          ),
      };

      structuralOperation = classifyMilestoneChange(
        previous,
        result.milestone,
      );

      milestones = [
        ...milestones.filter(
          (item) => item.id !== entity.id,
        ),
        result.milestone,
      ];
    } else {
      const previous =
        actions.find(
          (item) => item.id === childReference.id,
        ) ?? null;

      if (request.kind === "mutate") {
        const persisted = goalActionDocumentSchema.parse(
          childSnapshot.data(),
        );

        if (
          !previous ||
          persisted.id !== previous.id ||
          persisted.userId !== uid ||
          persisted.goalId !== goalId ||
          persisted.version !== previous.version ||
          persisted.version !==
            request.parameters.expectedVersion
        ) {
          throw new GoalConflictError();
        }
      }

      const operationInput = {
        goal,
        milestones,
        actions,
        input: parameters.input,
      };

      const result =
        request.kind === "create"
          ? planActionCreation({
              ...operationInput,
              metadata: creationMetadata,
            })
          : planActionMutation({
              ...operationInput,
              metadata: mutationMetadata,
            });

      if (result.status !== "success") {
        throw new GoalOperationError(result.errorCode);
      }

      if (!result.changed) {
        return {
          goal,
          entity: result.action,
          changed: false,
        };
      }

      entity = result.action;

      historyDetails = {
        entityType: "action",
        previous,
        current: result.action,
      };

      structuralOperation = classifyActionChange(
        previous,
        result.action,
      );

      actions = [
        ...actions.filter(
          (item) => item.id !== entity.id,
        ),
        result.action,
      ];
    }

    /* -----------------------------------------------------
       Recalculate parent structure and progress
    ----------------------------------------------------- */

    const update = updateGoalStructure({
      goal,

      previousMilestones: children.milestones,
      previousActions: children.actions,

      milestones,
      actions,

      metadata: {
        userId: uid,
        goalId,
        operationId: eventReference.id,
        expectedVersion: goal.version,
        structuralRevisionId: structuralReference.id,
        measurementRevisionId: measurementReference.id,
        configurationRevisionId:
          configurationReference.id,
        timestamp,
        effectiveDateKey: parameters.effectiveDateKey,
      },
    });

    if (update.status !== "success") {
      throw new GoalOperationError(update.errorCode);
    }

    const history = buildGoalChildHistory({
      ...historyDetails,

      previousGoal: goal,
      update,
      milestones,
      actions,
      structuralOperation,

      metadata: {
        operationId: eventReference.id,
        historyEventId: eventReference.id,
        eventSequence: update.goal.version,
        timestamp,
        effectiveDateKey: parameters.effectiveDateKey,
      },
    });

    if (history.status !== "success") {
      throw new GoalOperationError(history.errorCode);
    }

    /* -----------------------------------------------------
       Collect immutable documents
    ----------------------------------------------------- */

    const immutableWrites: {
      reference: DocumentReference;
      data: object;
    }[] = [];

    if (update.structuralRevision) {
      immutableWrites.push({
        reference: structuralReference,
        data: update.structuralRevision,
      });
    }

    if (update.measurementRevision) {
      immutableWrites.push({
        reference: measurementReference,
        data: update.measurementRevision,
      });
    }

    if (update.configurationRevision) {
      immutableWrites.push({
        reference: configurationReference,
        data: update.configurationRevision,
      });
    }

    if (history.historyEvent) {
      immutableWrites.push({
        reference: eventReference,
        data: history.historyEvent,
      });
    }

    if (history.derivationEvidence) {
      immutableWrites.push({
        reference: evidenceReference,
        data: {
          id: evidenceReference.id,
          userId: uid,
          goalId,
          ...history.derivationEvidence,
        },
      });
    }

    await assertDocumentsAbsent(
      transaction,
      immutableWrites.map(
        (write) => write.reference,
      ),
    );

    /* -----------------------------------------------------
       Commit all documents atomically
    ----------------------------------------------------- */

    transaction.set(
      parentReference,
      serializeGoalDocument(
        update.goal,
        goalDocumentSchema,
      ),
    );

    transaction.set(
      childReference,
      entityType === "milestone"
        ? serializeGoalDocument(
            entity,
            goalMilestoneDocumentSchema,
          )
        : serializeGoalDocument(
            entity,
            goalActionDocumentSchema,
          ),
    );

    for (const write of immutableWrites) {
      transaction.set(
        write.reference,
        serializeGoalData(write.data),
      );
    }

    return {
      goal: update.goal,
      entity,
      changed: true,
    };
  });
}

/* =========================================================
   Public milestone operations
========================================================= */

export async function createGoalMilestone(
  uid: string,
  goalId: string,
  parameters: GoalChildCreationParameters,
): Promise<GoalChildMutationResult<GoalMilestone>> {
  const result = await persistGoalChild(
    uid,
    goalId,
    {
      entityType: "milestone",
      kind: "create",
      parameters,
    },
  );

  return {
    ...result,
    entity: goalMilestoneDocumentSchema.parse(
      result.entity,
    ),
  };
}

export async function mutateGoalMilestone(
  uid: string,
  goalId: string,
  parameters: GoalChildMutationParameters,
): Promise<GoalChildMutationResult<GoalMilestone>> {
  const result = await persistGoalChild(
    uid,
    goalId,
    {
      entityType: "milestone",
      kind: "mutate",
      parameters,
    },
  );

  return {
    ...result,
    entity: goalMilestoneDocumentSchema.parse(
      result.entity,
    ),
  };
}

/* =========================================================
   Public action operations
========================================================= */

export async function createGoalAction(
  uid: string,
  goalId: string,
  parameters: GoalChildCreationParameters,
): Promise<GoalChildMutationResult<GoalAction>> {
  const result = await persistGoalChild(
    uid,
    goalId,
    {
      entityType: "action",
      kind: "create",
      parameters,
    },
  );

  return {
    ...result,
    entity: goalActionDocumentSchema.parse(
      result.entity,
    ),
  };
}

export async function mutateGoalAction(
  uid: string,
  goalId: string,
  parameters: GoalChildMutationParameters,
): Promise<GoalChildMutationResult<GoalAction>> {
  const result = await persistGoalChild(
    uid,
    goalId,
    {
      entityType: "action",
      kind: "mutate",
      parameters,
    },
  );

  return {
    ...result,
    entity: goalActionDocumentSchema.parse(
      result.entity,
    ),
  };
}
