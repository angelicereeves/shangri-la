"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";

import {
  SCHEDULE_SYNC_CONFIG,
} from "@/config/scheduleState";

/* =========================================================
   Synchronization types
========================================================= */

export type SynchronizationReason =
  | "focus"
  | "visibility"
  | "reconnect";

export interface ScheduleSynchronizationOptions {
  enabled: boolean;

  saving: boolean;

  refresh: (
    reason: SynchronizationReason
  ) => Promise<void>;
}

/* =========================================================
   Schedule synchronization hook
========================================================= */

export function useScheduleSynchronization({
  enabled,
  saving,
  refresh,
}: ScheduleSynchronizationOptions): void {
  const enabledRef = useRef(enabled);

  const savingRef = useRef(saving);

  const refreshRef = useRef(refresh);

  const resumeRef = useRef<
    (() => void) | null
  >(null);

  /* =======================================================
     Synchronize current options
  ======================================================= */

  useLayoutEffect(() => {
    enabledRef.current = enabled;

    savingRef.current = saving;

    refreshRef.current = refresh;

    return () => {
      enabledRef.current = false;
    };
  }, [
    enabled,
    saving,
    refresh,
  ]);

  /* =======================================================
     Browser synchronization lifecycle
  ======================================================= */

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let disposed = false;

    let running = false;

    let pending: SynchronizationReason | null =
      null;

    let lastRefresh = 0;

    let timer: ReturnType<
      typeof setTimeout
    > | null = null;

    /* -----------------------------------------------------
       Session availability
    ----------------------------------------------------- */

    function isActive(): boolean {
      return (
        !disposed &&
        enabledRef.current
      );
    }

    /* -----------------------------------------------------
       Timer management
    ----------------------------------------------------- */

    function clearTimer() {
      if (timer !== null) {
        clearTimeout(timer);
      }

      timer = null;
    }

    /* -----------------------------------------------------
       Process pending synchronization
    ----------------------------------------------------- */

    function drain() {
      if (!isActive()) {
        clearTimer();

        pending = null;

        return;
      }

      if (
        !pending ||
        running ||
        savingRef.current ||
        !navigator.onLine ||
        document.visibilityState !== "visible"
      ) {
        return;
      }

      clearTimer();

      const remaining =
        SCHEDULE_SYNC_CONFIG.minimumRefreshIntervalMs -
        (Date.now() - lastRefresh);

      if (
        pending !== "reconnect" &&
        remaining > 0
      ) {
        timer = setTimeout(
          drain,
          remaining
        );

        return;
      }

      const reason = pending;

      pending = null;

      running = true;

      void Promise.resolve()
        .then(() => {
          if (!isActive()) {
            return;
          }

          /*
           * Recheck conditions immediately before
           * starting the synchronization request.
           */

          if (
            savingRef.current ||
            !navigator.onLine ||
            document.visibilityState !== "visible"
          ) {
            if (
              pending !== "reconnect"
            ) {
              pending = reason;
            }

            return;
          }

          lastRefresh = Date.now();

          return refreshRef.current(
            reason
          );
        })
        .catch(() => {
          /*
           * The Schedule Provider exposes errors.
           * Do not repeatedly retry here.
           */
        })
        .finally(() => {
          if (!isActive()) {
            return;
          }

          running = false;

          drain();
        });
    }

    /* -----------------------------------------------------
       Request synchronization
    ----------------------------------------------------- */

    function request(
      reason: SynchronizationReason
    ) {
      if (!isActive()) {
        return;
      }

      /*
       * Reconnection takes precedence over
       * ordinary focus and visibility events.
       */

      if (pending !== "reconnect") {
        pending = reason;
      }

      drain();
    }

    /* -----------------------------------------------------
       Browser event handlers
    ----------------------------------------------------- */

    function onFocus() {
      if (!isActive()) {
        return;
      }

      if (
        SCHEDULE_SYNC_CONFIG.refreshOnWindowFocus
      ) {
        request("focus");
      }
    }

    function onVisibility() {
      if (!isActive()) {
        return;
      }

      if (
        document.visibilityState !== "visible"
      ) {
        clearTimer();

        return;
      }

      if (
        SCHEDULE_SYNC_CONFIG.refreshOnWindowFocus
      ) {
        request("visibility");
      } else {
        drain();
      }
    }

    function onOnline() {
      if (!isActive()) {
        return;
      }

      if (
        SCHEDULE_SYNC_CONFIG.refreshOnReconnect
      ) {
        request("reconnect");
      } else {
        drain();
      }
    }

    function onOffline() {
      clearTimer();
    }

    /* -----------------------------------------------------
       Register browser listeners
    ----------------------------------------------------- */

    resumeRef.current = drain;

    window.addEventListener(
      "focus",
      onFocus
    );

    window.addEventListener(
      "online",
      onOnline
    );

    window.addEventListener(
      "offline",
      onOffline
    );

    document.addEventListener(
      "visibilitychange",
      onVisibility
    );

    /* -----------------------------------------------------
       Dispose synchronization session
    ----------------------------------------------------- */

    return () => {
      disposed = true;

      pending = null;

      clearTimer();

      resumeRef.current = null;

      window.removeEventListener(
        "focus",
        onFocus
      );

      window.removeEventListener(
        "online",
        onOnline
      );

      window.removeEventListener(
        "offline",
        onOffline
      );

      document.removeEventListener(
        "visibilitychange",
        onVisibility
      );
    };
  }, [enabled]);

  /* =======================================================
     Resume synchronization after mutations
  ======================================================= */

  useEffect(() => {
    if (
      enabled &&
      !saving
    ) {
      resumeRef.current?.();
    }
  }, [
    enabled,
    saving,
  ]);
}