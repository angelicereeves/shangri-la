"use client";

import {
  useCallback,
  useState,
} from "react";

import {
  createJournalEntry,
  updateJournalEntry,
  saveJournalEntryDraft,
  publishJournalEntry,
  unpublishJournalEntry,
  toggleJournalFavorite,
  deleteJournalEntry,
} from "@/services/journalService";

import type {
  JournalEntry,
  CreateJournalEntryInput,
  UpdateJournalEntryInput,
} from "@/types/journal";

import type {
  EntityId,
  UserId,
} from "@/types/common";

/* =========================================================
   Hook options
========================================================= */

interface UseJournalActionsOptions {
  userId: UserId | null;

  onEntrySaved: (
    entry: JournalEntry
  ) => void;

  onEntryDeleted: (
    entryId: EntityId
  ) => void;
}

/* =========================================================
   Journal actions hook
========================================================= */

export function useJournalActions({
  userId,
  onEntrySaved,
  onEntryDeleted,
}: UseJournalActionsOptions) {
  const [pendingCount, setPendingCount] =
    useState(0);

  /* -------------------------------------------------------
     Shared action execution
  ------------------------------------------------------- */

  const execute = useCallback(
    async <T,>(
      action: (uid: UserId) => Promise<T>
    ): Promise<T> => {
      if (!userId) {
        throw new Error(
          "You must be signed in to modify your journal."
        );
      }

      setPendingCount(
        (previous) => previous + 1
      );

      try {
        return await action(userId);
      } finally {
        setPendingCount(
          (previous) =>
            Math.max(0, previous - 1)
        );
      }
    },
    [userId]
  );

  /* -------------------------------------------------------
     Create entry
  ------------------------------------------------------- */

  const create = useCallback(
    async (
      input: CreateJournalEntryInput,
      entryId?: EntityId
    ): Promise<JournalEntry> => {
      return execute(async (uid) => {
        const entry =
          await createJournalEntry(
            uid,
            input,
            entryId
          );

        onEntrySaved(entry);

        return entry;
      });
    },
    [execute, onEntrySaved]
  );

  /* -------------------------------------------------------
     Update entry
  ------------------------------------------------------- */

  const update = useCallback(
    async (
      entryId: EntityId,
      changes: UpdateJournalEntryInput,
      expectedVersion: number
    ): Promise<JournalEntry> => {
      return execute(async (uid) => {
        const entry =
          await updateJournalEntry(
            uid,
            entryId,
            changes,
            expectedVersion
          );

        onEntrySaved(entry);

        return entry;
      });
    },
    [execute, onEntrySaved]
  );

  /* -------------------------------------------------------
     Save editor draft
  ------------------------------------------------------- */

  const saveDraft = useCallback(
    async (
      entryId: EntityId,
      input: CreateJournalEntryInput,
      expectedVersion: number
    ): Promise<JournalEntry> => {
      return execute(async (uid) => {
        const entry =
          await saveJournalEntryDraft(
            uid,
            entryId,
            input,
            expectedVersion
          );

        onEntrySaved(entry);

        return entry;
      });
    },
    [execute, onEntrySaved]
  );

  /* -------------------------------------------------------
     Complete entry
  ------------------------------------------------------- */

  const publish = useCallback(
    async (
      entryId: EntityId,
      expectedVersion: number
    ): Promise<JournalEntry> => {
      return execute(async (uid) => {
        const entry =
          await publishJournalEntry(
            uid,
            entryId,
            expectedVersion
          );

        onEntrySaved(entry);

        return entry;
      });
    },
    [execute, onEntrySaved]
  );

  /* -------------------------------------------------------
     Return entry to draft
  ------------------------------------------------------- */

  const unpublish = useCallback(
    async (
      entryId: EntityId,
      expectedVersion: number
    ): Promise<JournalEntry> => {
      return execute(async (uid) => {
        const entry =
          await unpublishJournalEntry(
            uid,
            entryId,
            expectedVersion
          );

        onEntrySaved(entry);

        return entry;
      });
    },
    [execute, onEntrySaved]
  );

  /* -------------------------------------------------------
     Toggle favorite
  ------------------------------------------------------- */

  const toggleFavorite = useCallback(
    async (
      entryId: EntityId,
      expectedVersion: number
    ): Promise<JournalEntry> => {
      return execute(async (uid) => {
        const entry =
          await toggleJournalFavorite(
            uid,
            entryId,
            expectedVersion
          );

        onEntrySaved(entry);

        return entry;
      });
    },
    [execute, onEntrySaved]
  );

  /* -------------------------------------------------------
     Delete entry
  ------------------------------------------------------- */

  const remove = useCallback(
    async (
      entryId: EntityId,
      expectedVersion: number
    ): Promise<void> => {
      return execute(async (uid) => {
        await deleteJournalEntry(
          uid,
          entryId,
          expectedVersion
        );

        onEntryDeleted(entryId);
      });
    },
    [execute, onEntryDeleted]
  );

  return {
    create,

    update,

    saveDraft,

    publish,

    unpublish,

    toggleFavorite,

    remove,

    pendingCount,

    isPending: pendingCount > 0,
  };
}