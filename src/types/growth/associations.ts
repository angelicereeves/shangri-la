import type {
  GrowthEntityId,
} from "./common";

/* =========================================================
   Internal Growth reference targets
========================================================= */

export const GROWTH_REFERENCE_ENTITY_TYPES = [
  "domain",
  "category",
  "subcategory",
  "tag",
  "skill",
  "skill-assessment",
  "learning-item",
  "learning-unit",
  "practice-session",
  "path",
  "path-step",
  "interest",
  "development-area",
  "career-direction",
  "career-role",
  "career-history",
  "company",
  "job-application",
  "interview",
  "application-task",
  "offer",
  "achievement",
  "credential",
  "project",
  "resource",
] as const;

export type GrowthReferenceEntityType =
  (typeof GROWTH_REFERENCE_ENTITY_TYPES)[number];

/* =========================================================
   Typed internal references
========================================================= */

export type GrowthInternalReference<
  Kind extends GrowthReferenceEntityType =
    GrowthReferenceEntityType,
> = {
  [EntityType in Kind]: {
    module: "growth";

    entityType: EntityType;

    entityId: GrowthEntityId;
  };
}[Kind];

/* =========================================================
   Goals references
========================================================= */

export const GROWTH_GOAL_REFERENCE_TYPES = [
  "goal",
  "value",
  "vision",
  "aspiration",
] as const;

export type GrowthGoalReferenceType =
  (typeof GROWTH_GOAL_REFERENCE_TYPES)[number];

export type GrowthGoalReference = {
  [EntityType in GrowthGoalReferenceType]: {
    module: "goals";

    entityType: EntityType;

    entityId: GrowthEntityId;
  };
}[GrowthGoalReferenceType];

/* =========================================================
   Habits references
========================================================= */

export interface GrowthHabitReference {
  module: "habits";

  entityType: "habit";

  entityId: GrowthEntityId;
}

/* =========================================================
   Journal references
========================================================= */

export interface GrowthJournalReference {
  module: "journal";

  entityType: "entry";

  entityId: GrowthEntityId;
}

/* =========================================================
   External reference union
========================================================= */

/**
 * Schedule references will be introduced after verifying
 * the identity requirements of schedule activities.
 *
 * Wellness and Relationship references will be introduced
 * when those modules expose stable integration contracts.
 */
export type GrowthExternalReference =
  | GrowthGoalReference
  | GrowthHabitReference
  | GrowthJournalReference;

/* =========================================================
   Complete reference union
========================================================= */

export type GrowthEntityReference =
  | GrowthInternalReference
  | GrowthExternalReference;

/* =========================================================
   Historical association snapshots
========================================================= */

export interface GrowthHistoricalAssociation<
  Reference extends GrowthEntityReference =
    GrowthEntityReference,
> {
  readonly reference: Readonly<Reference>;

  readonly titleAtRecording: string;
}

/* =========================================================
   Association intent
========================================================= */

/**
 * A reference alone never authorizes a mutation in another
 * entity or module.
 */
export const GROWTH_ASSOCIATION_INTENTS = [
  "reference",
  "navigation",
  "coordinated-mutation",
] as const;

export type GrowthAssociationIntent =
  (typeof GROWTH_ASSOCIATION_INTENTS)[number];
