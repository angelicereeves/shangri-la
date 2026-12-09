import {
  getDocFromServer,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  runTransaction,
  startAfter,
} from "firebase/firestore";

import { db } from "@/lib/firebase/client";

import {
  goalRecurringDefinitionsCollection,
  goalRecurringDefinitionDocument,
  newGoalRecurringDefinitionDocument,
  goalRecurringDefinitionRevisionDocument,
  goalRecurringDefinitionRevisionsCollection,
  goalRecurringOccurrencesCollection,
} from "@/lib/firebase/goalReferences";

import {
  deserializeGoalDocument,
  serializeGoalData,
} from "@/lib/firebase/goalSerialization";

import {
  createGoalRecurringDefinitionInputSchema,
  updateGoalRecurringDefinitionInputSchema,
  goalRecurringDefinitionDocumentSchema,
  goalRecurringDefinitionRevisionSchema,
  goalRecurringOccurrenceDocumentSchema,
  type GoalRecurringDefinition,
  type GoalRecurringDefinitionRevision,
  type GoalRecurringOccurrence,
} from "@/lib/validation/goalRecurringDefinition";

import {
  createGoalRecurringRevisionId,
} from "@/features/goals/recurrence/goalOccurrenceIdentity";

import {
  throwIfRequestCancelled,
  type RequestCancellationOptions,
} from "@/lib/utils/requestCancellation";

import { GoalConflictError, runGoalVersionedTransaction } from "./goalService";
import { validateNewGoalAssociations } from "./goalAssociationValidation";

/* =========================================================
   Errors
   ========================================================= */

export class GoalRecurringDefinitionNotFoundError
  extends Error {
  constructor() {
    super("This recurring goal definition is no longer available.");
    this.name = "GoalRecurringDefinitionNotFoundError";
  }
}

/* =========================================================
   Public parameters
   ========================================================= */

export interface GoalRecurringDefinitionListOptions
  extends RequestCancellationOptions {
  includeArchived?: boolean;
}

/* =========================================================
   Revision construction
   ========================================================= */

function buildDefinitionRevision(
  definition: GoalRecurringDefinition,
): GoalRecurringDefinitionRevision {
  return goalRecurringDefinitionRevisionSchema.parse({
    id: createGoalRecurringRevisionId(
      definition.definitionRevision,
    ),
    userId: definition.userId,
    definitionId: definition.id,
    definitionRevision: definition.definitionRevision,
    recordedAt: definition.updatedAt,
    configuration: definition.configuration,
    template: definition.template,
  });
}

/* =========================================================
   Definition retrieval
   ========================================================= */

export async function getGoalRecurringDefinition(
  uid: string,
  definitionId: string,
  options: RequestCancellationOptions = {},
): Promise<GoalRecurringDefinition | null> {
  throwIfRequestCancelled(options.signal);

  const snapshot = await getDocFromServer(
    goalRecurringDefinitionDocument(uid, definitionId),
  );

  throwIfRequestCancelled(options.signal);

  if (!snapshot.exists()) {
    return null;
  }

  return deserializeGoalDocument(
    snapshot,
    goalRecurringDefinitionDocumentSchema,
    uid,
  );
}

export async function listGoalRecurringDefinitions(
  uid: string,
  options: GoalRecurringDefinitionListOptions = {},
): Promise<GoalRecurringDefinition[]> {
  throwIfRequestCancelled(options.signal);

  const snapshot = await getDocsFromServer(
    goalRecurringDefinitionsCollection(uid),
  );

  throwIfRequestCancelled(options.signal);

  return snapshot.docs
    .map((document) =>
      deserializeGoalDocument(
        document,
        goalRecurringDefinitionDocumentSchema,
        uid,
      ),
    )
    .filter(
      (definition) =>
        options.includeArchived ||
        definition.archivedAt === undefined,
    )
    .sort(
      (left, right) =>
        right.updatedAt.localeCompare(left.updatedAt) ||
        left.id.localeCompare(right.id),
    );
}

/* =========================================================
   Definition creation
   ========================================================= */

export async function createGoalRecurringDefinition(
  uid: string,
  input: unknown,
): Promise<GoalRecurringDefinition> {
  const fields =
    createGoalRecurringDefinitionInputSchema.parse(input);

  const reference =
    newGoalRecurringDefinitionDocument(uid);

  const recordedAt = new Date().toISOString();

  const definition =
    goalRecurringDefinitionDocumentSchema.parse({
      ...fields,
      id: reference.id,
      userId: uid,
      version: 1,
      definitionRevision: 1,
      createdAt: recordedAt,
      updatedAt: recordedAt,
    });

  const revision = buildDefinitionRevision(definition);

  const revisionReference =
    goalRecurringDefinitionRevisionDocument(
      uid,
      definition.id,
      revision.id,
    );

  return runTransaction(db, async (transaction) => {
    const [existing, existingRevision] =
      await Promise.all([
        transaction.get(reference),
        transaction.get(revisionReference),
      ]);

    if (existing.exists() || existingRevision.exists()) {
      throw new GoalConflictError();
    }

    await validateNewGoalAssociations(
      transaction, uid, definition.template.associations,
    );

    transaction.set(
      reference,
      serializeGoalData(definition),
    );

    transaction.set(
      revisionReference,
      serializeGoalData(revision),
    );

    return definition;
  });
}

/* =========================================================
   Definition editing
   ========================================================= */

export async function updateGoalRecurringDefinition(
  uid: string,
  definitionId: string,
  expectedVersion: number,
  input: unknown,
): Promise<GoalRecurringDefinition> {
  const fields =
    updateGoalRecurringDefinitionInputSchema.parse(input);

  const reference =
    goalRecurringDefinitionDocument(uid, definitionId);

  return runGoalVersionedTransaction(reference, expectedVersion, async (transaction) => {
    const snapshot = await transaction.get(reference);

    if (!snapshot.exists()) {
      throw new GoalRecurringDefinitionNotFoundError();
    }

    const current = deserializeGoalDocument(
      snapshot,
      goalRecurringDefinitionDocumentSchema,
      uid,
    );

    if (current.version !== expectedVersion) {
      throw new GoalConflictError();
    }

    if (current.archivedAt !== undefined) {
      throw new Error(
        "Restore this recurring definition before editing it.",
      );
    }

    if (
      fields.configuration &&
      (
        fields.configuration.frequency !== current.configuration.frequency ||
        fields.configuration.startDateKey !== current.configuration.startDateKey ||
        fields.configuration.endDateKey !== current.configuration.endDateKey
      )
    ) {
      throw new Error(
        "Create a new recurring definition to change its schedule.",
      );
    }

    const candidate =
      goalRecurringDefinitionDocumentSchema.parse({
        ...current,
        configuration:
          fields.configuration ?? current.configuration,
        template: fields.template ?? current.template,
      });

    if (
      JSON.stringify(serializeGoalData(candidate)) ===
      JSON.stringify(serializeGoalData(current))
    ) {
      return current;
    }

    const recordedAt = new Date().toISOString();

    if (recordedAt < current.updatedAt) {
      throw new Error(
        "The current time precedes the last definition update.",
      );
    }

    const next =
      goalRecurringDefinitionDocumentSchema.parse({
        ...candidate,
        version: current.version + 1,
        definitionRevision:
          current.definitionRevision + 1,
        updatedAt: recordedAt,
      });

    const revision = buildDefinitionRevision(next);

    const revisionReference =
      goalRecurringDefinitionRevisionDocument(
        uid,
        definitionId,
        revision.id,
      );

    const existingRevision =
      await transaction.get(revisionReference);

    if (existingRevision.exists()) {
      throw new GoalConflictError();
    }

    await validateNewGoalAssociations(
      transaction,
      uid,
      next.template.associations,
      current.template.associations,
    );

    transaction.set(
      reference,
      serializeGoalData(next),
    );

    transaction.set(
      revisionReference,
      serializeGoalData(revision),
    );

    return next;
  });
}

/* =========================================================
   Definition archival and restoration
   ========================================================= */

export async function transitionGoalRecurringDefinitionArchival(
  uid: string,
  definitionId: string,
  expectedVersion: number,
  archived: boolean,
): Promise<GoalRecurringDefinition> {
  const reference =
    goalRecurringDefinitionDocument(uid, definitionId);

  return runGoalVersionedTransaction(reference, expectedVersion, async (transaction) => {
    const snapshot = await transaction.get(reference);

    if (!snapshot.exists()) {
      throw new GoalRecurringDefinitionNotFoundError();
    }

    const current = deserializeGoalDocument(
      snapshot,
      goalRecurringDefinitionDocumentSchema,
      uid,
    );

    if (current.version !== expectedVersion) {
      throw new GoalConflictError();
    }

    if (
      (current.archivedAt !== undefined) === archived
    ) {
      return current;
    }

    const recordedAt = new Date().toISOString();

    if (recordedAt < current.updatedAt) {
      throw new Error(
        "The current time precedes the last definition update.",
      );
    }

    const next =
      goalRecurringDefinitionDocumentSchema.parse({
        ...current,
        version: current.version + 1,
        updatedAt: recordedAt,
        archivedAt: archived ? recordedAt : undefined,
      });

    transaction.set(
      reference,
      serializeGoalData(next),
    );

    return next;
  });
}

/* =========================================================
   Immutable revision retrieval
   ========================================================= */

export async function listGoalRecurringDefinitionRevisions(
  uid: string,
  definitionId: string,
  options: RequestCancellationOptions = {},
): Promise<GoalRecurringDefinitionRevision[]> {
  throwIfRequestCancelled(options.signal);

  const snapshot = await getDocsFromServer(
    goalRecurringDefinitionRevisionsCollection(
      uid,
      definitionId,
    ),
  );

  throwIfRequestCancelled(options.signal);

  return snapshot.docs
    .map((document) => {
      const revision = deserializeGoalDocument(
        document,
        goalRecurringDefinitionRevisionSchema,
        uid,
      );

      if (revision.definitionId !== definitionId) {
        throw new Error(
          "Recurring definition revision ownership mismatch.",
        );
      }

      if (
        revision.id !== createGoalRecurringRevisionId(
          revision.definitionRevision,
        )
      ) {
        throw new Error(
          "Recurring definition revision identifier mismatch.",
        );
      }

      return revision;
    })
    .sort(
      (left, right) =>
        right.definitionRevision -
        left.definitionRevision,
    );
}

/* =========================================================
   Generated occurrence retrieval
   ========================================================= */

export async function listGoalRecurringOccurrences(
  uid: string,
  definitionId: string,
  options: RequestCancellationOptions & {
    pageSize?: number;
    afterPeriodStartDateKey?: string;
  } = {},
): Promise<GoalRecurringOccurrence[]> {
  throwIfRequestCancelled(options.signal);

  const occurrences = query(
    goalRecurringOccurrencesCollection(uid, definitionId),
    orderBy("provenance.periodStartDateKey", "desc"),
  );
  const fromCursor = options.afterPeriodStartDateKey === undefined
    ? occurrences
    : query(occurrences, startAfter(options.afterPeriodStartDateKey));
  const snapshot = await getDocsFromServer(
    options.pageSize === undefined ? fromCursor : query(fromCursor, limit(options.pageSize)),
  );

  throwIfRequestCancelled(options.signal);

  return snapshot.docs.map((document) => {
    const occurrence = deserializeGoalDocument(
      document,
      goalRecurringOccurrenceDocumentSchema,
      uid,
    );

    if (occurrence.provenance.definitionId !== definitionId) {
      throw new Error("Recurring occurrence definition mismatch.");
    }

    return occurrence;
  });
}
