import { z } from "zod";

import {
  relationshipIdentifierSchema,
} from "./connections";

import {
  relationshipResourceReferenceSchema,
  resourceCapabilityIdSchema,
} from "./resources";

import {
  collaborativeOperationSchema,
  collaborativeChangeSummarySchema,
} from "./collaboration";

import {
  collaborativeDigestSchema,
} from "./collaborativeMutationReceipts";

const identifier =
  relationshipIdentifierSchema;

export const collaborativeActivityRecordSchema =
  z.object({
    id: collaborativeDigestSchema,

    mutationId: identifier,
    receiptId: collaborativeDigestSchema,
    notificationId: collaborativeDigestSchema,

    actorUserId: identifier,
    ownerUserId: identifier,

    connectionId: identifier,
    grantId: identifier,

    grantRevision:
      z.number()
        .int()
        .positive()
        .max(Number.MAX_SAFE_INTEGER),

    resource:
      relationshipResourceReferenceSchema,

    operation:
      collaborativeOperationSchema,

    capability:
      resourceCapabilityIdSchema,

    change:
      collaborativeChangeSummarySchema,

    occurredAt:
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
          "Collaborative activity requires distinct accounts.",
      });
    }

    if (
      value.resource.ownerUserId !==
        value.ownerUserId
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Collaborative activity ownership mismatch.",
      });
    }
  });
