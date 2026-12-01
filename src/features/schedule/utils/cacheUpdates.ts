import {
  setScheduleResourceSuccess,
  invalidateScheduleResource,
  invalidateScheduleDateCache,
} from "@/features/schedule/utils/scheduleState";

import {
  sortScheduleAssignments,
} from "@/features/schedule/utils/recurrence";

import type {
  EntityId,
  UserId,
} from "@/types/common";

import type {
  ScheduleCache,
  ScheduleCacheTarget,
  ScheduleResourceState,
} from "@/types/scheduleState";

import type {
  ScheduleCacheUpdate,
} from "@/types/scheduleMutation";

/* =========================================================
   Entity collection update
========================================================= */

function upsertEntity<T extends { id: EntityId }>(
  entities: readonly T[],
  entity: T
): T[] {
  const exists = entities.some(
    (item) => item.id === entity.id
  );

  if (!exists) {
    return [
      ...entities,
      entity,
    ];
  }

  return entities.map(
    (item) =>
      item.id === entity.id
        ? entity
        : item
  );
}

/* =========================================================
   Ownership verification
========================================================= */

function assertCacheOwnership(
  expectedUserId: UserId,
  actualUserId: UserId
): void {
  if (expectedUserId !== actualUserId) {
    throw new Error(
      "Schedule cache ownership does not match the authenticated user."
    );
  }
}

/* =========================================================
   Update collection resource
========================================================= */

function updateCollectionResource<T>(
  resource: ScheduleResourceState<T[]>,
  data: T[]
): ScheduleResourceState<T[]> {
  return {
    ...resource,

    data,

    // Updating one entity does not prove that
    // the entire collection is freshly loaded.

    invalidated:
      resource.invalidated ||
      resource.fetchedAt === null,
  };
}

/* =========================================================
   Apply cache invalidation
========================================================= */

export function applyScheduleCacheInvalidation(
  cache: ScheduleCache,
  target: ScheduleCacheTarget
): ScheduleCache {
  switch (target.type) {
    case "templates":
      return {
        ...cache,

        templates:
          invalidateScheduleResource(
            cache.templates
          ),
      };

    case "assignments":
      return {
        ...cache,

        assignments:
          invalidateScheduleResource(
            cache.assignments
          ),
      };

    case "overrides":
      return {
        ...cache,

        overrides:
          invalidateScheduleDateCache(
            cache.overrides,
            target.dateKey
          ),
      };

    case "daily-records":
      return {
        ...cache,

        dailyRecords:
          invalidateScheduleDateCache(
            cache.dailyRecords,
            target.dateKey
          ),
      };

    case "all":
      return {
        templates:
          invalidateScheduleResource(
            cache.templates
          ),

        assignments:
          invalidateScheduleResource(
            cache.assignments
          ),

        overrides:
          invalidateScheduleDateCache(
            cache.overrides
          ),

        dailyRecords:
          invalidateScheduleDateCache(
            cache.dailyRecords
          ),
      };
  }
}

/* =========================================================
   Apply individual cache update
========================================================= */

export function applyScheduleCacheUpdate(
  cache: ScheduleCache,
  update: ScheduleCacheUpdate,
  userId: UserId
): ScheduleCache {
  switch (update.type) {
    case "upsert-template": {
      assertCacheOwnership(
        userId,
        update.template.userId
      );

      const templates = upsertEntity(
        cache.templates.data,
        update.template
      ).sort(
        (first, second) =>
          second.updatedAt.localeCompare(
            first.updatedAt
          )
      );

      return {
        ...cache,

        templates:
          updateCollectionResource(
            cache.templates,
            templates
          ),
      };
    }

    case "upsert-assignment": {
      assertCacheOwnership(
        userId,
        update.assignment.userId
      );

      const assignments =
        sortScheduleAssignments(
          upsertEntity(
            cache.assignments.data,
            update.assignment
          )
        );

      return {
        ...cache,

        assignments:
          updateCollectionResource(
            cache.assignments,
            assignments
          ),
      };
    }

    case "set-override": {
      if (update.override) {
        assertCacheOwnership(
          userId,
          update.override.userId
        );

        if (
          update.override.dateKey !==
          update.dateKey
        ) {
          throw new Error(
            "The override date does not match its cache date."
          );
        }
      }

      return {
        ...cache,

        overrides: {
          ...cache.overrides,

          [update.dateKey]:
            setScheduleResourceSuccess(
              update.override
            ),
        },
      };
    }

    case "set-daily-record": {
      assertCacheOwnership(
        userId,
        update.record.userId
      );

      if (
        update.record.dateKey !==
        update.dateKey
      ) {
        throw new Error(
          "The daily record date does not match its cache date."
        );
      }

      return {
        ...cache,

        dailyRecords: {
          ...cache.dailyRecords,

          [update.dateKey]:
            setScheduleResourceSuccess(
              update.record
            ),
        },
      };
    }

    case "invalidate":
      return applyScheduleCacheInvalidation(
        cache,
        update.target
      );
  }
}

/* =========================================================
   Apply multiple cache updates
========================================================= */

export function applyScheduleCacheUpdates(
  cache: ScheduleCache,
  updates: readonly ScheduleCacheUpdate[],
  userId: UserId
): ScheduleCache {
  return updates.reduce(
    (currentCache, update) =>
      applyScheduleCacheUpdate(
        currentCache,
        update,
        userId
      ),
    cache
  );
}