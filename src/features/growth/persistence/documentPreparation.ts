import { z } from "zod";

import {
  prepareGrowthFirestoreData,
  serializeGrowthDocument,
} from "@/lib/firebase/growthSerialization";

import type {
  GrowthFirestoreObject,
  GrowthFirestoreValue,
} from "@/lib/firebase/growthSerialization";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Structural document comparison
========================================================= */

function equalFirestoreValues(
  first: GrowthFirestoreValue,
  second: GrowthFirestoreValue,
): boolean {
  if (first === second) {
    return true;
  }

  if (
    first === null ||
    second === null ||
    typeof first !== "object" ||
    typeof second !== "object"
  ) {
    return false;
  }

  if (Array.isArray(first)) {
    if (
      !Array.isArray(second) ||
      first.length !== second.length
    ) {
      return false;
    }

    return first.every(
      (value, index) =>
        equalFirestoreValues(value, second[index]),
    );
  }

  if (Array.isArray(second)) {
    return false;
  }

  const firstKeys = Object.keys(first);
  const secondKeys = Object.keys(second);

  if (firstKeys.length !== secondKeys.length) {
    return false;
  }

  return firstKeys.every(
    (key) =>
      Object.hasOwn(second, key) &&
      equalFirestoreValues(first[key], second[key]),
  );
}

/* =========================================================
   Validated document preparation
========================================================= */

/**
 * Prepares a complete Growth document for persistence.
 *
 * The supplied schema must describe the entire persisted
 * document and must be safe to apply repeatedly.
 *
 * This function does not perform authorization, reference
 * validation, concurrency checks or Firestore writes.
 */
export function prepareValidatedGrowthDocument(
  candidate: unknown,
  schema: z.ZodType,
): GrowthFirestoreObject {
  // Reject unsupported structures before schema parsing.
  const structural =
    serializeGrowthDocument(candidate);

  const parsed = schema.safeParse(structural);

  if (!parsed.success) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Growth document failed persistence schema validation.",
    );
  }

  const serialized =
    prepareGrowthFirestoreData(parsed.data);

  const verified = schema.safeParse(serialized);

  if (!verified.success) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Serialized Growth document failed persistence validation.",
    );
  }

  const verifiedSerialized =
    prepareGrowthFirestoreData(verified.data);

  if (
    !equalFirestoreValues(
      serialized,
      verifiedSerialized,
    )
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Growth persistence schema produces unstable document values.",
    );
  }

  return serialized;
}

/* =========================================================
   Canonical stored document validation
========================================================= */

/**
 * Validates an authoritative persisted Growth document.
 *
 * Unlike write preparation, this function rejects stored
 * values that would be changed by schema normalization.
 *
 * The supplied schema must describe the entire persisted
 * document and produce canonical Firestore-compatible data.
 *
 * This function does not perform authorization, identity
 * verification, concurrency checks or persistence writes.
 */
export function parseCanonicalGrowthDocument<
  Schema extends z.ZodType,
>(
  stored: unknown,
  schema: Schema,
): z.output<Schema> {
  try {
    const structural =
      serializeGrowthDocument(stored, {
        undefinedProperties: "reject",
      });

    const parsed = schema.safeParse(structural);

    if (!parsed.success) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Stored Growth document failed schema validation.",
      );
    }

    const canonical =
      prepareGrowthFirestoreData(parsed.data);

    if (!equalFirestoreValues(structural, canonical)) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Stored Growth document contains noncanonical values.",
      );
    }

    return parsed.data;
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
        "Stored Growth document contains invalid persistence data.",
      );
    }

    throw error;
  }
}
