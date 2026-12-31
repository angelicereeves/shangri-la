"use client";

import {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  Bell,
  BellRing,
  CheckCheck,
  LoaderCircle,
  RefreshCw,
  Inbox,
  FilterX,
} from "lucide-react";

import {
  useNotifications,
} from "@/hooks/useNotifications";

import {
  NotificationItem,
} from "./NotificationItem";

import { useNotificationNavigation } from "./useNotificationNavigation";

import {
  NotificationFilterControls,
} from "./NotificationFilterControls";

import {
  DEFAULT_NOTIFICATION_FILTERS,
  filterNotifications,
  hasActiveNotificationFilters,
  type NotificationFilters,
} from "../shared/notificationFilters";

export function NotificationHistoryWorkspace() {
  const {
    state,
    refresh,
    loadMore,
    setReadState,
    markAllRead,
  } = useNotifications();

  const [filters, setFilters] =
    useState<NotificationFilters>(
      DEFAULT_NOTIFICATION_FILTERS,
    );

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

  const openNotification = useNotificationNavigation();

  const initialLoading =
    state.status === "idle" ||
    state.status === "loading";

  const filteredItems = useMemo(
    () => filterNotifications(
      state.items,
      filters,
    ),
    [state.items, filters],
  );

  const filtersActive =
    hasActiveNotificationFilters(filters);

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
    <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      {/* Workspace heading */}

      <section
        aria-labelledby="notification-history-heading"
        className="
          rounded-2xl border border-border
          bg-surface p-4 sm:p-5
        "
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <div
              aria-hidden="true"
              className="
                flex size-11 shrink-0
                items-center justify-center
                rounded-2xl bg-primary-light
                text-primary
              "
            >
              <BellRing size={24} strokeWidth={1.7} />
            </div>

            <div className="min-w-0">
              <h1
                id="notification-history-heading"
                className="font-heading text-2xl font-semibold"
              >
                Notifications
              </h1>

              <p className="mt-1 text-sm leading-relaxed text-muted">
                Stay informed about your relationships,
                shared resources and collaborative activity.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void refresh()}
            className="
              flex min-h-11 shrink-0
              items-center justify-center
              gap-2 rounded-xl
              border border-border px-4
              text-sm font-medium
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

            Refresh
          </button>
        </div>
      </section>

      {/* Account-wide summary */}

      <section
        aria-label="Notification summary"
        className="
          flex flex-wrap items-center
          gap-x-6 gap-y-3 rounded-2xl
          border border-border bg-surface
          px-4 py-3 sm:px-5
        "
      >
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary-light text-primary">
            <Bell size={18} aria-hidden="true" />
          </div>

          <div>
            <p className="text-xs text-muted">
              Unread notifications
            </p>

            <p
              aria-live="polite"
              className="font-heading text-xl font-semibold text-primary"
            >
              {initialLoading ? "—" : state.unreadCount}
            </p>
          </div>
        </div>

        <div
          aria-hidden="true"
          className="hidden h-9 w-px bg-border sm:block"
        />

        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-current/5 text-muted">
            <Inbox size={18} aria-hidden="true" />
          </div>

          <div>
            <p className="text-xs text-muted">
              Loaded notifications
            </p>

            <p className="font-heading text-xl font-semibold">
              {state.items.length}
            </p>
          </div>
        </div>
      </section>

      {/* History controls and content */}

      <section
        aria-labelledby="notification-list-heading"
        className="rounded-2xl border border-border bg-surface"
      >
        <div className="space-y-4 border-b border-border p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2
              id="notification-list-heading"
              className="font-heading text-lg font-semibold"
            >
              Notification history
            </h2>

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
                flex min-h-11 items-center
                gap-2 rounded-xl px-3
                text-sm font-medium text-primary
                hover:bg-primary-light
                disabled:opacity-40
                focus-visible:outline-2
                focus-visible:outline-primary
              "
            >
              {state.mutating ? (
                <LoaderCircle
                  size={17}
                  aria-hidden="true"
                  className="animate-spin"
                />
              ) : (
                <CheckCheck
                  size={18}
                  aria-hidden="true"
                />
              )}

              {continuationCutoff
                ? "Continue marking as read"
                : "Mark all as read"}
            </button>
          </div>

          <NotificationFilterControls
            filters={filters}
            onChange={setFilters}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p
              aria-live="polite"
              className="text-xs text-muted"
            >
              Showing {filteredItems.length} of{" "}
              {state.items.length} loaded notifications
            </p>

            {filtersActive && (
              <button
                type="button"
                onClick={() =>
                  setFilters(
                    DEFAULT_NOTIFICATION_FILTERS,
                  )
                }
                className="
                  flex min-h-9 items-center
                  gap-2 rounded-lg px-2
                  text-xs font-medium text-primary
                  hover:bg-primary-light
                "
              >
                <FilterX
                  size={14}
                  aria-hidden="true"
                />
                Clear filters
              </button>
            )}
          </div>
        </div>

        <div
          aria-busy={busy}
          className="space-y-3 p-4 sm:p-5"
        >
          {state.error && (
            <div
              role="alert"
              className="rounded-xl border border-border bg-background p-4"
            >
              <p className="text-sm">
                {state.error}
              </p>

              <button
                type="button"
                disabled={busy}
                onClick={() => void refresh()}
                className="mt-3 min-h-10 text-sm font-medium text-primary disabled:opacity-40"
              >
                Try again
              </button>
            </div>
          )}

          {initialLoading &&
            state.items.length === 0 && (
              <div
                role="status"
                className="flex flex-col items-center gap-3 py-16 text-muted"
              >
                <LoaderCircle
                  size={28}
                  aria-hidden="true"
                  className="animate-spin text-primary"
                />

                <p className="text-sm">
                  Loading notification history...
                </p>
              </div>
            )}

          {state.status === "ready" &&
            filteredItems.length === 0 && (
              <div className="px-4 py-9 text-center">
                <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary-light text-primary">
                  <Inbox
                    size={28}
                    strokeWidth={1.6}
                    aria-hidden="true"
                  />
                </div>

                <h3 className="mt-4 font-heading text-lg font-semibold">
                  {filtersActive
                    ? "No matching loaded notifications"
                    : "No notifications yet"}
                </h3>

                <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
                  {filtersActive
                    ? state.nextCursor
                      ? "Load more notifications to check older activity, or change your filters."
                      : "Try changing your filters to see other notifications."
                    : "Your relationship updates and collaborative activity will appear here."}
                </p>
              </div>
            )}

          {filteredItems.length > 0 && (
            <ul
              aria-label="Notification history"
              className="space-y-3"
            >
              {filteredItems.map((notification) => (
                <li key={notification.id}>
                  <NotificationItem
                    notification={notification}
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
                flex min-h-12 w-full
                items-center justify-center
                gap-2 rounded-xl
                border border-border
                text-sm font-medium text-primary
                hover:bg-primary-light
                disabled:opacity-40
                focus-visible:outline-2
                focus-visible:outline-primary
              "
            >
              {state.loadingMore && (
                <LoaderCircle
                  size={17}
                  aria-hidden="true"
                  className="animate-spin"
                />
              )}

              {state.loadingMore
                ? "Loading..."
                : "Load older notifications"}
            </button>
          )}

          {state.status === "ready" &&
            state.items.length > 0 &&
            state.nextCursor === null && (
              <p className="py-4 text-center text-xs text-muted">
                You have reached the end of your
                notification history.
              </p>
            )}
        </div>
      </section>
    </div>
  );
}
