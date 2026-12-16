import type {
  ISODateTime,
  DateKey,
} from "@/types/common";

import type {
  GrowthEntity,
  GrowthEntityId,
  GrowthArchivableFields,
  GrowthFavoriteFields,
  GrowthSearchFields,
  GrowthOrganizationFields,
  GrowthOrderedFields,
  GrowthEventSequence,
} from "./common";

import type {
  GrowthHistoricalEvent,
} from "./history";

import type {
  GrowthPathStatus,
} from "./lifecycle";

/* =========================================================
   Path step lifecycle
========================================================= */

export const GROWTH_PATH_STEP_STATUSES = [
  "not-started",
  "in-progress",
  "completed",
] as const;

export type GrowthPathStepStatus =
  (typeof GROWTH_PATH_STEP_STATUSES)[number];

/* =========================================================
   Path progress
========================================================= */

export const GROWTH_PATH_COMPLETE_PROGRESS = 10000;

export interface GrowthPathProgress {
  totalSteps: number;

  completedSteps: number;

  progressBasisPoints: number;
}

/* =========================================================
   Development paths
========================================================= */

export interface GrowthPath
  extends GrowthEntity,
    GrowthArchivableFields,
    GrowthFavoriteFields,
    GrowthSearchFields,
    GrowthOrganizationFields,
    GrowthPathProgress {
  title: string;

  description?: string;

  notes?: string;

  status: GrowthPathStatus;

  skillIds: GrowthEntityId[];

  targetCompletionDate?: DateKey;

  startedAt?: ISODateTime;

  completedAt?: ISODateTime;

  eventSequence: GrowthEventSequence;
}

/* =========================================================
   Development path steps
========================================================= */

export interface GrowthPathStep
  extends GrowthEntity,
    GrowthArchivableFields,
    GrowthOrderedFields {
  readonly pathId: GrowthEntityId;

  title: string;

  description?: string;

  notes?: string;

  status: GrowthPathStepStatus;

  dependencyIds: GrowthEntityId[];

  skillIds: GrowthEntityId[];

  learningItemIds: GrowthEntityId[];

  practiceSessionIds: GrowthEntityId[];

  targetCompletionDate?: DateKey;

  completedAt?: ISODateTime;
}

/* =========================================================
   Historical path event classifications
========================================================= */

export const GROWTH_PATH_EVENT_TYPES = [
  "path-created",
  "status-changed",
  "step-created",
  "step-status-changed",
  "step-archived",
  "step-restored",
  "step-reordered",
  "step-dependencies-changed",
  "path-archived",
  "path-restored",
] as const;

export type GrowthPathEventType =
  (typeof GROWTH_PATH_EVENT_TYPES)[number];

/* =========================================================
   Historical path projection snapshots
========================================================= */

export interface GrowthPathProgressSnapshot
  extends GrowthPathProgress {
  status: GrowthPathStatus;

  startedAt?: ISODateTime;

  completedAt?: ISODateTime;

  archivedAt?: ISODateTime;
}

/* =========================================================
   Historical step snapshots
========================================================= */

export interface GrowthPathStepSnapshot {
  status: GrowthPathStepStatus;

  order: number;

  dependencyIds: readonly GrowthEntityId[];

  completedAt?: ISODateTime;

  archivedAt?: ISODateTime;
}

/* =========================================================
   Historical event foundation
========================================================= */

interface GrowthPathEventBase
  extends GrowthHistoricalEvent {
  readonly resulting:
    Readonly<GrowthPathProgressSnapshot>;
}

/* =========================================================
   Path creation event
========================================================= */

export interface GrowthPathCreatedEvent
  extends GrowthPathEventBase {
  readonly type: "path-created";

  readonly sequence: 1;

  readonly previous?: never;

  readonly stepId?: never;

  readonly previousStep?: never;

  readonly resultingStep?: never;
}

/* =========================================================
   Path lifecycle events
========================================================= */

export interface GrowthPathLifecycleEvent
  extends GrowthPathEventBase {
  readonly type:
    | "status-changed"
    | "path-archived"
    | "path-restored";

  readonly previous:
    Readonly<GrowthPathProgressSnapshot>;

  readonly stepId?: never;

  readonly previousStep?: never;

  readonly resultingStep?: never;
}

/* =========================================================
   Step creation events
========================================================= */

export interface GrowthPathStepCreatedEvent
  extends GrowthPathEventBase {
  readonly type: "step-created";

  readonly previous:
    Readonly<GrowthPathProgressSnapshot>;

  readonly stepId: GrowthEntityId;

  readonly previousStep?: never;

  readonly resultingStep:
    Readonly<GrowthPathStepSnapshot>;
}

/* =========================================================
   Step mutation events
========================================================= */

export interface GrowthPathStepChangedEvent
  extends GrowthPathEventBase {
  readonly type:
    | "step-status-changed"
    | "step-archived"
    | "step-restored"
    | "step-reordered"
    | "step-dependencies-changed";

  readonly previous:
    Readonly<GrowthPathProgressSnapshot>;

  readonly stepId: GrowthEntityId;

  readonly previousStep:
    Readonly<GrowthPathStepSnapshot>;

  readonly resultingStep:
    Readonly<GrowthPathStepSnapshot>;
}

/* =========================================================
   Complete historical path event contract
========================================================= */

export type GrowthPathEvent =
  | GrowthPathCreatedEvent
  | GrowthPathLifecycleEvent
  | GrowthPathStepCreatedEvent
  | GrowthPathStepChangedEvent;
