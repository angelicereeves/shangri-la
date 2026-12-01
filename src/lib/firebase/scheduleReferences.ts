import {
  collection,
  doc,
} from "firebase/firestore";

import { db } from "./client";

import { COLLECTIONS } from "@/config/database";

import type {
  UserId,
  EntityId,
  DateKey,
} from "@/types/common";

import {
  scheduleEntityIdSchema,
  scheduleDateKeySchema,
} from "@/lib/validation/schedule";

/* =========================================================
   Identifier validation
========================================================= */

function validateUserId(uid: UserId): string {
  return scheduleEntityIdSchema.parse(uid);
}

function validateEntityId(id: EntityId): string {
  return scheduleEntityIdSchema.parse(id);
}

function validateDateKey(dateKey: DateKey): string {
  return scheduleDateKeySchema.parse(dateKey);
}

/* =========================================================
   Schedule templates
========================================================= */

export function scheduleTemplatesCollection(
  uid: UserId
) {
  return collection(
    db,
    COLLECTIONS.USERS,
    validateUserId(uid),
    COLLECTIONS.SCHEDULE_TEMPLATES
  );
}

export function scheduleTemplateDocument(
  uid: UserId,
  templateId: EntityId
) {
  return doc(
    scheduleTemplatesCollection(uid),
    validateEntityId(templateId)
  );
}

/* =========================================================
   Schedule assignments
========================================================= */

export function scheduleAssignmentsCollection(
  uid: UserId
) {
  return collection(
    db,
    COLLECTIONS.USERS,
    validateUserId(uid),
    COLLECTIONS.SCHEDULE_ASSIGNMENTS
  );
}

export function scheduleAssignmentDocument(
  uid: UserId,
  assignmentId: EntityId
) {
  return doc(
    scheduleAssignmentsCollection(uid),
    validateEntityId(assignmentId)
  );
}

/* =========================================================
   Schedule overrides
========================================================= */

export function scheduleOverridesCollection(
  uid: UserId
) {
  return collection(
    db,
    COLLECTIONS.USERS,
    validateUserId(uid),
    COLLECTIONS.SCHEDULE_OVERRIDES
  );
}

export function scheduleOverrideDocument(
  uid: UserId,
  dateKey: DateKey
) {
  return doc(
    scheduleOverridesCollection(uid),
    validateDateKey(dateKey)
  );
}

/* =========================================================
   Daily schedule records
========================================================= */

export function dailyRecordsCollection(
  uid: UserId
) {
  return collection(
    db,
    COLLECTIONS.USERS,
    validateUserId(uid),
    COLLECTIONS.DAILY_RECORDS
  );
}

export function dailyRecordDocument(
  uid: UserId,
  dateKey: DateKey
) {
  return doc(
    dailyRecordsCollection(uid),
    validateDateKey(dateKey)
  );
}