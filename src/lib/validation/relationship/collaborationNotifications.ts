import { z } from "zod";

import {
  relationshipIdentifierSchema,
} from "./connections";

import {
  relationshipResourceReferenceSchema,
} from "./resources";

import {
  collaborativeOperationSchema,
  collaborativeChangeSummarySchema,
} from "./collaboration";

const identifier =
  relationshipIdentifierSchema;

export const collaborativeOwnerNotificationSchema =
  z.object({
    id: identifier,

    type:
      z.literal("collaboration.resource.changed"),

    recipientUserId: identifier,
    actorUserId: identifier,
    connectionId: identifier,
    mutationId: identifier,

    resource:
      relationshipResourceReferenceSchema,

    operation:
      collaborativeOperationSchema,

    change:
      collaborativeChangeSummarySchema,

    mandatory: z.literal(true),

    createdAt:
      z.string().datetime(),

    readAt:
      z.string().datetime().nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.recipientUserId !==
        value.resource.ownerUserId
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Collaborative notifications must target the resource owner.",
      });
    }

    if (
      value.actorUserId ===
        value.recipientUserId
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Collaborative notifications require distinct accounts.",
      });
    }

    if (
      value.readAt !== null &&
      Date.parse(value.readAt) <
        Date.parse(value.createdAt)
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Invalid notification chronology.",
      });
    }
  });
