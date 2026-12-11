import {
  LEGACY_GROWTH_FEATURE_IDS,
} from "@/types/features";

import {
  createDefaultFeaturePreferences,
} from "@/config/features";

/**
 * Normalize historical feature preference documents.
 *
 * Canonical Growth takes precedence over legacy values.
 * When only legacy values exist, Growth is enabled if
 * at least one explicitly stored legacy value is true.
 *
 * Invalid values are preserved for schema rejection.
 * Unrelated fields are preserved for strict validation.
 *
 * The supplied input is never mutated.
 */
export function normalizeFeaturePreferences(
  value: unknown
): unknown {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return value;
  }

  const source = value as Record<string, unknown>;

  const hasOwn = (key: string): boolean =>
    Object.prototype.hasOwnProperty.call(source, key);

  const historicalKeys = [
    ...LEGACY_GROWTH_FEATURE_IDS,
    "library",
  ];

  for (const key of historicalKeys) {
    if (
      hasOwn(key) &&
      typeof source[key] !== "boolean"
    ) {
      return value;
    }
  }

  if (
    hasOwn("growth") &&
    typeof source.growth !== "boolean"
  ) {
    return value;
  }

  const normalized = { ...source };

  if (!hasOwn("growth")) {
    const legacyValues =
      LEGACY_GROWTH_FEATURE_IDS
        .filter(hasOwn)
        .map((key) => source[key]);

    normalized.growth =
      legacyValues.length > 0
        ? legacyValues.some((value) => value === true)
        : createDefaultFeaturePreferences().growth;
  }

  for (const key of historicalKeys) {
    delete normalized[key];
  }

  return normalized;
}
