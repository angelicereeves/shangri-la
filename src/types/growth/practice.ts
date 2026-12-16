import type {
  ISODateTime,
} from "@/types/common";

import type {
  GrowthEntity,
  GrowthEntityId,
  GrowthOrganizationFields,
} from "./common";

import type {
  GrowthRevisionEnvelope,
  GrowthRevisionPointer,
} from "./history";

import type {
  GrowthPracticeSessionStatus,
  GrowthPracticeTimerStatus,
} from "./lifecycle";

/* =========================================================
   Practice recording sources
========================================================= */

export const GROWTH_PRACTICE_SESSION_SOURCES = [
  "manual",
  "timer",
] as const;

export type GrowthPracticeSessionSource =
  (typeof GROWTH_PRACTICE_SESSION_SOURCES)[number];

/* =========================================================
   Shared practice activity fields
========================================================= */

export interface GrowthPracticeActivityFields
  extends GrowthOrganizationFields {
  title: string;

  skillIds: GrowthEntityId[];

  learningItemId?: GrowthEntityId;

  notes?: string;
  reflection?: string;
}

/* =========================================================
   Practice session snapshots
========================================================= */

export interface GrowthPracticeSessionSnapshot
  extends GrowthPracticeActivityFields {
  readonly source: GrowthPracticeSessionSource;

  readonly timerId?: GrowthEntityId;

  startedAt: ISODateTime;
  endedAt: ISODateTime;

  durationMs: number;

  status: GrowthPracticeSessionStatus;
}

/* =========================================================
   Current practice session
========================================================= */

export interface GrowthPracticeSession
  extends GrowthEntity,
    GrowthPracticeSessionSnapshot,
    GrowthRevisionPointer {}

/* =========================================================
   Immutable practice session revisions
========================================================= */

export type GrowthPracticeSessionRevision =
  GrowthRevisionEnvelope<
    "practice-session",
    GrowthPracticeSessionSnapshot
  >;

/* =========================================================
   Persistent active timer
========================================================= */

export interface GrowthPracticeTimer
  extends GrowthEntity,
    GrowthPracticeActivityFields {
  readonly id: "current";

  readonly timerId: GrowthEntityId;

  readonly startedAt: ISODateTime;

  status: GrowthPracticeTimerStatus;

  accumulatedDurationMs: number;

  runningSince?: ISODateTime;
}
