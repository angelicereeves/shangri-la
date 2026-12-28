import "server-only";

import { getFirebaseAdminFirestore } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/config/database";
import { relationshipResourceReferenceSchema } from "@/lib/validation/relationship/resources";
import type {
  RelationshipResourceAdapter,
  ResourceDiscoveryRequest,
} from "../resourceAdapter";
import type {
  RelationshipResourceReference,
  RelationshipResourceSummary,
} from "@/types/relationship/resources";
import { HABIT_RESOURCE_DEFINITIONS } from "../../../shared/resources/habitResourceDefinitions";
import { validateAdapterSummary } from "../adapterIntegrity";
import { validateSharedResourceContent } from "../sharedContentIntegrity";
import { discoverUncategorizedResources, resourceIntegrityFailure } from "./adapterUtilities";
import {
  habitReference,
  readHabitRecordsInTransaction,
  readHabitSnapshot,
  readHabitRevisionsInTransaction,
} from "./habitAdapterUtilities";
import { projectHabitSharedContent } from "./habitProjections";

function summary(habit: ReturnType<typeof readHabitSnapshot>): RelationshipResourceSummary {
  const reference = relationshipResourceReferenceSchema.parse({
    module: "habits",
    resourceType: "habit",
    resourceId: habit.id,
    ownerUserId: habit.userId,
  });
  return validateAdapterSummary(reference, {
    reference,
    title: habit.name,
    description: habit.description,
    categoryId: habit.category,
    categoryLabel: habit.category,
    archived: habit.status === "archived",
    updatedAt: habit.updatedAt,
  });
}

function assertReference(value: RelationshipResourceReference) {
  const reference = relationshipResourceReferenceSchema.parse(value);
  if (reference.module !== "habits" || reference.resourceType !== "habit") {
    return resourceIntegrityFailure();
  }
  return reference;
}

export const habitResourceAdapter: RelationshipResourceAdapter = {
  definition: HABIT_RESOURCE_DEFINITIONS.habit,

  async discoverOwnedResources(request: ResourceDiscoveryRequest) {
    const database = getFirebaseAdminFirestore();
    return discoverUncategorizedResources(
      database.collection(COLLECTIONS.USERS).doc(request.ownerUserId).collection(COLLECTIONS.HABITS),
      request,
      (snapshot) => {
        const habit = readHabitSnapshot(snapshot, request.ownerUserId);
        return summary(habit);
      },
    );
  },

  async readOwnedSummary(transaction, input) {
    const reference = assertReference(input);
    const snapshot = await transaction.get(habitReference(reference.ownerUserId, reference.resourceId));
    if (!snapshot.exists) return null;
    return summary(readHabitSnapshot(snapshot, reference.ownerUserId));
  },

  async readSharedContent(transaction, input) {
    const reference = assertReference(input);
    const snapshot = await transaction.get(habitReference(reference.ownerUserId, reference.resourceId));
    if (!snapshot.exists) return null;
    const habit = readHabitSnapshot(snapshot, reference.ownerUserId);
    const resourceSummary = summary(habit);
    if (resourceSummary.archived) return null;
    const revisions = await readHabitRevisionsInTransaction(transaction, reference.ownerUserId, habit);
    const records = await readHabitRecordsInTransaction(transaction, reference.ownerUserId, habit.id, 31);
    return {
      summary: resourceSummary,
      content: validateSharedResourceContent(
        projectHabitSharedContent(habit, revisions, records),
      ),
    };
  },
};

export const habitResourceAdapters = [habitResourceAdapter] as const;
