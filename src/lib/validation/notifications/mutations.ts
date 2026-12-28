import { z } from "zod";

import {
  relationshipIdentifierSchema,
} from "@/lib/validation/relationship/connections";

import {
  NOTIFICATION_READ_STATES,
} from "@/types/notifications/mutations";

export const notificationReadStateSchema =
  z.enum(NOTIFICATION_READ_STATES);

export const setNotificationReadStateSchema =
  z.object({
    notificationId:
      relationshipIdentifierSchema,

    state:
      notificationReadStateSchema,
  }).strict();

export const setBulkNotificationReadStateSchema =
  z.object({
    notificationIds:
      z.array(relationshipIdentifierSchema)
        .min(1)
        .max(100)
        .refine(
          (ids) =>
            new Set(ids).size === ids.length,
          {
            message:
              "Notification identifiers must be unique.",
          },
        ),

    state:
      notificationReadStateSchema,
  }).strict();

export const markAllNotificationsReadSchema =
  z.object({
    cutoff:
      z.string().datetime().optional(),
  }).strict();

export const notificationReadStateResultSchema =
  z.object({
    notificationId:
      relationshipIdentifierSchema,

    readAt:
      z.string().datetime().nullable(),

    changed:
      z.boolean(),
  }).strict();

export const bulkNotificationReadStateResultSchema =
  z.object({
    results:
      z.array(notificationReadStateResultSchema)
        .max(100),

    changedCount:
      z.number().int().nonnegative().max(100),
  }).strict().superRefine((value, context) => {
    const actualChangedCount =
      value.results.filter(
        (result) => result.changed,
      ).length;

    if (actualChangedCount !== value.changedCount) {
      context.addIssue({
        code: "custom",
        path: ["changedCount"],
        message: "Incorrect changed notification count.",
      });
    }
  });

export const markAllNotificationsReadResultSchema =
  z.object({
    changedCount:
      z.number().int().nonnegative().max(100),

    hasMore:
      z.boolean(),

    cutoff:
      z.string().datetime(),
  }).strict();
