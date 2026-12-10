import {
  type CollectionReference,
} from "firebase/firestore";
import { getDocsFromServer } from "@/lib/firebase/goalStore";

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

/* =========================================================
   Goal activity history
========================================================= */

export const goalActivityEventSchema = z.object({
  id: goalEntityIdSchema,
  userId: goalUserIdSchema,
  goalId: goalEntityIdSchema,
  operationId: goalEntityIdSchema,

  sequence: z.number().int().positive(),

  effectiveDateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  recordedAt: z.string().datetime({ offset: true }),

  configurationRevision: goalVersionSchema,
  measurementRevision: goalVersionSchema,
  planningRevision: goalVersionSchema,
  structuralVersion: goalVersionSchema,
  historyVersion: goalVersionSchema,

  reasonId: goalEntityIdSchema.optional(),

  type: z.enum([
    "goal_created",
    "goal_status_changed",
    "goal_completed",
    "goal_reopened",
    "milestone_status_changed",
    "milestone_completed",
    "action_status_changed",
    "progress_recorded",
    "progress_corrected",
    "configuration_changed",
    "measurement_changed",
    "planning_changed",
    "structure_changed",
    "action_moved",
    "goal_archived",
    "goal_restored",
    "reflection_recorded",
    "check_in_recorded",
    "review_recorded",
    "occurrence_generated",
  ]),

  category: z.enum([
    "creation",
    "lifecycle",
    "achievement",
    "achievement_reversal",
    "progress",
    "correction",
    "scope_expansion",
    "scope_reduction",
    "configuration",
    "planning",
    "structure",
    "organization",
    "reflection",
    "check_in",
    "review",
    "archival",
    "recurrence",
  ]),

  previousStatus: z.string().optional(),
  resultingStatus: z.string().optional(),
  structuralOperation: z.string().optional(),
  correctionType: z.string().optional(),
  progressOperationType: z.string().optional(),
  milestoneId: goalEntityIdSchema.nullable().optional(),
  actionId: goalEntityIdSchema.optional(),
  recordId: goalEntityIdSchema.optional(),
  reflectionId: goalEntityIdSchema.optional(),
  checkInId: goalEntityIdSchema.optional(),
  reviewId: goalEntityIdSchema.optional(),
  progressRecordId: goalEntityIdSchema.optional(),
});

export type GoalActivityEvent = z.infer<
  typeof goalActivityEventSchema
>;

export async function listGoalHistoryEvents(
  uid: string,
  goalId: string,
  options: RequestCancellationOptions = {},
): Promise<GoalActivityEvent[]> {
  const events = await readHistoryCollection(
    goalChildCollection(uid, goalId, "historyEvents"),
    goalActivityEventSchema,
    uid,
    goalId,
    options,
  );

  return events.sort(
    (left, right) =>
      right.effectiveDateKey.localeCompare(
        left.effectiveDateKey,
      ) ||
      right.sequence - left.sequence,
  );
}
