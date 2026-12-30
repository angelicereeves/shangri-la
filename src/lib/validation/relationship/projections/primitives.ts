import { z } from "zod";

/**
 * Versions exposed through shared resource projections
 * must remain safe to use in collaborative mutations.
 */
export const projectionVersionSchema = z
  .number()
  .int()
  .min(1)
  .max(Number.MAX_SAFE_INTEGER);

/**
 * Nonnegative integer values used by projected counters,
 * ordering fields, and other bounded numerical state.
 */
export const projectionNonnegativeIntegerSchema = z
  .number()
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER);

/**
 * Validate canonical strings without silently changing
 * the values received from the server.
 */
export function projectionTrimmedStringSchema(
  maximumLength: number,
  minimumLength = 0,
) {
  return z
    .string()
    .min(minimumLength)
    .max(maximumLength)
    .refine(
      (value) => value === value.trim(),
      "Projected strings must be canonically trimmed.",
    );
}

/**
 * Check uniqueness using the identifier relevant to
 * the projected collection.
 */
export function hasUniqueProjectionKeys<T>(
  items: readonly T[],
  getKey: (item: T) => string,
): boolean {
  const seen = new Set<string>();

  for (const item of items) {
    const key = getKey(item);

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
  }

  return true;
}

/**
 * Check canonical ascending string order using the same
 * comparison semantics as JavaScript's default sort.
 */
export function hasAscendingProjectionKeys(
  keys: readonly string[],
): boolean {
  for (let index = 1; index < keys.length; index++) {
    if (keys[index - 1] >= keys[index]) {
      return false;
    }
  }

  return true;
}

/**
 * Projected optional fields are represented as null
 * rather than omitted properties.
 *
 * This helper allows existing module validators to
 * validate reconstructed domain values.
 */
export function projectionNullToUndefined<T>(
  value: T | null,
): T | undefined {
  return value === null ? undefined : value;
}
