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
  | "derivationEvidence"
  | "reflections"
  | "checkIns"
  | "reviews";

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

/* =========================================================
   Goal organization references
   ========================================================= */

export type GoalOrganizationCollectionName =
  | "goalCategories"
  | "goalVisions"
  | "goalValues"
  | "goalAspirations";

export function goalOrganizationCollection(
  uid: string,
  name: GoalOrganizationCollectionName,
) {
  return collection(
    db,
    "users",
    goalUserIdSchema.parse(uid),
    name,
  );
}

export function goalOrganizationDocument(
  uid: string,
  name: GoalOrganizationCollectionName,
  entityId: string,
) {
  return doc(
    goalOrganizationCollection(uid, name),
    goalEntityIdSchema.parse(entityId),
  );
}

export function newGoalOrganizationDocument(
  uid: string,
  name: GoalOrganizationCollectionName,
) {
  return doc(
    goalOrganizationCollection(uid, name),
  );
}

export const goalCategoriesCollection = (
  uid: string,
) => goalOrganizationCollection(uid, "goalCategories");

export const goalVisionsCollection = (
  uid: string,
) => goalOrganizationCollection(uid, "goalVisions");

export const goalValuesCollection = (
  uid: string,
) => goalOrganizationCollection(uid, "goalValues");

export const goalAspirationsCollection = (
  uid: string,
) => goalOrganizationCollection(uid, "goalAspirations");

/* =========================================================
   Goal personal writing references
   ========================================================= */

export const goalReflectionsCollection = (
  uid: string,
  goalId: string,
) => goalChildCollection(uid, goalId, "reflections");

export const goalCheckInsCollection = (
  uid: string,
  goalId: string,
) => goalChildCollection(uid, goalId, "checkIns");

export const goalReviewsCollection = (
  uid: string,
  goalId: string,
) => goalChildCollection(uid, goalId, "reviews");

/* =========================================================
   Recurring goal definitions
   ========================================================= */

export function goalRecurringDefinitionsCollection(
  uid: string,
) {
  return collection(
    db,
    "users",
    goalUserIdSchema.parse(uid),
    "goalRecurringDefinitions",
  );
}

export function goalRecurringDefinitionDocument(
  uid: string,
  definitionId: string,
) {
  return doc(
    goalRecurringDefinitionsCollection(uid),
    goalEntityIdSchema.parse(definitionId),
  );
}

export function newGoalRecurringDefinitionDocument(
  uid: string,
) {
  return doc(goalRecurringDefinitionsCollection(uid));
}

export function goalRecurringDefinitionRevisionsCollection(
  uid: string,
  definitionId: string,
) {
  return collection(
    goalRecurringDefinitionDocument(uid, definitionId),
    "revisions",
  );
}

export function goalRecurringDefinitionRevisionDocument(
  uid: string,
  definitionId: string,
  revisionId: string,
) {
  return doc(
    goalRecurringDefinitionRevisionsCollection(
      uid,
      definitionId,
    ),
    goalEntityIdSchema.parse(revisionId),
  );
}

export function goalRecurringOccurrencesCollection(
  uid: string,
  definitionId: string,
) {
  return collection(
    goalRecurringDefinitionDocument(uid, definitionId),
    "occurrences",
  );
}

export function goalRecurringOccurrenceDocument(
  uid: string,
  definitionId: string,
  occurrenceId: string,
) {
  return doc(
    goalRecurringOccurrencesCollection(
      uid,
      definitionId,
    ),
    goalEntityIdSchema.parse(occurrenceId),
  );
}
