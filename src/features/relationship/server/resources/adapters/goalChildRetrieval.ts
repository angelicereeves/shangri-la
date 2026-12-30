import "server-only";

import type {
  Transaction,
  QueryDocumentSnapshot,
} from "firebase-admin/firestore";

import { goalMilestoneDocumentSchema } from "@/lib/validation/goalMilestone";
import { goalActionDocumentSchema } from "@/lib/validation/goalAction";
import { goalProgressRecordSchema } from "@/lib/validation/goalProgressRecord";
import { goalMeasurementRevisionSchema } from "@/lib/validation/goalMeasurementRevision";

import {
  goalReference,
  type StoredGoal,
} from "./goalAdapterUtilities";

import {
  resourceIntegrityFailure,
} from "./adapterUtilities";

import {
  GOAL_SHARED_HISTORY_LIMIT,
  projectGoalChildren,
} from "./goalChildProjections";

// Defensive ceiling for complete child collection reads.
// Never silently present an incomplete collection as complete.
const GOAL_CHILD_SCAN_LIMIT = 500;

function readOwnedChild<T extends {
  id: string;
  userId: string;
  goalId: string;
}>(
  snapshot: QueryDocumentSnapshot,
  goal: StoredGoal,
  parse: (input: unknown) => T,
): T {
  let child: T;

  try {
    child = parse(snapshot.data());
  } catch {
    return resourceIntegrityFailure();
  }

  if (
    child.id !== snapshot.id ||
    child.userId !== goal.userId ||
    child.goalId !== goal.id
  ) {
    return resourceIntegrityFailure();
  }

  return child;
}

export async function readGoalSharedChildren(
  transaction: Transaction,
  goal: StoredGoal,
) {
  const reference = goalReference(
    goal.userId,
    goal.id,
  );

  const [
    milestoneSnapshot,
    actionSnapshot,
    progressSnapshot,
  ] = await Promise.all([
    transaction.get(
      reference.collection("milestones")
        .limit(GOAL_CHILD_SCAN_LIMIT + 1),
    ),

    transaction.get(
      reference.collection("actions")
        .limit(GOAL_CHILD_SCAN_LIMIT + 1),
    ),

    transaction.get(
      reference.collection("progressRecords")
        .orderBy("sequence", "desc")
        .limit(GOAL_SHARED_HISTORY_LIMIT + 1),
    ),
  ]);

  if (
    milestoneSnapshot.size > GOAL_CHILD_SCAN_LIMIT ||
    actionSnapshot.size > GOAL_CHILD_SCAN_LIMIT
  ) {
    return resourceIntegrityFailure();
  }

  const milestones = milestoneSnapshot.docs.map(
    (snapshot) => readOwnedChild(
      snapshot,
      goal,
      (data) => goalMilestoneDocumentSchema.parse(data),
    ),
  );

  const actions = actionSnapshot.docs.map(
    (snapshot) => readOwnedChild(
      snapshot,
      goal,
      (data) => goalActionDocumentSchema.parse(data),
    ),
  );

  const records = progressSnapshot.docs.map(
    (snapshot) => readOwnedChild(
      snapshot,
      goal,
      (data) => goalProgressRecordSchema.parse(data),
    ),
  );

  const visibleRecords = records.slice(
    0,
    GOAL_SHARED_HISTORY_LIMIT,
  );

  const revisionNumbers = [
    ...new Set(
      visibleRecords.map(
        (record) => record.measurementRevision,
      ),
    ),
  ];

  const historicalMeasurements = await Promise.all(
    revisionNumbers.map(async (revisionNumber) => {
      if (revisionNumber > goal.measurementRevision) {
        return resourceIntegrityFailure();
      }

      const snapshot = await transaction.get(
        reference.collection("measurementRevisions")
          .where("revision", "==", revisionNumber)
          .limit(2),
      );

      if (snapshot.size !== 1) {
        return resourceIntegrityFailure();
      }

      const revision = readOwnedChild(
        snapshot.docs[0],
        goal,
        (data) => goalMeasurementRevisionSchema.parse(data),
      );

      if (revision.revision !== revisionNumber) {
        return resourceIntegrityFailure();
      }

      return [
        revisionNumber,
        revision.configuration,
      ] as const;
    }),
  );

  return projectGoalChildren(
    milestones,
    actions,
    records,
    new Map(historicalMeasurements),
  );
}
