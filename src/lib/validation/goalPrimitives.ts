import { z } from "zod";

/* =========================================================
   Validation limits
   ========================================================= */

export const GOAL_VALIDATION_LIMITS = Object.freeze({
  entityIdLength: 150,

  titleLength: 200,
  nameLength: 100,
  descriptionLength: 5000,
  notesLength: 10000,

  tagLength: 50,
  tagCount: 20,

  associationCount: 50,

  maximumDecimalPlaces: 6,
  maximumScaledValue: 1_000_000_000_000,

  maximumBasisPoints: 10_000,
});

/* =========================================================
   Identifiers
   ========================================================= */

export const goalEntityIdSchema = z
  .string()
  .min(1)
  .max(GOAL_VALIDATION_LIMITS.entityIdLength)
  .refine(
    (value) => value === value.trim(),
    "Identifiers cannot contain surrounding whitespace.",
  )
  .refine(
    (value) => !value.includes("/"),
    "Identifiers cannot contain path separators.",
  )
  .refine(
    (value) => value !== "." && value !== "..",
    "Invalid document identifier.",
  )
  .refine(
    (value) => !/^__.*__$/.test(value),
    "Reserved document identifier.",
  )
  .refine(
    (value) => !/[\u0000-\u001f\u007f]/u.test(value),
    "Identifiers cannot contain control characters.",
  );

export const goalOperationIdSchema = goalEntityIdSchema;

export const goalUserIdSchema = goalEntityIdSchema;

/* =========================================================
   Date and timestamp validation
   ========================================================= */

export function isValidGoalDateKey(
  value: string,
): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  if (value.startsWith("0000-")) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  if (!Number.isFinite(date.getTime())) {
    return false;
  }

  return date.toISOString().slice(0, 10) === value;
}

export const goalDateKeySchema = z
  .string()
  .refine(
    isValidGoalDateKey,
    "Invalid calendar date.",
  );

export const goalTimestampSchema = z.iso.datetime({
  offset: true,
});

/* =========================================================
   Version and sequence validation
   ========================================================= */

export const goalVersionSchema = z
  .number()
  .int()
  .min(1)
  .max(Number.MAX_SAFE_INTEGER);

export const goalSequenceSchema = goalVersionSchema;

export const goalNonNegativeIntegerSchema = z
  .number()
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER);

export const goalOrderSchema =
  goalNonNegativeIntegerSchema;

/* =========================================================
   Numerical measurement validation
   ========================================================= */

export const goalScaledValueSchema = z
  .number()
  .int()
  .min(-GOAL_VALIDATION_LIMITS.maximumScaledValue)
  .max(GOAL_VALIDATION_LIMITS.maximumScaledValue);

export const goalNonNegativeScaledValueSchema =
  goalScaledValueSchema.refine(
    (value) => value >= 0,
    "Measurement cannot be negative.",
  );

export const goalPositiveScaledValueSchema =
  goalScaledValueSchema.refine(
    (value) => value > 0,
    "Measurement must be positive.",
  );

export const goalDecimalPlacesSchema = z
  .number()
  .int()
  .min(0)
  .max(GOAL_VALIDATION_LIMITS.maximumDecimalPlaces);

export const goalBasisPointsSchema = z
  .number()
  .int()
  .min(0)
  .max(GOAL_VALIDATION_LIMITS.maximumBasisPoints);

export const goalPositiveBasisPointsSchema =
  goalBasisPointsSchema.refine(
    (value) => value > 0,
    "Weight must be positive.",
  );

export const goalRatingSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
]);

/* =========================================================
   Shared enumerations
   ========================================================= */

export const goalPrioritySchema = z.enum([
  "low",
  "medium",
  "high",
]);

export const goalDayOfWeekSchema = z.enum([
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
]);

export const goalStatusSchema = z.enum([
  "not_started",
  "active",
  "paused",
  "completed",
  "abandoned",
]);

export const goalMilestoneStatusSchema = z.enum([
  "not_started",
  "in_progress",
  "completed",
  "skipped",
  "cancelled",
]);

export const goalActionStatusSchema = z.enum([
  "pending",
  "in_progress",
  "completed",
  "skipped",
  "cancelled",
]);

/* =========================================================
   Text validation
   ========================================================= */

export const goalTitleSchema = z
  .string()
  .trim()
  .min(1)
  .max(GOAL_VALIDATION_LIMITS.titleLength);

export const goalNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(GOAL_VALIDATION_LIMITS.nameLength);

export const goalDescriptionSchema = z
  .string()
  .trim()
  .min(1)
  .max(GOAL_VALIDATION_LIMITS.descriptionLength);

export const goalNotesSchema = z
  .string()
  .trim()
  .min(1)
  .max(GOAL_VALIDATION_LIMITS.notesLength);

export const goalTagSchema = z
  .string()
  .trim()
  .min(1)
  .max(GOAL_VALIDATION_LIMITS.tagLength);

/* =========================================================
   Collection validation
   ========================================================= */

export const goalTagsSchema = z
  .array(goalTagSchema)
  .max(GOAL_VALIDATION_LIMITS.tagCount)
  .superRefine((tags, context) => {
    const seen = new Set<string>();

    tags.forEach((tag, index) => {
      const normalized = tag
        .normalize("NFC")
        .toLowerCase();

      if (seen.has(normalized)) {
        context.addIssue({
          code: "custom",
          path: [index],
          message: "Duplicate tag.",
        });
      }

      seen.add(normalized);
    });
  });

export const goalAssociationIdsSchema = z
  .array(goalEntityIdSchema)
  .max(GOAL_VALIDATION_LIMITS.associationCount)
  .superRefine((ids, context) => {
    const seen = new Set<string>();

    ids.forEach((id, index) => {
      if (seen.has(id)) {
        context.addIssue({
          code: "custom",
          path: [index],
          message: "Duplicate association identifier.",
        });
      }

      seen.add(id);
    });
  });