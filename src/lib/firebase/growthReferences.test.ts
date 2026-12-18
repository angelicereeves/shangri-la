import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { COLLECTIONS } from "@/config/database";

import {
  GROWTH_COLLECTION_NAMES,
  isGrowthOwnerReadableCollection,
} from "@/config/growthPersistence";

import type {
  GrowthOwnerReadableCollection,
} from "@/config/growthPersistence";

const mocks = vi.hoisted(() => ({
  db: {},
  collection: vi.fn(),
  doc: vi.fn(),
}));

vi.mock("./client", () => ({
  db: mocks.db,
}));

vi.mock("firebase/firestore", () => ({
  collection: mocks.collection,
  doc: mocks.doc,
}));

import {
  growthCollection,
  growthDocument,
  growthConfigurationDocument,
  growthCurrentTimerDocument,
} from "./growthReferences";

const userId = "user-1";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Growth client references", () => {
  const readableCollections =
    GROWTH_COLLECTION_NAMES.filter(
      isGrowthOwnerReadableCollection,
    );

  it.each(readableCollections)(
    "constructs collection reference for %s",
    (name) => {
      growthCollection(userId, name);

      expect(mocks.collection).toHaveBeenCalledOnce();

      expect(mocks.collection).toHaveBeenCalledWith(
        mocks.db,
        "users",
        userId,
        name,
      );
    },
  );

  it.each(readableCollections)(
    "constructs document reference for %s",
    (name) => {
      growthDocument(userId, name, "record-1");

      expect(mocks.doc).toHaveBeenCalledOnce();

      expect(mocks.doc).toHaveBeenCalledWith(
        mocks.db,
        "users",
        userId,
        name,
        "record-1",
      );
    },
  );

  it.each([
    COLLECTIONS.GROWTH_METADATA,
    COLLECTIONS.GROWTH_PRACTICE_TIMERS,
    COLLECTIONS.GROWTH_UNIQUE_KEYS,
    COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
  ])("rejects restricted collection listing: %s", (name) => {
    expect(() =>
      growthCollection(
        userId,
        name as GrowthOwnerReadableCollection,
      ),
    ).toThrow();

    expect(mocks.collection).not.toHaveBeenCalled();
  });

  it.each([
    COLLECTIONS.GROWTH_UNIQUE_KEYS,
    COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
  ])("rejects private document references: %s", (name) => {
    expect(() =>
      growthDocument(userId, name, "record-1"),
    ).toThrow();

    expect(mocks.doc).not.toHaveBeenCalled();
  });

  it("constructs the configuration singleton", () => {
    growthConfigurationDocument(userId);

    expect(mocks.doc).toHaveBeenCalledWith(
      mocks.db,
      "users",
      userId,
      "growthMetadata",
      "configuration",
    );
  });

  it("constructs the current timer singleton", () => {
    growthCurrentTimerDocument(userId);

    expect(mocks.doc).toHaveBeenCalledWith(
      mocks.db,
      "users",
      userId,
      "growthPracticeTimers",
      "current",
    );
  });

  it("rejects internal skill graph metadata", () => {
    expect(() =>
      growthDocument(
        userId,
        COLLECTIONS.GROWTH_METADATA,
        "skillGraph",
      ),
    ).toThrow();

    expect(mocks.doc).not.toHaveBeenCalled();
  });

  it("rejects invalid user identifiers before SDK access", () => {
    expect(() =>
      growthCollection(
        "invalid/user",
        COLLECTIONS.GROWTH_SKILLS,
      ),
    ).toThrow();

    expect(mocks.collection).not.toHaveBeenCalled();
  });

  it("rejects invalid document identifiers before SDK access", () => {
    expect(() =>
      growthDocument(
        userId,
        COLLECTIONS.GROWTH_SKILLS,
        "invalid/document",
      ),
    ).toThrow();

    expect(mocks.doc).not.toHaveBeenCalled();
  });
});
