import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Supported persistence values
========================================================= */

export type GrowthFirestoreScalar =
  | string
  | number
  | boolean
  | null;

export type GrowthFirestoreValue =
  | GrowthFirestoreScalar
  | GrowthFirestoreObject
  | GrowthFirestoreValue[];

export interface GrowthFirestoreObject {
  [key: string]: GrowthFirestoreValue;
}

export type GrowthUndefinedPropertyPolicy =
  | "omit"
  | "reject";

export interface GrowthSerializationOptions {
  readonly undefinedProperties?: GrowthUndefinedPropertyPolicy;
}

/* =========================================================
   Serialization errors
========================================================= */

function invalidValue(message: string): never {
  throw new GrowthDomainError(
    "VALIDATION_FAILED",
    message,
  );
}

/* =========================================================
   Plain object validation
========================================================= */

function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  if (
    value === null ||
    typeof value !== "object"
  ) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);

  return (
    prototype === Object.prototype ||
    prototype === null
  );
}

/* =========================================================
   Recursive serialization
========================================================= */

function serializeValue(
  value: unknown,
  ancestors: WeakSet<object>,
  depth: number,
  undefinedProperties: GrowthUndefinedPropertyPolicy,
  parentIsArray = false,
): GrowthFirestoreValue {
  if (
    depth >
    GROWTH_VALIDATION_LIMITS.maximumDocumentDepth
  ) {
    throw new GrowthDomainError(
      "LIMIT_EXCEEDED",
      "Growth document exceeds the maximum nesting depth.",
    );
  }

  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return invalidValue(
        "Growth documents require finite numbers.",
      );
    }

    return value;
  }

  if (typeof value !== "object") {
    return invalidValue(
      "Unsupported Growth document value.",
    );
  }

  if (ancestors.has(value)) {
    return invalidValue(
      "Circular Growth document references are not supported.",
    );
  }

  ancestors.add(value);

  try {
    if (Object.getOwnPropertySymbols(value).length > 0) {
      return invalidValue(
        "Symbol properties are not supported.",
      );
    }

    if (Array.isArray(value)) {
      if (parentIsArray) {
        return invalidValue(
          "Nested arrays are not supported by Firestore.",
        );
      }

      const result: GrowthFirestoreValue[] = [];

      for (let index = 0; index < value.length; index++) {
        const descriptor =
          Object.getOwnPropertyDescriptor(
            value,
            String(index),
          );

        if (
          !descriptor ||
          !("value" in descriptor) ||
          descriptor.value === undefined
        ) {
          return invalidValue(
            "Growth arrays cannot contain missing, undefined or accessor elements.",
          );
        }

        result.push(
          serializeValue(
            descriptor.value,
            ancestors,
            depth + 1,
            undefinedProperties,
            true,
          ),
        );
      }

      return result;
    }

    if (!isPlainObject(value)) {
      return invalidValue(
        "Growth documents require plain objects.",
      );
    }

    const entries: [
      string,
      GrowthFirestoreValue,
    ][] = [];

    for (const key of Object.keys(value)) {
      if (
        key.length === 0 ||
        /^__.*__$/.test(key) ||
        new TextEncoder().encode(key).byteLength > 1500
      ) {
        return invalidValue(
          "Invalid Growth document field name.",
        );
      }

      const descriptor =
        Object.getOwnPropertyDescriptor(value, key);

      if (
        !descriptor ||
        !("value" in descriptor)
      ) {
        return invalidValue(
          "Growth documents cannot contain accessor properties.",
        );
      }

      if (descriptor.value === undefined) {
        if (undefinedProperties === "reject") {
          return invalidValue(
            "Growth documents cannot contain undefined object properties.",
          );
        }

        continue;
      }

      entries.push([
        key,
        serializeValue(
          descriptor.value,
          ancestors,
          depth + 1,
          undefinedProperties,
        ),
      ]);
    }

    return Object.fromEntries(entries);
  } finally {
    ancestors.delete(value);
  }
}

/* =========================================================
   Document serialization
========================================================= */

export function serializeGrowthDocument(
  value: unknown,
  options: GrowthSerializationOptions = {},
): GrowthFirestoreObject {
  const undefinedProperties =
    options.undefinedProperties === undefined
      ? "omit"
      : options.undefinedProperties;

  if (
    undefinedProperties !== "omit" &&
    undefinedProperties !== "reject"
  ) {
    return invalidValue(
      "Invalid Growth undefined property policy.",
    );
  }

  if (!isPlainObject(value)) {
    return invalidValue(
      "A Growth document must be a plain object.",
    );
  }

  return serializeValue(
    value,
    new WeakSet<object>(),
    0,
    undefinedProperties,
  ) as GrowthFirestoreObject;
}

/* =========================================================
   Serialized document size
========================================================= */

export function estimateGrowthDocumentBytes(
  value: GrowthFirestoreObject,
): number {
  return new TextEncoder().encode(
    JSON.stringify(value),
  ).byteLength;
}

export function assertGrowthDocumentSize(
  value: GrowthFirestoreObject,
): void {
  if (
    estimateGrowthDocumentBytes(value) >
    GROWTH_VALIDATION_LIMITS.maximumDocumentBytes
  ) {
    throw new GrowthDomainError(
      "LIMIT_EXCEEDED",
      "Growth document exceeds the maximum supported size.",
    );
  }
}

export function prepareGrowthFirestoreData(
  value: unknown,
): GrowthFirestoreObject {
  const serialized =
    serializeGrowthDocument(value);

  assertGrowthDocumentSize(serialized);

  return serialized;
}
