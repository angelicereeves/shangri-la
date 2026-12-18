import {
  requireAuthenticatedUser,
  ServerAuthenticationError,
} from "@/lib/firebase/serverAuth";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  parseGrowthOrganizationRequest,
} from "@/lib/validation/growth/organizationDispatch";

import {
  executeGrowthOrganizationMutation,
} from "@/features/growth/server/organization/executeMutation";

import {
  createGrowthOrganizationTransactionDependencies,
} from "@/features/growth/server/organization/transactionDependencies";

import {
  growthMutationFailure,
  growthMutationSuccess,
} from "@/features/growth/server/mutationResponses";

import {
  isGrowthSkillOperation,
} from "@/lib/validation/growth/skillMutations";

import {
  readGrowthOperationType,
  parseGrowthSkillRequest,
} from "@/lib/validation/growth/skillDispatch";

import {
  executeGrowthSkillMutation,
  createGrowthSkillTransactionDependencies,
} from "@/features/growth/server/skills/executeMutation";

import {
  isGrowthLearningOperation,
} from "@/lib/validation/growth/learningMutations";

import {
  parseGrowthLearningRequest,
} from "@/lib/validation/growth/learningDispatch";

import {
  isGrowthPracticeOperation,
} from "@/lib/validation/growth/practiceMutations";

import {
  parseGrowthPracticeRequest,
} from "@/lib/validation/growth/practiceDispatch";

import {
  createGrowthEntityTransactionDependencies,
} from "@/features/growth/server/executeEntityMutation";

import {
  executeGrowthLearningMutation,
} from "@/features/growth/server/learning/executeMutation";

import {
  executeGrowthPracticeMutation,
} from "@/features/growth/server/practice/executeMutation";

import {
  isGrowthPathOperation,
} from "@/lib/validation/growth/pathMutations";

import {
  parseGrowthPathRequest,
} from "@/lib/validation/growth/pathDispatch";

import {
  executeGrowthPathMutation,
} from "@/features/growth/server/paths/executeMutation";

import {
  isGrowthPersonalOperation,
} from "@/lib/validation/growth/personalMutations";

import {
  parseGrowthPersonalRequest,
} from "@/lib/validation/growth/personalDispatch";

import {
  executeGrowthPersonalMutation,
} from "@/features/growth/server/personal/executeMutation";

import { isGrowthCareerOperation } from "@/lib/validation/growth/careerMutations";
import { parseGrowthCareerRequest } from "@/lib/validation/growth/careerDispatch";
import { executeGrowthCareerMutation } from "@/features/growth/server/career/executeMutation";

export const runtime = "nodejs";

const MAX_REQUEST_BYTES = 1_000_000;

async function readMutationRequest(
  request: Request,
): Promise<unknown> {
  const contentLength =
    request.headers.get("content-length");

  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      throw new GrowthDomainError(
        "VALIDATION_FAILED",
        "Invalid content length.",
      );
    }

    if (Number(contentLength) > MAX_REQUEST_BYTES) {
      throw new GrowthDomainError(
        "REQUEST_TOO_LARGE",
        "Request exceeds the configured size limit.",
      );
    }
  }

  if (!request.body) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "A request body is required.",
    );
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];

  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      totalBytes += value.byteLength;

      if (totalBytes > MAX_REQUEST_BYTES) {
        try {
          await reader.cancel();
        } catch {
          // Cancellation must not replace the size-limit error.
        }

        throw new GrowthDomainError(
          "REQUEST_TOO_LARGE",
          "Request exceeds the configured size limit.",
        );
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);

  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const text = new TextDecoder(
      "utf-8",
      { fatal: true },
    ).decode(bytes);

    return JSON.parse(text) as unknown;
  } catch {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "The request body is not valid JSON.",
    );
  }
}

export async function POST(
  request: Request,
): Promise<Response> {
  try {
    const userId =
      await requireAuthenticatedUser(request);

    const body =
      await readMutationRequest(request);

    const operationType =
      readGrowthOperationType(body);

    if (isGrowthCareerOperation(operationType)) {
      const validated = parseGrowthCareerRequest(body);
      const result = await executeGrowthCareerMutation(
        { userId, request: validated },
        createGrowthEntityTransactionDependencies(),
      );

      return growthMutationSuccess(result);
    }

    if (isGrowthPersonalOperation(operationType)) {
      const validated =
        parseGrowthPersonalRequest(body);

      const dependencies =
        createGrowthEntityTransactionDependencies();

      const result =
        await executeGrowthPersonalMutation(
          {
            userId,
            request: validated,
          },
          dependencies,
        );

      return growthMutationSuccess(result);
    }

    if (isGrowthPathOperation(operationType)) {
      const validated =
        parseGrowthPathRequest(body);

      const dependencies =
        createGrowthEntityTransactionDependencies();

      const result =
        await executeGrowthPathMutation(
          {
            userId,
            request: validated,
          },
          dependencies,
        );

      return growthMutationSuccess(result);
    }

    if (isGrowthLearningOperation(operationType)) {
      const validated =
        parseGrowthLearningRequest(body);

      const dependencies =
        createGrowthEntityTransactionDependencies();

      const result =
        await executeGrowthLearningMutation(
          {
            userId,
            request: validated,
          },
          dependencies,
        );

      return growthMutationSuccess(result);
    }

    if (isGrowthPracticeOperation(operationType)) {
      const validated =
        parseGrowthPracticeRequest(body);

      const dependencies =
        createGrowthEntityTransactionDependencies();

      const result =
        await executeGrowthPracticeMutation(
          {
            userId,
            request: validated,
          },
          dependencies,
        );

      return growthMutationSuccess(result);
    }

    if (isGrowthSkillOperation(operationType)) {
      const validated =
        parseGrowthSkillRequest(body);

      const dependencies =
        createGrowthSkillTransactionDependencies();

      const result =
        await executeGrowthSkillMutation(
          {
            userId,
            request: validated,
          },
          dependencies,
        );

      return growthMutationSuccess(result);
    }

    const validated =
      parseGrowthOrganizationRequest(body);

    const dependencies =
      createGrowthOrganizationTransactionDependencies();

    const result =
      await executeGrowthOrganizationMutation(
        {
          userId,
          request: validated,
        },
        dependencies,
      );

    return growthMutationSuccess(result);
  } catch (error) {
    if (error instanceof ServerAuthenticationError) {
      return growthMutationFailure(
        "UNAUTHENTICATED",
      );
    }

    if (error instanceof GrowthDomainError) {
      if (
        error.code === "INTEGRITY_ERROR" ||
        error.code === "TEMPORARILY_UNAVAILABLE"
      ) {
        console.error(
          "Growth mutation failed:",
          error.code,
        );
      }

      return growthMutationFailure(error.code);
    }

    console.error(
      "Unexpected Growth mutation failure.",
    );

    return growthMutationFailure(
      "INTEGRITY_ERROR",
    );
  }
}
