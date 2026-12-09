import {
  getDocsFromServer,
  type CollectionReference,
} from "firebase/firestore";

import { z } from "zod";

import {
  goalChildCollection,
  goalProgressRecordsCollection,
  goalProgressRevisionsCollection,
  goalMeasurementRevisionsCollection,
  goalConfigurationRevisionsCollection,
  goalPlanningRevisionsCollection,
  goalStructuralRevisionsCollection,
  goalDerivationEvidenceCollection,
} from "@/lib/firebase/goalReferences";

import {
  deserializeGoalDocument,
} from "@/lib/firebase/goalSerialization";

import {
  goalProgressRecordSchema,
} from "@/lib/validation/goalProgressRecord";

import {
  goalProgressRecordRevisionSchema,
} from "@/lib/validation/goalProgressRevision";

import {
  goalMeasurementRevisionSchema,
} from "@/lib/validation/goalMeasurementRevision";

import {
  goalConfigurationRevisionSchema,
} from "@/lib/validation/goalConfigurationRevision";

import {
  goalPlanningRevisionSchema,
} from "@/lib/validation/goalPlanningRevision";

import {
  goalStructuralRevisionSchema,
} from "@/lib/validation/goalStructuralRevision";

import {
  goalEntityIdSchema,
  goalUserIdSchema,
  goalVersionSchema,
} from "@/lib/validation/goalPrimitives";

import {
  throwIfRequestCancelled,
  type RequestCancellationOptions,
} from "@/lib/utils/requestCancellation";

import {
  requireGoal,
  GoalConflictError,
} from "./goalService";

/* =========================================================
   Persisted derivation evidence
========================================================= */

export const goalDerivationEvidenceDocumentSchema =
  z.strictObject({
    id: goalEntityIdSchema,
    userId: goalUserIdSchema,
    goalId: goalEntityIdSchema,

    measurementRevision: goalVersionSchema,

    structuralRevision:
      goalStructuralRevisionSchema,

    completionEvidence: z.array(
      z.strictObject({
        milestoneId: goalEntityIdSchema,
        isComplete: z.boolean(),
      }),
    ),
  });

/* =========================================================
   Shared collection retrieval
========================================================= */

async function readHistoryCollection<
  T extends {
    id: string;
    userId: string;
    goalId: string;
  },
>(
  reference: CollectionReference,
  schema: { parse(input: unknown): T },
  uid: string,
  goalId: string,
  options: RequestCancellationOptions,
): Promise<T[]> {
  throwIfRequestCancelled(options.signal);

  const snapshot = await getDocsFromServer(
    reference,
  );

  throwIfRequestCancelled(options.signal);

  return snapshot.docs.map((document) =>
    deserializeGoalDocument(
      document,
      schema,
      uid,
      goalId,
    ),
  );
}

/* =========================================================
   Progress records
========================================================= */

export async function listGoalProgressRecords(
  uid: string,
  goalId: string,
  options: RequestCancellationOptions = {},
) {
  const records = await readHistoryCollection(
    goalProgressRecordsCollection(uid, goalId),
    goalProgressRecordSchema,
    uid,
    goalId,
    options,
  );

  return records.sort(
    (left, right) =>
      left.sequence - right.sequence,
  );
}

/* =========================================================
   Progress record revisions
========================================================= */

export async function listGoalProgressRevisions(
  uid: string,
  goalId: string,
  options: RequestCancellationOptions = {},
) {
  const revisions = await readHistoryCollection(
    goalProgressRevisionsCollection(uid, goalId),
    goalProgressRecordRevisionSchema,
    uid,
    goalId,
    options,
  );

  return revisions.sort(
    (left, right) =>
      left.recordId.localeCompare(right.recordId) ||
      left.revision - right.revision,
  );
}

/* =========================================================
   Measurement revisions
========================================================= */

export async function listGoalMeasurementRevisions(
  uid: string,
  goalId: string,
  options: RequestCancellationOptions = {},
) {
  const revisions = await readHistoryCollection(
    goalMeasurementRevisionsCollection(uid, goalId),
    goalMeasurementRevisionSchema,
    uid,
    goalId,
    options,
  );

  return revisions.sort(
    (left, right) =>
      left.revision - right.revision,
  );
}

/* =========================================================
   Configuration revisions
========================================================= */

export async function listGoalConfigurationRevisions(
  uid: string,
  goalId: string,
  options: RequestCancellationOptions = {},
) {
  const revisions = await readHistoryCollection(
    goalConfigurationRevisionsCollection(uid, goalId),
    goalConfigurationRevisionSchema,
    uid,
    goalId,
    options,
  );

  return revisions.sort(
    (left, right) =>
      left.revision - right.revision,
  );
}

/* =========================================================
   Planning revisions
========================================================= */

export async function listGoalPlanningRevisions(
  uid: string,
  goalId: string,
  options: RequestCancellationOptions = {},
) {
  const revisions = await readHistoryCollection(
    goalPlanningRevisionsCollection(uid, goalId),
    goalPlanningRevisionSchema,
    uid,
    goalId,
    options,
  );

  return revisions.sort(
    (left, right) =>
      left.revision - right.revision,
  );
}

/* =========================================================
   Structural revisions
========================================================= */

export async function listGoalStructuralRevisions(
  uid: string,
  goalId: string,
  options: RequestCancellationOptions = {},
) {
  const revisions = await readHistoryCollection(
    goalStructuralRevisionsCollection(uid, goalId),
    goalStructuralRevisionSchema,
    uid,
    goalId,
    options,
  );

  return revisions.sort(
    (left, right) =>
      left.revision - right.revision,
  );
}

/* =========================================================
   Historical derivation evidence
========================================================= */

export async function listGoalDerivationEvidence(
  uid: string,
  goalId: string,
  options: RequestCancellationOptions = {},
) {
  const documents = await readHistoryCollection(
    goalDerivationEvidenceCollection(uid, goalId),
    goalDerivationEvidenceDocumentSchema,
    uid,
    goalId,
    options,
  );

  return documents
    .map((document) => ({
      measurementRevision:
        document.measurementRevision,

      structuralRevision:
        document.structuralRevision,

      completionEvidence:
        document.completionEvidence,
    }))
    .sort(
      (left, right) =>
        left.measurementRevision -
        right.measurementRevision,
    );
}

/* =========================================================
   Authoritative progress history
========================================================= */

export const goalProgressTextSchema = z.object({
  id: goalEntityIdSchema,
  userId: goalUserIdSchema,
  goalId: goalEntityIdSchema,
  recordId: goalEntityIdSchema,
  operationId: goalEntityIdSchema,
  type: z.enum(["notes", "reason"]),
  text: z.string(),
  createdAt: z.string(),
}).strict();

export type GoalProgressText = z.infer<
  typeof goalProgressTextSchema
>;

export async function listGoalProgressText(
  uid: string,
  goalId: string,
  options: RequestCancellationOptions = {},
): Promise<GoalProgressText[]> {
  throwIfRequestCancelled(options.signal);

  const snapshot = await getDocsFromServer(
    goalChildCollection(uid, goalId, "progressText"),
  );

  throwIfRequestCancelled(options.signal);

  return snapshot.docs.map((document) =>
    deserializeGoalDocument(
      document,
      goalProgressTextSchema,
      uid,
      goalId,
    ),
  );
}

export async function loadGoalProgressHistory(
  uid: string,
  goalId: string,
  options: RequestCancellationOptions = {},
) {
  const initialGoal = await requireGoal(
    uid,
    goalId,
    options,
  );

  const [
    records,
    revisions,
    measurementRevisions,
    structuralRevisions,
    derivationEvidence,
    progressText,
  ] = await Promise.all([
    listGoalProgressRecords(uid, goalId, options),
    listGoalProgressRevisions(uid, goalId, options),
    listGoalMeasurementRevisions(uid, goalId, options),
    listGoalStructuralRevisions(uid, goalId, options),
    listGoalDerivationEvidence(uid, goalId, options),
    listGoalProgressText(uid, goalId, options),
  ]);

  throwIfRequestCancelled(options.signal);

  const currentGoal = await requireGoal(
    uid,
    goalId,
    options,
  );

  if (currentGoal.version !== initialGoal.version) {
    throw new GoalConflictError();
  }

  return {
    goal: currentGoal,
    records,
    revisions,
    measurementRevisions,
    structuralRevisions,
    derivationEvidence,
    progressText,
  };
}

export type GoalProgressHistory = Awaited<
  ReturnType<typeof loadGoalProgressHistory>
>;
