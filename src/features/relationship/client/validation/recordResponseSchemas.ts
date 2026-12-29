import type { RelationshipPresentation } from "@/types/relationship/connections";

import {
  relationshipResponseSchemas,
  type RelationshipParsedOperationInput,
  type RelationshipResponseRegistry,
} from "../relationshipResponseRegistry";

type RecordResponseOperation =
  | "record.create"
  | "record.update"
  | "record.archive"
  | "record.restore"
  | "record.get"
  | "record.list";

type RecordResponseFactories = {
  readonly [Operation in RecordResponseOperation]: (
    input: RelationshipParsedOperationInput<Operation>,
    actorUserId: string,
  ) => RelationshipResponseRegistry[Operation];
};

function matchesPresentation(
  record: RelationshipPresentation,
  expected: Partial<RelationshipPresentation>,
): boolean {
  return (
    (expected.name === undefined ||
      record.name === expected.name) &&
    (expected.category === undefined ||
      record.category === expected.category) &&
    (expected.customCategory === undefined ||
      record.customCategory === expected.customCategory) &&
    (expected.description === undefined ||
      record.description === expected.description) &&
    (expected.color === undefined ||
      record.color === expected.color) &&
    (expected.icon === undefined ||
      record.icon === expected.icon) &&
    (expected.startDate === undefined ||
      record.startDate === expected.startDate) &&
    (expected.privateNotes === undefined ||
      record.privateNotes === expected.privateNotes) &&
    (
      expected.importantDates === undefined ||
      (
        record.importantDates.length ===
          expected.importantDates.length &&
        expected.importantDates.every((date, index) => {
          const actual = record.importantDates[index];

          return (
            actual !== undefined &&
            actual.id === date.id &&
            actual.label === date.label &&
            actual.date === date.date &&
            actual.repeatsAnnually === date.repeatsAnnually
          );
        })
      )
    )
  );
}

export const recordResponseFactories = Object.freeze({
  "record.create": (input, actorUserId) =>
    relationshipResponseSchemas["record.create"]
      .refine(
        (record) =>
          record.ownerUserId === actorUserId,
        {
          path: ["ownerUserId"],
          message: "Unexpected relationship owner.",
        },
      )
      .refine(
        (record) => record.connectionId === null,
        {
          path: ["connectionId"],
          message: "New relationship must be unconnected.",
        },
      )
      .refine(
        (record) => matchesPresentation(record, input),
        {
          message: "Relationship presentation does not match the request.",
        },
      ),

  "record.update": (input, actorUserId) =>
    relationshipResponseSchemas["record.update"]
      .refine(
        (record) =>
          record.ownerUserId === actorUserId,
        {
          path: ["ownerUserId"],
          message: "Unexpected relationship owner.",
        },
      )
      .refine(
        (record) =>
          record.id === input.relationshipId,
        {
          path: ["id"],
          message: "Unexpected relationship identifier.",
        },
      )
      .refine(
        (record) =>
          matchesPresentation(record, input.updates),
        {
          message: "Relationship updates do not match the request.",
        },
      ),

  "record.archive": (input, actorUserId) =>
    relationshipResponseSchemas["record.archive"]
      .refine(
        (record) =>
          record.ownerUserId === actorUserId,
        {
          path: ["ownerUserId"],
          message: "Unexpected relationship owner.",
        },
      )
      .refine(
        (record) =>
          record.id === input.relationshipId,
        {
          path: ["id"],
          message: "Unexpected relationship identifier.",
        },
      ),

  "record.restore": (input, actorUserId) =>
    relationshipResponseSchemas["record.restore"]
      .refine(
        (record) =>
          record.ownerUserId === actorUserId,
        {
          path: ["ownerUserId"],
          message: "Unexpected relationship owner.",
        },
      )
      .refine(
        (record) =>
          record.id === input.relationshipId,
        {
          path: ["id"],
          message: "Unexpected relationship identifier.",
        },
      ),

  "record.get": (input, actorUserId) =>
    relationshipResponseSchemas["record.get"]
      .refine(
        (record) =>
          record.ownerUserId === actorUserId,
        {
          path: ["ownerUserId"],
          message: "Unexpected relationship owner.",
        },
      )
      .refine(
        (record) =>
          record.id === input.relationshipId,
        {
          path: ["id"],
          message: "Unexpected relationship identifier.",
        },
      ),

  "record.list": (input, actorUserId) =>
    relationshipResponseSchemas["record.list"]
      .superRefine((page, context) => {
        if (page.records.length > input.limit) {
          context.addIssue({
            code: "custom",
            path: ["records"],
            message: "Relationship page exceeds requested limit.",
          });
        }

        for (
          let index = 0;
          index < page.records.length;
          index += 1
        ) {
          const record = page.records[index];

          if (record.ownerUserId !== actorUserId) {
            context.addIssue({
              code: "custom",
              path: ["records", index, "ownerUserId"],
              message: "Unexpected relationship owner.",
            });
          }

          if (
            input.status !== undefined &&
            record.status !== input.status
          ) {
            context.addIssue({
              code: "custom",
              path: ["records", index, "status"],
              message: "Relationship status does not match requested filter.",
            });
          }

          if (
            input.afterId !== undefined &&
            record.id === input.afterId
          ) {
            context.addIssue({
              code: "custom",
              path: ["records", index, "id"],
              message: "Relationship page repeats its starting cursor.",
            });
          }
        }

        if (
          page.nextCursor !== null &&
          page.records.length !== input.limit
        ) {
          context.addIssue({
            code: "custom",
            path: ["nextCursor"],
            message: "Unexpected continuation cursor for a partial page.",
          });
        }
      }),
} satisfies RecordResponseFactories);
