import {
  type Transaction,
} from "firebase/firestore";
import { getDocsFromServer } from "@/lib/firebase/goalStore";

import {
  goalDocument,
  goalChildCollection,
  goalChildDocument,
  newGoalChildDocument,
} from "@/lib/firebase/goalReferences";

import {
  deserializeGoalDocument,
  serializeGoalDocument,
  serializeGoalData,
} from "@/lib/firebase/goalSerialization";

import {
  goalDocumentSchema,
} from "@/lib/validation/goalDocument";

import {
  goalReflectionDocumentSchema,
  goalCheckInDocumentSchema,
  goalReviewDocumentSchema,
  createGoalReflectionInputSchema,
  createGoalCheckInInputSchema,
  createGoalReviewInputSchema,
  updateGoalReflectionInputSchema,
  updateGoalCheckInInputSchema,
  updateGoalReviewInputSchema,
  type GoalReflection,
  type GoalCheckIn,
  type GoalReview,
} from "@/lib/validation/goalPersonalWriting";

import {
  throwIfRequestCancelled,
  type RequestCancellationOptions,
} from "@/lib/utils/requestCancellation";

import type {
  GoalHistoryEvent,
} from "@/types/goalHistory";

import type { Goal } from "@/types/goals";
import { goalProgressRecordSchema } from "@/lib/validation/goalProgressRecord";

import { GoalConflictError, runGoalVersionedTransaction } from "./goalService";

/* =========================================================
   Personal writing contracts
   ========================================================= */

export type GoalPersonalWritingKind =
  | "reflections"
  | "checkIns"
  | "reviews";

interface GoalPersonalWritingEntityMap {
  reflections: GoalReflection;
  checkIns: GoalCheckIn;
  reviews: GoalReview;
}

export type GoalPersonalWritingEntity<
  K extends GoalPersonalWritingKind =
    GoalPersonalWritingKind,
> = GoalPersonalWritingEntityMap[K];

interface Parser<T> {
  parse(input: unknown): T;
}

interface WritingDefinition<
  K extends GoalPersonalWritingKind,
> {
  document: Parser<GoalPersonalWritingEntity<K>>;
  create: Parser<object>;
  update: Parser<object>;
}

const definitions: {
  [K in GoalPersonalWritingKind]: WritingDefinition<K>;
} = {
  reflections: {
    document: goalReflectionDocumentSchema,
    create: createGoalReflectionInputSchema,
    update: updateGoalReflectionInputSchema,
  },
  checkIns: {
    document: goalCheckInDocumentSchema,
    create: createGoalCheckInInputSchema,
    update: updateGoalCheckInInputSchema,
  },
  reviews: {
    document: goalReviewDocumentSchema,
    create: createGoalReviewInputSchema,
    update: updateGoalReviewInputSchema,
  },
};

function getDefinition<
  K extends GoalPersonalWritingKind,
>(kind: K): WritingDefinition<K> {
  return definitions[kind];
}

export class GoalPersonalWritingNotFoundError extends Error {
  constructor() {
    super("This entry is no longer available.");
    this.name = "GoalPersonalWritingNotFoundError";
  }
}

export class GoalProgressLinkError extends Error {
  constructor() {
    super("Choose an active progress record from this goal.");
    this.name = "GoalProgressLinkError";
  }
}

/* =========================================================
   Shared parent mutation
   ========================================================= */

function advanceParent(
  goal: Goal,
  recordedAt: string,
): Goal {
  if (goal.archivedAt !== undefined) {
    throw new Error(
      "Restore this goal before changing its personal writing.",
    );
  }

  if (recordedAt < goal.updatedAt) {
    throw new Error("Invalid operation timestamp.");
  }

  return goalDocumentSchema.parse({
    ...goal,
    version: goal.version + 1,
    updatedAt: recordedAt,
  });
}

/* =========================================================
   Personal writing history events
   ========================================================= */

async function validateCheckInProgressLink(
  transaction: Transaction,
  entry: GoalPersonalWritingEntity,
  previous?: GoalPersonalWritingEntity,
): Promise<void> {
  const progressRecordId = "progressRecordId" in entry ? entry.progressRecordId : undefined;
  if (!progressRecordId || (previous && "progressRecordId" in previous &&
    previous.progressRecordId === progressRecordId)) {
    return;
  }

  const snapshot = await transaction.get(
    goalChildDocument(entry.userId, entry.goalId, "progressRecords", progressRecordId),
  );
  if (!snapshot.exists() || deserializeGoalDocument(
    snapshot, goalProgressRecordSchema, entry.userId, entry.goalId,
  ).status !== "effective") {
    throw new GoalProgressLinkError();
  }
}

function buildWritingEvent(
  kind: GoalPersonalWritingKind,
  goal: Goal,
  entry: GoalPersonalWritingEntity,
  eventId: string,
): GoalHistoryEvent {
  const base = {
    id: eventId,
    userId: goal.userId,
    goalId: goal.id,
    operationId: eventId,
    sequence: goal.version,
    effectiveDateKey: entry.dateKey,
    recordedAt: goal.updatedAt,
    configurationRevision: goal.configurationRevision,
    measurementRevision: goal.measurementRevision,
    planningRevision: goal.planningRevision,
    structuralVersion: goal.structuralVersion,
    historyVersion: goal.historyVersion,
  };

  switch (kind) {
    case "reflections":
      return {
        ...base,
        type: "reflection_recorded",
        category: "reflection",
        reflectionId: entry.id,
      };

    case "checkIns":
      return {
        ...base,
        type: "check_in_recorded",
        category: "check_in",
        checkInId: entry.id,
        ...("progressRecordId" in entry && entry.progressRecordId
          ? { progressRecordId: entry.progressRecordId }
          : {}),
      };

    case "reviews":
      return {
        ...base,
        type: "review_recorded",
        category: "review",
        reviewId: entry.id,
      };
  }
}

/* =========================================================
   List entries
   ========================================================= */

export interface GoalPersonalWritingListOptions
  extends RequestCancellationOptions {
  includeArchived?: boolean;
}

export async function listGoalPersonalWriting<
  K extends GoalPersonalWritingKind,
>(
  uid: string,
  goalId: string,
  kind: K,
  options: GoalPersonalWritingListOptions = {},
): Promise<GoalPersonalWritingEntity<K>[]> {
  throwIfRequestCancelled(options.signal);

  const definition = getDefinition(kind);

  const snapshot = await getDocsFromServer(
    goalChildCollection(uid, goalId, kind),
  );

  throwIfRequestCancelled(options.signal);

  return snapshot.docs
    .map((document) =>
      deserializeGoalDocument(
        document,
        definition.document,
        uid,
        goalId,
      ),
    )
    .filter(
      (entry) =>
        options.includeArchived ||
        entry.archivedAt === undefined,
    )
    .sort(
      (left, right) =>
        right.dateKey.localeCompare(left.dateKey) ||
        right.createdAt.localeCompare(left.createdAt) ||
        left.id.localeCompare(right.id),
    );
}

/* =========================================================
   Create entry and historical event atomically
   ========================================================= */

export async function createGoalPersonalWriting<
  K extends GoalPersonalWritingKind,
>(
  uid: string,
  goalId: string,
  kind: K,
  input: unknown,
  expectedGoalVersion: number,
): Promise<GoalPersonalWritingEntity<K>> {
  const definition = getDefinition(kind);
  const fields = definition.create.parse(input);

  const parentReference = goalDocument(uid, goalId);

  const entryReference = newGoalChildDocument(
    uid,
    goalId,
    kind,
  );

  const eventReference = newGoalChildDocument(
    uid,
    goalId,
    "historyEvents",
  );

  return runGoalVersionedTransaction(parentReference, expectedGoalVersion, async (transaction) => {
    const [
      parentSnapshot,
      entrySnapshot,
      eventSnapshot,
    ] = await Promise.all([
      transaction.get(parentReference),
      transaction.get(entryReference),
      transaction.get(eventReference),
    ]);

    if (!parentSnapshot.exists()) {
      throw new GoalPersonalWritingNotFoundError();
    }

    if (entrySnapshot.exists() || eventSnapshot.exists()) {
      throw new GoalConflictError();
    }

    const currentGoal = deserializeGoalDocument(
      parentSnapshot,
      goalDocumentSchema,
      uid,
    );

    if (currentGoal.version !== expectedGoalVersion) {
      throw new GoalConflictError();
    }

    const recordedAt = new Date().toISOString();

    const nextGoal = advanceParent(
      currentGoal,
      recordedAt,
    );

    const entry = definition.document.parse({
      ...fields,
      id: entryReference.id,
      userId: uid,
      goalId,
      version: 1,
      createdAt: recordedAt,
      updatedAt: recordedAt,
    });

    await validateCheckInProgressLink(transaction, entry);

    const event = buildWritingEvent(
      kind,
      nextGoal,
      entry,
      eventReference.id,
    );

    transaction.set(
      parentReference,
      serializeGoalDocument(nextGoal, goalDocumentSchema),
    );

    transaction.set(
      entryReference,
      serializeGoalDocument(entry, definition.document),
    );

    transaction.set(
      eventReference,
      serializeGoalData(event),
    );

    return entry;
  });
}

/* =========================================================
   Shared entry mutation
   ========================================================= */

type WritingMutation =
  | {
      type: "edit";
      input: unknown;
    }
  | {
      type: "archive";
      archived: boolean;
    };

async function mutateGoalPersonalWriting<
  K extends GoalPersonalWritingKind,
>(
  uid: string,
  goalId: string,
  kind: K,
  entryId: string,
  expectedGoalVersion: number,
  expectedEntryVersion: number,
  mutation: WritingMutation,
): Promise<GoalPersonalWritingEntity<K>> {
  const definition = getDefinition(kind);

  const fields =
    mutation.type === "edit"
      ? definition.update.parse(mutation.input)
      : {};

  const parentReference = goalDocument(uid, goalId);

  const entryReference = goalChildDocument(
    uid,
    goalId,
    kind,
    entryId,
  );

  return runGoalVersionedTransaction(parentReference, expectedGoalVersion, async (transaction) => {
    const [parentSnapshot, entrySnapshot] =
      await Promise.all([
        transaction.get(parentReference),
        transaction.get(entryReference),
      ]);

    if (!parentSnapshot.exists() || !entrySnapshot.exists()) {
      throw new GoalPersonalWritingNotFoundError();
    }

    const goal = deserializeGoalDocument(
      parentSnapshot,
      goalDocumentSchema,
      uid,
    );

    const current = deserializeGoalDocument(
      entrySnapshot,
      definition.document,
      uid,
      goalId,
    );

    if (
      goal.version !== expectedGoalVersion ||
      current.version !== expectedEntryVersion
    ) {
      throw new GoalConflictError();
    }

    if (goal.archivedAt !== undefined) {
      throw new Error("This goal is archived.");
    }

    if (
      mutation.type === "edit" &&
      current.archivedAt !== undefined
    ) {
      throw new Error(
        "Restore this entry before editing it.",
      );
    }

    if (
      mutation.type === "archive" &&
      mutation.archived ===
        (current.archivedAt !== undefined)
    ) {
      return current;
    }

    const recordedAt = new Date().toISOString();

    const candidate = definition.document.parse({
      ...current,
      ...fields,
      ...(mutation.type === "archive" && mutation.archived
        ? { updatedAt: recordedAt }
        : {}),
      ...(mutation.type === "archive"
        ? {
            archivedAt: mutation.archived
              ? recordedAt
              : undefined,
          }
        : {}),
    });

    await validateCheckInProgressLink(transaction, candidate, current);

    if (
      JSON.stringify(
        serializeGoalDocument(candidate, definition.document),
      ) ===
      JSON.stringify(
        serializeGoalDocument(current, definition.document),
      )
    ) {
      return current;
    }

    const nextGoal = advanceParent(goal, recordedAt);

    const nextEntry = definition.document.parse({
      ...candidate,
      version: current.version + 1,
      updatedAt: recordedAt,
    });

    transaction.set(
      parentReference,
      serializeGoalDocument(nextGoal, goalDocumentSchema),
    );

    transaction.set(
      entryReference,
      serializeGoalDocument(
        nextEntry,
        definition.document,
      ),
    );

    return nextEntry;
  });
}

/* =========================================================
   Public mutation operations
   ========================================================= */

export function updateGoalPersonalWriting<
  K extends GoalPersonalWritingKind,
>(
  uid: string,
  goalId: string,
  kind: K,
  entryId: string,
  expectedGoalVersion: number,
  expectedEntryVersion: number,
  input: unknown,
) {
  return mutateGoalPersonalWriting(
    uid,
    goalId,
    kind,
    entryId,
    expectedGoalVersion,
    expectedEntryVersion,
    {
      type: "edit",
      input,
    },
  );
}

export function transitionGoalPersonalWritingArchival<
  K extends GoalPersonalWritingKind,
>(
  uid: string,
  goalId: string,
  kind: K,
  entryId: string,
  expectedGoalVersion: number,
  expectedEntryVersion: number,
  archived: boolean,
) {
  return mutateGoalPersonalWriting(
    uid,
    goalId,
    kind,
    entryId,
    expectedGoalVersion,
    expectedEntryVersion,
    {
      type: "archive",
      archived,
    },
  );
}
