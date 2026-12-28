import "server-only";

import type {
  Transaction,
} from "firebase-admin/firestore";

import { COLLECTIONS } from "@/config/database";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  scheduleEntityIdSchema,
  scheduleAssignmentSchema,
  scheduleOverrideSchema,
} from "@/lib/validation/schedule";

import {
  scheduleRecordWithoutApproval,
} from "@/lib/validation/scheduleLibraryWrites";

import {
  RelationshipDomainError,
} from "../../../shared/relationshipError";

import {
  readOwnedResourceData,
} from "../../resources/adapters/adapterUtilities";

export interface TransactionalTemplateDependencies {
  templateId: string;
  assignmentIds: string[];
  overrideIds: string[];
  hasDependencies: boolean;
}

export async function readTemplateDependencies(
  transaction: Transaction,
  ownerUserId: string,
  templateId: string,
): Promise<TransactionalTemplateDependencies> {
  const uid =
    scheduleEntityIdSchema.parse(ownerUserId);

  const id =
    scheduleEntityIdSchema.parse(templateId);

  const owner = getFirebaseAdminFirestore()
    .collection(COLLECTIONS.USERS)
    .doc(uid);

  const [assignments, overrides] =
    await Promise.all([
      transaction.get(
        owner
          .collection(COLLECTIONS.SCHEDULE_ASSIGNMENTS)
          .where("templateId", "==", id)
          .limit(201),
      ),

      transaction.get(
        owner
          .collection(COLLECTIONS.SCHEDULE_OVERRIDES)
          .where("replacementTemplateId", "==", id)
          .limit(101),
      ),
    ]);

  if (
    assignments.size > 200 ||
    overrides.size > 100
  ) {
    throw new RelationshipDomainError(
      "CONFLICT",
      "There are too many template dependencies to verify safely.",
    );
  }

  const assignmentIds: string[] = [];
  const overrideIds: string[] = [];

  for (const snapshot of assignments.docs) {
    const data = readOwnedResourceData(snapshot, uid);

    const parsed =
      scheduleAssignmentSchema.safeParse(data);

    if (
      !parsed.success ||
      parsed.data.templateId !== id
    ) {
      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
        "Invalid Schedule assignment dependency.",
      );
    }

    if (parsed.data.enabled) {
      assignmentIds.push(snapshot.id);
    }
  }

  for (const snapshot of overrides.docs) {
    const data = readOwnedResourceData(snapshot, uid);

    const parsed = scheduleOverrideSchema.safeParse(
      data === null
        ? null
        : scheduleRecordWithoutApproval(data),
    );

    if (
      !parsed.success ||
      parsed.data.replacementTemplateId !== id
    ) {
      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
        "Invalid Schedule override dependency.",
      );
    }

    overrideIds.push(snapshot.id);
  }

  return {
    templateId: id,
    assignmentIds,
    overrideIds,
    hasDependencies:
      assignmentIds.length > 0 ||
      overrideIds.length > 0,
  };
}
