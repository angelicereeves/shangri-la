import type {
  NotificationService,
} from "./notificationService";

import type {
  NotificationState,
  NotificationMarkAllResult,
} from "@/types/notifications/state";

import type {
  NotificationReadState,
} from "@/types/notifications/mutations";

import {
  createNotificationState,
  applyNotificationRefresh,
  appendNotificationPage,
  applyNotificationReadResults,
} from "./notificationState";

import {
  markAllNotifications,
} from "./markAllNotifications";

export const NOTIFICATION_PAGE_SIZE = 25;

export const NOTIFICATION_REFRESH_INTERVAL_MS =
  60_000;

export interface NotificationControllerFeedback {
  readonly title: string;
  readonly description?: string;
  readonly tone: "success" | "warning" | "error";
}

export interface NotificationControllerDependencies {
  readonly accountId: string;
  readonly service: NotificationService;

  readonly isCurrentAccount: () => boolean;

  readonly notify?: (
    feedback: NotificationControllerFeedback,
  ) => void;

  readonly now?: () => string;
}

export function createNotificationController(
  dependencies: NotificationControllerDependencies,
) {
  let state = createNotificationState(
    dependencies.accountId,
  );

  let active = false;

  let operation: AbortController | null = null;

  const listeners = new Set<() => void>();

  const now = dependencies.now ??
    (() => new Date().toISOString());

  function getSnapshot(): NotificationState {
    return state;
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);

    return () => {
      listeners.delete(listener);
    };
  }

  function publish(next: NotificationState) {
    state = next;

    for (const listener of listeners) {
      listener();
    }
  }

  function isCurrent(
    request: AbortController,
  ): boolean {
    return (
      active &&
      operation === request &&
      !request.signal.aborted &&
      dependencies.isCurrentAccount()
    );
  }

  function begin(): AbortController | null {
    if (
      !active ||
      operation !== null ||
      !dependencies.isCurrentAccount()
    ) {
      return null;
    }

    operation = new AbortController();

    return operation;
  }

  function finish(
    request: AbortController,
  ): void {
    if (operation === request) {
      operation = null;
    }
  }

  function reportError(
    request: AbortController,
    message: string,
    showToast = false,
  ) {
    if (!isCurrent(request)) {
      return;
    }

    publish({
      ...state,
      status: state.lastRefreshedAt
        ? "ready"
        : "error",
      refreshing: false,
      loadingMore: false,
      error: message,
    });

    if (showToast) {
      dependencies.notify?.({
        title: message,
        tone: "error",
      });
    }
  }

  async function reconcile(
    request: AbortController,
  ): Promise<boolean> {
    if (!isCurrent(request)) {
      return false;
    }

    const options = {
      signal: request.signal,
    };

    /*
     * Preserve already loaded history during refresh.
     * Rebuild the loaded window from the newest page.
     */
    const targetSize = Math.max(
      NOTIFICATION_PAGE_SIZE,
      state.items.length,
    );

    let page = await dependencies.service.list(
      { limit: NOTIFICATION_PAGE_SIZE },
      options,
    );

    let next = applyNotificationRefresh(
      state,
      page,
      state.unreadCount,
      now(),
    );

    while (
      next.items.length < targetSize &&
      page.nextCursor !== null
    ) {
      if (!isCurrent(request)) {
        return false;
      }

      const previousCursor = page.nextCursor;

      page = await dependencies.service.list(
        {
          limit: NOTIFICATION_PAGE_SIZE,
          cursor: previousCursor,
        },
        options,
      );

      if (page.nextCursor === previousCursor) {
        throw new Error(
          "Notification pagination did not advance.",
        );
      }

      next = appendNotificationPage(next, page);
    }

    const count =
      await dependencies.service.getUnreadCount(
        options,
      );

    if (!isCurrent(request)) {
      return false;
    }

    publish({
      ...next,
      unreadCount: count.unreadCount,
      mutating: state.mutating,
      lastRefreshedAt: now(),
    });

    return true;
  }

  async function refresh(): Promise<boolean> {
    const request = begin();

    if (!request) {
      return false;
    }

    publish({
      ...state,
      status: state.lastRefreshedAt
        ? "ready"
        : "loading",
      refreshing: true,
      error: null,
    });

    try {
      return await reconcile(request);
    } catch {
      reportError(
        request,
        "Unable to refresh notifications.",
      );

      return false;
    } finally {
      finish(request);
    }
  }

  async function loadMore(): Promise<boolean> {
    if (!state.nextCursor) {
      return false;
    }

    const request = begin();

    if (!request) {
      return false;
    }

    const cursor = state.nextCursor;

    publish({
      ...state,
      loadingMore: true,
      error: null,
    });

    try {
      const page =
        await dependencies.service.list(
          {
            limit: NOTIFICATION_PAGE_SIZE,
            cursor,
          },
          {
            signal: request.signal,
          },
        );

      if (!isCurrent(request)) {
        return false;
      }

      if (page.nextCursor === cursor) {
        throw new Error(
          "Notification pagination did not advance.",
        );
      }

      publish(
        appendNotificationPage(state, page),
      );

      return true;
    } catch {
      reportError(
        request,
        "Unable to load more notifications.",
        true,
      );

      return false;
    } finally {
      finish(request);
    }
  }

  async function setReadState(
    notificationId: string,
    requestedState: NotificationReadState,
  ): Promise<boolean> {
    const request = begin();

    if (!request) {
      return false;
    }

    publish({
      ...state,
      mutating: true,
      error: null,
    });

    let confirmed = false;

    try {
      const result =
        await dependencies.service.setReadState(
          notificationId,
          requestedState,
          { signal: request.signal },
        );

      if (!isCurrent(request)) {
        return false;
      }

      confirmed = true;

      publish(
        applyNotificationReadResults(
          state,
          [result],
        ),
      );

      await reconcile(request);

      return isCurrent(request);
    } catch {
      reportError(
        request,
        confirmed
          ? "Notification updated, but refresh failed."
          : "Unable to update notification.",
        true,
      );

      if (!confirmed && isCurrent(request)) {
        try {
          await reconcile(request);
        } catch {
          // Preserve existing data for a later retry.
        }
      }

      return confirmed && isCurrent(request);
    } finally {
      if (isCurrent(request)) {
        publish({
          ...state,
          mutating: false,
        });
      }

      finish(request);
    }
  }

  async function markAllRead(
    cutoff?: string,
  ): Promise<NotificationMarkAllResult | null> {
    const request = begin();

    if (!request) {
      return null;
    }

    publish({
      ...state,
      mutating: true,
      error: null,
    });

    let result: NotificationMarkAllResult | null =
      null;

    try {
      result = await markAllNotifications(
        dependencies.service,
        {
          cutoff,
          signal: request.signal,
        },
      );

      if (!isCurrent(request)) {
        return null;
      }

      await reconcile(request);

      if (!isCurrent(request)) {
        return null;
      }

      dependencies.notify?.({
        title: result.complete
          ? "Notifications marked as read"
          : "More notifications remain",

        description: result.complete
          ? undefined
          : "Continue to finish marking older notifications as read.",

        tone: result.complete
          ? "success"
          : "warning",
      });

      return result;
    } catch {
      if (isCurrent(request)) {
        try {
          await reconcile(request);
        } catch {
          // A later refresh can recover server state.
        }
      }

      reportError(
        request,
        result
          ? "Notifications updated, but refresh failed."
          : "Unable to finish marking notifications as read.",
        true,
      );

      return isCurrent(request)
        ? result
        : null;
    } finally {
      if (isCurrent(request)) {
        publish({
          ...state,
          mutating: false,
        });
      }

      finish(request);
    }
  }

  function start(): void {
    if (active) {
      return;
    }

    active = true;

    void refresh();
  }

  function stop(): void {
    active = false;

    operation?.abort();
    operation = null;

    publish(
      createNotificationState(
        dependencies.accountId,
      ),
    );
  }

  return Object.freeze({
    subscribe,
    getSnapshot,
    start,
    stop,
    refresh,
    loadMore,
    setReadState,
    markAllRead,
  });
}

export type NotificationController =
  ReturnType<typeof createNotificationController>;
