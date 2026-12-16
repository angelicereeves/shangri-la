import type {
  GrowthOperationType,
} from "./operations";

/* =========================================================
   Development path operation classifications
========================================================= */

export const GROWTH_PATH_ENTITY_OPERATION_TYPES =
  Object.freeze([
    "path.createPath",
    "path.updatePath",
    "path.setStatus",
    "path.archivePath",
    "path.restorePath",
  ] as const satisfies readonly GrowthOperationType[]);

export const GROWTH_PATH_STEP_OPERATION_TYPES =
  Object.freeze([
    "path.createStep",
    "path.updateStep",
    "path.setStepStatus",
    "path.archiveStep",
    "path.restoreStep",
    "path.reorderStep",
    "path.setStepDependencies",
  ] as const satisfies readonly GrowthOperationType[]);

export const GROWTH_PATH_OPERATION_TYPES =
  Object.freeze([
    ...GROWTH_PATH_ENTITY_OPERATION_TYPES,
    ...GROWTH_PATH_STEP_OPERATION_TYPES,
  ] as const);

/* =========================================================
   Operation classification types
========================================================= */

export type GrowthPathEntityOperationType =
  (typeof GROWTH_PATH_ENTITY_OPERATION_TYPES)[number];

export type GrowthPathStepOperationType =
  (typeof GROWTH_PATH_STEP_OPERATION_TYPES)[number];

export type GrowthPathOperationType =
  (typeof GROWTH_PATH_OPERATION_TYPES)[number];
