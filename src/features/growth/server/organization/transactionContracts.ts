import type {
  Firestore,
  Transaction,
} from "firebase-admin/firestore";

import type {
  GrowthOrganizationOperation,
  GrowthOrganizationCreateOperation,
} from "@/types/growth/organizationOperations";

import type {
  GrowthOrganizationRequestFor,
  GrowthOrganizationResultFor,
} from "@/lib/validation/growth/organizationRegistry";

/* =========================================================
   Stable organization execution inputs
========================================================= */

/**
 * Server-owned inputs established before entering
 * the Firestore transaction callback.
 *
 * These values must remain stable across automatic
 * transaction retries.
 */
export interface GrowthOrganizationExecutionIdentity {
  readonly userId: string;

  readonly timestamp: string;
}

/* =========================================================
   Operation-specific execution context
========================================================= */

export interface GrowthOrganizationExecutionContextBase<
  Operation extends GrowthOrganizationOperation,
> extends GrowthOrganizationExecutionIdentity {
  readonly operationType: Operation;

  readonly request: Readonly<
    GrowthOrganizationRequestFor<Operation>
  >;

  readonly database: Firestore;

  readonly transaction: Transaction;
}

/**
 * Creation operations receive a stable server-generated
 * entity identifier.
 *
 * Existing entity mutations obtain their target identifier
 * from the validated request payload.
 */
export type GrowthOrganizationExecutionContext<
  Operation extends GrowthOrganizationOperation,
> = Operation extends GrowthOrganizationOperation
  ? GrowthOrganizationExecutionContextBase<Operation> &
      (
        Operation extends GrowthOrganizationCreateOperation
          ? {
              readonly generatedEntityId: string;
            }
          : {
              readonly generatedEntityId?: never;
            }
      )
  : never;

/* =========================================================
   Operation-specific mutation handler
========================================================= */

/**
 * Executes organization-specific domain logic within
 * the supplied transaction.
 *
 * Handler responsibilities:
 *
 * - Load authoritative entity documents.
 * - Validate stored identity and integrity.
 * - Enforce hierarchy and uniqueness constraints.
 * - Validate optimistic concurrency.
 * - Determine meaningful change.
 * - Prepare validated persistence documents.
 * - Stage required entity and reservation writes.
 * - Return the operation-specific successful result.
 *
 * All required reads must finish before writes begin.
 *
 * Handlers must not start nested transactions, write
 * operation receipts, or perform external side effects.
 *
 * Unchanged mutations must not rewrite entity documents.
 */
export type GrowthOrganizationMutationHandler<
  Operation extends GrowthOrganizationOperation,
> = (
  context: GrowthOrganizationExecutionContext<Operation>,
) => Promise<GrowthOrganizationResultFor<Operation>>;

/* =========================================================
   Transaction execution input
========================================================= */

/**
 * Internal server-side execution input.
 *
 * Ownership must originate from authenticated server
 * context rather than the client request envelope.
 *
 * The request remains unknown until validated by the
 * authoritative organization request preparation layer.
 *
 * The handler must originate from trusted server code.
 */
export interface GrowthOrganizationTransactionInput<
  Operation extends GrowthOrganizationOperation,
> {
  readonly userId: string;

  readonly request: unknown;

  readonly handler: GrowthOrganizationMutationHandler<
    Operation
  >;
}

/* =========================================================
   Transaction runner dependencies
========================================================= */

/**
 * Explicit server-owned infrastructure dependencies.
 *
 * The runner establishes stable execution inputs before
 * entering the transaction callback.
 */
export interface GrowthOrganizationTransactionDependencies {
  readonly database: Firestore;

  readonly createTimestamp: () => string;

  readonly generateEntityId: (
    userId: string,
    operationType: GrowthOrganizationCreateOperation,
  ) => string;
}

/* =========================================================
   Operation-specific transaction runner
========================================================= */

/**
 * Executes a validated organization mutation atomically
 * with its successful operation receipt.
 *
 * The runner must resolve existing receipts before
 * invoking the mutation handler.
 *
 * Successful replays return the original historical
 * result without executing another mutation.
 */
export type GrowthOrganizationTransactionRunner = <
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,

  input: GrowthOrganizationTransactionInput<
    NoInfer<Operation>
  >,

  dependencies: GrowthOrganizationTransactionDependencies,
) => Promise<
  Readonly<GrowthOrganizationResultFor<Operation>>
>;

/* =========================================================
   Complete organization handler registry
========================================================= */

/**
 * Every supported organization operation must eventually
 * have an explicitly registered production handler.
 *
 * Registry membership does not establish authorization.
 */
export type GrowthOrganizationMutationHandlerRegistry = {
  readonly [Operation in GrowthOrganizationOperation]:
    GrowthOrganizationMutationHandler<Operation>;
};
