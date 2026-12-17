import type {
  GrowthOperationType,
} from "./operations";

/* =========================================================
   Career direction operations
========================================================= */

export const GROWTH_CAREER_DIRECTION_OPERATION_TYPES =
  Object.freeze([
    "career.createDirection",
    "career.updateDirection",
    "career.changeDirectionStatus",
    "career.archiveDirection",
    "career.restoreDirection",
  ] as const satisfies readonly GrowthOperationType[]);

/* =========================================================
   Career role operations
========================================================= */

export const GROWTH_CAREER_ROLE_OPERATION_TYPES =
  Object.freeze([
    "career.createRole",
    "career.updateRole",
    "career.archiveRole",
    "career.restoreRole",
  ] as const satisfies readonly GrowthOperationType[]);

/* =========================================================
   Career history operations
========================================================= */

export const GROWTH_CAREER_HISTORY_OPERATION_TYPES =
  Object.freeze([
    "career.createHistory",
    "career.correctHistory",
    "career.voidHistory",
    "career.restoreHistory",
  ] as const satisfies readonly GrowthOperationType[]);

/* =========================================================
   Career planning operation classification
========================================================= */

export const GROWTH_CAREER_PLANNING_OPERATION_TYPES =
  Object.freeze([
    ...GROWTH_CAREER_DIRECTION_OPERATION_TYPES,
    ...GROWTH_CAREER_ROLE_OPERATION_TYPES,
  ] as const);

/* =========================================================
   Complete career operation classification
========================================================= */

export const GROWTH_CAREER_OPERATION_TYPES =
  Object.freeze([
    ...GROWTH_CAREER_PLANNING_OPERATION_TYPES,
    ...GROWTH_CAREER_HISTORY_OPERATION_TYPES,
  ] as const);

/* =========================================================
   Operation classification types
========================================================= */

export type GrowthCareerDirectionOperationType =
  (typeof GROWTH_CAREER_DIRECTION_OPERATION_TYPES)[number];

export type GrowthCareerRoleOperationType =
  (typeof GROWTH_CAREER_ROLE_OPERATION_TYPES)[number];

export type GrowthCareerHistoryOperationType =
  (typeof GROWTH_CAREER_HISTORY_OPERATION_TYPES)[number];

export type GrowthCareerPlanningOperationType =
  (typeof GROWTH_CAREER_PLANNING_OPERATION_TYPES)[number];

export type GrowthCareerOperationType =
  (typeof GROWTH_CAREER_OPERATION_TYPES)[number];
