import type {
  DateKey,
  EntityId,
  UserId,
} from "@/types/common";

import type {
  ScheduleTemplate,
  ScheduleAssignment,
  ScheduleOverride,
  DailyScheduleRecord,
} from "@/types/schedule";

import type {
  ScheduleMutationType,
  ScheduleCacheTarget,
} from "@/types/scheduleState";

/* =========================================================
   Mutation metadata
========================================================= */

export interface ScheduleMutationMetadata {
  type: ScheduleMutationType;

  entityId?: EntityId;

  dateKey?: DateKey;

  occurrenceId?: EntityId;

  conflictKeys?: readonly string[];
}

/* =========================================================
   Cache updates
========================================================= */

export type ScheduleCacheUpdate =
  | {
      type: "upsert-template";
      template: ScheduleTemplate;
    }
  | {
      type: "upsert-assignment";
      assignment: ScheduleAssignment;
    }
  | {
      type: "set-override";
      dateKey: DateKey;
      override: ScheduleOverride | null;
    }
  | {
      type: "set-daily-record";
      dateKey: DateKey;
      record: DailyScheduleRecord;
    }
  | {
      type: "invalidate";
      target: ScheduleCacheTarget;
    };

/* =========================================================
   Mutation execution result
========================================================= */

export interface ScheduleMutationResult<T> {
  data: T;

  cacheUpdates?: readonly ScheduleCacheUpdate[];
}

/* =========================================================
   Mutation execution options
========================================================= */

export interface ExecuteScheduleMutationOptions<T>
  extends ScheduleMutationMetadata {
  execute: (
    userId: UserId
  ) => Promise<ScheduleMutationResult<T>>;
}

/* =========================================================
   Mutation executor
========================================================= */

export type ExecuteScheduleMutation = <T>(
  options: ExecuteScheduleMutationOptions<T>
) => Promise<T>;

/* =========================================================
   Active mutation registry
========================================================= */

export interface ActiveScheduleMutation {
  id: string;

  conflictKeys: readonly string[];
}

export type ActiveScheduleMutationRegistry = Map<
  string,
  ActiveScheduleMutation
>;