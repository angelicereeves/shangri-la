import "server-only";

import { types } from "node:util";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  serializeGrowthDocument,
} from "@/lib/firebase/growthSerialization";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Structural validation errors
========================================================= */

function invalidStructure(message: string): never {
  throw new GrowthDomainError(
    "VALIDATION_FAILED",
    message,
  );
}

/* =========================================================
   Descriptor-based structural validation
========================================================= */

function assertSafeValue(
  value: unknown,
  ancestors: WeakSet<object>,
  depth: number,
): void {
  if (
    depth >
    GROWTH_VALIDATION_LIMITS.maximumDocumentDepth
  ) {
    throw new GrowthDomainError(
      "LIMIT_EXCEEDED",
      "Development path document exceeds the maximum nesting depth.",
    );
  }

  if (
    value === undefined ||
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      invalidStructure(
        "Development path documents require finite numbers.",
      );
    }

    return;
  }

  if (typeof value !== "object") {
    invalidStructure(
      "Unsupported development path document value.",
    );
  }

  /*
   * Reject proxies before inspecting prototypes,
   * property descriptors or array contents.
   */

  if (types.isProxy(value)) {
    invalidStructure(
      "Development path documents cannot contain proxies.",
    );
  }

  if (ancestors.has(value)) {
    invalidStructure(
      "Circular development path document references are not supported.",
    );
  }

  ancestors.add(value);

  try {
    const array = Array.isArray(value);
    const prototype = Object.getPrototypeOf(value);

    if (array) {
      if (prototype !== Array.prototype) {
        invalidStructure(
          "Development path documents require ordinary arrays.",
        );
      }
    } else if (
      prototype !== Object.prototype &&
      prototype !== null
    ) {
      invalidStructure(
        "Development path documents require plain objects.",
      );
    }

    const keys = Reflect.ownKeys(value);

    for (const key of keys) {
      if (typeof key !== "string") {
        invalidStructure(
          "Development path documents cannot contain symbol properties.",
        );
      }

      const descriptor =
        Object.getOwnPropertyDescriptor(
          value,
          key,
        );

      if (
        !descriptor ||
        !("value" in descriptor)
      ) {
        invalidStructure(
          "Development path documents cannot contain accessor properties.",
        );
      }

      /*
       * Array length is the only supported
       * non-enumerable own property.
       */

      if (array && key === "length") {
        continue;
      }

      if (!descriptor.enumerable) {
        invalidStructure(
          "Development path documents cannot contain hidden properties.",
        );
      }

      if (array) {
        const index = Number(key);

        if (
          !Number.isSafeInteger(index) ||
          index < 0 ||
          index >= value.length ||
          String(index) !== key
        ) {
          invalidStructure(
            "Development path arrays cannot contain additional properties.",
          );
        }
      }

      assertSafeValue(
        descriptor.value,
        ancestors,
        depth + 1,
      );
    }
  } finally {
    ancestors.delete(value);
  }
}

/* =========================================================
   Mutation candidate structural assertion
========================================================= */

/**
 * Validates the original candidate before ordinary
 * property access, object spreading or normalization.
 *
 * Pending lifecycle timestamps are permitted here.
 * Complete domain validation occurs after trusted
 * metadata resolution.
 */
export function assertGrowthPathCandidateStructure(
  candidate: unknown,
): void {
  assertSafeValue(
    candidate,
    new WeakSet<object>(),
    0,
  );

  /*
   * Reuse the shared persistence serializer to enforce
   * Firestore-compatible structures and field names.
   *
   * This additionally rejects sparse arrays, undefined
   * array elements and directly nested arrays.
   */

  serializeGrowthDocument(candidate);
}

/* =========================================================
   Authoritative stored document structural assertion
========================================================= */

/**
 * Structural corruption in authoritative state is
 * an integrity error rather than a candidate
 * validation error.
 */
export function assertGrowthPathStoredStructure(
  stored: unknown,
): void {
  try {
    assertGrowthPathCandidateStructure(stored);
  } catch (error) {
    if (
      error instanceof GrowthDomainError &&
      (
        error.code === "VALIDATION_FAILED" ||
        error.code === "LIMIT_EXCEEDED"
      )
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Stored development path document contains invalid structure.",
      );
    }

    throw error;
  }
}
