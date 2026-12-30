"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import {
  Bell,
} from "lucide-react";

import {
  usePathname,
} from "next/navigation";

import {
  useNotifications,
} from "@/hooks/useNotifications";

import {
  NotificationBadge,
} from "./NotificationBadge";

import {
  NotificationPanel,
} from "./NotificationPanel";

export function NotificationBell() {
  const pathname = usePathname();

  return (
    <NotificationBellSession
      key={pathname}
      pathname={pathname}
    />
  );
}

function NotificationBellSession({
  pathname,
}: {
  pathname: string;
}) {
  const { state } = useNotifications();

  const panelId = useId();

  const rootRef =
    useRef<HTMLDivElement>(null);

  const buttonRef =
    useRef<HTMLButtonElement>(null);

  /*
   * Associate an open panel with the current route.
   * Navigation automatically hides the previous panel.
   */
  const [
    openedPath,
    setOpenedPath,
  ] = useState<string | null>(null);

  const open = openedPath === pathname;

  const close = useCallback(
    (restoreFocus = false) => {
      setOpenedPath(null);

      if (restoreFocus) {
        buttonRef.current?.focus();
      }
    },
    [],
  );

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(
      event: PointerEvent,
    ) {
      const target = event.target;

      if (
        target instanceof Node &&
        !rootRef.current?.contains(target)
      ) {
        close();
      }
    }

    function handleKeyDown(
      event: KeyboardEvent,
    ) {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented
      ) {
        event.preventDefault();

        close(true);
      }
    }

    document.addEventListener(
      "pointerdown",
      handlePointerDown,
    );

    document.addEventListener(
      "keydown",
      handleKeyDown,
    );

    return () => {
      document.removeEventListener(
        "pointerdown",
        handlePointerDown,
      );

      document.removeEventListener(
        "keydown",
        handleKeyDown,
      );
    };
  }, [open, close]);

  const unreadCount = state.unreadCount;

  return (
    <div
      ref={rootRef}
      className="shrink-0 sm:relative"
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={
          unreadCount > 0
            ? `Notifications, ${unreadCount} unread`
            : "Notifications"
        }
        aria-expanded={open}
        aria-controls={
          open ? panelId : undefined
        }
        title="Notifications"
        onClick={() => {
          if (open) {
            close();
          } else {
            setOpenedPath(pathname);
          }
        }}
        className={[
          "relative flex size-11 shrink-0",
          "items-center justify-center",
          "rounded-xl border",
          "transition-colors",
          "focus-visible:outline-2",
          "focus-visible:outline-primary",
          "focus-visible:outline-offset-2",
          open
            ? "border-primary/30 bg-primary-light text-primary"
            : "border-border bg-surface text-muted hover:bg-primary-light hover:text-primary",
        ].join(" ")}
      >
        <Bell
          size={21}
          strokeWidth={1.8}
          aria-hidden="true"
        />

        <NotificationBadge
          count={unreadCount}
        />
      </button>

      {open && (
        <NotificationPanel
          key={pathname}
          id={panelId}
          onClose={() => close(true)}
        />
      )}
    </div>
  );
}
