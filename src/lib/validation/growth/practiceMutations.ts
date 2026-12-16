import { z } from "zod";

import {
  growthEntityIdSchema,
  growthEntityVersionSchema,
  growthTitleSchema,
  growthNotesSchema,
  growthAssociationIdsSchema,
  growthTagIdsSchema,
} from "./primitives";

import {
  growthOrganizationReferenceSchema,
} from "./common";

import {
  createGrowthMutationRequestSchema,
  growthVersionedMutationShape,
} from "./operations";

import {
  growthPracticeDurationSchema,
} from "./practice";

import {
  growthCanonicalTimestampSchema,
} from "@/lib/firebase/growthTimestamps";

/* =========================================================
   Editable practice activity fields
========================================================= */

const activityPayloadShape = {
  title: growthTitleSchema,

  organization:
    growthOrganizationReferenceSchema.optional(),

  tagIds: growthTagIdsSchema.default([]),

  skillIds:
    growthAssociationIdsSchema.default([]),

  learningItemId:
    growthEntityIdSchema.optional(),

  notes: growthNotesSchema.optional(),

  reflection: growthNotesSchema.optional(),
};

/* =========================================================
   Manual session recording
========================================================= */

export const growthRecordPracticeSessionPayloadSchema =
  z.strictObject({
    ...activityPayloadShape,

    startedAt: growthCanonicalTimestampSchema,

    endedAt: growthCanonicalTimestampSchema,

    durationMs: growthPracticeDurationSchema,
  })
  .refine(
    (session) =>
      session.durationMs <=
      Date.parse(session.endedAt) -
      Date.parse(session.startedAt),
    {
      path: ["durationMs"],
      message: "Practice duration exceeds elapsed time.",
    },
  );

/* =========================================================
   Session corrections
========================================================= */

export const growthPracticeSessionChangesSchema = z
  .strictObject({
    title: growthTitleSchema.optional(),

    organization:
      growthOrganizationReferenceSchema
        .nullable()
        .optional(),

    tagIds: growthTagIdsSchema.optional(),

    skillIds: growthAssociationIdsSchema.optional(),

    learningItemId:
      growthEntityIdSchema.nullable().optional(),

    notes:
      growthNotesSchema.nullable().optional(),

    reflection:
      growthNotesSchema.nullable().optional(),

    startedAt:
      growthCanonicalTimestampSchema.optional(),

    endedAt:
      growthCanonicalTimestampSchema.optional(),

    durationMs:
      growthPracticeDurationSchema.optional(),
  })
  .refine(
    (changes) =>
      Object.values(changes).some(
        (value) => value !== undefined,
      ),
    "At least one practice session change is required.",
  );

export const growthCorrectPracticeSessionPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    changes: growthPracticeSessionChangesSchema,

    reason: growthNotesSchema.optional(),
  });

const sessionLifecyclePayloadSchema = z.strictObject({
  ...growthVersionedMutationShape,

  reason: growthNotesSchema.optional(),
});

/* =========================================================
   Timer creation
========================================================= */

export const growthStartPracticeTimerPayloadSchema =
  z.strictObject(activityPayloadShape);

/* =========================================================
   Timer identity and concurrency
========================================================= */

const timerExpectationShape = {
  timerId: growthEntityIdSchema,

  expectedVersion: growthEntityVersionSchema,
};

export const growthPracticeTimerExpectationSchema =
  z.strictObject(timerExpectationShape);

/* =========================================================
   Timer completion
========================================================= */

export const growthFinishPracticeTimerPayloadSchema =
  z.strictObject({
    ...timerExpectationShape,

    notes:
      growthNotesSchema.nullable().optional(),

    reflection:
      growthNotesSchema.nullable().optional(),
  });

/* =========================================================
   Practice operation registry
========================================================= */

export const GROWTH_PRACTICE_REQUEST_SCHEMAS =
  Object.freeze({
    "practice.recordSession":
      createGrowthMutationRequestSchema(
        "practice.recordSession",
        growthRecordPracticeSessionPayloadSchema,
      ),

    "practice.correctSession":
      createGrowthMutationRequestSchema(
        "practice.correctSession",
        growthCorrectPracticeSessionPayloadSchema,
      ),

    "practice.voidSession":
      createGrowthMutationRequestSchema(
        "practice.voidSession",
        sessionLifecyclePayloadSchema,
      ),

    "practice.restoreSession":
      createGrowthMutationRequestSchema(
        "practice.restoreSession",
        sessionLifecyclePayloadSchema,
      ),

    "practice.startTimer":
      createGrowthMutationRequestSchema(
        "practice.startTimer",
        growthStartPracticeTimerPayloadSchema,
      ),

    "practice.pauseTimer":
      createGrowthMutationRequestSchema(
        "practice.pauseTimer",
        growthPracticeTimerExpectationSchema,
      ),

    "practice.resumeTimer":
      createGrowthMutationRequestSchema(
        "practice.resumeTimer",
        growthPracticeTimerExpectationSchema,
      ),

    "practice.finishTimer":
      createGrowthMutationRequestSchema(
        "practice.finishTimer",
        growthFinishPracticeTimerPayloadSchema,
      ),

    "practice.discardTimer":
      createGrowthMutationRequestSchema(
        "practice.discardTimer",
        growthPracticeTimerExpectationSchema,
      ),
  });

export type GrowthPracticeOperation =
  keyof typeof GROWTH_PRACTICE_REQUEST_SCHEMAS;

export type GrowthPracticeRequestFor<
  Operation extends GrowthPracticeOperation,
> = z.output<
  (typeof GROWTH_PRACTICE_REQUEST_SCHEMAS)[Operation]
>;

export type GrowthPracticeRequest = {
  [Operation in GrowthPracticeOperation]:
    GrowthPracticeRequestFor<Operation>;
}[GrowthPracticeOperation];

export function isGrowthPracticeOperation(
  value: unknown,
): value is GrowthPracticeOperation {
  return (
    typeof value === "string" &&
    Object.hasOwn(
      GROWTH_PRACTICE_REQUEST_SCHEMAS,
      value,
    )
  );
}
