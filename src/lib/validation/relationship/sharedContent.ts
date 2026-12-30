import { z } from "zod";

import type {
  SharedResourceValue,
} from "@/types/relationship/sharedResources";

export const MAX_SHARED_CONTENT_DEPTH = 20;

export const MAX_SHARED_CONTENT_NODES = 25000;

export const MAX_SHARED_CONTENT_BYTES = 512 * 1024;

const forbiddenKeys = new Set([
  "__proto__",
  "prototype",
  "constructor",
]);

export type SharedResourceContent = {
  readonly [key: string]: SharedResourceValue;
};

function invalidContent(): never {
  throw new Error("Invalid shared resource content.");
}

function parseSharedResourceContent(
  input: unknown,
): SharedResourceContent {
  let nodes = 0;

  const ancestors = new WeakSet<object>();

  function visit(
    value: unknown,
    depth: number,
  ): SharedResourceValue {
    nodes++;

    if (
      depth > MAX_SHARED_CONTENT_DEPTH ||
      nodes > MAX_SHARED_CONTENT_NODES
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
        if (
          value.length >
          MAX_SHARED_CONTENT_NODES
        ) {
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

  const serialized = JSON.stringify(result);

  const bytes =
    new TextEncoder().encode(serialized).byteLength;

  if (bytes > MAX_SHARED_CONTENT_BYTES) {
    invalidContent();
  }

  return result as SharedResourceContent;
}

export const sharedResourceContentSchema = z
  .unknown()
  .transform((input, context): SharedResourceContent => {
    try {
      return parseSharedResourceContent(input);
    } catch {
      context.addIssue({
        code: "custom",
        message: "Invalid shared resource content.",
      });

      return z.NEVER;
    }
  });
