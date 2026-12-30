import "server-only";

import type {
  SharedResourceValue,
} from "@/types/relationship/sharedResources";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

const MAX_DEPTH = 20;
const MAX_NODES = 25000;
const MAX_CONTENT_BYTES = 512 * 1024;

const forbiddenKeys = new Set([
  "__proto__",
  "prototype",
  "constructor",
]);

function invalidContent(): never {
  throw new RelationshipDomainError(
    "INTEGRITY_ERROR",
    "Invalid shared resource content.",
  );
}

export function validateSharedResourceContent(
  input: unknown,
): {
  readonly [key: string]: SharedResourceValue;
} {
  let nodes = 0;

  const ancestors = new WeakSet<object>();

  function visit(
    value: unknown,
    depth: number,
  ): SharedResourceValue {
    nodes++;

    if (
      depth > MAX_DEPTH ||
      nodes > MAX_NODES
    ) {
      invalidContent();
    }

    if (
      value === null ||
      typeof value === "boolean" ||
      typeof value === "string"
    ) {
      return value;
    }

    if (typeof value === "number") {
      if (!Number.isFinite(value)) {
        invalidContent();
      }

      return value;
    }

    if (
      typeof value !== "object" ||
      value === null
    ) {
      invalidContent();
    }

    if (ancestors.has(value)) {
      invalidContent();
    }

    ancestors.add(value);

    try {
      if (Array.isArray(value)) {
        if (value.length > MAX_NODES) {
          invalidContent();
        }

        const result: SharedResourceValue[] = [];

        for (
          let index = 0;
          index < value.length;
          index++
        ) {
          if (!Object.hasOwn(value, index)) {
            invalidContent();
          }

          result.push(
            visit(value[index], depth + 1),
          );
        }

        return result;
      }

      const prototype =
        Object.getPrototypeOf(value);

      if (
        prototype !== Object.prototype &&
        prototype !== null
      ) {
        invalidContent();
      }

      const result: {
        [key: string]: SharedResourceValue;
      } = {};

      for (
        const [key, item]
        of Object.entries(value)
      ) {
        if (forbiddenKeys.has(key)) {
          invalidContent();
        }

        result[key] =
          visit(item, depth + 1);
      }

      return result;
    } finally {
      ancestors.delete(value);
    }
  }

  if (
    input === null ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    invalidContent();
  }

  const result = visit(input, 0);

  const bytes = Buffer.byteLength(
    JSON.stringify(result),
    "utf8",
  );

  if (bytes > MAX_CONTENT_BYTES) {
    invalidContent();
  }

  return result as {
    readonly [key: string]: SharedResourceValue;
  };
}
