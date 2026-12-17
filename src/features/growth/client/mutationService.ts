import { assertGrowthMutationTarget } from "@/features/growth/shared/mutationTarget";
import { z } from "zod";

import { auth } from "@/lib/firebase/client";

import {
  GROWTH_ERROR_CODES,
} from "@/types/growth/errors";

import type {
  GrowthEntityMutationResult,
  GrowthMutationRequest,
  GrowthOperationType,
} from "@/types/growth/operations";

import type {
  GrowthPathOperationType,
} from "@/types/growth/pathOperations";

import type {
  GrowthPathResultFor,
} from "@/lib/validation/growth/pathResultRegistry";

import {
  findGrowthMutationResultSchema,
} from "@/lib/validation/growth/mutationResultRegistry";

import {
  GrowthDomainError,
} from "../shared/mutationError";

import {
  throwIfRequestCancelled,
  isRequestCancellationError,
  type RequestCancellationOptions,
} from "@/lib/utils/requestCancellation";

/* =========================================================
   Mutation transport contracts
========================================================= */

export type GrowthClientMutationResult<
  Operation extends GrowthOperationType,
> = Operation extends GrowthPathOperationType
  ? GrowthPathResultFor<Operation>
  : GrowthEntityMutationResult;

const failureSchema = z.strictObject({
  success: z.literal(false),

  error: z.strictObject({
    code: z.enum(GROWTH_ERROR_CODES),
    message: z.string().min(1),

    fieldErrors: z.array(
      z.strictObject({
        path: z.array(
          z.union([z.string(), z.number()]),
        ),
        message: z.string(),
      }),
    ).optional(),
  }),
});

const successSchema = z.strictObject({
  success: z.literal(true),
  data: z.unknown(),
});

/* =========================================================
   Authenticated mutation transport
========================================================= */

export async function executeGrowthMutation<
  Operation extends GrowthOperationType,
  Payload,
>(
  userId: string,
  request: GrowthMutationRequest<Operation, Payload>,
  options: RequestCancellationOptions = {},
): Promise<GrowthClientMutationResult<Operation>> {
  const { signal } = options;

  throwIfRequestCancelled(signal);

  const resultSchema =
    findGrowthMutationResultSchema(
      request.operationType,
    );

  if (!resultSchema) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Unsupported Growth operation.",
    );
  }

  const user = auth.currentUser;

  if (!user || user.uid !== userId) {
    throw new GrowthDomainError(
      "UNAUTHENTICATED",
      "Authentication is required.",
    );
  }

  function assertCurrentAccount(): void {
    throwIfRequestCancelled(signal);

    if (auth.currentUser !== user) {
      throw new GrowthDomainError(
        "UNAUTHENTICATED",
        "The authenticated account has changed.",
      );
    }
  }

  // Capture the original request before asynchronous work.
  // Never replace its operation identifier during transport.
  const body = JSON.stringify(request);

  const sent = JSON.parse(body) as { operationType: string; payload: unknown };

  let response: Response;
  let data: unknown;

  try {
    const token = await user.getIdToken();

    assertCurrentAccount();

    response = await fetch("/api/growth/mutations", {
      method: "POST",

      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },

      body,
      signal,
      cache: "no-store",
    });

    assertCurrentAccount();

    data = await response.json();

    assertCurrentAccount();
  } catch (error) {
    throwIfRequestCancelled(signal);

    if (
      error instanceof GrowthDomainError ||
      isRequestCancellationError(error)
    ) {
      throw error;
    }

    throw new GrowthDomainError(
      "TEMPORARILY_UNAVAILABLE",
      "Unable to confirm the Growth operation. Retry using the original operation identifier.",
    );
  }

  if (!response.ok) {
    const failure = failureSchema.safeParse(data);

    if (!failure.success) {
      throw new GrowthDomainError(
        "TEMPORARILY_UNAVAILABLE",
        "Unable to confirm the Growth operation.",
      );
    }

    throw new GrowthDomainError(
      failure.data.error.code,
      failure.data.error.message,
      failure.data.error.fieldErrors,
    );
  }

  const success = successSchema.safeParse(data);

  if (!success.success) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid Growth mutation response.",
    );
  }

  const result = resultSchema.safeParse(
    success.data.data,
  );

  if (!result.success) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid Growth mutation result.",
    );
  }

  assertCurrentAccount();

  assertGrowthMutationTarget(sent.operationType, sent.payload, result.data);
  return result.data as GrowthClientMutationResult<Operation>;
}
