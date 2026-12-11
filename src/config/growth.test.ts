import { describe, expect, it } from "vitest";

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_INITIAL_ENTITY_VERSION,
  GROWTH_INITIAL_REVISION_NUMBER,
  GROWTH_INITIAL_PROJECTION_VERSION,
  GROWTH_VALIDATION_LIMITS,
  GROWTH_PAGINATION,
  GROWTH_WORKSPACE_IDS,
  GROWTH_WORKSPACE_LABELS,
  GROWTH_DEFAULT_WORKSPACE,
  GROWTH_PROFICIENCY_LEVELS,
  GROWTH_ASSESSED_PROFICIENCY_LEVELS,
  GROWTH_PROFICIENCY_LABELS,
  GROWTH_DEFAULT_PROFICIENCY,
  GROWTH_ORGANIZATION_KINDS,
  GROWTH_SUGGESTED_DOMAINS,
  GROWTH_SINGLETON_IDS,
} from "./growth";

describe("Growth configuration", () => {
  it("uses positive initial persistence versions", () => {
    expect(GROWTH_SCHEMA_VERSION).toBe(1);
    expect(GROWTH_INITIAL_ENTITY_VERSION).toBe(1);
    expect(GROWTH_INITIAL_REVISION_NUMBER).toBe(1);
    expect(GROWTH_INITIAL_PROJECTION_VERSION).toBe(1);
  });

  it("keeps the document ceiling below the Firestore limit", () => {
    expect(
      GROWTH_VALIDATION_LIMITS.maximumDocumentBytes,
    ).toBeGreaterThan(0);

    expect(
      GROWTH_VALIDATION_LIMITS.maximumDocumentBytes,
    ).toBeLessThan(1024 * 1024);
  });

  it("uses a bounded mutation request ceiling", () => {
    expect(
      GROWTH_VALIDATION_LIMITS.maximumMutationRequestBytes,
    ).toBeGreaterThan(0);

    expect(
      GROWTH_VALIDATION_LIMITS.maximumMutationRequestBytes,
    ).toBeLessThan(
      GROWTH_VALIDATION_LIMITS.maximumDocumentBytes,
    );
  });

  it("uses safe version and sequence limits", () => {
    expect(
      GROWTH_VALIDATION_LIMITS.maximumVersion,
    ).toBe(Number.MAX_SAFE_INTEGER);

    expect(
      GROWTH_VALIDATION_LIMITS.maximumSequence,
    ).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("keeps every configured page size within bounds", () => {
    for (const [key, value] of Object.entries(
      GROWTH_PAGINATION,
    )) {
      if (!key.toLowerCase().endsWith("pagesize")) {
        continue;
      }

      expect(Number.isSafeInteger(value)).toBe(true);
      expect(value).toBeGreaterThan(0);
      expect(value).toBeLessThanOrEqual(
        GROWTH_PAGINATION.maximumPageSize,
      );
    }
  });

  it("keeps query lookahead consistent", () => {
    expect(
      GROWTH_PAGINATION.maximumQueryLimit,
    ).toBe(
      GROWTH_PAGINATION.maximumPageSize +
        GROWTH_PAGINATION.lookaheadCount,
    );
  });

  it("defines ten unique workspaces", () => {
    expect(GROWTH_WORKSPACE_IDS).toHaveLength(10);

    expect(
      new Set(GROWTH_WORKSPACE_IDS).size,
    ).toBe(GROWTH_WORKSPACE_IDS.length);
  });

  it("defines a label for every workspace", () => {
    expect(
      Object.keys(GROWTH_WORKSPACE_LABELS).sort(),
    ).toEqual([...GROWTH_WORKSPACE_IDS].sort());

    for (const id of GROWTH_WORKSPACE_IDS) {
      expect(
        GROWTH_WORKSPACE_LABELS[id].trim().length,
      ).toBeGreaterThan(0);
    }
  });

  it("defaults to the overview workspace", () => {
    expect(GROWTH_DEFAULT_WORKSPACE).toBe("overview");

    expect(GROWTH_WORKSPACE_IDS).toContain(
      GROWTH_DEFAULT_WORKSPACE,
    );
  });

  it("defines the complete proficiency scale", () => {
    expect(GROWTH_PROFICIENCY_LEVELS).toEqual([
      0, 1, 2, 3, 4, 5,
    ]);
  });

  it("excludes unassessed from actual assessment levels", () => {
    expect(
      GROWTH_ASSESSED_PROFICIENCY_LEVELS,
    ).toEqual([1, 2, 3, 4, 5]);

    expect(
      GROWTH_ASSESSED_PROFICIENCY_LEVELS,
    ).not.toContain(0);
  });

  it("defaults proficiency to unassessed", () => {
    expect(GROWTH_DEFAULT_PROFICIENCY).toBe(0);
    expect(GROWTH_PROFICIENCY_LABELS[0]).toBe(
      "Unassessed",
    );
  });

  it("defines a label for every proficiency level", () => {
    for (const level of GROWTH_PROFICIENCY_LEVELS) {
      expect(
        GROWTH_PROFICIENCY_LABELS[level].trim().length,
      ).toBeGreaterThan(0);
    }
  });

  it("defines the supported organization hierarchy", () => {
    expect(GROWTH_ORGANIZATION_KINDS).toEqual([
      "domain",
      "category",
      "subcategory",
    ]);

    expect(
      GROWTH_VALIDATION_LIMITS.maximumOrganizationDepth,
    ).toBe(GROWTH_ORGANIZATION_KINDS.length);
  });

  it("provides unique suggested domain names", () => {
    const normalized = GROWTH_SUGGESTED_DOMAINS.map(
      (name) => name.normalize("NFC").toLowerCase(),
    );

    expect(new Set(normalized).size).toBe(
      normalized.length,
    );
  });

  it("supports exactly one active practice timer", () => {
    expect(
      GROWTH_VALIDATION_LIMITS.maximumActiveTimers,
    ).toBe(1);

    expect(
      GROWTH_SINGLETON_IDS.activePracticeTimer,
    ).toBe("current");
  });

  it("defines unique singleton identifiers", () => {
    const ids = Object.values(GROWTH_SINGLETON_IDS);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("protects configuration objects from mutation", () => {
    expect(
      Object.isFrozen(GROWTH_VALIDATION_LIMITS),
    ).toBe(true);

    expect(
      Object.isFrozen(GROWTH_PAGINATION),
    ).toBe(true);

    expect(
      Object.isFrozen(GROWTH_WORKSPACE_LABELS),
    ).toBe(true);

    expect(
      Object.isFrozen(GROWTH_PROFICIENCY_LABELS),
    ).toBe(true);

    expect(
      Object.isFrozen(GROWTH_SINGLETON_IDS),
    ).toBe(true);
  });
});
