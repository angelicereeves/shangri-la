import { z } from "zod";

import {
  appNotificationSchema,
  notificationPageSchema,
  notificationUnreadCountSchema,
} from "./notifications";

import {
  notificationReadStateResultSchema,
  bulkNotificationReadStateResultSchema,
  markAllNotificationsReadResultSchema,
} from "./mutations";

import {
  notificationApiFailureSchema,
} from "./api";

export const notificationResponseSchemas = {
  list: notificationPageSchema,
  get: appNotificationSchema,
  unreadCount: notificationUnreadCountSchema,
  setReadState: notificationReadStateResultSchema,
  setBulkReadState: bulkNotificationReadStateResultSchema,
  markAllRead: markAllNotificationsReadResultSchema,
} as const;

export function createNotificationResponseSchema<
  Schema extends z.ZodType,
>(dataSchema: Schema) {
  return z.discriminatedUnion("ok", [
    z.object({
      ok: z.literal(true),
      data: dataSchema,
    }).strict(),

    notificationApiFailureSchema,
  ]);
}
