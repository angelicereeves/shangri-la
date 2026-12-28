import "server-only";

import type {
  Transaction,
} from "firebase-admin/firestore";

import {
  COLLECTIONS,
  DOCUMENTS,
} from "@/config/database";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  regionalPreferencesSchema,
} from "@/lib/validation/preferences";

import {
  scheduleDateKeySchema,
} from "@/lib/validation/schedule";

import {
  getDateKey,
} from "@/lib/utils/datetime";

import {
  RelationshipDomainError,
} from "../../../shared/relationshipError";

export interface ScheduleOwnerCalendarContext {
  dateKey: string;
  timezone: string;
}

export async function readScheduleOwnerCalendarContext(
  transaction: Transaction,
  ownerUserId: string,
  occurredAt: string,
): Promise<ScheduleOwnerCalendarContext> {
  const reference = getFirebaseAdminFirestore()
    .collection(COLLECTIONS.USERS)
    .doc(ownerUserId)
    .collection(COLLECTIONS.PREFERENCES)
    .doc(DOCUMENTS.GENERAL_PREFERENCES);

  const snapshot =
    await transaction.get(reference);

  const regional =
    regionalPreferencesSchema.safeParse(
      snapshot.data()?.regional,
    );

  if (!regional.success) {
    throw new RelationshipDomainError(
      "CONFLICT",
      "The Schedule owner's regional preferences are unavailable.",
    );
  }



  try {
    new Intl.DateTimeFormat("en-US", {
      timeZone: regional.data.timezone,
    });
  } catch {
    throw new RelationshipDomainError(
      "CONFLICT",
      "The Schedule owner's timezone is invalid.",
    );
  }

  const date = new Date(occurredAt);

  if (!Number.isFinite(date.getTime())) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Invalid Schedule mutation timestamp.",
    );
  }

  return {
    dateKey: scheduleDateKeySchema.parse(
      getDateKey(date, regional.data.timezone),
    ),
    timezone: regional.data.timezone,
  };
}

export async function readScheduleOwnerDate(
  transaction: Transaction,
  ownerUserId: string,
  occurredAt: string,
): Promise<string> {
  const context = await readScheduleOwnerCalendarContext(
    transaction,
    ownerUserId,
    occurredAt,
  );

  return context.dateKey;
}
