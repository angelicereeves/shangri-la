import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  getNextGrowthEntityVersion,
} from "@/features/growth/shared/concurrency";

import {
  growthEntityIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  isGrowthOrganizationCreateOperation,
} from "@/lib/validation/growth/organizationOperations";

import {
  parseGrowthOrganizationResult,
} from "@/lib/validation/growth/organizationDispatch";

import type {
  GrowthOrganizationOperation,
} from "@/types/growth/organizationOperations";

import type {
  GrowthOrganizationRequestFor,
  GrowthOrganizationResultFor,
} from "@/lib/validation/growth/organizationRegistry";

/* =========================================================
   Result verification modes
========================================================= */

export type GrowthOrganizationResultVerificationMode =
  | {
      readonly kind: "execution";

      readonly generatedEntityId?: string;
    }
  | {
      readonly kind: "replay";
    };

/* =========================================================
   Result integrity input
========================================================= */

export interface GrowthOrganizationResultIntegrityInput<
  Operation extends GrowthOrganizationOperation,
> {
  readonly operationType: Operation;

  readonly request: GrowthOrganizationRequestFor<
    NoInfer<Operation>
  >;

  readonly result: unknown;

  readonly mode: GrowthOrganizationResultVerificationMode;
}

/* =========================================================
   Integrity failures
========================================================= */

function invalidResult(message: string): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

/* =========================================================
   Organization result integrity
========================================================= */

/**
 * Validates an organization result and verifies its
 * relationship to the original validated request.
 *
 * This utility does not read or modify persisted state.
 *
 * Fresh creation results must reference the identifier
 * allocated by the server for the current execution.
 *
 * Historical creation replays preserve their original
 * identifier and must not be compared with a newly
 * allocated identifier.
 *
 * Versioned results are checked against the original
 * request, never against the entity's current version.
 */
export function verifyGrowthOrganizationResult<
  Operation extends GrowthOrganizationOperation,
>(
  input: GrowthOrganizationResultIntegrityInput<Operation>,
): GrowthOrganizationResultFor<Operation> {
  const {
    operationType,
    request,
    mode,
  } = input;

  if (request.operationType !== operationType) {
    return invalidResult(
      "The organization request does not match the expected operation.",
    );
  }

  const result = parseGrowthOrganizationResult(
    operationType,
    input.result,
  );

  /* -------------------------------------------------------
     Creation results
  ------------------------------------------------------- */

  if (isGrowthOrganizationCreateOperation(operationType)) {
    if (mode.kind === "execution") {
      const generatedId =
        growthEntityIdSchema.safeParse(
          mode.generatedEntityId,
        );

      if (!generatedId.success) {
        return invalidResult(
          "The organization creation identifier is invalid.",
        );
      }

      if (result.entityId !== generatedId.data) {
        return invalidResult(
          "The organization creation result references an unexpected entity.",
        );
      }
    }

    return result;
  }

  /* -------------------------------------------------------
     Versioned mutation results
  ------------------------------------------------------- */

  if (
    mode.kind === "execution" &&
    mode.generatedEntityId !== undefined
  ) {
    return invalidResult(
      "Versioned organization mutations cannot allocate a new entity identifier.",
    );
  }

  const payload = request.payload;

  if (
    !("entityId" in payload) ||
    !("expectedVersion" in payload)
  ) {
    return invalidResult(
      "The versioned organization request is missing its target metadata.",
    );
  }

  if (result.entityId !== payload.entityId) {
    return invalidResult(
      "The organization mutation result references an unexpected entity.",
    );
  }

  const requiredVersion = result.changed
    ? getNextGrowthEntityVersion(
        payload.expectedVersion,
      )
    : payload.expectedVersion;

  if (result.version !== requiredVersion) {
    return invalidResult(
      "The organization mutation result has an inconsistent entity version.",
    );
  }

  return result;
}
