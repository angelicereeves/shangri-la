"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  getJournalEntries,
  type JournalPageCursor,
} from "@/services/journalService";

import {
  sortJournalEntries,
} from "@/features/journal/utils/filtering";

import {
  JOURNAL_LIMITS,
} from "@/config/journal";

import type {
  JournalEntry,
} from "@/types/journal";

import type {
  EntityId,
  UserId,
} from "@/types/common";

/* =========================================================
   Journal collection state
========================================================= */

interface JournalCollectionState {
  userId: UserId | null;
  entries: JournalEntry[];
  loading: boolean;
  error: string | null;
  historyComplete: boolean;
}

function createInitialState(
  userId: UserId | null
): JournalCollectionState {
  return {
    userId,
    entries: [],
    loading: Boolean(userId),
    error: null,
    historyComplete: false,
  };
}

/* =========================================================
   Error normalization
========================================================= */

function getErrorMessage(
  error: unknown
): string {
  return error instanceof Error
    ? error.message
    : "Unable to retrieve your journal entries.";
}

/* =========================================================
   Journal entries hook
========================================================= */

export function useJournalEntries(
  userId: UserId | null
) {
  const [state, setState] =
    useState<JournalCollectionState>(
      () => createInitialState(userId)
    );

  const [reloadVersion, setReloadVersion] =
    useState(0);

  const requestVersion = useRef(0);

  /* -------------------------------------------------------
     Retrieve complete journal history
  ------------------------------------------------------- */

  useEffect(() => {
    const currentRequest =
      ++requestVersion.current;

    let cancelled = false;

    const isCurrentRequest = () =>
      !cancelled &&
      requestVersion.current === currentRequest;

    async function loadEntries() {
      if (!userId) {
        setState(createInitialState(null));
        return;
      }

      setState(createInitialState(userId));

      const entries = new Map<
        EntityId,
        JournalEntry
      >();

      let cursor: JournalPageCursor | null =
        null;

      let hasMore = true;

      try {
        while (hasMore) {
          const page = await getJournalEntries(
            userId,
            JOURNAL_LIMITS.MAX_PAGE_SIZE,
            cursor
          );

          if (!isCurrentRequest()) {
            return;
          }

          for (const entry of page.entries) {
            entries.set(entry.id, entry);
          }

          cursor = page.cursor;
          hasMore = page.hasMore;

          if (hasMore && !cursor) {
            throw new Error(
              "Journal pagination could not continue."
            );
          }

          setState({
            userId,

            entries: sortJournalEntries(
              Array.from(entries.values()),
              "newest"
            ),

            loading: hasMore,

            error: null,

            historyComplete: !hasMore,
          });
        }
      } catch (error) {
        if (!isCurrentRequest()) {
          return;
        }

        setState({
          userId,

          entries: sortJournalEntries(
            Array.from(entries.values()),
            "newest"
          ),

          loading: false,

          error: getErrorMessage(error),

          historyComplete: false,
        });
      }
    }

    void loadEntries();

    return () => {
      cancelled = true;
    };
  }, [userId, reloadVersion]);

  /* -------------------------------------------------------
     Refresh journal history
  ------------------------------------------------------- */

  const refresh = useCallback(() => {
    setReloadVersion(
      (previous) => previous + 1
    );
  }, []);

  /* -------------------------------------------------------
     Insert or update local entry
  ------------------------------------------------------- */

  const upsertEntry = useCallback(
    (entry: JournalEntry) => {
      if (
        !userId ||
        entry.userId !== userId
      ) {
        return;
      }

      setState((previous) => {
        if (previous.userId !== userId) {
          return previous;
        }

        const existing =
          previous.entries.find(
            (item) => item.id === entry.id
          );

        if (
          existing &&
          existing.version > entry.version
        ) {
          return previous;
        }

        const entries =
          previous.entries.filter(
            (item) => item.id !== entry.id
          );

        entries.push(entry);

        return {
          ...previous,

          entries: sortJournalEntries(
            entries,
            "newest"
          ),
        };
      });
    },
    [userId]
  );

  /* -------------------------------------------------------
     Remove local entry
  ------------------------------------------------------- */

  const removeEntry = useCallback(
    (entryId: EntityId) => {
      setState((previous) => {
        if (previous.userId !== userId) {
          return previous;
        }

        return {
          ...previous,

          entries: previous.entries.filter(
            (entry) => entry.id !== entryId
          ),
        };
      });
    },
    [userId]
  );

  /* -------------------------------------------------------
     Prevent cross-account state exposure
  ------------------------------------------------------- */

  const visibleState =
    state.userId === userId
      ? state
      : createInitialState(userId);

  return {
    entries: visibleState.entries,

    loading: visibleState.loading,

    error: visibleState.error,

    historyComplete:
      visibleState.historyComplete,

    refresh,

    upsertEntry,

    removeEntry,
  };
}