import { z } from "zod";

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_VALIDATION_LIMITS,
  GROWTH_PAGINATION,
  GROWTH_PROFICIENCY_LEVELS,
  GROWTH_ASSESSED_PROFICIENCY_LEVELS,
} from "@/config/growth";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

const limits = GROWTH_VALIDATION_LIMITS;

/* =========================================================
   Identifiers
========================================================= */

export const growthEntityIdSchema = z
  .string()
  .min(1)
  .max(limits.entityIdLength)
  .refine(
    (value) => value === value.trim(),
    "Identifiers cannot contain surrounding whitespace.",
  )
  .refine(
    (value) =>
      !value.includes("/") &&
      value !== "." &&
      value !== ".." &&
      !/^__.*__$/.test(value),
    "Invalid document identifier.",
  )
  .refine(
    (value) =>
      Array.from(value).every((character) => {
        const code = character.codePointAt(0)!;

        return code > 31 && code !== 127;
      }),
    "Identifiers cannot contain control characters.",
  );

export const growthUserIdSchema =
  growthEntityIdSchema;

export const growthOperationIdSchema =
  growthEntityIdSchema;

/* =========================================================
   Versions and sequences
========================================================= */

export const growthSchemaVersionSchema =
  z.literal(GROWTH_SCHEMA_VERSION);

export const growthEntityVersionSchema = z
  .number()
  .int()
  .min(1)
  .max(limits.maximumVersion);

export const growthRevisionNumberSchema =
  growthEntityVersionSchema;

export const growthProjectionVersionSchema =
  growthEntityVersionSchema;

export const growthEventSequenceSchema = z
  .number()
  .int()
  .min(1)
  .max(limits.maximumSequence);

/* =========================================================
   Ordering
========================================================= */

export const growthOrderSchema = z
  .number()
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER);

/* =========================================================
   User-entered text
========================================================= */

export const growthTitleSchema = z
  .string()
  .trim()
  .min(1)
  .max(limits.titleLength);

export const growthNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(limits.nameLength);

export const growthDescriptionSchema = z
  .string()
  .trim()
  .max(limits.descriptionLength);

export const growthNotesSchema = z
  .string()
  .trim()
  .max(limits.notesLength);

export const growthTagNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(limits.tagLength);

/* =========================================================
   Normalized search values
========================================================= */

function normalizedTextSchema(maximumLength: number) {
  return z
    .string()
    .min(1)
    .max(maximumLength * 4)
    .refine(
      (value) =>
        value === normalizeGrowthText(value),
      "Text must be normalized.",
    );
}

export const growthNormalizedTitleSchema =
  normalizedTextSchema(limits.titleLength);

export const growthNormalizedNameSchema =
  normalizedTextSchema(limits.nameLength);

export const growthNormalizedTagNameSchema =
  normalizedTextSchema(limits.tagLength);

/* =========================================================
   Absolute timestamps
========================================================= */

export const growthTimestampSchema = z
  .iso
  .datetime({ offset: true, precision: 3 })
  .refine(
    (value) => Number.isFinite(Date.parse(value)),
    "Invalid timestamp.",
  );

/* =========================================================
   Calendar dates
========================================================= */

export const growthDateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    if (value.startsWith("0000")) {
      return false;
    }

    const date = new Date(
      value + "T00:00:00.000Z",
    );

    return (
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }, "Invalid calendar date.");

/* =========================================================
   Timezones
========================================================= */

export const growthTimezoneSchema = z
  .string()
  .min(1)
  .max(100)
  .refine((value) => {
    if (
      value !== value.trim() ||
      /^[+-]/.test(value)
    ) {
      return false;
    }

    try {
      new Intl.DateTimeFormat("en-US", {
        timeZone: value,
      });

      return true;
    } catch {
      return false;
    }
  }, "Invalid timezone identifier.");

/* =========================================================
   Proficiency
========================================================= */

export const growthProficiencySchema =
  z.union(
    GROWTH_PROFICIENCY_LEVELS.map(
      (level) => z.literal(level),
    ),
  );

export const growthAssessedProficiencySchema =
  z.union(
    GROWTH_ASSESSED_PROFICIENCY_LEVELS.map(
      (level) => z.literal(level),
    ),
  );

/* =========================================================
   Unique identifier arrays
========================================================= */

function uniqueIdentifierArray(maximumCount: number) {
  return z
    .array(growthEntityIdSchema)
    .max(maximumCount)
    .refine(
      (values) =>
        new Set(values).size === values.length,
      "Duplicate identifiers are not allowed.",
    );
}

export const growthTagIdsSchema =
  uniqueIdentifierArray(limits.tagCount);

export const growthAssociationIdsSchema =
  uniqueIdentifierArray(limits.associationCount);

/* =========================================================
   Pagination
========================================================= */

export const growthPageSizeSchema = z
  .number()
  .int()
  .min(1)
  .max(GROWTH_PAGINATION.maximumPageSize);
