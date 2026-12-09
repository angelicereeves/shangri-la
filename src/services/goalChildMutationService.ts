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
  estimateDocumentSize,
  SAFE_DOCUMENT_SIZE_BYTES,
} from "@/lib/firebase/serialization";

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
  runGoalVersionedTransaction,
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

  const structuralReference = goalChildDocument(uid, goalId, "structuralRevisions", `revision-${parameters.expectedGoalVersion + 1}`);

  const measurementReference = goalChildDocument(uid, goalId, "measurementRevisions", `revision-${parameters.expectedGoalVersion + 1}`);

  const configurationReference = goalChildDocument(uid, goalId, "configurationRevisions", `revision-${parameters.expectedGoalVersion + 1}`);

  const eventReference = goalChildDocument(uid, goalId, "historyEvents", `event-${parameters.expectedGoalVersion + 1}`);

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

/* =========================================================
   Atomic child reordering
========================================================= */

export async function reorderGoalChildren(
  uid: string,
  goalId: string,
  parameters: {
    expectedGoalVersion: number;
    kind: "milestone" | "action";
    orderedIds: readonly string[];
  },
): Promise<Goal> {
  const initial = await requireGoal(uid, goalId);

  if (initial.version !== parameters.expectedGoalVersion) {
    throw new GoalConflictError();
  }

  const children = await loadGoalChildren(uid, goalId);

  const collectionName =
    parameters.kind === "milestone"
      ? "milestones"
      : "actions";

  const items = (
    parameters.kind === "milestone"
      ? children.milestones
      : children.actions
  ).filter((item) => item.archivedAt === undefined);

  const ids = new Set(parameters.orderedIds);

  if (
    ids.size !== parameters.orderedIds.length ||
    ids.size !== items.length ||
    items.some((item) => !ids.has(item.id))
  ) {
    throw new GoalOperationError("invalid_child_order");
  }

  const itemMap = new Map(
    items.map((item) => [item.id, item]),
  );

  const parentReference = goalDocument(uid, goalId);

  const references = parameters.orderedIds.map((id) =>
    goalChildDocument(uid, goalId, collectionName, id),
  );

  return runTransaction(db, async (transaction) => {
    const goal = await readTransactionGoal(
      transaction,
      parentReference,
      uid,
      parameters.expectedGoalVersion,
    );

    if (
      goal.archivedAt !== undefined ||
      goal.status === "completed" ||
      goal.status === "abandoned"
    ) {
      throw new GoalOperationError(
        "goal_structure_not_editable",
      );
    }

    const snapshots = await Promise.all(
      references.map((reference) =>
        transaction.get(reference),
      ),
    );

    const timestamp = new Date().toISOString();

    if (Date.parse(timestamp) < Date.parse(goal.updatedAt)) {
      throw new GoalOperationError("timestamp_conflict");
    }

    const writes: {
      reference: DocumentReference;
      data: object;
    }[] = [];

    snapshots.forEach((snapshot, index) => {
      if (!snapshot.exists()) {
        throw new GoalConflictError();
      }

      const item =
        parameters.kind === "milestone"
          ? goalMilestoneDocumentSchema.parse(snapshot.data())
          : goalActionDocumentSchema.parse(snapshot.data());

      const expected = itemMap.get(
        parameters.orderedIds[index],
      );

      if (
        !expected ||
        item.id !== expected.id ||
        item.userId !== uid ||
        item.goalId !== goalId ||
        item.version !== expected.version ||
        item.archivedAt !== undefined
      ) {
        throw new GoalConflictError();
      }

      if (item.order === index) return;

      const candidate = {
        ...item,
        order: index,
        version: item.version + 1,
        updatedAt: timestamp,
      };

      writes.push({
        reference: references[index],
        data:
          parameters.kind === "milestone"
            ? goalMilestoneDocumentSchema.parse(candidate)
            : goalActionDocumentSchema.parse(candidate),
      });
    });

    if (writes.length === 0) return goal;

    const updated = goalDocumentSchema.parse({
      ...goal,
      version: goal.version + 1,
      updatedAt: timestamp,
    });

    transaction.set(
      parentReference,
      serializeGoalDocument(updated, goalDocumentSchema),
    );

    for (const write of writes) {
      transaction.set(
        write.reference,
        serializeGoalData(write.data),
      );
    }

    return updated;
  });
}


/* =========================================================
   Atomic milestone weighting
========================================================= */

export interface GoalMilestoneWeightingParameters {
  expectedGoalVersion: number;
  effectiveDateKey: string;
  weightingMode: "equal" | "custom";

  weights: readonly {
    milestoneId: string;
    weight: number;
  }[];
}

export async function updateGoalMilestoneWeighting(
  uid: string,
  goalId: string,
  parameters: GoalMilestoneWeightingParameters,
): Promise<Goal> {
  const {
    expectedGoalVersion,
    effectiveDateKey,
    weightingMode,
  } = parameters;

  const requestedWeights = parameters.weights.map(
    (item) => ({
      milestoneId: item.milestoneId,
      weight: item.weight,
    }),
  );

  /* -------------------------------------------------------
     Validate weighting request
  ------------------------------------------------------- */

  if (
    weightingMode !== "equal" &&
    weightingMode !== "custom"
  ) {
    throw new GoalOperationError("invalid_weighting_mode");
  }

  const initialGoal = await requireGoal(uid, goalId);

  if (initialGoal.version !== expectedGoalVersion) {
    throw new GoalConflictError();
  }

  const children = await loadGoalChildren(uid, goalId);

  const isApplicable = (milestone: GoalMilestone) =>
    milestone.archivedAt === undefined &&
    milestone.status !== "skipped" &&
    milestone.status !== "cancelled";

  const applicableMilestones =
    children.milestones.filter(isApplicable);

  const applicableIds = new Set(
    applicableMilestones.map((item) => item.id),
  );

  const weightMap = new Map(
    requestedWeights.map((item) => [
      item.milestoneId,
      item.weight,
    ]),
  );

  if (weightingMode === "equal") {
    if (requestedWeights.length !== 0) {
      throw new GoalOperationError(
        "invalid_milestone_allocation",
      );
    }
  } else {
    if (
      weightMap.size !== requestedWeights.length ||
      weightMap.size !== applicableIds.size ||
      requestedWeights.some(
        (item) =>
          !applicableIds.has(item.milestoneId) ||
          !Number.isSafeInteger(item.weight) ||
          item.weight <= 0 ||
          item.weight > 10000,
      )
    ) {
      throw new GoalOperationError(
        "invalid_milestone_allocation",
      );
    }

    const total = requestedWeights.reduce(
      (sum, item) => sum + item.weight,
      0,
    );

    if (
      applicableMilestones.length > 0 &&
      total !== 10000
    ) {
      throw new GoalOperationError(
        "invalid_milestone_allocation",
      );
    }
  }

  /* -------------------------------------------------------
     Prepare transaction references
  ------------------------------------------------------- */

  const parentReference = goalDocument(uid, goalId);

  const milestoneReferences =
    applicableMilestones.map((milestone) =>
      goalChildDocument(
        uid,
        goalId,
        "milestones",
        milestone.id,
      ),
    );

  const structuralReference = goalChildDocument(uid, goalId, "structuralRevisions", `revision-${expectedGoalVersion + 1}`);

  const measurementReference = goalChildDocument(uid, goalId, "measurementRevisions", `revision-${expectedGoalVersion + 1}`);

  const configurationReference = goalChildDocument(uid, goalId, "configurationRevisions", `revision-${expectedGoalVersion + 1}`);

  const eventReference = goalChildDocument(uid, goalId, "historyEvents", `event-${expectedGoalVersion + 1}`);

  const evidenceReference = newGoalChildDocument(
    uid, goalId, "derivationEvidence",
  );

  /* -------------------------------------------------------
     Execute atomic weighting transaction
  ------------------------------------------------------- */

  return runGoalVersionedTransaction(parentReference, expectedGoalVersion, async (transaction) => {
    const goal = await readTransactionGoal(
      transaction,
      parentReference,
      uid,
      expectedGoalVersion,
    );

    if (
      goal.archivedAt !== undefined ||
      goal.status === "completed" ||
      goal.status === "abandoned"
    ) {
      throw new GoalOperationError(
        "goal_structure_not_editable",
      );
    }

    if (goal.measurementProjection.status !== "ready") {
      throw new GoalOperationError(
        "projection_not_ready",
      );
    }

    const measurement = goal.measurement;

    const currentMode =
      measurement.type === "milestone"
        ? measurement.weightingMode
        : measurement.type === "hybrid"
          ? measurement.milestoneComponent.weightingMode
          : null;

    if (currentMode === null) {
      throw new GoalOperationError(
        "unsupported_milestone_weighting",
      );
    }

    const modeChanged = currentMode !== weightingMode;

    const snapshots = await Promise.all(
      milestoneReferences.map((reference) =>
        transaction.get(reference),
      ),
    );

    const timestamp = new Date().toISOString();

    if (Date.parse(timestamp) < Date.parse(goal.updatedAt)) {
      throw new GoalOperationError("timestamp_conflict");
    }

    const changedMilestones = new Map<
      string,
      GoalMilestone
    >();

    const milestoneWrites: {
      reference: DocumentReference;
      data: GoalMilestone;
    }[] = [];

    snapshots.forEach((snapshot, index) => {
      if (!snapshot.exists()) {
        throw new GoalConflictError();
      }

      const persisted =
        goalMilestoneDocumentSchema.parse(
          snapshot.data(),
        );

      const expected = applicableMilestones[index];

      if (
        persisted.id !== expected.id ||
        persisted.userId !== uid ||
        persisted.goalId !== goalId ||
        persisted.version !== expected.version ||
        !isApplicable(persisted)
      ) {
        throw new GoalConflictError();
      }

      if (weightingMode === "equal") {
        return;
      }

      const weight = weightMap.get(persisted.id);

      if (weight === undefined) {
        throw new GoalOperationError(
          "invalid_milestone_allocation",
        );
      }

      if (persisted.weight === weight) {
        return;
      }

      if (
        Date.parse(timestamp) <
        Date.parse(persisted.updatedAt)
      ) {
        throw new GoalOperationError(
          "timestamp_conflict",
        );
      }

      const updated =
        goalMilestoneDocumentSchema.parse({
          ...persisted,
          weight,
          version: persisted.version + 1,
          updatedAt: timestamp,
        });

      changedMilestones.set(updated.id, updated);

      milestoneWrites.push({
        reference: milestoneReferences[index],
        data: updated,
      });
    });

    /* -----------------------------------------------------
       Avoid unnecessary revisions and writes
    ----------------------------------------------------- */

    if (!modeChanged && milestoneWrites.length === 0) {
      return goal;
    }

    const milestones = children.milestones.map(
      (milestone) =>
        changedMilestones.get(milestone.id) ??
        milestone,
    );

    /* -----------------------------------------------------
       Recalculate parent structure and measurement
    ----------------------------------------------------- */

    const update = updateGoalStructure({
      goal,
      weightingMode,

      previousMilestones: children.milestones,
      previousActions: children.actions,

      milestones,
      actions: children.actions,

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
        effectiveDateKey,
      },
    });

    if (update.status !== "success") {
      throw new GoalOperationError(update.errorCode);
    }

    /* -----------------------------------------------------
       Build bulk weighting history and derivation evidence
    ----------------------------------------------------- */

    const affectedMilestoneIds = modeChanged
      ? applicableMilestones.map((item) => item.id)
      : [...changedMilestones.keys()];

    const history = buildGoalChildHistory({
      entityType: "weighting",

      affectedMilestoneIds,

      structuralOperation: modeChanged
        ? "milestone_weighting_mode_changed"
        : "milestone_weights_changed",

      previousGoal: goal,
      update,
      milestones,
      actions: children.actions,

      metadata: {
        operationId: eventReference.id,
        historyEventId: eventReference.id,
        eventSequence: update.goal.version,
        timestamp,
        effectiveDateKey,
      },
    });

    if (history.status !== "success") {
      throw new GoalOperationError(history.errorCode);
    }

    /* -----------------------------------------------------
       Collect immutable revision documents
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

    const writes = [
      { reference: parentReference, data: serializeGoalDocument(update.goal, goalDocumentSchema) },
      ...milestoneWrites.map(({ reference, data }) => ({
        reference,
        data: serializeGoalDocument(data, goalMilestoneDocumentSchema),
      })),
      ...immutableWrites.map(({ reference, data }) => ({ reference, data: serializeGoalData(data) })),
    ];

    if (writes.length > 500) {
      throw new GoalOperationError("milestone_weighting_transaction_limit_exceeded");
    }

    // Serialized data size excludes Firestore's encoding and index overhead.
    // Keep headroom beneath the 1 MiB document and 10 MiB request limits.
    let transactionBytes = 0;
    for (const { reference, data } of writes) {
      const bytes = estimateDocumentSize(data) + new TextEncoder().encode(reference.path).byteLength;
      if (bytes > SAFE_DOCUMENT_SIZE_BYTES) {
        throw new GoalOperationError("milestone_weighting_document_size_exceeded");
      }
      transactionBytes += bytes;
    }
    if (transactionBytes > 5 * 1024 * 1024) {
      throw new GoalOperationError("milestone_weighting_request_size_exceeded");
    }

    await assertDocumentsAbsent(
      transaction,
      immutableWrites.map(({ reference }) => reference),
    );

    for (const { reference, data } of writes) {
      transaction.set(reference, data);
    }

    return update.goal;
  });
}
