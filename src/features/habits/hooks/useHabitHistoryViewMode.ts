"use client";

import { useSyncExternalStore } from "react";

/* =========================================================
   Types
========================================================= */

export type HabitHistoryViewMode =
  | "timeline"
  | "calendar"
  | "by-habit";

/* =========================================================
   Configuration
========================================================= */

const STORAGE_KEY =
  "shangri-la:habits:history:view-mode";

const CHANGE_EVENT =
  "shangri-la:habit-history-view-mode-change";

const DEFAULT_VIEW_MODE: HabitHistoryViewMode =
  "timeline";

/* =========================================================
   In-memory fallback
========================================================= */

let fallbackViewMode: HabitHistoryViewMode =
  DEFAULT_VIEW_MODE;

let useMemoryFallback = false;

/* =========================================================
   Validation
========================================================= */

export function isHabitHistoryViewMode(
  value: unknown
): value is HabitHistoryViewMode {
  return (
    value === "timeline" ||
    value === "calendar" ||
    value === "by-habit"
  );
}

/* =========================================================
   Browser snapshot
========================================================= */

function getSnapshot(): HabitHistoryViewMode {
  if (typeof window === "undefined") {
    return DEFAULT_VIEW_MODE;
  }

  if (useMemoryFallback) {
    return fallbackViewMode;
  }

  try {
    const storedValue =
      window.localStorage.getItem(
        STORAGE_KEY
      );

    return isHabitHistoryViewMode(storedValue)
      ? storedValue
      : DEFAULT_VIEW_MODE;
  } catch {
    return fallbackViewMode;
  }
}

/* =========================================================
   Server snapshot
========================================================= */

function getServerSnapshot(): HabitHistoryViewMode {
  return DEFAULT_VIEW_MODE;
}

/* =========================================================
   Preference subscription
========================================================= */

function subscribe(
  onStoreChange: () => void
): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  function handleStorageChange(
    event: StorageEvent
  ) {
    if (
      event.key === STORAGE_KEY ||
      event.key === null
    ) {
      if (!useMemoryFallback) {
        fallbackViewMode = getSnapshot();
      }

      onStoreChange();
    }
  }

  function handlePreferenceChange() {
    onStoreChange();
  }

  window.addEventListener(
    "storage",
    handleStorageChange
  );

  window.addEventListener(
    CHANGE_EVENT,
    handlePreferenceChange
  );

  return () => {
    window.removeEventListener(
      "storage",
      handleStorageChange
    );

    window.removeEventListener(
      CHANGE_EVENT,
      handlePreferenceChange
    );
  };
}

/* =========================================================
   Update preference
========================================================= */

function setViewMode(
  viewMode: HabitHistoryViewMode
): void {
  if (!isHabitHistoryViewMode(viewMode)) {
    throw new Error(
      "Invalid habit history view mode."
    );
  }

  if (typeof window === "undefined") {
    return;
  }

  fallbackViewMode = viewMode;

  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      viewMode
    );

    useMemoryFallback = false;
  } catch {
    useMemoryFallback = true;
  }

  window.dispatchEvent(
    new Event(CHANGE_EVENT)
  );
}

/* =========================================================
   History view preference hook
========================================================= */

export function useHabitHistoryViewMode() {
  const viewMode = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  );

  return {
    viewMode,
    setViewMode,
  };
}