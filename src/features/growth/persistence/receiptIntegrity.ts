import { z } from "zod";

import {
  growthOperationIdSchema,
  growthUserIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Stored receipt identity
========================================================= */

export interface GrowthStoredReceiptExpectation {
  readonly operationId: string;
  readonly userId: string;
}

/* =========================================================
   Validated receipt contract
========================================================= */

interface GrowthReceiptIdentity {
  readonly id: string;
  readonly userId: string;
}

/* =========================================================
   Integrity errors
========================================================= */

function integrityError(message: string): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

/* =========================================================
   Stored receipt validation
========================================================= */

export function parseGrowthStoredReceipt<
  Receipt extends GrowthReceiptIdentity,
>(
  value: unknown,
  schema: z.ZodType<Receipt>,
  expectation: GrowthStoredReceiptExpectation,
): Receipt {
  if (
    !growthOperationIdSchema.safeParse(
      expectation.operationId,
    ).success ||
    !growthUserIdSchema.safeParse(
      expectation.userId,
    ).success
  ) {
    return integrityError(
      "Invalid stored Growth receipt expectation.",
    );
  }

  const parsed = schema.safeParse(value);

  if (!parsed.success) {
    return integrityError(
      "Stored Growth operation receipt is invalid.",
    );
  }

  if (parsed.data.id !== expectation.operationId) {
    return integrityError(
      "Growth operation receipt identifier mismatch.",
    );
  }

  if (parsed.data.userId !== expectation.userId) {
    return integrityError(
      "Growth operation receipt ownership mismatch.",
    );
  }

  return parsed.data;
}
