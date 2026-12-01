import type {
  UserId,
  ISODateTime,
} from "@/types/common";

/* =========================================================
   Schedule revision document
========================================================= */

export interface ScheduleRevision {
  userId: UserId;

  revision: number;

  createdAt: ISODateTime;

  updatedAt: ISODateTime;
}

/* =========================================================
   Schedule revision snapshot
========================================================= */

export interface ScheduleRevisionSnapshot {
  exists: boolean;

  revision: number;
}

/* =========================================================
   Schedule revision expectations
========================================================= */

export interface ScheduleRevisionExpectation {
  expectedRevision: number;
}