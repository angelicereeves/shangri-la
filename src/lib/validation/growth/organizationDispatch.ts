import type { z } from "zod";

import type {
  GrowthOperationType,
} from "@/types/growth/operations";

import type {
  GrowthOrganizationOperation,
} from "@/types/growth/organizationOperations";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  isGrowthOrganizationOperation,
} from "./organizationOperations";

import {
  GROWTH_ORGANIZATION_OPERATION_REGISTRY,
} from "./organizationRegistry";

import type {
  GrowthOrganizationRegistryEntry,
  GrowthOrganizationPayloadFor,
  GrowthOrganizationRequestFor,
  GrowthOrganizationResultFor,
  GrowthOrganizationPayloadSchemaFor,
  GrowthOrganizationRequestSchemaFor,
  GrowthOrganizationResultSchemaFor,
} from "./organizationRegistry";

import type {
  GrowthOrganizationRequest,
} from "./organizationRequests";

/* =========================================================
   Safe registry membership
========================================================= */

/**
 * Checks both the explicit operation allowlist and
 * the registry's own properties.
 *
 * Inherited object properties are never valid
 * operation definitions.
 */
export function hasGrowthOrganizationOperation(
  value: unknown,
): value is GrowthOrganizationOperation {
  return (
    isGrowthOrganizationOperation(value) &&
    Object.prototype.hasOwnProperty.call(
      GROWTH_ORGANIZATION_OPERATION_REGISTRY,
      value,
    )
  );
}

/* =========================================================
   Optional operation lookup
========================================================= */

export function findGrowthOrganizationOperation<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,
): GrowthOrganizationRegistryEntry<Operation>;

export function findGrowthOrganizationOperation(
  operationType: unknown,
): GrowthOrganizationRegistryEntry | undefined;

export function findGrowthOrganizationOperation(
  operationType: unknown,
): GrowthOrganizationRegistryEntry | undefined {
  if (!hasGrowthOrganizationOperation(operationType)) {
    return undefined;
  }

  return GROWTH_ORGANIZATION_OPERATION_REGISTRY[
    operationType
  ];
}

/* =========================================================
   Required operation lookup
========================================================= */

export function getGrowthOrganizationOperation<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,
): GrowthOrganizationRegistryEntry<Operation>;

export function getGrowthOrganizationOperation(
  operationType: unknown,
): GrowthOrganizationRegistryEntry;

export function getGrowthOrganizationOperation(
  operationType: unknown,
): GrowthOrganizationRegistryEntry {
  const definition =
    findGrowthOrganizationOperation(operationType);

  if (definition === undefined) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Unsupported Growth organization operation.",
    );
  }

  return definition;
}

/* =========================================================
   Typed schema access
========================================================= */

export function getGrowthOrganizationPayloadSchema<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,
): GrowthOrganizationPayloadSchemaFor<Operation> {
  return getGrowthOrganizationOperation(operationType)
    .payloadSchema;
}

export function getGrowthOrganizationRequestSchema<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,
): GrowthOrganizationRequestSchemaFor<Operation> {
  return getGrowthOrganizationOperation(operationType)
    .requestSchema;
}

export function getGrowthOrganizationResultSchema<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,
): GrowthOrganizationResultSchemaFor<Operation> {
  return getGrowthOrganizationOperation(operationType)
    .resultSchema;
}

/* =========================================================
   Receipt result schema lookup
========================================================= */

/**
 * Compatible with GrowthReceiptResultSchemaLookup.
 *
 * Returns undefined for operations outside the
 * organization registry.
 *
 * The future module-wide receipt resolver must
 * combine all supported Growth operation registries.
 */
export function findGrowthOrganizationResultSchema(
  operationType: GrowthOperationType,
): z.ZodType<object> | undefined {
  return findGrowthOrganizationOperation(operationType)
    ?.resultSchema;
}

/* =========================================================
   Request operation extraction
========================================================= */

/**
 * Reads only an own data property.
 *
 * Inherited operation names and accessor-based
 * operation names are rejected.
 */
function readRequestOperationType(
  value: unknown,
): unknown {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth organization request.",
    );
  }

  const descriptor =
    Object.getOwnPropertyDescriptor(
      value,
      "operationType",
    );

  if (
    descriptor === undefined ||
    !Object.prototype.hasOwnProperty.call(
      descriptor,
      "value",
    )
  ) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "A valid organization operation is required.",
    );
  }

  return descriptor.value;
}

/* =========================================================
   Standalone payload validation
========================================================= */

export function parseGrowthOrganizationPayload<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,
  value: unknown,
): GrowthOrganizationPayloadFor<Operation> {
  const schema =
    getGrowthOrganizationPayloadSchema(operationType);

  const parsed = schema.safeParse(value);

  if (!parsed.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth organization mutation payload.",
    );
  }

  return parsed.data as GrowthOrganizationPayloadFor<
    Operation
  >;
}

/* =========================================================
   Operation-specific request validation
========================================================= */

export function parseGrowthOrganizationRequestFor<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,
  value: unknown,
): GrowthOrganizationRequestFor<Operation> {
  const schema =
    getGrowthOrganizationRequestSchema(operationType);

  const parsed = schema.safeParse(value);

  if (!parsed.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth organization mutation request.",
    );
  }

  return parsed.data as GrowthOrganizationRequestFor<
    Operation
  >;
}

/* =========================================================
   Dynamic request dispatch
========================================================= */

/**
 * Selects the registered request schema using the
 * supplied operation name, then validates the
 * complete request envelope.
 *
 * Returns the discriminated organization request
 * union containing the validated payload.
 */
export function parseGrowthOrganizationRequest(
  value: unknown,
): GrowthOrganizationRequest {
  const operationType =
    readRequestOperationType(value);

  const definition =
    getGrowthOrganizationOperation(operationType);

  const parsed =
    definition.requestSchema.safeParse(value);

  if (!parsed.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth organization mutation request.",
    );
  }

  return parsed.data;
}

/* =========================================================
   Successful mutation result validation
========================================================= */

/**
 * Invalid successful results indicate an internal
 * contract violation rather than invalid client input.
 */
export function parseGrowthOrganizationResult<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,
  value: unknown,
): GrowthOrganizationResultFor<Operation> {
  const schema =
    getGrowthOrganizationResultSchema(operationType);

  const parsed = schema.safeParse(value);

  if (!parsed.success) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid Growth organization mutation result.",
    );
  }

  return parsed.data as GrowthOrganizationResultFor<
    Operation
  >;
}
