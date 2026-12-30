import "server-only";

import { GROWTH_VALIDATION_LIMITS } from "@/config/growth";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthDocumentSize,
  serializeGrowthDocument,
  type GrowthFirestoreObject,
} from "@/lib/firebase/growthSerialization";

/* =========================================================
   Collaborative persistence integrity
========================================================= */

function integrityFailure(): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    "Collaborative Growth document contains invalid persistence data.",
  );
}

/* =========================================================
   Lossless structural validation
========================================================= */

function assertLosslessStructure(
  value: unknown,
  ancestors: WeakSet<object>,
  depth: number,
): void {
  if (
    depth >
    GROWTH_VALIDATION_LIMITS.maximumDocumentDepth
  ) {
    integrityFailure();
  }

  if (
    value === null ||
    typeof value !== "object"
  ) {
    return;
  }

  if (ancestors.has(value)) {
    integrityFailure();
  }

  ancestors.add(value);

  try {
    const prototype = Object.getPrototypeOf(value);

    if (Array.isArray(value)) {
      if (prototype !== Array.prototype) {
        integrityFailure();
      }

      const keys = Reflect.ownKeys(value);

      if (keys.length !== value.length + 1) {
        integrityFailure();
      }

      for (
        let index = 0;
        index < value.length;
        index++
      ) {
        const descriptor =
          Object.getOwnPropertyDescriptor(
            value,
            String(index),
          );

        if (
          !descriptor ||
          !descriptor.enumerable ||
          !("value" in descriptor)
        ) {
          integrityFailure();
        }

        assertLosslessStructure(
          descriptor.value,
          ancestors,
          depth + 1,
        );
      }

      return;
    }

    if (
      prototype !== Object.prototype &&
      prototype !== null
    ) {
      integrityFailure();
    }

    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== "string") {
        integrityFailure();
      }

      const descriptor =
        Object.getOwnPropertyDescriptor(value, key);

      if (
        !descriptor ||
        !descriptor.enumerable ||
        !("value" in descriptor)
      ) {
        integrityFailure();
      }

      assertLosslessStructure(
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
   Strict canonical document copying
========================================================= */

/**
 * Produces an independent Firestore-compatible document
 * without silently removing unexpected properties.
 *
 * This function validates persistence structure and size.
 * It does not replace domain schema validation, document
 * authorization or protected-field enforcement.
 */
export function copyCollaborativeGrowthDocument(
  value: unknown,
): GrowthFirestoreObject {
  try {
    assertLosslessStructure(
      value,
      new WeakSet<object>(),
      0,
    );

    const document = serializeGrowthDocument(value, {
      undefinedProperties: "reject",
    });

    assertGrowthDocumentSize(document);

    return document;
  } catch (error) {
    if (error instanceof GrowthDomainError) {
      integrityFailure();
    }

    throw error;
  }
}
