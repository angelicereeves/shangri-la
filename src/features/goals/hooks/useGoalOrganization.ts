"use client";

import {
  createGoalOrganizationEntity,
  updateGoalOrganizationEntity,
  transitionGoalOrganizationArchival,
  reorderGoalOrganizationEntities,
} from "@/services/goalMutationApi";

import {
  useCallback,
  useMemo,
} from "react";

import { useAuth } from "@/hooks/useAuth";

import {
  GoalConflictError,
} from "@/services/goalService";

import {
  listGoalOrganizationEntities,
  type GoalOrganizationKind,
  type GoalOrganizationEntity,
} from "@/services/goalOrganizationService";

import { useGoalQuery } from "./useGoalQuery";
import { useGoalMutation } from "./useGoalMutation";

/* =========================================================
   Shared organization workspace
   ========================================================= */

export function useGoalOrganization<
  K extends GoalOrganizationKind,
>(
  kind: K,
  enabled = true,
) {
  const { user } = useAuth();

  const uid = user?.uid ?? null;

  const scopeKey =
    uid && enabled
      ? JSON.stringify([uid, kind])
      : null;

  /* -------------------------------------------------------
     Collection loading
     ------------------------------------------------------- */

  const loader = useCallback(
    (signal: AbortSignal) => {
      if (!uid) {
        throw new Error(
          "You must be signed in to view organization items.",
        );
      }

      return listGoalOrganizationEntities(
        uid,
        kind,
        {
          includeArchived: true,
          signal,
        },
      );
    },
    [uid, kind],
  );

  const query = useGoalQuery(
    scopeKey,
    loader,
  );

  const controller = useGoalMutation(
    scopeKey,
    query.refresh,
  );

  /* -------------------------------------------------------
     Derived collections
     ------------------------------------------------------- */

  const collection = useMemo(() => {
    const allEntities = query.data ?? [];

    const entities = allEntities.filter(
      (entity) => entity.archivedAt === undefined,
    );

    const archivedEntities = allEntities.filter(
      (entity) => entity.archivedAt !== undefined,
    );

    const entitiesById = new Map(
      allEntities.map((entity) => [
        entity.id,
        entity,
      ]),
    );

    return {
      allEntities,
      entities,
      archivedEntities,
      entitiesById,

      totalCount: allEntities.length,
      activeCount: entities.length,
      archivedCount: archivedEntities.length,
    };
  }, [query.data]);

  /* -------------------------------------------------------
     Mutation context
     ------------------------------------------------------- */

  function requireContext() {
    if (!uid || !enabled) {
      throw new Error(
        "You must be signed in to manage organization items.",
      );
    }

    if (!query.isReady) {
      throw new Error(
        "Organization data is not ready.",
      );
    }

    return uid;
  }

  function requireCurrentEntity(
    entity: GoalOrganizationEntity<K>,
  ) {
    const currentUid = requireContext();

    if (entity.userId !== currentUid) {
      throw new Error(
        "This organization item is not available in this workspace.",
      );
    }

    const current = collection.entitiesById.get(
      entity.id,
    );

    if (
      !current ||
      current.version !== entity.version
    ) {
      throw new GoalConflictError();
    }

    return {
      uid: currentUid,
      entity: current,
    };
  }

  /* -------------------------------------------------------
     Creation
     ------------------------------------------------------- */

  function create(input: unknown) {
    return controller.execute(
      "create-organization-entity",
      async () => {
        const currentUid = requireContext();

        const order =
          collection.allEntities.reduce(
            (maximum, entity) =>
              Math.max(maximum, entity.order),
            -1,
          ) + 1;

        return createGoalOrganizationEntity(
          currentUid,
          kind,
          {
            input,
            order,
          },
        );
      },
    );
  }

  /* -------------------------------------------------------
     Editing
     ------------------------------------------------------- */

  function edit(
    entity: GoalOrganizationEntity<K>,
    input: unknown,
  ) {
    return controller.execute(
      "edit-organization-entity",
      async () => {
        const context = requireCurrentEntity(
          entity,
        );

        return updateGoalOrganizationEntity(
          context.uid,
          kind,
          context.entity.id,
          {
            input,
            expectedVersion:
              context.entity.version,
          },
        );
      },
    );
  }

  /* -------------------------------------------------------
     Archival and restoration
     ------------------------------------------------------- */

  function changeArchival(
    entity: GoalOrganizationEntity<K>,
    archived: boolean,
  ) {
    return controller.execute(
      archived
        ? "archive-organization-entity"
        : "restore-organization-entity",
      async () => {
        const context = requireCurrentEntity(
          entity,
        );

        return transitionGoalOrganizationArchival(
          context.uid,
          kind,
          context.entity.id,
          {
            archived,
            expectedVersion:
              context.entity.version,
          },
        );
      },
    );
  }

  function archive(
    entity: GoalOrganizationEntity<K>,
  ) {
    return changeArchival(entity, true);
  }

  function restore(
    entity: GoalOrganizationEntity<K>,
  ) {
    return changeArchival(entity, false);
  }

  /* -------------------------------------------------------
     Reordering
     ------------------------------------------------------- */

  function reorder(
    orderedIds: readonly string[],
  ) {
    return controller.execute(
      "reorder-organization-entities",
      async () => {
        const currentUid = requireContext();

        const ids = new Set(orderedIds);

        if (
          ids.size !== orderedIds.length ||
          orderedIds.length !==
            collection.entities.length ||
          collection.entities.some(
            (entity) => !ids.has(entity.id),
          )
        ) {
          throw new GoalConflictError();
        }

        const items = orderedIds.map((id) => {
          const entity =
            collection.entitiesById.get(id);

          if (
            !entity ||
            entity.archivedAt !== undefined
          ) {
            throw new GoalConflictError();
          }

          return {
            id,
            expectedVersion: entity.version,
          };
        });

        return reorderGoalOrganizationEntities(
          currentUid,
          kind,
          items,
        );
      },
    );
  }

  /* -------------------------------------------------------
     Public workspace interface
     ------------------------------------------------------- */

  return {
    kind,

    ...collection,

    create,
    edit,
    changeArchival,
    archive,
    restore,
    reorder,

    loading: query.loading,
    error: query.error,
    isReady: query.isReady,

    refresh: query.refresh,

    isSaving: controller.isSaving,
    savingOperation: controller.savingOperation,
    mutationError: controller.mutationError,
    clearMutationError: controller.clearError,

    isBusy:
      query.loading ||
      controller.isSaving,

    canManage:
      query.isReady &&
      !controller.isSaving,

    isEmpty:
      query.isReady &&
      collection.allEntities.length === 0,
  };
}

/* =========================================================
   Entity-specific convenience hooks
   ========================================================= */

export function useGoalCategories(
  enabled = true,
) {
  return useGoalOrganization(
    "goalCategories",
    enabled,
  );
}

export function useGoalVisions(
  enabled = true,
) {
  return useGoalOrganization(
    "goalVisions",
    enabled,
  );
}

export function useGoalValues(
  enabled = true,
) {
  return useGoalOrganization(
    "goalValues",
    enabled,
  );
}

export function useGoalAspirations(
  enabled = true,
) {
  return useGoalOrganization(
    "goalAspirations",
    enabled,
  );
}
