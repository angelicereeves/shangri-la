import {
  collection,
  doc,
} from "firebase/firestore";

import { db } from "@/lib/firebase/client";

import {
  goalEntityIdSchema,
  goalUserIdSchema,
} from "@/lib/validation/goalPrimitives";

/* =========================================================
   Root goal references
========================================================= */

export function goalsCollection(uid: string) {
  return collection(
    db,
    "users",
    goalUserIdSchema.parse(uid),
    "goals",
  );
}

export function goalDocument(
  uid: string,
  goalId: string,
) {
  return doc(
    goalsCollection(uid),
    goalEntityIdSchema.parse(goalId),
  );
}

export function newGoalDocument(uid: string) {
  return doc(goalsCollection(uid));
}

/* =========================================================
   Goal child collections
========================================================= */

export type GoalChildCollectionName =
  | "milestones"
  | "actions"
  | "configurationRevisions"
  | "measurementRevisions"
  | "planningRevisions"
  | "structuralRevisions"
  | "progressRecords"
  | "progressRevisions"
  | "historyEvents"
  | "progressText"
  | "derivationEvidence";

export function goalChildCollection(
  uid: string,
  goalId: string,
  name: GoalChildCollectionName,
) {
  return collection(
    goalDocument(uid, goalId),
    name,
  );
}

export function goalChildDocument(
  uid: string,
  goalId: string,
  name: GoalChildCollectionName,
  entityId: string,
) {
  return doc(
    goalChildCollection(uid, goalId, name),
    goalEntityIdSchema.parse(entityId),
  );
}

export function newGoalChildDocument(
  uid: string,
  goalId: string,
  name: GoalChildCollectionName,
) {
  return doc(
    goalChildCollection(uid, goalId, name),
  );
}

/* =========================================================
   Named collection references
========================================================= */

export const goalMilestonesCollection = (
  uid: string,
  goalId: string,
) => goalChildCollection(uid, goalId, "milestones");

export const goalActionsCollection = (
  uid: string,
  goalId: string,
) => goalChildCollection(uid, goalId, "actions");

export const goalConfigurationRevisionsCollection = (
  uid: string,
  goalId: string,
) => goalChildCollection(
  uid, goalId, "configurationRevisions",
);

export const goalMeasurementRevisionsCollection = (
  uid: string,
  goalId: string,
) => goalChildCollection(
  uid, goalId, "measurementRevisions",
);

export const goalPlanningRevisionsCollection = (
  uid: string,
  goalId: string,
) => goalChildCollection(
  uid, goalId, "planningRevisions",
);

export const goalStructuralRevisionsCollection = (
  uid: string,
  goalId: string,
) => goalChildCollection(
  uid, goalId, "structuralRevisions",
);

export const goalProgressRecordsCollection = (
  uid: string,
  goalId: string,
) => goalChildCollection(
  uid, goalId, "progressRecords",
);

export const goalProgressRevisionsCollection = (
  uid: string,
  goalId: string,
) => goalChildCollection(
  uid, goalId, "progressRevisions",
);

export const goalHistoryEventsCollection = (
  uid: string,
  goalId: string,
) => goalChildCollection(
  uid, goalId, "historyEvents",
);

export const goalDerivationEvidenceCollection = (
  uid: string,
  goalId: string,
) => goalChildCollection(
  uid, goalId, "derivationEvidence",
);
