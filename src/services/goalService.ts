import {
  getDocFromServer,
  getDocsFromServer,
  runTransaction,
  type Transaction,
  type DocumentReference,
} from "firebase/firestore";

import { db } from "@/lib/firebase/client";

import {
  validateNewGoalAssociations,
} from "./goalAssociationValidation";

import {
  goalsCollection,
  goalDocument,
  goalChildDocument,
  newGoalDocument,
} from "@/lib/firebase/goalReferences";

import {
  serializeGoalDocument,
  serializeGoalData,
  deserializeGoalDocument,
} from "@/lib/firebase/goalSerialization";

import {
  goalDocumentSchema,
} from "@/lib/validation/goalDocument";

import {
  createGoal as planGoalCreation,
} from "@/features/goals/operations/goalCreation";

import {
  editGoal as planGoalEdit,
} from "@/features/goals/operations/goalEditing";

import {
  changeGoalLifecycle,
} from "@/features/goals/operations/goalLifecycle";

import {
  changeGoalArchival,
} from "@/features/goals/operations/goalArchival";

import {
  throwIfRequestCancelled,
  type RequestCancellationOptions,
} from "@/lib/utils/requestCancellation";

/* =========================================================
   Service errors
========================================================= */

export class GoalNotFoundError extends Error {
  constructor() {
    super("This goal could not be found.");
    this.name = "GoalNotFoundError";
  }
}

export class GoalConflictError extends Error {
  constructor() {
    super(
      "This goal has changed since it was opened. " +
      "Refresh the goal and try again.",
    );

    this.name = "GoalConflictError";
  }
}

export class GoalOperationError extends Error {
  constructor(readonly errorCode: string) {
    super(`Goal operation failed: ${errorCode}`);
    this.name = "GoalOperationError";
  }
}

/* =========================================================
   Shared contracts
========================================================= */

type Goal = ReturnType<typeof goalDocumentSchema.parse>;

export interface GoalMutationParameters {
  expectedVersion: number;
  input: unknown;
  effectiveDateKey: string;
}

export interface GoalCreationParameters {
  input: unknown;
  effectiveDateKey: string;
  order: number;
}

/* =========================================================
   Shared transaction helpers
========================================================= */

export async function readTransactionGoal(
  transaction: Transaction,
  reference: DocumentReference,
  uid: string,
  expectedVersion: number,
): Promise<Goal> {
  const snapshot = await transaction.get(reference);

  if (!snapshot.exists()) {
    throw new GoalNotFoundError();
  }

  const goal = deserializeGoalDocument(
    snapshot,
    goalDocumentSchema,
    uid,
  );

  if (goal.version !== expectedVersion) {
    throw new GoalConflictError();
  }

  return goal;
}

export async function assertDocumentsAbsent(
  transaction: Transaction,
  references: readonly DocumentReference[],
): Promise<void> {
  const snapshots = await Promise.all(
    references.map((reference) =>
      transaction.get(reference),
    ),
  );

  if (snapshots.some((snapshot) => snapshot.exists())) {
    throw new GoalConflictError();
  }
}

/* =========================================================
   Retrieve goals
========================================================= */

export async function getGoal(
  uid: string,
  goalId: string,
  options: RequestCancellationOptions = {},
): Promise<Goal | null> {
  throwIfRequestCancelled(options.signal);

  const snapshot = await getDocFromServer(
    goalDocument(uid, goalId),
  );

  throwIfRequestCancelled(options.signal);

  if (!snapshot.exists()) {
    return null;
  }

  return deserializeGoalDocument(
    snapshot,
    goalDocumentSchema,
    uid,
  );
}

export async function requireGoal(
  uid: string,
  goalId: string,
  options: RequestCancellationOptions = {},
): Promise<Goal> {
  const goal = await getGoal(uid, goalId, options);

  if (!goal) {
    throw new GoalNotFoundError();
  }

  return goal;
}

export async function listGoals(
  uid: string,
  options: RequestCancellationOptions & {
    includeArchived?: boolean;
  } = {},
): Promise<Goal[]> {
  throwIfRequestCancelled(options.signal);

  const snapshot = await getDocsFromServer(
    goalsCollection(uid),
  );

  throwIfRequestCancelled(options.signal);

  const goals = snapshot.docs.map((document) =>
    deserializeGoalDocument(
      document,
      goalDocumentSchema,
      uid,
    ),
  );

  return goals
    .filter((goal) =>
      options.includeArchived || !goal.archivedAt,
    )
    .sort((left, right) =>
      left.order - right.order ||
      left.id.localeCompare(right.id),
    );
}

/* =========================================================
   Create a goal atomically
========================================================= */

export interface GoalCreationTransactionExtension {
  prepareInput(transaction: Transaction): Promise<unknown>;

  write(
    transaction: Transaction,
    goal: Goal,
  ): void;
}

export async function createGoal(
  uid: string,
  parameters: GoalCreationParameters,
  extension?: GoalCreationTransactionExtension,
): Promise<Goal> {
  const reference = newGoalDocument(uid);
  const goalId = reference.id;

  const configurationReference =
    goalChildDocument(uid, goalId, "configurationRevisions", "revision-1");

  const measurementReference =
    goalChildDocument(uid, goalId, "measurementRevisions", "revision-1");

  const planningReference =
    goalChildDocument(uid, goalId, "planningRevisions", "revision-1");

  const structuralReference =
    goalChildDocument(uid, goalId, "structuralRevisions", "revision-1");

  const eventReference =
    goalChildDocument(uid, goalId, "historyEvents", "event-1");

  const timestamp = new Date().toISOString();

  return runTransaction(db, async (transaction) => {
    const input = extension
      ? await extension.prepareInput(transaction)
      : parameters.input;
    const result = planGoalCreation({
      input,
      metadata: {
        userId: uid,
        goalId,
        operationId: eventReference.id,
        configurationRevisionId: configurationReference.id,
        measurementRevisionId: measurementReference.id,
        planningRevisionId: planningReference.id,
        structuralRevisionId: structuralReference.id,
        historyEventId: eventReference.id,
        timestamp,
        effectiveDateKey: parameters.effectiveDateKey,
        order: parameters.order,
      },
    });

    if (result.status !== "success") {
      throw new GoalOperationError(result.errorCode);
    }

    if (!extension) {
      await validateNewGoalAssociations(transaction, uid, result.goal.associations);
    }

    await assertDocumentsAbsent(transaction, [
      reference,
      configurationReference,
      measurementReference,
      planningReference,
      structuralReference,
      eventReference,
    ]);

    transaction.set(
      reference,
      serializeGoalDocument(
        result.goal,
        goalDocumentSchema,
      ),
    );

    transaction.set(
      configurationReference,
      serializeGoalData(result.configurationRevision),
    );

    transaction.set(
      measurementReference,
      serializeGoalData(result.measurementRevision),
    );

    transaction.set(
      planningReference,
      serializeGoalData(result.planningRevision),
    );

    transaction.set(
      structuralReference,
      serializeGoalData(result.structuralRevision),
    );

    transaction.set(
      eventReference,
      serializeGoalData(result.historyEvent),
    );

    extension?.write(transaction, result.goal);

    return result.goal;
  });
}

/* =========================================================
   Edit goal details
========================================================= */

export async function updateGoal(
  uid: string,
  goalId: string,
  parameters: GoalMutationParameters,
): Promise<Goal> {
  const reference = goalDocument(uid, goalId);

  const revisionReference =
    goalChildDocument(uid, goalId, "configurationRevisions", `revision-${parameters.expectedVersion + 1}`);

  const planningReference = goalChildDocument(uid, goalId, "planningRevisions", `revision-${parameters.expectedVersion + 1}`);

  return runGoalVersionedTransaction(reference, parameters.expectedVersion, async (transaction) => {
    const goal = await readTransactionGoal(
      transaction,
      reference,
      uid,
      parameters.expectedVersion,
    );

    const result = planGoalEdit({
      goal,
      input: parameters.input,

      metadata: {
        userId: uid,
        goalId,
        operationId: revisionReference.id,
        configurationRevisionId: revisionReference.id,
        planningRevisionId: planningReference.id,
        expectedVersion: parameters.expectedVersion,
        timestamp: new Date().toISOString(),
        effectiveDateKey: parameters.effectiveDateKey,
      },
    });

    if (result.status !== "success") {
      throw new GoalOperationError(result.errorCode);
    }

    if (!result.changed) {
      return result.goal;
    }

    await validateNewGoalAssociations(
      transaction,
      uid,
      result.goal.associations,
      goal.associations,
    );

    if (result.configurationRevision) {
      await assertDocumentsAbsent(transaction, [
        revisionReference,
      ]);
    }

    if (result.planningRevision) {
      await assertDocumentsAbsent(transaction, [
        planningReference,
      ]);
    }

    transaction.set(
      reference,
      serializeGoalDocument(
        result.goal,
        goalDocumentSchema,
      ),
    );

    if (result.configurationRevision) {
      transaction.set(
        revisionReference,
        serializeGoalData(result.configurationRevision),
      );
    }

    if (result.planningRevision) {
      transaction.set(
        planningReference,
        serializeGoalData(result.planningRevision),
      );
    }

    return result.goal;
  });
}

export async function runGoalVersionedTransaction<T>(
  reference: DocumentReference,
  expectedVersion: number,
  operation: (transaction: Transaction) => Promise<T>,
): Promise<T> {
  try {
    return await runTransaction(db, operation);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (
        error.code === "permission-denied" ||
        error.code === "aborted" ||
        error.code === "already-exists"
      )
    ) {
      let currentVersion: unknown;

      try {
        currentVersion = (await getDocFromServer(reference)).data()?.version;
      } catch {
        // Preserve the original transaction error if
        // the current goal cannot be retrieved.
      }

      if (
        typeof currentVersion === "number" &&
        currentVersion !== expectedVersion
      ) {
        throw new GoalConflictError();
      }
    }

    throw error;
  }
}

/* =========================================================
   Lifecycle and archival persistence
========================================================= */

async function persistGoalTransition(
  uid: string,
  goalId: string,
  parameters: GoalMutationParameters,
  kind: "lifecycle" | "archival",
): Promise<Goal> {
  const reference = goalDocument(uid, goalId);

  const eventReference =
    kind === "lifecycle"
      ? goalChildDocument(
          uid, goalId, "historyEvents", `lifecycle-${parameters.expectedVersion + 1}`,
        )
      : goalChildDocument(uid, goalId, "historyEvents", `event-${parameters.expectedVersion + 1}`);

  return runGoalVersionedTransaction(reference, parameters.expectedVersion, async (transaction) => {
    const goal = await readTransactionGoal(
      transaction,
      reference,
      uid,
      parameters.expectedVersion,
    );

    const request = {
      goal,
      input: parameters.input,

      metadata: {
        userId: uid,
        goalId,
        operationId: eventReference.id,
        historyEventId: eventReference.id,
        expectedVersion: parameters.expectedVersion,
        eventSequence: goal.version + 1,
        timestamp: new Date().toISOString(),
        effectiveDateKey: parameters.effectiveDateKey,
      },
    };

    const result =
      kind === "lifecycle"
        ? changeGoalLifecycle(request)
        : changeGoalArchival(request);

    if (result.status !== "success") {
      throw new GoalOperationError(result.errorCode);
    }

    await assertDocumentsAbsent(transaction, [
      eventReference,
    ]);

    transaction.set(
      reference,
      serializeGoalDocument(
        result.goal,
        goalDocumentSchema,
      ),
    );

    transaction.set(
      eventReference,
      serializeGoalData(result.historyEvent),
    );

    return result.goal;
  });
}

export function transitionGoalLifecycle(
  uid: string,
  goalId: string,
  parameters: GoalMutationParameters,
): Promise<Goal> {
  return persistGoalTransition(
    uid,
    goalId,
    parameters,
    "lifecycle",
  );
}

export function transitionGoalArchival(
  uid: string,
  goalId: string,
  parameters: GoalMutationParameters,
): Promise<Goal> {
  return persistGoalTransition(
    uid,
    goalId,
    parameters,
    "archival",
  );
}
