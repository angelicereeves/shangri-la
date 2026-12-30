import { z } from "zod";

import {
  RELATIONSHIP_CATEGORIES,
  RELATIONSHIP_RECORD_STATUSES,
  CONNECTION_STATUSES,
} from "@/types/relationship/connections";

export const relationshipIdentifierSchema = z
  .string()
  .min(1)
  .max(128)
  .refine(
    (value) =>
      value === value.trim() &&
      !value.includes("/") &&
      !/[\u0000-\u001f\u007f]/.test(value) &&
      value !== "." &&
      value !== ".." &&
      !/^__.*__$/.test(value),
    "Invalid identifier.",
  );

const timestampSchema = z.string().datetime();

export const relationshipDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);

    return (
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }, "Invalid calendar date.");

export const relationshipCategorySchema =
  z.enum(RELATIONSHIP_CATEGORIES);

export const relationshipRecordStatusSchema =
  z.enum(RELATIONSHIP_RECORD_STATUSES);

export const connectionStatusSchema =
  z.enum(CONNECTION_STATUSES);

const relationshipColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .transform((value) => value.toLowerCase());

export const relationshipImportantDateSchema = z
  .object({
    id: relationshipIdentifierSchema,
    label: z.string().trim().min(1).max(100),
    date: relationshipDateSchema,
    repeatsAnnually: z.boolean(),
  })
  .strict();

const importantDatesSchema = z
  .array(relationshipImportantDateSchema)
  .max(100)
  .refine(
    (dates) =>
      new Set(dates.map((date) => date.id)).size ===
      dates.length,
    "Important date identifiers must be unique.",
  );

const presentationFields = {
  name: z.string().trim().min(1).max(100),

  category: relationshipCategorySchema,

  customCategory: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .nullable(),

  description: z
    .string()
    .trim()
    .max(2000)
    .nullable(),

  color: relationshipColorSchema.nullable(),

  icon: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .nullable(),

  startDate: relationshipDateSchema.nullable(),

  importantDates: importantDatesSchema,

  privateNotes: z
    .string()
    .max(10000)
    .nullable(),
};

function validateCategory(
  value: {
    category: string;
    customCategory: string | null;
  },
  context: z.RefinementCtx,
): void {
  if (
    value.category === "custom" &&
    !value.customCategory
  ) {
    context.addIssue({
      code: "custom",
      path: ["customCategory"],
      message: "A custom category name is required.",
    });
  }

  if (
    value.category !== "custom" &&
    value.customCategory !== null
  ) {
    context.addIssue({
      code: "custom",
      path: ["customCategory"],
      message: "Only custom categories may have a custom name.",
    });
  }
}

export const relationshipPresentationSchema = z
  .object(presentationFields)
  .strict()
  .superRefine(validateCategory);

export const createRelationshipSchema = z
  .object({
    name: presentationFields.name,

    category: presentationFields.category,

    customCategory:
      presentationFields.customCategory.default(null),

    description:
      presentationFields.description.default(null),

    color:
      presentationFields.color.default(null),

    icon:
      presentationFields.icon.default(null),

    startDate:
      presentationFields.startDate.default(null),

    importantDates:
      presentationFields.importantDates.default([]),

    privateNotes:
      presentationFields.privateNotes.default(null),
  })
  .strict()
  .superRefine(validateCategory);

export const updateRelationshipSchema = z
  .object(presentationFields)
  .partial()
  .strict()
  .superRefine((value, context) => {
    const entries = Object.entries(value);

    if (entries.length === 0) {
      context.addIssue({
        code: "custom",
        message: "At least one update is required.",
      });
    }

    for (const [key, field] of entries) {
      if (field === undefined) {
        context.addIssue({
          code: "custom",
          path: [key],
          message: "Undefined updates are not allowed.",
        });
      }
    }
  });

export const relationshipRecordSchema = z
  .object({
    ...presentationFields,

    id: relationshipIdentifierSchema,
    ownerUserId: relationshipIdentifierSchema,

    connectionId:
      relationshipIdentifierSchema.nullable(),

    status: relationshipRecordStatusSchema,

    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    archivedAt: timestampSchema.nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    validateCategory(value, context);

    if (
      (value.status === "archived") !==
      (value.archivedAt !== null)
    ) {
      context.addIssue({
        code: "custom",
        path: ["archivedAt"],
        message: "Inconsistent archive state.",
      });
    }

    if (
      Date.parse(value.updatedAt) <
      Date.parse(value.createdAt)
    ) {
      context.addIssue({
        code: "custom",
        path: ["updatedAt"],
        message: "Invalid relationship chronology.",
      });
    }

    if (
      value.archivedAt !== null &&
      (
        Date.parse(value.archivedAt) <
        Date.parse(value.createdAt) ||
        Date.parse(value.archivedAt) >
        Date.parse(value.updatedAt)
      )
    ) {
      context.addIssue({
        code: "custom",
        path: ["archivedAt"],
        message: "Invalid archive chronology.",
      });
    }
  });

export const relationshipConnectionSchema = z
  .object({
    id: relationshipIdentifierSchema,

    participantUserIds: z.tuple([
      relationshipIdentifierSchema,
      relationshipIdentifierSchema,
    ]),

    initiatedByUserId: relationshipIdentifierSchema,
    acceptedByUserId: relationshipIdentifierSchema,

    invitationId: relationshipIdentifierSchema,

    status: connectionStatusSchema,

    connectedAt: timestampSchema,
    updatedAt: timestampSchema,

    disconnectedAt: timestampSchema.nullable(),

    disconnectedByUserId:
      relationshipIdentifierSchema.nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    const [first, second] = value.participantUserIds;

    const participants = new Set(
      value.participantUserIds,
    );

    if (
      first >= second ||
      value.initiatedByUserId === value.acceptedByUserId ||
      !participants.has(value.initiatedByUserId) ||
      !participants.has(value.acceptedByUserId)
    ) {
      context.addIssue({
        code: "custom",
        path: ["participantUserIds"],
        message: "Invalid connection participants.",
      });
    }

    if (
      Date.parse(value.updatedAt) <
      Date.parse(value.connectedAt)
    ) {
      context.addIssue({
        code: "custom",
        path: ["updatedAt"],
        message: "Invalid connection chronology.",
      });
    }

    if (value.status === "connected") {
      if (
        value.disconnectedAt !== null ||
        value.disconnectedByUserId !== null
      ) {
        context.addIssue({
          code: "custom",
          message: "Invalid connected state.",
        });
      }
    } else if (
      value.disconnectedAt === null ||
      value.disconnectedByUserId === null ||
      !participants.has(value.disconnectedByUserId) ||
      Date.parse(value.disconnectedAt) <
        Date.parse(value.connectedAt) ||
      Date.parse(value.disconnectedAt) >
        Date.parse(value.updatedAt)
    ) {
      context.addIssue({
        code: "custom",
        message: "Invalid disconnected state.",
      });
    }
  });

export type CreateRelationshipInput =
  z.input<typeof createRelationshipSchema>;

export type UpdateRelationshipInput =
  z.infer<typeof updateRelationshipSchema>;
