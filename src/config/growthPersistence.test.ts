import { describe, expect, it } from "vitest";

import { COLLECTIONS } from "@/config/database";

import {
  GROWTH_COLLECTION_ACCESS,
  GROWTH_COLLECTION_NAMES,
  GROWTH_READABLE_SINGLETONS,
  isGrowthCollectionName,
  isGrowthOwnerReadableCollection,
  isGrowthSingletonCollection,
  isGrowthServerOnlyCollection,
  canReadGrowthDocument,
  canListGrowthCollection,
} from "./growthPersistence";

describe("Growth collection registry", () => {
  it("contains exactly 33 unique collections", () => {
    expect(GROWTH_COLLECTION_NAMES).toHaveLength(33);
    expect(
      new Set(GROWTH_COLLECTION_NAMES).size,
    ).toBe(33);
  });

  it("covers every registered Growth collection", () => {
    const registered = Object.entries(COLLECTIONS)
      .filter(([key]) => key.startsWith("GROWTH_"))
      .map(([, value]) => value)
      .sort();

    expect(
      [...GROWTH_COLLECTION_NAMES].sort(),
    ).toEqual(registered);
  });

  it("uses Growth-prefixed collection names", () => {
    for (const name of GROWTH_COLLECTION_NAMES) {
      expect(name.startsWith("growth")).toBe(true);
    }
  });

  it("has exactly 29 owner-readable collections", () => {
    expect(
      GROWTH_COLLECTION_NAMES.filter(
        isGrowthOwnerReadableCollection,
      ),
    ).toHaveLength(29);
  });

  it("has exactly two singleton collections", () => {
    expect(
      GROWTH_COLLECTION_NAMES.filter(
        isGrowthSingletonCollection,
      ),
    ).toHaveLength(2);
  });

  it("has exactly two entirely server-only collections", () => {
    expect(
      GROWTH_COLLECTION_NAMES.filter(
        isGrowthServerOnlyCollection,
      ),
    ).toHaveLength(2);
  });

  it("protects the registry from runtime modification", () => {
    expect(Object.isFrozen(GROWTH_COLLECTION_ACCESS)).toBe(true);
    expect(Object.isFrozen(GROWTH_COLLECTION_NAMES)).toBe(true);
    expect(Object.isFrozen(GROWTH_READABLE_SINGLETONS)).toBe(true);
  });
});

describe("Growth collection access", () => {
  it.each(GROWTH_COLLECTION_NAMES)(
    "recognizes registered collection %s",
    (collection) => {
      expect(isGrowthCollectionName(collection)).toBe(true);
    },
  );

  it.each([
    undefined,
    null,
    123,
    {},
    "",
    "users",
    "goals",
    "projects",
    "growthUnknown",
    "__proto__",
    "constructor",
    "toString",
  ])("rejects unregistered collection %s", (value) => {
    expect(isGrowthCollectionName(value)).toBe(false);
    expect(canReadGrowthDocument(value, "record")).toBe(false);
    expect(canListGrowthCollection(value)).toBe(false);
  });

  it("permits reads and lists for ordinary collections", () => {
    expect(
      canReadGrowthDocument(
        COLLECTIONS.GROWTH_SKILLS,
        "skill-1",
      ),
    ).toBe(true);

    expect(
      canListGrowthCollection(COLLECTIONS.GROWTH_SKILLS),
    ).toBe(true);
  });

  it.each([
    COLLECTIONS.GROWTH_UNIQUE_KEYS,
    COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
  ])("protects private collection %s", (collection) => {
    expect(isGrowthServerOnlyCollection(collection)).toBe(true);
    expect(canReadGrowthDocument(collection, "record")).toBe(false);
    expect(canListGrowthCollection(collection)).toBe(false);
  });

  it("permits reading the configuration singleton", () => {
    expect(
      canReadGrowthDocument(
        COLLECTIONS.GROWTH_METADATA,
        "configuration",
      ),
    ).toBe(true);
  });

  it.each([
    "skillGraph",
    "internal",
    "unknown",
  ])("protects internal metadata document %s", (id) => {
    expect(
      canReadGrowthDocument(
        COLLECTIONS.GROWTH_METADATA,
        id,
      ),
    ).toBe(false);
  });

  it("permits reading the current timer only", () => {
    expect(
      canReadGrowthDocument(
        COLLECTIONS.GROWTH_PRACTICE_TIMERS,
        "current",
      ),
    ).toBe(true);

    expect(
      canReadGrowthDocument(
        COLLECTIONS.GROWTH_PRACTICE_TIMERS,
        "another-timer",
      ),
    ).toBe(false);
  });

  it.each([
    COLLECTIONS.GROWTH_METADATA,
    COLLECTIONS.GROWTH_PRACTICE_TIMERS,
  ])("prohibits singleton collection listing: %s", (collection) => {
    expect(canListGrowthCollection(collection)).toBe(false);
  });

  it.each([undefined, null, "", 123])(
    "rejects missing or non-string document ID %s",
    (id) => {
      expect(
        canReadGrowthDocument(COLLECTIONS.GROWTH_SKILLS, id),
      ).toBe(false);
    },
  );
});
