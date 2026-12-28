import type { Metadata } from "next";

import {
  NotificationHistoryWorkspace,
} from "@/features/notifications/components/NotificationHistoryWorkspace";

export const metadata: Metadata = {
  title: "Notifications | Shangri-La",
  description:
    "View your notification history and collaborative activity.",
};

export default function NotificationsPage() {
  return <NotificationHistoryWorkspace />;
}
