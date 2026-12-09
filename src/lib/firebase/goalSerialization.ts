import type {
  DocumentData,
  DocumentSnapshot,
} from "firebase/firestore";

interface GoalDocumentIdentity {
  id: string;
  userId: string;
  goalId?: string;
}

interface GoalDocumentParser<T> {
  parse(input: unknown): T;
}

/* =========================================================
   Serialization
========================================================= */

function removeUndefined(value: unknown): unknown {
  if (value === undefined) {
    throw new Error(
      "Unexpected undefined goal document value.",
    );
  }

  if (Array.isArray(value)) {
    return value.map(removeUndefined);
  }

  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .map(([key, entry]) => [
          key,
          removeUndefined(entry),
        ]),
    );
  }

  return value;
}

export function serializeGoalDocument<T>(
  value: unknown,
  schema: GoalDocumentParser<T>,
): DocumentData {
  const validated = schema.parse(value);

  return removeUndefined(validated) as DocumentData;
}

/* =========================================================
   Deserialization and identity verification
========================================================= */

export function deserializeGoalDocument<
  T extends GoalDocumentIdentity,
>(
  snapshot: DocumentSnapshot,
  schema: GoalDocumentParser<T>,
  expectedUserId: string,
  expectedGoalId?: string,
): T {
  if (!snapshot.exists()) {
    throw new Error("Goal document does not exist.");
  }

  const document = schema.parse(snapshot.data());

  if (document.id !== snapshot.id) {
    throw new Error(
      "Goal document identifier mismatch.",
    );
  }

  if (document.userId !== expectedUserId) {
    throw new Error(
      "Goal document ownership mismatch.",
    );
  }

  if (
    expectedGoalId !== undefined &&
    document.goalId !== expectedGoalId
  ) {
    throw new Error(
      "Goal document parent identifier mismatch.",
    );
  }

  return document;
}

/**
 * Serialize an already validated operation result.
 *
 * Only use for documents produced by trusted goal
 * operation functions.
 */
export function serializeGoalData(
  value: object,
): DocumentData {
  return removeUndefined(value) as DocumentData;
}
