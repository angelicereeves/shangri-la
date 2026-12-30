import { z } from "zod";

import {
  relationshipIdentifierSchema,
} from "./connections";

import {
  relationshipInvitationSchema,
} from "./invitations";

import {
  emailInvitationReceiptStatusSchema,
} from "./emailInvitationReceipts";

import {
  INVITATION_TTL_MS,
} from "@/types/relationship/invitations";

const identifier = relationshipIdentifierSchema;
const timestamp = z.string().datetime();

export const relationshipConnectionProfileSchema = z
  .object({
    userId: identifier,
    displayName: z.string(),
  })
  .strict();

export const relationshipInvitationViewSchema = z
  .object({
    id: identifier,

    direction: z.enum([
      "incoming",
      "outgoing",
    ]),

    participant:
      relationshipConnectionProfileSchema.nullable(),

    relationshipId: identifier.nullable(),

    method: z.enum([
      "email",
      "code",
    ]),

    status: z.enum([
      "pending",
      "accepted",
      "declined",
      "cancelled",
      "expired",
    ]),

    connectionId: identifier.nullable(),

    createdAt: timestamp,
    expiresAt: timestamp,
    resolvedAt: timestamp.nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    const created = Date.parse(value.createdAt);
    const expires = Date.parse(value.expiresAt);

    if (expires - created !== INVITATION_TTL_MS) {
      context.addIssue({
        code: "custom",
        path: ["expiresAt"],
        message: "Invalid invitation expiration.",
      });
    }

    if (
      (value.status === "accepted") !==
      (value.connectionId !== null)
    ) {
      context.addIssue({
        code: "custom",
        path: ["connectionId"],
        message: "Invalid invitation connection state.",
      });
    }

    if (
      value.status === "pending" &&
      value.resolvedAt !== null
    ) {
      context.addIssue({
        code: "custom",
        path: ["resolvedAt"],
        message: "Pending invitations cannot be resolved.",
      });
    }

    if (
      (
        value.status === "accepted" ||
        value.status === "declined" ||
        value.status === "cancelled"
      ) &&
      value.resolvedAt === null
    ) {
      context.addIssue({
        code: "custom",
        path: ["resolvedAt"],
        message: "Resolved invitation requires a timestamp.",
      });
    }

    if (
      value.resolvedAt !== null &&
      Date.parse(value.resolvedAt) < created
    ) {
      context.addIssue({
        code: "custom",
        path: ["resolvedAt"],
        message: "Invalid invitation resolution chronology.",
      });
    }

    if (
      value.direction === "outgoing" &&
      value.method === "email" &&
      value.status !== "accepted" &&
      value.participant !== null
    ) {
      context.addIssue({
        code: "custom",
        path: ["participant"],
        message: "Unexpected outgoing email participant.",
      });
    }
  });

export const relationshipConnectionViewSchema = z
  .object({
    id: identifier,

    participant:
      relationshipConnectionProfileSchema.nullable(),

    status: z.enum([
      "connected",
      "disconnected",
    ]),

    connectedAt: timestamp,
    disconnectedAt: timestamp.nullable(),

    disconnectedBy: z.enum([
      "self",
      "other",
    ]).nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.status === "connected" &&
      (
        value.disconnectedAt !== null ||
        value.disconnectedBy !== null
      )
    ) {
      context.addIssue({
        code: "custom",
        message: "Invalid connected state.",
      });
    }

    if (
      value.status === "disconnected" &&
      (
        value.disconnectedAt === null ||
        value.disconnectedBy === null ||
        value.participant !== null
      )
    ) {
      context.addIssue({
        code: "custom",
        message: "Invalid disconnected state.",
      });
    }

    if (
      value.disconnectedAt !== null &&
      Date.parse(value.disconnectedAt) <
        Date.parse(value.connectedAt)
    ) {
      context.addIssue({
        code: "custom",
        path: ["disconnectedAt"],
        message: "Invalid disconnection chronology.",
      });
    }
  });

export const emailInvitationReceiptViewSchema = z
  .object({
    id: identifier,

    email: z
      .string()
      .max(320)
      .email()
      .refine(
        (value) =>
          value === value.trim().toLowerCase(),
      ),

    relationshipId: identifier.nullable(),

    status: emailInvitationReceiptStatusSchema,

    createdAt: timestamp,
    expiresAt: timestamp,
    cancelledAt: timestamp.nullable(),

    connectionId: identifier.nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    const created = Date.parse(value.createdAt);
    const expires = Date.parse(value.expiresAt);

    if (expires - created !== INVITATION_TTL_MS) {
      context.addIssue({
        code: "custom",
        path: ["expiresAt"],
        message: "Invalid receipt expiration.",
      });
    }

    if (
      (value.status === "accepted") !==
      (value.connectionId !== null)
    ) {
      context.addIssue({
        code: "custom",
        path: ["connectionId"],
        message: "Invalid receipt connection state.",
      });
    }

    if (
      value.status === "accepted" &&
      value.relationshipId === null
    ) {
      context.addIssue({
        code: "custom",
        path: ["relationshipId"],
        message: "Accepted receipt requires a relationship.",
      });
    }

    if (
      (value.status === "cancelled") !==
      (value.cancelledAt !== null)
    ) {
      context.addIssue({
        code: "custom",
        path: ["cancelledAt"],
        message: "Invalid receipt cancellation state.",
      });
    }

    if (value.cancelledAt !== null) {
      const cancelled = Date.parse(value.cancelledAt);

      if (
        cancelled < created ||
        cancelled >= expires
      ) {
        context.addIssue({
          code: "custom",
          path: ["cancelledAt"],
          message: "Invalid receipt cancellation chronology.",
        });
      }
    }
  });

function createPageSchema<
  T extends z.ZodType<{ id: string }>
>(itemSchema: T) {
  return z
    .object({
      items: z.array(itemSchema).max(50),
      nextCursor: identifier.nullable(),
    })
    .strict()
    .superRefine((value, context) => {
      const ids = new Set<string>();

      for (const item of value.items) {
        if (ids.has(item.id)) {
          context.addIssue({
            code: "custom",
            path: ["items"],
            message: "Duplicate response identifier.",
          });
        }

        ids.add(item.id);
      }

      if (value.nextCursor !== null) {
        const lastItem =
          value.items[value.items.length - 1];

        if (
          !lastItem ||
          lastItem.id !== value.nextCursor
        ) {
          context.addIssue({
            code: "custom",
            path: ["nextCursor"],
            message: "Invalid continuation cursor.",
          });
        }
      }
    });
}

export const relationshipInvitationListResultSchema =
  createPageSchema(
    relationshipInvitationViewSchema,
  );

export const relationshipConnectionListResultSchema =
  createPageSchema(
    relationshipConnectionViewSchema,
  );

export const emailInvitationReceiptListResultSchema =
  createPageSchema(
    emailInvitationReceiptViewSchema,
  );

export const emailInvitationSubmissionResultSchema = z
  .object({
    submitted: z.literal(true),
    receiptId: identifier,
    expiresAt: timestamp,
  })
  .strict();

export const acceptedConnectionResultSchema = z
  .object({
    connectionId: identifier,
    relationshipId: identifier,
  })
  .strict();

export const declinedInvitationResultSchema =
  relationshipInvitationSchema.refine(
    (value) =>
      value.status === "declined" ||
      value.status === "expired",
    {
      message: "Invalid invitation decline result.",
    },
  );

export const cancelledInvitationResultSchema =
  relationshipInvitationSchema.refine(
    (value) =>
      value.status === "cancelled" ||
      value.status === "expired",
    {
      message: "Invalid invitation cancellation result.",
    },
  );

export const generatedConnectionCodeResultSchema = z
  .object({
    code: z.string().regex(/^[A-F0-9]{32}$/),
    expiresAt: timestamp,
  })
  .strict();

export const redeemedConnectionCodeResultSchema = z
  .object({
    submitted: z.literal(true),
  })
  .strict();

export const revokedConnectionCodeResultSchema = z
  .object({
    revoked: z.boolean(),
  })
  .strict();

export const disconnectedConnectionResultSchema = z
  .object({
    connectionId: identifier,
    disconnected: z.literal(true),
    disconnectedAt: timestamp,
  })
  .strict();

export type RelationshipInvitationResponse =
  z.infer<typeof relationshipInvitationViewSchema>;

export type RelationshipConnectionResponse =
  z.infer<typeof relationshipConnectionViewSchema>;

export type EmailInvitationReceiptResponse =
  z.infer<typeof emailInvitationReceiptViewSchema>;

export type RelationshipInvitationListResponse =
  z.infer<typeof relationshipInvitationListResultSchema>;

export type RelationshipConnectionListResponse =
  z.infer<typeof relationshipConnectionListResultSchema>;

export type EmailInvitationReceiptListResponse =
  z.infer<typeof emailInvitationReceiptListResultSchema>;

export type EmailInvitationSubmissionResponse =
  z.infer<typeof emailInvitationSubmissionResultSchema>;

export type AcceptedConnectionResponse =
  z.infer<typeof acceptedConnectionResultSchema>;

export type DeclinedInvitationResponse =
  z.infer<typeof declinedInvitationResultSchema>;

export type CancelledInvitationResponse =
  z.infer<typeof cancelledInvitationResultSchema>;

export type GeneratedConnectionCodeResponse =
  z.infer<typeof generatedConnectionCodeResultSchema>;

export type RedeemedConnectionCodeResponse =
  z.infer<typeof redeemedConnectionCodeResultSchema>;

export type RevokedConnectionCodeResponse =
  z.infer<typeof revokedConnectionCodeResultSchema>;

export type DisconnectedConnectionResponse =
  z.infer<typeof disconnectedConnectionResultSchema>;
