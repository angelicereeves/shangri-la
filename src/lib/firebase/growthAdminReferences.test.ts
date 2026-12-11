import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  Firestore,
} from "firebase-admin/firestore";

import { COLLECTIONS } from "@/config/database";

import {
  GROWTH_COLLECTION_NAMES,
} from "@/config/growthPersistence";

vi.mock("server-only", () => ({}));

import {
  growthAdminCollection,
  growthAdminDocument,
  newGrowthAdminDocument,
  growthAdminConfigurationDocument,
  growthAdminSkillGraphDocument,
  growthAdminCurrentTimerDocument,
  growthAdminOperationReceiptDocument,
  growthAdminUniqueKeyDocument,
} from "./growthAdminReferences";

const userId = "user-1";

const generatedDocument = {
  id: "generated-id",
};

const collectionReference = {
  doc: vi.fn(() => generatedDocument),
};

const mocks = {
  collection: vi.fn(() => collectionReference),
  doc: vi.fn(),
};

const firestore = mocks as unknown as Firestore;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Growth Admin references", () => {
  it.each(GROWTH_COLLECTION_NAMES)(
    "constructs collection reference for %s",
    (name) => {
      growthAdminCollection(
        firestore,
        userId,
        name,
      );

      expect(mocks.collection).toHaveBeenCalledOnce();

      expect(mocks.collection).toHaveBeenCalledWith(
        `users/${userId}/${name}`,
      );
    },
  );

  it.each(GROWTH_COLLECTION_NAMES)(
    "constructs document reference for %s",
    (name) => {
      growthAdminDocument(
        firestore,
        userId,
        name,
        "record-1",
      );

      expect(mocks.doc).toHaveBeenCalledOnce();

      expect(mocks.doc).toHaveBeenCalledWith(
        `users/${userId}/${name}/record-1`,
      );
    },
  );

  it("creates a generated document reference", () => {
    const reference = newGrowthAdminDocument(
      firestore,
      userId,
      COLLECTIONS.GROWTH_SKILLS,
    );

    expect(mocks.collection).toHaveBeenCalledWith(
      "users/user-1/growthSkills",
    );

    expect(collectionReference.doc).toHaveBeenCalledOnce();
    expect(reference).toBe(generatedDocument);
  });

  it("constructs the configuration singleton", () => {
    growthAdminConfigurationDocument(
      firestore,
      userId,
    );

    expect(mocks.doc).toHaveBeenCalledWith(
      "users/user-1/growthMetadata/configuration",
    );
  });

  it("constructs the internal skill graph singleton", () => {
    growthAdminSkillGraphDocument(
      firestore,
      userId,
    );

    expect(mocks.doc).toHaveBeenCalledWith(
      "users/user-1/growthMetadata/skillGraph",
    );
  });

  it("constructs the current timer singleton", () => {
    growthAdminCurrentTimerDocument(
      firestore,
      userId,
    );

    expect(mocks.doc).toHaveBeenCalledWith(
      "users/user-1/growthPracticeTimers/current",
    );
  });

  it("constructs an operation receipt reference", () => {
    growthAdminOperationReceiptDocument(
      firestore,
      userId,
      "operation-1",
    );

    expect(mocks.doc).toHaveBeenCalledWith(
      "users/user-1/growthOperationReceipts/operation-1",
    );
  });

  it("constructs a uniqueness reservation reference", () => {
    growthAdminUniqueKeyDocument(
      firestore,
      userId,
      "key-1",
    );

    expect(mocks.doc).toHaveBeenCalledWith(
      "users/user-1/growthUniqueKeys/key-1",
    );
  });

  it("rejects invalid user identifiers before SDK access", () => {
    expect(() =>
      growthAdminCollection(
        firestore,
        "invalid/user",
        COLLECTIONS.GROWTH_SKILLS,
      ),
    ).toThrow();

    expect(mocks.collection).not.toHaveBeenCalled();
  });

  it("rejects invalid document identifiers before SDK access", () => {
    expect(() =>
      growthAdminDocument(
        firestore,
        userId,
        COLLECTIONS.GROWTH_SKILLS,
        "invalid/document",
      ),
    ).toThrow();

    expect(mocks.doc).not.toHaveBeenCalled();
  });
});
