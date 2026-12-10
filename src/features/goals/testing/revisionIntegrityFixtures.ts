import type { Goal } from "@/types/goals";

import type {
  GoalRevision,
  GoalRevisionBase,
  GoalConfigurationRevision,
  GoalMeasurementRevision,
  GoalPlanningRevision,
  GoalStructuralRevision,
} from "@/types/goalRevision";

import type {
  GoalRevisionIntegrityContext,
} from "../utils/goalRevisionIntegrity";

import {
  FIXTURE_USER_ID,
  FIXTURE_GOAL_ID,
  FIXTURE_DATE_KEY,
  FIXTURE_TIMESTAMP,
} from "./measurementCompatibilityFixtures";

/* =========================================================
   Shared context
   ========================================================= */

export function createRevisionIntegrityContext(
  overrides: Partial<GoalRevisionIntegrityContext> = {},
): GoalRevisionIntegrityContext {
  return {
    userId: FIXTURE_USER_ID,
    goalId: FIXTURE_GOAL_ID,
    ...overrides,
  };
}

/* =========================================================
   Revision metadata
   ========================================================= */

export function createRevisionBase(
  overrides: Partial<GoalRevisionBase> = {},
): GoalRevisionBase {
  return {
    id: "revision-1",
    userId: FIXTURE_USER_ID,
    goalId: FIXTURE_GOAL_ID,
    revision: 1,
    previousRevision: null,
    operationId: "operation-1",
    effectiveDateKey: FIXTURE_DATE_KEY,
    createdAt: FIXTURE_TIMESTAMP,
    ...overrides,
  };
}

/* =========================================================
   Configuration revisions
   ========================================================= */

export function createConfigurationRevision(
  overrides: Partial<GoalConfigurationRevision> = {},
): GoalConfigurationRevision {
  return {
    ...createRevisionBase({
      id: "configuration-1",
      operationId: "configuration-operation-1",
    }),

    type: "configuration",
    title: "Learn Albanian",

    measurementRevision: 1,
    planningRevision: 1,
    structuralVersion: 1,

    associations: {
      visionIds: [],
      valueIds: [],
      aspirationIds: [],
      tags: [],
    },

    ...overrides,
  };
}

/* =========================================================
   Measurement revisions
   ========================================================= */

export function createMeasurementRevision(
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return {
    ...createRevisionBase({
      id: "measurement-1",
      operationId: "measurement-operation-1",
    }),

    type: "measurement",

    configuration: {
      type: "completion",
    },

    transition: {
      type: "initial",
      initialState: {
        type: "completion",
        isComplete: false,
      },
    },

    structuralVersion: 1,
    historyVersion: 1,

    ...overrides,
  };
}

/* =========================================================
   Planning revisions
   ========================================================= */

export function createPlanningRevision(
  overrides: Partial<GoalPlanningRevision> = {},
): GoalPlanningRevision {
  return {
    ...createRevisionBase({
      id: "planning-1",
      operationId: "planning-operation-1",
    }),

    type: "planning",

    configuration: {
      type: "open_ended",
      linearPacingEnabled: false,
    },

    ...overrides,
  };
}

/* =========================================================
   Structural revisions
   ========================================================= */

export function createStructuralRevision(
  overrides: Partial<GoalStructuralRevision> = {},
): GoalStructuralRevision {
  return {
    ...createRevisionBase({
      id: "structure-1",
      operationId: "structure-operation-1",
    }),

    type: "structure",

    structuralVersion: 1,

    milestones: [],
    actions: [],

    ...overrides,
  };
}

/* =========================================================
   Authoritative goal document
   ========================================================= */

export function createGoalDocument(
  overrides: Partial<Goal> = {},
): Goal {
  return {
    id: FIXTURE_GOAL_ID,
    userId: FIXTURE_USER_ID,

    version: 1,

    createdAt: FIXTURE_TIMESTAMP,
    updatedAt: FIXTURE_TIMESTAMP,

    title: "Learn Albanian",

    status: "not_started",

    lifecycleDates: {
      statusChangedAt: FIXTURE_TIMESTAMP,
      statusChangedDateKey: FIXTURE_DATE_KEY,
    },

    measurement: {
      type: "completion",
    },

    measurementProjection: {
      goalId: FIXTURE_GOAL_ID,
      measurementRevision: 1,
      historyVersion: 1,

      status: "ready",

      state: {
        type: "completion",
        isComplete: false,
      },

      latestEffectiveRecordId: null,
      calculatedAt: FIXTURE_TIMESTAMP,
    },

    planning: {
      type: "open_ended",
      linearPacingEnabled: false,
    },

    associations: {
      visionIds: [],
      valueIds: [],
      aspirationIds: [],
      tags: [],
    },

    isFavorite: false,
    isPinned: false,

    order: 0,

    configurationRevision: 1,
    measurementRevision: 1,
    planningRevision: 1,
    structuralVersion: 1,
    historyVersion: 1,

    ...overrides,
  };
}

/* =========================================================
   Complete initial goal fixture
   ========================================================= */

export interface GoalRevisionIntegrityFixture {
  context: GoalRevisionIntegrityContext;
  goal: Goal;

  configuration: GoalConfigurationRevision;
  measurement: GoalMeasurementRevision;
  planning: GoalPlanningRevision;
  structure: GoalStructuralRevision;

  revisions: GoalRevision[];
}

export function createGoalRevisionIntegrityFixture():
  GoalRevisionIntegrityFixture {
  const context = createRevisionIntegrityContext();

  const goal = createGoalDocument();

  const configuration = createConfigurationRevision();
  const measurement = createMeasurementRevision();
  const planning = createPlanningRevision();
  const structure = createStructuralRevision();

  return {
    context,
    goal,

    configuration,
    measurement,
    planning,
    structure,

    revisions: [
      configuration,
      measurement,
      planning,
      structure,
    ],
  };
}