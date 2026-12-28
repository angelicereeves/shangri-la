import "server-only";

import {
  FieldValue,
  type Transaction,
} from "firebase-admin/firestore";

import { COLLECTIONS } from "@/config/database";

import {
  SCHEDULE_REVISION_COLLECTION,
  SCHEDULE_REVISION_DOCUMENT,
  SCHEDULE_REVISION_LIMITS,
} from "@/config/scheduleRevision";

import {
  scheduleRevisionSchema,
  storedScheduleRevisionNumberSchema,
} from "@/lib/validation/scheduleRevision";

import {
  scheduleEntityIdSchema,
} from "@/lib/validation/schedule";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  normalizeResourceTimestamp,
} from "../../resources/adapters/adapterUtilities";

import {
  RelationshipDomainError,
} from "../../../shared/relationshipError";

export interface PreparedScheduleRevision {
  currentRevision: number;
  nextRevision: number;
  apply(transaction: Transaction): void;
}

export async function prepareScheduleRevisionIncrement(
  transaction: Transaction,
  ownerUserId: string,
): Promise<PreparedScheduleRevision> {
  const uid =
    scheduleEntityIdSchema.parse(ownerUserId);

  const reference = getFirebaseAdminFirestore()
    .collection(COLLECTIONS.USERS)
    .doc(uid)
    .collection(SCHEDULE_REVISION_COLLECTION)
    .doc(SCHEDULE_REVISION_DOCUMENT);

  const snapshot = await transaction.get(reference);

  let currentRevision: number =
    SCHEDULE_REVISION_LIMITS.initialRevision;

  if (snapshot.exists) {
    const data = snapshot.data();

    if (!data) {
      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
        "Invalid Schedule revision record.",
      );
    }

    const parsed = scheduleRevisionSchema.safeParse({
      ...data,
      createdAt: normalizeResourceTimestamp(
        data.createdAt,
      ),
      updatedAt: normalizeResourceTimestamp(
        data.updatedAt,
      ),
    });

    if (
      !parsed.success ||
      parsed.data.userId !== uid
    ) {
      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
        "Invalid Schedule revision record.",
      );
    }

    currentRevision = parsed.data.revision;
  }

  if (
    currentRevision >=
    SCHEDULE_REVISION_LIMITS.maximumRevision
  ) {
    throw new RelationshipDomainError(
      "CONFLICT",
      "The maximum Schedule revision has been reached.",
    );
  }

  const nextRevision =
    storedScheduleRevisionNumberSchema.parse(
      currentRevision + 1,
    );

  return {
    currentRevision,
    nextRevision,

    apply(writeTransaction) {
      if (snapshot.exists) {
        writeTransaction.update(reference, {
          revision: nextRevision,
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        writeTransaction.create(reference, {
          userId: uid,
          revision: nextRevision,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    },
  };
}
