"use client";

import { useToast } from "@/components/shared/ToastProvider";

import {
  useRef,
  useState,
} from "react";

import { useAuth } from "@/hooks/useAuth";

import {
  saveHabitRecord,
  deleteHabitRecord,
  HabitRecordSaveVerificationError,
  HabitRecordDeletionVerificationError,
} from "@/services/habitRecordMutationService";

import {
  HabitConflictError,
  HabitNotFoundError,
} from "@/services/habitService";

import {
  HabitRecordConflictError,
} from "../utils/records";

import {
  getHabitRecordIdentity,
} from "../utils/recordConcurrency";

import type {
  HabitHistoryItem,
} from "./useHabitHistory";

/* =========================================================
   Types
========================================================= */

export type HabitHistoryMutationSelection =
  | {
      type: "edit";
      item: HabitHistoryItem;
    }
  | {
      type: "delete";
      item: HabitHistoryItem;
    };

export interface HabitHistoryMutationNotice {
  type: "success" | "warning";
  title: string;
  message: string;
}

interface UseHabitHistoryMutationsOptions {
  onRefresh: () => void;
}

/* =========================================================
   Historical mutation controller
========================================================= */

export function useHabitHistoryMutations({
  onRefresh,
}: UseHabitHistoryMutationsOptions) {
  const { user } = useAuth();
  const { notify } = useToast();

  const userId = user?.uid ?? null;

  /* =======================================================
     State
  ======================================================= */

  const [selection, setSelection] =
    useState<HabitHistoryMutationSelection | null>(
      null
    );

  const [notice, setNotice] =
    useState<HabitHistoryMutationNotice | null>(
      null
    );

  const [isMutating, setIsMutating] =
    useState(false);

  const mutationInProgress =
    useRef(false);

  /* =======================================================
     Ownership validation
  ======================================================= */

  function assertItemOwnership(
    item: HabitHistoryItem
  ): string {
    if (!userId) {
      throw new Error(
        "You must be signed in to manage habit history."
      );
    }

    if (
      item.habit.userId !== userId ||
      item.revision.userId !== userId ||
      item.record.userId !== userId
    ) {
      throw new Error(
        "This check-in does not belong to your account."
      );
    }

    if (
      item.record.habitId !== item.habit.id ||
      item.revision.habitId !== item.habit.id ||
      item.record.habitRevisionId !==
        item.revision.id
    ) {
      throw new Error(
        "The selected historical check-in is invalid."
      );
    }

    return userId;
  }

  /* =======================================================
     Open historical editor
  ======================================================= */

  function openEdit(
    item: HabitHistoryItem
  ) {
    if (
      mutationInProgress.current ||
      selection !== null
    ) {
      return;
    }

    assertItemOwnership(item);

    setNotice(null);

    setSelection({
      type: "edit",
      item,
    });
  }

  /* =======================================================
     Open deletion confirmation
  ======================================================= */

  function openDelete(
    item: HabitHistoryItem
  ) {
    if (
      mutationInProgress.current ||
      selection !== null
    ) {
      return;
    }

    assertItemOwnership(item);

    setNotice(null);

    setSelection({
      type: "delete",
      item,
    });
  }

  /* =======================================================
     Cancel selected operation
  ======================================================= */

  function cancelSelection() {
    if (mutationInProgress.current) {
      return;
    }

    setSelection(null);
  }

  /* =======================================================
     Dismiss operation feedback
  ======================================================= */

  function clearNotice() {
    setNotice(null);
  }

  /* =======================================================
     Complete operation
  ======================================================= */

  function finishOperation(
    nextNotice: HabitHistoryMutationNotice
  ) {
    setSelection(null);
    if (nextNotice.type === "success") {
      setNotice(null);

      notify({
        title: nextNotice.title,
        description: nextNotice.message,
        tone: "success",
      });
    } else {
      setNotice(nextNotice);
    }

    onRefresh();
  }

  /* =======================================================
     Recover from stale records or uncertain commits
  ======================================================= */

  function handleRecoverableError(
    error: unknown
  ): boolean {
    if (
      error instanceof
      HabitRecordSaveVerificationError
    ) {
      finishOperation({
        type: "warning",
        title: "Check-in verification required",
        message:
          "Your changes were committed, but the saved record could not be verified. History has been refreshed. Review the check-in before making another change.",
      });

      return true;
    }

    if (
      error instanceof
      HabitRecordDeletionVerificationError
    ) {
      finishOperation({
        type: "warning",
        title: "Deletion verification required",
        message:
          "The deletion was committed, but its final state could not be verified. History has been refreshed. Review the results before trying again.",
      });

      return true;
    }

    if (
      error instanceof HabitRecordConflictError ||
      error instanceof HabitConflictError
    ) {
      finishOperation({
        type: "warning",
        title: "History has changed",
        message:
          "This check-in or its habit changed after it was loaded. Your requested operation was not applied. Review the refreshed history before trying again.",
      });

      return true;
    }

    if (
      error instanceof HabitNotFoundError
    ) {
      finishOperation({
        type: "warning",
        title: "Habit no longer available",
        message:
          "The parent habit could not be found. History has been refreshed to reflect the latest available records.",
      });

      return true;
    }

    return false;
  }

  /* =======================================================
     Save historical check-in
  ======================================================= */

  async function submitEdit(
    value: number,
    notes: string
  ): Promise<void> {
    if (
      !selection ||
      selection.type !== "edit"
    ) {
      throw new Error(
        "No historical check-in is selected for editing."
      );
    }

    if (mutationInProgress.current) {
      return;
    }

    const { item } = selection;

    const uid = assertItemOwnership(item);

    /*
     * Use the original selected record's identity.
     * Do not fetch a newer identity before saving,
     * as doing so would bypass stale-edit protection.
     */

    const expectation =
      getHabitRecordIdentity(item.record);

    mutationInProgress.current = true;

    setIsMutating(true);
    setNotice(null);

    try {
      const result = await saveHabitRecord(
        uid,
        {
          input: {
            habitId: item.record.habitId,
            dateKey: item.record.dateKey,
            value,
            notes,
            source: item.record.source,
          },

          expectation,
        }
      );

      if (result.operation === "unchanged") {
        finishOperation({
          type: "success",
          title: "No changes needed",
          message:
            "This check-in already contains the submitted values.",
        });

        return;
      }

      finishOperation({
        type: "success",
        title: "Check-in updated",
        message:
          `Your historical check-in for ${item.revision.name} has been updated. Its original date, revision and source have been preserved.`,
      });
    } catch (error) {
      if (handleRecoverableError(error)) {
        return;
      }

      /*
       * Other errors remain visible inside
       * the editor, preserving the user's draft.
       */

      throw error;
    } finally {
      mutationInProgress.current = false;
      setIsMutating(false);
    }
  }

  /* =======================================================
     Delete historical check-in
  ======================================================= */

  async function confirmDelete(): Promise<void> {
    if (
      !selection ||
      selection.type !== "delete"
    ) {
      throw new Error(
        "No historical check-in is selected for deletion."
      );
    }

    if (mutationInProgress.current) {
      return;
    }

    const { item } = selection;

    const uid = assertItemOwnership(item);

    const expectation =
      getHabitRecordIdentity(item.record);

    mutationInProgress.current = true;

    setIsMutating(true);
    setNotice(null);

    try {
      await deleteHabitRecord(
        uid,
        {
          habitId: item.record.habitId,
          dateKey: item.record.dateKey,
          expectation,
        }
      );

      finishOperation({
        type: "success",
        title: "Check-in deleted",
        message:
          `The selected check-in for ${item.revision.name} has been permanently removed. Your habit and all other check-ins remain unchanged.`,
      });
    } catch (error) {
      if (handleRecoverableError(error)) {
        return;
      }

      /*
       * Other errors remain visible inside
       * the deletion confirmation dialog.
       */

      throw error;
    } finally {
      mutationInProgress.current = false;
      setIsMutating(false);
    }
  }

  /* =======================================================
     Public controller
  ======================================================= */

  return {
    selection,
    notice,
    isMutating,

    editingItem:
      selection?.type === "edit"
        ? selection.item
        : null,

    deletingItem:
      selection?.type === "delete"
        ? selection.item
        : null,

    openEdit,
    openDelete,
    cancelSelection,
    clearNotice,
    submitEdit,
    confirmDelete,
  };
}