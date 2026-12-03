import { z } from "zod";

import {
  JOURNAL_CATEGORIES,
  JOURNAL_MOODS,
  JOURNAL_STATUSES,
  JOURNAL_LIMITS,
} from "@/config/journal";

/* =========================================================
   Shared journal validation
========================================================= */

export const journalEntityIdSchema = z
  .string()
  .min(1)
  .max(150)
  .regex(/^[^/]+$/)
  .refine(
    (value) => value !== "." && value !== "..",
    "Invalid identifier."
  );

export const journalDateKeySchema = z
  .string()
  .regex(
    /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/,
    "Invalid calendar date."
  )
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);

    return (
      !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }, "Invalid calendar date.");

export const journalTimezoneSchema = z
  .string()
  .min(1)
  .max(100)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en-US", {
        timeZone: value,
      });

      return true;
    } catch {
      return false;
    }
  }, "Invalid timezone.");

export const journalCategorySchema = z.enum(
  JOURNAL_CATEGORIES
);

export const journalMoodSchema = z.enum(
  JOURNAL_MOODS
);

export const journalStatusSchema = z.enum(
  JOURNAL_STATUSES
);

/* =========================================================
   Journal content
========================================================= */

export const journalTitleSchema = z
  .string()
  .max(JOURNAL_LIMITS.TITLE_LENGTH);

export const journalContentSchema = z
  .string()
  .max(JOURNAL_LIMITS.CONTENT_LENGTH);

export const journalTagSchema = z
  .string()
  .trim()
  .min(1)
  .max(JOURNAL_LIMITS.TAG_LENGTH);

export const journalTagsSchema = z
  .array(journalTagSchema)
  .max(JOURNAL_LIMITS.MAX_TAGS)
  .refine(
    (tags) =>
      new Set(
        tags.map((tag) => tag.toLowerCase())
      ).size === tags.length,
    "Journal tags must be unique."
  );

/* =========================================================
   Editable fields
========================================================= */

const journalEditableFields = {
  dateKey: journalDateKeySchema,
  timezone: journalTimezoneSchema,

  title: journalTitleSchema,
  content: journalContentSchema,

  category: journalCategorySchema.nullable(),
  mood: journalMoodSchema.nullable(),

  tags: journalTagsSchema,

  favorite: z.boolean(),
  status: journalStatusSchema,

  promptId: journalEntityIdSchema.nullable(),

  promptText: z
    .string()
    .min(1)
    .max(JOURNAL_LIMITS.PROMPT_TEXT_LENGTH)
    .nullable(),
};

interface JournalContentFields {
  content: string;
  status: "draft" | "published";
  promptId: string | null;
  promptText: string | null;
}

function validateJournalContent(
  data: JournalContentFields,
  context: z.RefinementCtx
) {
  if (
    data.status === "published" &&
    data.content.trim().length === 0
  ) {
    context.addIssue({
      code: "custom",
      path: ["content"],
      message: "Write something before completing your entry.",
    });
  }

  if (
    (data.promptId === null) !==
    (data.promptText === null)
  ) {
    context.addIssue({
      code: "custom",
      path: ["promptText"],
      message: "Journal prompt information is incomplete.",
    });
  }
}

/* =========================================================
   Creation and update schemas
========================================================= */

export const createJournalEntrySchema = z
  .object(journalEditableFields)
  .strict()
  .superRefine(validateJournalContent);

export const updateJournalEntrySchema = z
  .object(journalEditableFields)
  .partial()
  .strict();

/* =========================================================
   Complete journal entry
========================================================= */

export const journalEntrySchema = z
  .object({
    ...journalEditableFields,

    id: journalEntityIdSchema,
    userId: journalEntityIdSchema,

    version: z
      .number()
      .int()
      .min(1)
      .max(Number.MAX_SAFE_INTEGER),

    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict()
  .superRefine(validateJournalContent);

/* =========================================================
   Journal pagination
========================================================= */

export const journalPageSizeSchema = z
  .number()
  .int()
  .min(1)
  .max(JOURNAL_LIMITS.MAX_PAGE_SIZE);

export const journalExpectedVersionSchema = z
  .number()
  .int()
  .min(1)
  .max(Number.MAX_SAFE_INTEGER);