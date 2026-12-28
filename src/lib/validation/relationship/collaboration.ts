import { z } from "zod";

import {
  relationshipIdentifierSchema,
} from "./connections";

import {
  relationshipResourceReferenceSchema,
  resourceCapabilityIdSchema,
  relationshipResourceModuleSchema,
  resourceTypeSchema,
} from "./resources";

const identifier =
  relationshipIdentifierSchema;

const timestamp =
  z.string().datetime();

export const collaborativeOperationSchema =
  resourceCapabilityIdSchema;

export const collaborativeMutationRequestSchema =
  z.object({
    mutationId: identifier,
    grantId: identifier,

    expectedGrantRevision:
      z.number()
        .int()
        .positive()
        .max(Number.MAX_SAFE_INTEGER),

    resource:
      relationshipResourceReferenceSchema,

    operation:
      collaborativeOperationSchema,

    payload:
      z.record(z.string(), z.unknown()),
  }).strict();

export const collaborativeMutationContextSchema =
  z.object({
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

    resource:
      relationshipResourceReferenceSchema,

    operation:
      collaborativeOperationSchema,

    capability:
      resourceCapabilityIdSchema,

    occurredAt: timestamp,
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.actorUserId === value.ownerUserId
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Collaborative mutations require distinct accounts.",
      });
    }

    if (
      value.resource.ownerUserId !==
        value.ownerUserId
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Collaborative resource ownership mismatch.",
      });
    }
  });

export const collaborativeChangeSummarySchema =
  z.object({
    actionLabel:
      z.string().trim().min(1).max(200),

    resourceTitle:
      z.string().trim().min(1).max(500),

    changedFields:
      z.array(
        z.string().trim().min(1).max(100),
      )
      .min(1)
      .max(50)
      .refine(
        (fields) =>
          new Set(fields).size === fields.length,
        "Duplicate changed fields.",
      ),
  }).strict();

export const collaborativeMutationOutcomeSchema =
  z.object({
    changed: z.boolean(),

    change:
      collaborativeChangeSummarySchema.nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.changed !== (value.change !== null)
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Mutation change metadata is inconsistent.",
      });
    }
  });

export const collaborativeMutationResultSchema =
  z.object({
    mutationId: identifier,

    resource:
      relationshipResourceReferenceSchema,

    operation:
      collaborativeOperationSchema,

    changed: z.boolean(),
    completedAt: timestamp,

    notificationId:
      identifier.nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.changed !==
        (value.notificationId !== null)
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Successful collaborative changes require an owner notification.",
      });
    }
  });

export const collaborativeOperationDefinitionSchema =
  z.object({
    module:
      relationshipResourceModuleSchema,

    resourceType:
      resourceTypeSchema,

    operation:
      collaborativeOperationSchema,

    requiredCapability:
      resourceCapabilityIdSchema,
  }).strict();
