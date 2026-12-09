"use client";

import { useCallback } from "react";

import { useAuth } from "@/hooks/useAuth";

import {
  createGoalRecurringDefinition,
  listGoalRecurringDefinitions,
  updateGoalRecurringDefinition,
  transitionGoalRecurringDefinitionArchival,
} from "@/services/goalRecurringDefinitionService";

import {
  generateGoalRecurringOccurrence,
} from "@/services/goalRecurringOccurrenceService";

import type {
  GoalRecurringDefinition,
} from "@/lib/validation/goalRecurringDefinition";

import { useGoalQuery } from "./useGoalQuery";
import { useGoalMutation } from "./useGoalMutation";

export function useGoalRecurringDefinitions(
  enabled = true,
) {
  const { user } = useAuth();
  const uid = user?.uid;

  const scopeKey =
    enabled && uid
      ? JSON.stringify([uid, "recurring-goals"])
      : null;

  const loader = useCallback(
    (signal: AbortSignal) =>
      listGoalRecurringDefinitions(uid!, {
        includeArchived: true,
        signal,
      }),
    [uid],
  );

  const query = useGoalQuery(scopeKey, loader, { keepDataOnRefresh: true });

  const mutation = useGoalMutation(
    scopeKey,
    query.refresh,
  );

  function requireContext() {
    if (!uid || !enabled || !query.isReady) {
      throw new Error(
        "Recurring goals are not ready.",
      );
    }

    return uid;
  }

  function create(input: unknown) {
    return mutation.execute("create", () =>
      createGoalRecurringDefinition(
        requireContext(),
        input,
      ),
    );
  }

  function edit(
    definition: GoalRecurringDefinition,
    input: unknown,
  ) {
    return mutation.execute("edit", () =>
      updateGoalRecurringDefinition(
        requireContext(),
        definition.id,
        definition.version,
        input,
      ),
    );
  }

  function changeArchival(
    definition: GoalRecurringDefinition,
    archived: boolean,
  ) {
    return mutation.execute(
      archived ? "archive" : "restore",
      () =>
        transitionGoalRecurringDefinitionArchival(
          requireContext(),
          definition.id,
          definition.version,
          archived,
        ),
    );
  }

  function generate(
    definition: GoalRecurringDefinition,
    dateKey: string,
    order: number,
  ) {
    return mutation.execute("generate", () =>
      generateGoalRecurringOccurrence(
        requireContext(),
        definition.id,
        {
          expectedVersion: definition.version,
          dateKey,
          order,
        },
      ),
    );
  }

  return {
    definitions: query.data ?? [],
    loading: query.loading,
    error: query.error,
    isReady: query.isReady,
    refresh: query.refresh,

    create,
    edit,
    changeArchival,
    generate,

    isSaving: mutation.isSaving,
    mutationError: mutation.mutationError,
    clearMutationError: mutation.clearError,
    canManage:
      query.isReady && !mutation.isSaving,
  };
}
