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
  GrowthLearningItemStatus,
  GrowthLearningUnitStatus,
} from "./lifecycle";

/* =========================================================
   Learning item classifications
========================================================= */

export const GROWTH_LEARNING_ITEM_TYPES = [
  "course",
  "book",
  "tutorial",
  "certification",
  "workshop",
  "independent-study",
  "other",
] as const;

export type GrowthLearningItemType =
  (typeof GROWTH_LEARNING_ITEM_TYPES)[number];

/* =========================================================
   Progress measurement
========================================================= */

export const GROWTH_LEARNING_PROGRESS_MODES = [
  "manual",
  "units",
] as const;

export type GrowthLearningProgressMode =
  (typeof GROWTH_LEARNING_PROGRESS_MODES)[number];

export const GROWTH_LEARNING_COMPLETE_PROGRESS = 10000;

export interface GrowthLearningProgress {
  progressMode: GrowthLearningProgressMode;
  progressBasisPoints: number;
  totalUnits: number;
  completedUnits: number;
}

/* =========================================================
   Learning items
========================================================= */

export interface GrowthLearningItem
  extends GrowthEntity,
    GrowthArchivableFields,
    GrowthFavoriteFields,
    GrowthSearchFields,
    GrowthOrganizationFields,
    GrowthLearningProgress {
  title: string;
  description?: string;
  type: GrowthLearningItemType;
  provider?: string;
  url?: string;
  notes?: string;

  status: GrowthLearningItemStatus;

  skillIds: GrowthEntityId[];

  targetCompletionDate?: DateKey;

  startedAt?: ISODateTime;
  completedAt?: ISODateTime;

  progressSequence: GrowthEventSequence | 0;
}

/* =========================================================
   Learning units
========================================================= */

export interface GrowthLearningUnit
  extends GrowthEntity,
    GrowthArchivableFields,
    GrowthOrderedFields {
  readonly learningItemId: GrowthEntityId;

  title: string;
  description?: string;
  notes?: string;

  status: GrowthLearningUnitStatus;

  estimatedDurationMs?: number;

  completedAt?: ISODateTime;
}

/* =========================================================
   Historical learning progress
========================================================= */

export const GROWTH_LEARNING_PROGRESS_EVENT_TYPES = [
  "item-created",
  "progress-updated",
  "progress-mode-changed",
  "status-changed",
  "unit-created",
  "unit-status-changed",
  "unit-archived",
  "unit-restored",
] as const;

export type GrowthLearningProgressEventType =
  (typeof GROWTH_LEARNING_PROGRESS_EVENT_TYPES)[number];

export interface GrowthLearningProgressSnapshot
  extends GrowthLearningProgress {
  status: GrowthLearningItemStatus;
}

export interface GrowthLearningProgressEvent
  extends GrowthHistoricalEvent {
  readonly type: GrowthLearningProgressEventType;

  readonly unitId?: GrowthEntityId;

  readonly previous?: Readonly<GrowthLearningProgressSnapshot>;

  readonly resulting: Readonly<GrowthLearningProgressSnapshot>;
}
