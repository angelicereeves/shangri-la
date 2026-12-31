"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@/components/shared/ToastProvider";
import { useNavigationGuard } from "@/hooks/useNavigationGuard";
import { useNotifications } from "@/hooks/useNotifications";
import type { AppNotification } from "@/types/notifications/notifications";

import { getNotificationDestination } from "../shared/notificationNavigation";

export function useNotificationNavigation(
  onNavigated?: () => void,
) {
  const router = useRouter();
  const { notify } = useToast();
  const { setReadState } = useNotifications();
  const { requestNavigation } = useNavigationGuard();

  return useCallback(async (notification: AppNotification) => {
    const destination = getNotificationDestination(notification);

    if (!destination) return;

    try {
      const navigated = await requestNavigation(async () => {
        if (notification.readAt === null) {
          const markedRead = await setReadState(notification.id, "read");

          if (!markedRead) {
            throw new Error("Unable to mark notification as read.");
          }
        }

        router.push(destination);
        onNavigated?.();
      });

      if (!navigated) {
        notify({
          title: "Notification navigation was cancelled",
          description: "Your current changes were kept safe.",
          tone: "warning",
          dedupeKey: "notification-navigation-cancelled",
        });
      }
    } catch {
      notify({
        title: "Notification could not be opened",
        description: "It could not be marked as read. Please try again.",
        tone: "error",
        dedupeKey: "notification-navigation-error",
      });
    }
  }, [notify, onNavigated, requestNavigation, router, setReadState]);
}
