import type {
  EntityId,
  UserId,
  ISODateTime,
} from "./common";

import type {
  HABIT_DELETION_PHASES,
} from "@/config/habitDeletion";

/* =========================================================
   Deletion Phase
========================================================= */

export type HabitDeletionPhase =
  (typeof HABIT_DELETION_PHASES)[number];

/* =========================================================
   Persistent Deletion Lock
========================================================= */

export interface HabitDeletionLock {
  id: EntityId;

  userId: UserId;

  habitId: EntityId;

  operationId: EntityId;

  habitVersion: number;

  habitCreatedAt: ISODateTime;

  phase: HabitDeletionPhase;

  deletedRecords: number;

  deletedRevisions: number;

  version: number;

  createdAt: ISODateTime;

  updatedAt: ISODateTime;
}

/* =========================================================
   Habit Deletion Expectation
========================================================= */

export interface HabitDeletionExpectation {
  version: number;

  createdAt: ISODateTime;
}

/* =========================================================
   Begin Deletion
========================================================= */

export interface BeginHabitDeletionParameters {
  habitId: EntityId;

  expectation: HabitDeletionExpectation;
}

/* =========================================================
   Resume Deletion
========================================================= */

export interface ResumeHabitDeletionParameters {
  habitId: EntityId;

  operationId: EntityId;
}

/* =========================================================
   Deletion Progress
========================================================= */

export interface HabitDeletionProgress {
  habitId: EntityId;

  operationId: EntityId;

  phase: HabitDeletionPhase;

  deletedRecords: number;

  deletedRevisions: number;

  totalDeletedDocuments: number;
}

/* =========================================================
   Completed Deletion
========================================================= */

export interface HabitPermanentDeletionResult {
  changed: true;

  operation: "permanent-delete";

  habitId: EntityId;

  operationId: EntityId;

  deletedRecords: number;

  deletedRevisions: number;

  totalDeletedDocuments: number;
}