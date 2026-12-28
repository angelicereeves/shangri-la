import { z } from "zod";

import {
  relationshipIdentifierSchema,
} from "@/lib/validation/relationship/connections";

import {
  notificationTypeSchema,
} from "./notifications";

export const notificationListOptionsSchema =
  z.object({
    limit:
      z.number()
        .int()
        .min(1)
        .max(100)
        .default(25),

    cursor:
      z.string()
        .min(1)
        .max(2048)
        .optional(),

    unreadOnly:
      z.boolean().default(false),

    type:
      notificationTypeSchema.optional(),
  }).strict();

export const notificationCursorSchema =
  z.object({
    version: z.literal(1),

    recipientUserId:
      relationshipIdentifierSchema,

    createdAt:
      z.string().datetime(),

    notificationId:
      relationshipIdentifierSchema,

    unreadOnly:
      z.boolean(),

    type:
      notificationTypeSchema.nullable(),
  }).strict();

export const getNotificationSchema =
  z.object({
    notificationId:
      relationshipIdentifierSchema,
  }).strict();

export type ValidatedNotificationListOptions =
  z.infer<typeof notificationListOptionsSchema>;
