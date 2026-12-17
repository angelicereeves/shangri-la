import type {
  GrowthOperationType,
} from "./operations";

/* =========================================================
   Personal interest operations
========================================================= */

export const GROWTH_INTEREST_OPERATION_TYPES =
  Object.freeze([
    "personal.createInterest",
    "personal.updateInterest",
    "personal.archiveInterest",
    "personal.restoreInterest",
  ] as const satisfies readonly GrowthOperationType[]);

/* =========================================================
   Personal development area operations
========================================================= */

export const GROWTH_DEVELOPMENT_AREA_OPERATION_TYPES =
  Object.freeze([
    "personal.createDevelopmentArea",
    "personal.updateDevelopmentArea",
    "personal.archiveDevelopmentArea",
    "personal.restoreDevelopmentArea",
  ] as const satisfies readonly GrowthOperationType[]);

/* =========================================================
   Complete personal operation classification
========================================================= */

export const GROWTH_PERSONAL_OPERATION_TYPES =
  Object.freeze([
    ...GROWTH_INTEREST_OPERATION_TYPES,
    ...GROWTH_DEVELOPMENT_AREA_OPERATION_TYPES,
  ] as const);

/* =========================================================
   Operation classification types
========================================================= */

export type GrowthInterestOperationType =
  (typeof GROWTH_INTEREST_OPERATION_TYPES)[number];

export type GrowthDevelopmentAreaOperationType =
  (typeof GROWTH_DEVELOPMENT_AREA_OPERATION_TYPES)[number];

export type GrowthPersonalOperationType =
  (typeof GROWTH_PERSONAL_OPERATION_TYPES)[number];
