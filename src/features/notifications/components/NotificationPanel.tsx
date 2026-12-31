"use client";

import { ROUTES } from "@/config/routes";

import GuardedLink from "@/components/shared/GuardedLink";

import {
  useEffect,
  useState,
} from "react";

import {
  Bell,
  CheckCheck,
  LoaderCircle,
  RefreshCw,
  X,
} from "lucide-react";

import {
  useNotifications,
} from "@/hooks/useNotifications";

import {
  NotificationItem,
} from "./NotificationItem";

import { useNotificationNavigation } from "./useNotificationNavigation";

export interface NotificationPanelProps {
  readonly id: string;
  readonly onClose: () => void;
}

export function NotificationPanel({
  id,
  onClose,
}: NotificationPanelProps) {
  const {
    state,
    refresh,
    loadMore,
    setReadState,
    markAllRead,
  } = useNotifications();

  const [now, setNow] = useState(
    () => Date.now(),
  );

  const [
    continuationCutoff,
    setContinuationCutoff,
  ] = useState<string | null>(null);

  const busy =
    state.refreshing ||
    state.loadingMore ||
    state.mutating;

  const openNotification = useNotificationNavigation(onClose);

  const initialLoading =
    state.status === "loading" ||
    state.status === "idle";

  useEffect(() => {
    void refresh();

    const timer = window.setInterval(
      () => setNow(Date.now()),
      60_000,
    );

    return () => {
      window.clearInterval(timer);
    };
  }, [refresh]);

  async function handleMarkAll() {
    if (busy) {
      return;
    }

    const result = await markAllRead(
      continuationCutoff ?? undefined,
    );

    if (result) {
      setContinuationCutoff(
        result.complete
          ? null
          : result.cutoff,
      );
    }
  }

  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="
        absolute inset-x-3 top-full mt-2
        z-50 flex max-h-[75dvh]
        flex-col overflow-hidden
        rounded-2xl border border-border
        bg-surface text-foreground
        shadow-xl
        sm:absolute sm:inset-x-auto
        sm:right-0 sm:top-full
        sm:mt-3 sm:w-[420px]
      "
    >
      {/* Panel heading */}

      <div className="shrink-0 border-b border-border p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id={`${id}-title`}
              className="font-heading text-lg font-semibold"
            >
              Notifications
            </h2>

            <p
              aria-live="polite"
              className="mt-1 text-xs text-muted"
            >
              {state.unreadCount === 0
                ? "You're all caught up"
                : `${state.unreadCount} unread notification${
                    state.unreadCount === 1
                      ? ""
                      : "s"
                  }`}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="
              flex size-10 shrink-0
              items-center justify-center
              rounded-xl text-muted
              transition-colors
              hover:bg-primary-light
              hover:text-primary
              focus-visible:outline-2
              focus-visible:outline-primary
            "
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {/* Notification actions */}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={
              busy ||
              (
                state.unreadCount === 0 &&
                continuationCutoff === null
              )
            }
            onClick={() => void handleMarkAll()}
            className="
              flex min-h-10 items-center
              gap-2 rounded-lg px-2
              text-xs font-medium text-primary
              hover:bg-primary-light
              disabled:cursor-not-allowed
              disabled:opacity-40
              focus-visible:outline-2
              focus-visible:outline-primary
            "
          >
            {state.mutating ? (
              <LoaderCircle
                size={15}
                aria-hidden="true"
                className="animate-spin"
              />
            ) : (
              <CheckCheck
                size={16}
                aria-hidden="true"
              />
            )}

            {continuationCutoff
              ? "Continue marking as read"
              : "Mark all as read"}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void refresh()}
            aria-label="Refresh notifications"
            title="Refresh notifications"
            className="
              flex size-10 items-center
              justify-center rounded-lg
              text-muted
              hover:bg-primary-light
              hover:text-primary
              disabled:opacity-40
              focus-visible:outline-2
              focus-visible:outline-primary
            "
          >
            <RefreshCw
              size={16}
              aria-hidden="true"
              className={
                state.refreshing
                  ? "animate-spin"
                  : undefined
              }
            />
          </button>
        </div>
      </div>

      {/* Scrollable notification content */}

      <div
        aria-busy={busy}
        className="
          min-h-0 flex-1
          overflow-y-auto
          overscroll-contain p-3
        "
      >
        {state.error && (
          <div
            role="alert"
            className="
              mb-3 rounded-xl
              border border-border
              bg-background p-3
            "
          >
            <p className="text-xs leading-relaxed">
              {state.error}
            </p>

            <button
              type="button"
              disabled={busy}
              onClick={() => void refresh()}
              className="
                mt-2 min-h-9
                text-xs font-semibold
                text-primary
                disabled:opacity-40
              "
            >
              Try again
            </button>
          </div>
        )}

        {initialLoading &&
          state.items.length === 0 && (
            <div
              role="status"
              className="
                flex flex-col items-center
                gap-3 py-12 text-muted
              "
            >
              <LoaderCircle
                size={25}
                aria-hidden="true"
                className="animate-spin text-primary"
              />

              <p className="text-sm">
                Loading notifications...
              </p>
            </div>
          )}

        {state.status === "ready" &&
          state.items.length === 0 && (
            <div className="px-5 py-12 text-center">
              <div
                className="
                  mx-auto flex size-14
                  items-center justify-center
                  rounded-2xl bg-primary-light
                  text-primary
                "
              >
                <Bell
                  size={25}
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
              </div>

              <h3 className="mt-4 font-heading font-semibold">
                Nothing new yet
              </h3>

              <p className="mt-2 text-xs leading-relaxed text-muted">
                Relationship updates and collaborative
                activity will appear here.
              </p>
            </div>
          )}

        {state.items.length > 0 && (
          <ul
            aria-label="Recent notifications"
            className="space-y-2"
          >
            {state.items.map((notification) => (
              <li key={notification.id}>
                <NotificationItem
                  notification={notification}
                  compact
                  disabled={busy}
                  now={now}
                  onReadStateChange={(
                    notificationId,
                    requestedState,
                  ) => {
                    void setReadState(
                      notificationId,
                      requestedState,
                    );
                  }}
                  onOpen={(notification) => {
                    void openNotification(notification);
                  }}
                />
              </li>
            ))}
          </ul>
        )}

        {state.nextCursor !== null && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void loadMore()}
            className="
              mt-3 flex min-h-11 w-full
              items-center justify-center
              gap-2 rounded-xl
              border border-border
              text-sm font-medium
              text-primary
              hover:bg-primary-light
              disabled:opacity-40
              focus-visible:outline-2
              focus-visible:outline-primary
            "
          >
            {state.loadingMore && (
              <LoaderCircle
                size={16}
                aria-hidden="true"
                className="animate-spin"
              />
            )}

            {state.loadingMore
              ? "Loading..."
              : "Load more notifications"}
          </button>
        )}
      </div>

      {/* Footer */}

      <div
        className="
          shrink-0 border-t border-border
          px-4 py-3 text-center
        "
      >
        <GuardedLink
          href={ROUTES.NOTIFICATIONS}
          className="
            flex min-h-11 w-full
            items-center justify-center
            rounded-xl text-sm font-medium
            text-primary hover:bg-primary-light
            focus-visible:outline-2
            focus-visible:outline-primary
          "
        >
          View all notifications
        </GuardedLink>
      </div>
    </section>
  );
}
