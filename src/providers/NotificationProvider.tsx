"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import {
  useAuth,
} from "@/hooks/useAuth";

import {
  useToast,
} from "@/components/shared/ToastProvider";

import {
  auth,
} from "@/lib/firebase/client";

import {
  notificationService,
} from "@/features/notifications/client/firebaseNotificationService";

import {
  createNotificationController,
  NOTIFICATION_REFRESH_INTERVAL_MS,
} from "@/features/notifications/client/notificationController";

import {
  createNotificationState,
} from "@/features/notifications/client/notificationState";

import type {
  NotificationState,
  NotificationMarkAllResult,
} from "@/types/notifications/state";

import type {
  NotificationReadState,
} from "@/types/notifications/mutations";

export interface NotificationContextValue {
  readonly state: NotificationState;

  readonly refresh: () => Promise<boolean>;

  readonly loadMore: () => Promise<boolean>;

  readonly setReadState: (
    notificationId: string,
    state: NotificationReadState,
  ) => Promise<boolean>;

  readonly markAllRead: (
    cutoff?: string,
  ) => Promise<NotificationMarkAllResult | null>;
}

const NotificationContext =
  createContext<NotificationContextValue | null>(
    null,
  );

const inactiveValue: NotificationContextValue = {
  state: createNotificationState(),

  refresh: async () => false,

  loadMore: async () => false,

  setReadState: async () => false,

  markAllRead: async () => null,
};

function NotificationSession({
  accountId,
  children,
}: {
  accountId: string;
  children: ReactNode;
}) {
  const { notify } = useToast();

  const [controller] = useState(
    () => createNotificationController({
      accountId,
      service: notificationService,

      isCurrentAccount: () =>
        auth.currentUser?.uid === accountId,

      notify,
    }),
  );

  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );

  useEffect(() => {
    controller.start();

    function refreshIfVisible() {
      if (
        document.visibilityState === "visible"
      ) {
        void controller.refresh();
      }
    }

    const interval = window.setInterval(
      refreshIfVisible,
      NOTIFICATION_REFRESH_INTERVAL_MS,
    );

    window.addEventListener(
      "focus",
      refreshIfVisible,
    );

    window.addEventListener(
      "online",
      refreshIfVisible,
    );

    document.addEventListener(
      "visibilitychange",
      refreshIfVisible,
    );

    return () => {
      window.clearInterval(interval);

      window.removeEventListener(
        "focus",
        refreshIfVisible,
      );

      window.removeEventListener(
        "online",
        refreshIfVisible,
      );

      document.removeEventListener(
        "visibilitychange",
        refreshIfVisible,
      );

      controller.stop();
    };
  }, [controller]);

  const value =
    useMemo<NotificationContextValue>(
      () => ({
        state,
        refresh: controller.refresh,
        loadMore: controller.loadMore,
        setReadState: controller.setReadState,
        markAllRead: controller.markAllRead,
      }),
      [controller, state],
    );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function NotificationProvider({
  children,
}: {
  children: ReactNode;
}) {
  const {
    user,
    loading,
    initializing,
  } = useAuth();

  if (!user || loading || initializing) {
    return (
      <NotificationContext.Provider
        value={inactiveValue}
      >
        {children}
      </NotificationContext.Provider>
    );
  }

  return (
    <NotificationSession
      key={user.uid}
      accountId={user.uid}
    >
      {children}
    </NotificationSession>
  );
}

export function useNotificationContext():
  NotificationContextValue {
  const context = useContext(
    NotificationContext,
  );

  if (!context) {
    throw new Error(
      "Notifications require a NotificationProvider.",
    );
  }

  return context;
}
