import { z } from "zod";

import {
  relationshipIdentifierSchema,
} from "./connections";

import {
  collaborativeMutationResultSchema,
} from "./collaboration";

const identifier =
  relationshipIdentifierSchema;

export const collaborativeDigestSchema =
  z.string().regex(/^[a-f0-9]{64}$/);

export const collaborativeMutationReceiptSchema =
  z.object({
    id: collaborativeDigestSchema,

    mutationId: identifier,
    actorUserId: identifier,
    ownerUserId: identifier,
    connectionId: identifier,
    grantId: identifier,

    grantRevision:
      z.number()
        .int()
        .positive()
        .max(Number.MAX_SAFE_INTEGER),

    requestFingerprint:
      collaborativeDigestSchema,

    result:
      collaborativeMutationResultSchema,

    createdAt:
      z.string().datetime(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.actorUserId === value.ownerUserId
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Collaborative receipt requires distinct accounts.",
      });
    }

    if (
      value.result.mutationId !==
        value.mutationId
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Mutation receipt identity mismatch.",
      });
    }

    if (
      value.result.resource.ownerUserId !==
        value.ownerUserId
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Mutation receipt ownership mismatch.",
      });
    }

    if (
      value.createdAt !==
        value.result.completedAt
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Mutation receipt timestamp mismatch.",
      });
    }
  });
