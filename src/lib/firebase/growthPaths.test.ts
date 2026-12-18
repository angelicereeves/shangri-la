import { describe, expect, it } from "vitest";

import { COLLECTIONS } from "@/config/database";

import {
  GROWTH_COLLECTION_NAMES,
  isGrowthOwnerReadableCollection,
} from "@/config/growthPersistence";

import type {
  GrowthCollectionName,
  GrowthOwnerReadableCollection,
} from "@/config/growthPersistence";

import {
  growthCollectionPath,
  growthDocumentPath,
  growthReadableCollectionPath,
  growthReadableDocumentPath,
  growthCollectionPathString,
  growthDocumentPathString,
} from "./growthPaths";

const userId = "user-1";
const documentId = "record-1";

describe("Growth collection paths", () => {
  it.each(GROWTH_COLLECTION_NAMES)(
    "constructs the correct path for %s",
    (collection) => {
      expect(
        growthCollectionPath(userId, collection),
      ).toEqual([
        "users",
        userId,
        collection,
      ]);

      expect(
        growthCollectionPathString(userId, collection),
      ).toBe(`users/${userId}/${collection}`);
    },
  );

  it.each(GROWTH_COLLECTION_NAMES)(
    "constructs document paths for %s",
    (collection) => {
      expect(
        growthDocumentPath(
          userId,
          collection,
          documentId,
        ),
      ).toEqual([
        "users",
        userId,
        collection,
        documentId,
      ]);

      expect(
        growthDocumentPathString(
          userId,
          collection,
          documentId,
        ),
      ).toBe(
        `users/${userId}/${collection}/${documentId}`,
      );
    },
  );

  it("isolates paths belonging to different users", () => {
    const first = growthDocumentPathString(
      "user-1",
      COLLECTIONS.GROWTH_SKILLS,
      documentId,
    );

    const second = growthDocumentPathString(
      "user-2",
      COLLECTIONS.GROWTH_SKILLS,
      documentId,
    );

    expect(first).not.toBe(second);
  });

  it("isolates documents in different collections", () => {
    expect(
      growthDocumentPathString(
        userId,
        COLLECTIONS.GROWTH_SKILLS,
        documentId,
      ),
    ).not.toBe(
      growthDocumentPathString(
        userId,
        COLLECTIONS.GROWTH_RESOURCES,
        documentId,
      ),
    );
  });
});

describe("Growth path validation", () => {
  const invalidIds = [
    "",
    " ",
    " leading",
    "trailing ",
    "user/another",
    ".",
    "..",
    "__reserved__",
    "control\u0000character",
    "control\u007fcharacter",
    "a".repeat(151),
  ];

  it.each(invalidIds)(
    "rejects invalid user identifier %j",
    (invalidId) => {
      expect(() =>
        growthCollectionPath(
          invalidId,
          COLLECTIONS.GROWTH_SKILLS,
        ),
      ).toThrow();
    },
  );

  it.each(invalidIds)(
    "rejects invalid document identifier %j",
    (invalidId) => {
      expect(() =>
        growthDocumentPath(
          userId,
          COLLECTIONS.GROWTH_SKILLS,
          invalidId,
        ),
      ).toThrow();
    },
  );

  it.each([
    "",
    "users",
    "goals",
    "projects",
    "growthUnknown",
    "growthSkills/record",
    "__proto__",
    "constructor",
    "toString",
  ])("rejects unregistered collection %s", (collection) => {
    expect(() =>
      growthCollectionPath(
        userId,
        collection as GrowthCollectionName,
      ),
    ).toThrow();
  });

  it("accepts valid identifiers at the maximum length", () => {
    const id = "a".repeat(150);

    expect(
      growthDocumentPath(
        id,
        COLLECTIONS.GROWTH_SKILLS,
        id,
      ),
    ).toEqual([
      "users",
      id,
      "growthSkills",
      id,
    ]);
  });
});

describe("Growth client-readable paths", () => {
  const readableCollections =
    GROWTH_COLLECTION_NAMES.filter(
      isGrowthOwnerReadableCollection,
    );

  const restrictedCollections =
    GROWTH_COLLECTION_NAMES.filter(
      (collection) =>
        !isGrowthOwnerReadableCollection(collection),
    );

  it.each(readableCollections)(
    "permits listing ordinary collection %s",
    (collection) => {
      expect(
        growthReadableCollectionPath(
          userId,
          collection,
        ),
      ).toEqual([
        "users",
        userId,
        collection,
      ]);
    },
  );

  it.each(readableCollections)(
    "permits reading ordinary documents in %s",
    (collection) => {
      expect(
        growthReadableDocumentPath(
          userId,
          collection,
          documentId,
        ),
      ).toEqual([
        "users",
        userId,
        collection,
        documentId,
      ]);
    },
  );

  it.each(restrictedCollections)(
    "rejects listing restricted collection %s",
    (collection) => {
      expect(() =>
        growthReadableCollectionPath(
          userId,
          collection as GrowthOwnerReadableCollection,
        ),
      ).toThrow();
    },
  );

  it.each([
    COLLECTIONS.GROWTH_UNIQUE_KEYS,
    COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
  ])("rejects reading private documents in %s", (collection) => {
    expect(() =>
      growthReadableDocumentPath(
        userId,
        collection,
        documentId,
      ),
    ).toThrow();
  });

  it("permits the configuration singleton", () => {
    expect(
      growthReadableDocumentPath(
        userId,
        COLLECTIONS.GROWTH_METADATA,
        "configuration",
      ),
    ).toEqual([
      "users",
      userId,
      "growthMetadata",
      "configuration",
    ]);
  });

  it("rejects the private skill graph metadata", () => {
    expect(() =>
      growthReadableDocumentPath(
        userId,
        COLLECTIONS.GROWTH_METADATA,
        "skillGraph",
      ),
    ).toThrow();
  });

  it("permits the current practice timer", () => {
    expect(
      growthReadableDocumentPath(
        userId,
        COLLECTIONS.GROWTH_PRACTICE_TIMERS,
        "current",
      ),
    ).toEqual([
      "users",
      userId,
      "growthPracticeTimers",
      "current",
    ]);
  });

  it("rejects arbitrary timer documents", () => {
    expect(() =>
      growthReadableDocumentPath(
        userId,
        COLLECTIONS.GROWTH_PRACTICE_TIMERS,
        "another-timer",
      ),
    ).toThrow();
  });

  it("permits internal metadata through unrestricted paths", () => {
    expect(
      growthDocumentPathString(
        userId,
        COLLECTIONS.GROWTH_METADATA,
        "skillGraph",
      ),
    ).toBe(
      "users/user-1/growthMetadata/skillGraph",
    );
  });

  it("rejects malformed IDs even in readable collections", () => {
    expect(() =>
      growthReadableDocumentPath(
        userId,
        COLLECTIONS.GROWTH_SKILLS,
        "invalid/id",
      ),
    ).toThrow();
  });
});
