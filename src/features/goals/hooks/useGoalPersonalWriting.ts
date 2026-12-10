"use client";

import {
  createGoalPersonalWriting,
  updateGoalPersonalWriting,
  transitionGoalPersonalWritingArchival,
} from "@/services/goalMutationApi";

import {
  useCallback,
  useMemo,
} from "react";

import { useAuth } from "@/hooks/useAuth";

import type { Goal } from "@/types/goals";

import {
  listGoalPersonalWriting,
  type GoalPersonalWritingKind,
  type GoalPersonalWritingEntity,
} from "@/services/goalPersonalWritingService";

import { GoalConflictError } from "@/services/goalService";

import { useGoalQuery } from "./useGoalQuery";
import { useGoalMutation } from "./useGoalMutation";

/* =========================================================
   Personal writing workspace
   ========================================================= */

export function useGoalPersonalWriting<
  K extends GoalPersonalWritingKind,
>(
  goal: Goal,
  kind: K,
  onParentChanged: () => void,
  enabled = true,
) {
  const { user } = useAuth();

  const uid = user?.uid;
  const goalId = goal.id;

  const scopeKey =
    enabled && uid && goal.userId === uid
      ? JSON.stringify([uid, goalId, kind])
      : null;

  const loader = useCallback(
    (signal: AbortSignal) => {
      if (!uid) {
        throw new Error("Authentication required.");
      }

      return listGoalPersonalWriting(
        uid,
        goalId,
        kind,
        {
          includeArchived: true,
          signal,
        },
      );
    },
    [uid, goalId, kind],
  );

  const query = useGoalQuery(scopeKey, loader, { keepDataOnRefresh: true });
  const refresh = query.refresh;

  const refreshAfterMutation = useCallback(() => {
    refresh();
    onParentChanged();
  }, [refresh, onParentChanged]);

  const mutation = useGoalMutation(
    scopeKey,
    refreshAfterMutation,
  );

  /* =======================================================
     Derived collection
     ======================================================= */

  const collection = useMemo(() => {
    const allEntries = query.data ?? [];

    const entries = allEntries.filter(
      (entry) => entry.archivedAt === undefined,
    );

    const archivedEntries = allEntries.filter(
      (entry) => entry.archivedAt !== undefined,
    );

    const entriesById = new Map(
      allEntries.map((entry) => [entry.id, entry]),
    );

    return {
      allEntries,
      entries,
      archivedEntries,
      entriesById,
      totalCount: allEntries.length,
      activeCount: entries.length,
      archivedCount: archivedEntries.length,
    };
  }, [query.data]);

  /* =======================================================
     Mutation safeguards
     ======================================================= */

  function requireContext() {
    if (
      !uid ||
      !enabled ||
      goal.userId !== uid ||
      !query.isReady
    ) {
      throw new Error(
        "The personal writing workspace is not ready.",
      );
    }

    if (goal.archivedAt !== undefined) {
      throw new Error("This goal is archived.");
    }

    return uid;
  }

  function requireCurrentEntry(
    entry: GoalPersonalWritingEntity<K>,
  ) {
    const current =
      collection.entriesById.get(entry.id);

    if (
      entry.userId !== uid ||
      entry.goalId !== goalId ||
      !current ||
      current.version !== entry.version
    ) {
      throw new GoalConflictError();
    }

    return current;
  }

  /* =======================================================
     Creation
     ======================================================= */

  function create(input: unknown) {
    return mutation.execute(
      "create",
      async () => {
        const currentUid = requireContext();

        return createGoalPersonalWriting(
          currentUid,
          goalId,
          kind,
          input,
          goal.version,
        );
      },
    );
  }

  /* =======================================================
     Editing
     ======================================================= */

  function edit(
    entry: GoalPersonalWritingEntity<K>,
    input: unknown,
  ) {
    return mutation.execute(
      "edit",
      async () => {
        const currentUid = requireContext();
        const current = requireCurrentEntry(entry);

        return updateGoalPersonalWriting(
          currentUid,
          goalId,
          kind,
          current.id,
          goal.version,
          current.version,
          input,
        );
      },
    );
  }

  /* =======================================================
     Archival
     ======================================================= */

  function changeArchival(
    entry: GoalPersonalWritingEntity<K>,
    archived: boolean,
  ) {
    return mutation.execute(
      archived ? "archive" : "restore",
      async () => {
        const currentUid = requireContext();
        const current = requireCurrentEntry(entry);

        return transitionGoalPersonalWritingArchival(
          currentUid,
          goalId,
          kind,
          current.id,
          goal.version,
          current.version,
          archived,
        );
      },
    );
  }

  function archive(
    entry: GoalPersonalWritingEntity<K>,
  ) {
    return changeArchival(entry, true);
  }

  function restore(
    entry: GoalPersonalWritingEntity<K>,
  ) {
    return changeArchival(entry, false);
  }

  /* =======================================================
     Public workspace
     ======================================================= */

  return {
    kind,

    ...collection,

    create,
    edit,
    archive,
    restore,

    loading: query.loading,
    error: query.error,
    isReady: query.isReady,
    refresh: query.refresh,

    isSaving: mutation.isSaving,
    savingOperation: mutation.savingOperation,
    mutationError: mutation.mutationError,
    clearMutationError: mutation.clearError,

    isBusy: query.loading || mutation.isSaving,

    canManage:
      query.isReady &&
      !mutation.isSaving &&
      goal.archivedAt === undefined,

    isEmpty:
      query.isReady &&
      collection.totalCount === 0,
  };
}
