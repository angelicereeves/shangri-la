"use client";

import { useSyncExternalStore } from "react";

/* =========================================================
   Types and configuration
========================================================= */

export type HabitHistoryDisplayMode =
  | "compact"
  | "detailed";

const STORAGE_KEY =
  "shangri-la:habits:history:display-mode";

const CHANGE_EVENT =
  "shangri-la:habit-history-display-mode-change";

const DEFAULT_MODE: HabitHistoryDisplayMode =
  "compact";

let fallbackMode: HabitHistoryDisplayMode =
  DEFAULT_MODE;

/* =========================================================
   Preference validation
========================================================= */

function isDisplayMode(
  value: unknown
): value is HabitHistoryDisplayMode {
  return (
    value === "compact" ||
    value === "detailed"
  );
}

/* =========================================================
   Preference snapshots
========================================================= */

function getSnapshot(): HabitHistoryDisplayMode {
  if (typeof window === "undefined") {
    return DEFAULT_MODE;
  }

  try {
    const stored =
      window.localStorage.getItem(STORAGE_KEY);

    return isDisplayMode(stored)
      ? stored
      : fallbackMode;
  } catch {
    return fallbackMode;
  }
}

function getServerSnapshot(): HabitHistoryDisplayMode {
  return DEFAULT_MODE;
}

/* =========================================================
   Preference subscription
========================================================= */

function subscribe(
  onStoreChange: () => void
): () => void {
  function handleStorage(event: StorageEvent) {
    if (
      event.key === STORAGE_KEY ||
      event.key === null
    ) {
      onStoreChange();
    }
  }

  window.addEventListener(
    "storage",
    handleStorage
  );

  window.addEventListener(
    CHANGE_EVENT,
    onStoreChange
  );

  return () => {
    window.removeEventListener(
      "storage",
      handleStorage
    );

    window.removeEventListener(
      CHANGE_EVENT,
      onStoreChange
    );
  };
}

/* =========================================================
   Update preference
========================================================= */

function setDisplayMode(
  mode: HabitHistoryDisplayMode
): void {
  if (!isDisplayMode(mode)) {
    return;
  }

  fallbackMode = mode;

  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      mode
    );
  } catch {
    /*
     * Storage may be unavailable.
     * The in-memory preference remains usable.
     */
  }

  window.dispatchEvent(
    new Event(CHANGE_EVENT)
  );
}

/* =========================================================
   Public hook
========================================================= */

export function useHabitHistoryDisplayMode() {
  const displayMode = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  );

  return {
    displayMode,
    setDisplayMode,
  };
}