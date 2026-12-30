"use client";

import {
  Check,
  Circle,
  ChevronRight,
} from "lucide-react";

import type {
  AppNotification,
} from "@/types/notifications/notifications";

import type {
  NotificationReadState,
} from "@/types/notifications/mutations";

import {
  getNotificationPresentation,
} from "../shared/notificationPresentation";

import {
  formatNotificationTime,
  formatNotificationExactTime,
} from "../shared/notificationTime";

import {
  NotificationIcon,
} from "./NotificationIcon";

export interface NotificationItemProps {
  readonly notification: AppNotification;

  readonly compact?: boolean;

  readonly disabled?: boolean;

  readonly now?: number;

  readonly onOpen?: (
    notification: AppNotification,
  ) => void;

  readonly onReadStateChange: (
    notificationId: string,
    state: NotificationReadState,
  ) => void;
}

export function NotificationItem({
  notification,
  compact = false,
  disabled = false,
  now,
  onOpen,
  onReadStateChange,
}: NotificationItemProps) {
  const presentation =
    getNotificationPresentation(notification);

  const unread =
    notification.readAt === null;

  const content = (
    <>
      <NotificationIcon
        icon={presentation.icon}
        tone={presentation.tone}
      />

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs opacity-60">
            {presentation.category}
          </span>

          {notification.mandatory && (
            <span className="rounded-md border border-current/15 px-1.5 py-0.5 text-[10px] font-medium">
              Activity
            </span>
          )}

          {unread && (
            <span
              className="text-[10px] font-semibold"
              aria-label="Unread notification"
            >
              New
            </span>
          )}
        </div>

        <p
          className={[
            "mt-1 break-words text-sm",
            unread
              ? "font-semibold"
              : "font-medium",
          ].join(" ")}
        >
          {presentation.title}
        </p>

        <p
          className={[
            "mt-1 break-words text-xs leading-relaxed",
            "opacity-75",
            compact ? "line-clamp-2" : "",
          ].join(" ")}
        >
          {presentation.description}
        </p>

        <time
          dateTime={notification.createdAt}
          title={formatNotificationExactTime(
            notification.createdAt,
          )}
          className="mt-2 block text-xs opacity-60"
        >
          {formatNotificationTime(
            notification.createdAt,
            now,
          )}
        </time>
      </div>

      {onOpen && (
        <ChevronRight
          aria-hidden="true"
          size={16}
          className="mt-1 shrink-0 opacity-40"
        />
      )}
    </>
  );

  return (
    <article
      aria-label={presentation.title}
      className={[
        "flex items-start gap-2 rounded-xl",
        "border border-current/10",
        "transition-colors",
        unread
          ? "bg-current/[0.045]"
          : "bg-transparent",
        compact ? "p-2" : "p-3",
      ].join(" ")}
    >
      {onOpen ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onOpen(notification)}
          className={[
            "flex min-w-0 flex-1 items-start gap-3",
            "rounded-lg text-left",
            "focus-visible:outline-2",
            "focus-visible:outline-offset-2",
            "disabled:cursor-not-allowed",
          ].join(" ")}
        >
          {content}
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 items-start gap-3">
          {content}
        </div>
      )}

      <button
        type="button"
        disabled={disabled}
        aria-label={
          unread
            ? "Mark notification as read"
            : "Mark notification as unread"
        }
        title={
          unread
            ? "Mark as read"
            : "Mark as unread"
        }
        onClick={() =>
          onReadStateChange(
            notification.id,
            unread ? "read" : "unread",
          )
        }
        className={[
          "flex h-10 w-10 shrink-0",
          "items-center justify-center rounded-lg",
          "hover:bg-current/10",
          "focus-visible:outline-2",
          "focus-visible:outline-offset-2",
          "disabled:cursor-not-allowed",
          "disabled:opacity-40",
        ].join(" ")}
      >
        {unread ? (
          <Check
            size={17}
            aria-hidden="true"
          />
        ) : (
          <Circle
            size={15}
            aria-hidden="true"
          />
        )}
      </button>
    </article>
  );
}
