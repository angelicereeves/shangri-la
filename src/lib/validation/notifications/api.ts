import { z } from "zod";

import {
  notificationListOptionsSchema,
  getNotificationSchema,
} from "./retrieval";

import {
  setNotificationReadStateSchema,
  setBulkNotificationReadStateSchema,
  markAllNotificationsReadSchema,
} from "./mutations";

export const notificationApiRequestSchema =
  z.discriminatedUnion("operation", [
    z.object({
      operation: z.literal("list"),
      input: notificationListOptionsSchema,
    }).strict(),

    z.object({
      operation: z.literal("get"),
      input: getNotificationSchema,
    }).strict(),

    z.object({
      operation: z.literal("unreadCount"),
      input: z.object({}).strict(),
    }).strict(),

    z.object({
      operation: z.literal("setReadState"),
      input: setNotificationReadStateSchema,
    }).strict(),

    z.object({
      operation: z.literal("setBulkReadState"),
      input: setBulkNotificationReadStateSchema,
    }).strict(),

    z.object({
      operation: z.literal("markAllRead"),
      input: markAllNotificationsReadSchema,
    }).strict(),
  ]);

export const notificationApiErrorCodeSchema =
  z.enum([
    "UNAUTHENTICATED",
    "ACCOUNT_UNAVAILABLE",
    "VALIDATION_FAILED",
    "PERMISSION_DENIED",
    "NOT_FOUND",
    "CONFLICT",
    "RATE_LIMITED",
    "REQUEST_TOO_LARGE",
    "TEMPORARILY_UNAVAILABLE",
    "INTERNAL_ERROR",
  ]);

export const notificationApiFailureSchema =
  z.object({
    ok: z.literal(false),

    error: z.object({
      code: notificationApiErrorCodeSchema,
      message: z.string().min(1).max(500),
    }).strict(),
  }).strict();

export type ValidatedNotificationApiRequest =
  z.infer<typeof notificationApiRequestSchema>;
