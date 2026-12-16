import "server-only";

import type {
  GrowthOrganizationOperation,
} from "@/types/growth/organizationOperations";

import type {
  GrowthOrganizationResultFor,
} from "@/lib/validation/growth/organizationRegistry";

import {
  parseGrowthOrganizationRequest,
} from "@/lib/validation/growth/organizationDispatch";

import type {
  GrowthOrganizationTransactionDependencies,
} from "./transactionContracts";

import {
  GROWTH_ORGANIZATION_HANDLER_REGISTRY,
} from "./handlerRegistry";

import {
  runGrowthOrganizationTransaction,
} from "./transactionRunner";

/**
 * Internal mutation input.
 *
 * userId must originate from authenticated server context.
 * The client controls only the untrusted request envelope.
 */
export interface GrowthOrganizationMutationInput {
  readonly userId: string;
  readonly request: unknown;
}

/**
 * Selects the trusted production handler for a validated
 * organization operation and delegates atomic execution
 * to the existing transaction runner.
 */
function executeRegisteredOperation<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,
  input: GrowthOrganizationMutationInput,
  dependencies: GrowthOrganizationTransactionDependencies,
): Promise<
  Readonly<GrowthOrganizationResultFor<Operation>>
> {
  return runGrowthOrganizationTransaction(
    operationType,
    {
      userId: input.userId,
      request: input.request,
      handler:
        GROWTH_ORGANIZATION_HANDLER_REGISTRY[operationType],
    },
    dependencies,
  );
}

/**
 * Production organization mutation dispatcher.
 *
 * Validates the request before selecting a handler.
 * The transaction runner remains responsible for
 * authoritative execution validation, receipt resolution,
 * result integrity, and atomic persistence.
 *
 * Authentication must be established by the caller.
 */
export async function executeGrowthOrganizationMutation(
  input: GrowthOrganizationMutationInput,
  dependencies: GrowthOrganizationTransactionDependencies,
): Promise<
  Readonly<
    GrowthOrganizationResultFor<GrowthOrganizationOperation>
  >
> {
  const request =
    parseGrowthOrganizationRequest(input.request);

  return executeRegisteredOperation(
    request.operationType,
    {
      userId: input.userId,
      request,
    },
    dependencies,
  );
}
