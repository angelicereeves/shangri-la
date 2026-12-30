import { z } from "zod";

import {
  relationshipIdentifierSchema,
  relationshipRecordSchema,
} from "./connections";

export const relationshipRecordResultSchema =
  relationshipRecordSchema;

export const archivedRelationshipResultSchema =
  relationshipRecordSchema.refine(
    (record) => record.status === "archived",
    {
      message: "Expected an archived relationship.",
    },
  );

export const activeRelationshipResultSchema =
  relationshipRecordSchema.refine(
    (record) => record.status === "active",
    {
      message: "Expected an active relationship.",
    },
  );

export const relationshipListResultSchema = z
  .object({
    records: z.array(
      relationshipRecordSchema,
    ).max(50),

    nextCursor:
      relationshipIdentifierSchema.nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    const ids = new Set<string>();

    for (const record of value.records) {
      if (ids.has(record.id)) {
        context.addIssue({
          code: "custom",
          path: ["records"],
          message: "Duplicate relationship record.",
        });
      }

      ids.add(record.id);
    }

    if (value.nextCursor !== null) {
      const lastRecord =
        value.records[value.records.length - 1];

      if (
        !lastRecord ||
        lastRecord.id !== value.nextCursor
      ) {
        context.addIssue({
          code: "custom",
          path: ["nextCursor"],
          message: "Invalid relationship continuation cursor.",
        });
      }
    }
  });

export type RelationshipRecordResult =
  z.infer<typeof relationshipRecordResultSchema>;

export type RelationshipListResponse =
  z.infer<typeof relationshipListResultSchema>;
