"use client";

import {
  auth,
} from "@/lib/firebase/client";

import {
  createNotificationTransport,
} from "./notificationTransport";

import {
  createNotificationService,
} from "./notificationService";

const transport =
  createNotificationTransport({
    getCurrentUser: () => auth.currentUser,

    fetch: (input, init) =>
      globalThis.fetch(input, init),
  });

export const notificationService =
  createNotificationService(transport);
