import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  COLLECTIONS,
} from "@/config/database";

import {
  GROWTH_ORGANIZATION_CREATE_OPERATIONS,
  GROWTH_ORGANIZATION_OPERATIONS,
} from "@/types/growth/organizationOperations";

import type {
  GrowthOrganizationCreateOperation,
} from "@/types/growth/organizationOperations";

import {
  isCanonicalGrowthTimestamp,
} from "@/lib/firebase/growthTimestamps";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Firebase Admin test infrastructure
========================================================= */

const mocks = vi.hoisted(() => {
  const document = vi.fn();

  const collection = vi.fn(() => ({
    doc: document,
  }));

  const database = {
    collection,
  };

  const getFirestore = vi.fn(() => database);

  return {
    document,
    collection,
    database,
    getFirestore,
  };
});

vi.mock("server-only", () => ({}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore: mocks.getFirestore,
}));

import {
  createGrowthOrganizationTransactionDependencies,
  resolveGrowthOrganizationCreationCollection,
} from "./transactionDependencies";

/* =========================================================
   Test fixtures
========================================================= */

const GROWTH_ORGANIZATION_VERSIONED_OPERATIONS =
  GROWTH_ORGANIZATION_OPERATIONS.filter(
    (operationType) =>
      !GROWTH_ORGANIZATION_CREATE_OPERATIONS.some(
        (creationOperation) =>
          creationOperation === operationType,
      ),
  );

const USER_ID = "user-001";
const OTHER_USER_ID = "user-002";
const GENERATED_ID = "generated-entity-001";

const EXPECTED_COLLECTIONS = {
  "organization.createDomain":
    COLLECTIONS.GROWTH_DOMAINS,

  "organization.createCategory":
    COLLECTIONS.GROWTH_CATEGORIES,

  "organization.createSubcategory":
    COLLECTIONS.GROWTH_CATEGORIES,

  "organization.createTag":
    COLLECTIONS.GROWTH_TAGS,
} as const;

beforeEach(() => {
  vi.clearAllMocks();

  mocks.document.mockReturnValue({
    id: GENERATED_ID,
  });
});

/* =========================================================
   Creation collection resolution
========================================================= */

describe("Organization creation collection resolution", () => {
  it.each(
    GROWTH_ORGANIZATION_CREATE_OPERATIONS,
  )("maps %s to its configured collection", (operationType) => {
    expect(
      resolveGrowthOrganizationCreationCollection(
        operationType,
      ),
    ).toBe(EXPECTED_COLLECTIONS[operationType]);
  });

  it("uses the same collection for categories and subcategories", () => {
    expect(
      resolveGrowthOrganizationCreationCollection(
        "organization.createCategory",
      ),
    ).toBe(
      resolveGrowthOrganizationCreationCollection(
        "organization.createSubcategory",
      ),
    );
  });

  it("does not initialize Firebase during collection resolution", () => {
    resolveGrowthOrganizationCreationCollection(
      "organization.createDomain",
    );

    expect(mocks.getFirestore).not.toHaveBeenCalled();
  });

  it.each(
    GROWTH_ORGANIZATION_VERSIONED_OPERATIONS,
  )("rejects %s as a creation operation", (operationType) => {
    expect(() =>
      resolveGrowthOrganizationCreationCollection(
        operationType as unknown as
          GrowthOrganizationCreateOperation,
      ),
    ).toThrow(GrowthDomainError);
  });

  it.each([
    "",
    "organization.createUnknown",
    "organization.create",
    "__proto__",
    "constructor",
    "toString",
    null,
    undefined,
    42,
  ])("rejects unsupported operation %s", (operationType) => {
    expect(() =>
      resolveGrowthOrganizationCreationCollection(
        operationType as unknown as
          GrowthOrganizationCreateOperation,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });
});

/* =========================================================
   Default dependency factory
========================================================= */

describe("Default organization transaction dependencies", () => {
  it("initializes Firebase when the factory is invoked", () => {
    expect(mocks.getFirestore).not.toHaveBeenCalled();

    createGrowthOrganizationTransactionDependencies();

    expect(mocks.getFirestore).toHaveBeenCalledTimes(1);
  });

  it("returns the configured Firestore instance", () => {
    const dependencies =
      createGrowthOrganizationTransactionDependencies();

    expect(dependencies.database).toBe(mocks.database);
  });

  it("returns a frozen dependency object", () => {
    const dependencies =
      createGrowthOrganizationTransactionDependencies();

    expect(Object.isFrozen(dependencies)).toBe(true);
  });

  it("does not allocate document references during construction", () => {
    createGrowthOrganizationTransactionDependencies();

    expect(mocks.collection).not.toHaveBeenCalled();
    expect(mocks.document).not.toHaveBeenCalled();
  });

  it("generates canonical UTC timestamps", () => {
    const dependencies =
      createGrowthOrganizationTransactionDependencies();

    expect(
      isCanonicalGrowthTimestamp(
        dependencies.createTimestamp(),
      ),
    ).toBe(true);
  });

  it("obtains the current timestamp when requested", () => {
    const dependencies =
      createGrowthOrganizationTransactionDependencies();

    vi.useFakeTimers();

    try {
      vi.setSystemTime(
        new Date("2026-01-01T10:00:00.000Z"),
      );

      expect(
        dependencies.createTimestamp(),
      ).toBe("2026-01-01T10:00:00.000Z");

      vi.setSystemTime(
        new Date("2026-01-01T10:05:00.000Z"),
      );

      expect(
        dependencies.createTimestamp(),
      ).toBe("2026-01-01T10:05:00.000Z");
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not allocate identifiers when generating timestamps", () => {
    const dependencies =
      createGrowthOrganizationTransactionDependencies();

    dependencies.createTimestamp();

    expect(mocks.collection).not.toHaveBeenCalled();
    expect(mocks.document).not.toHaveBeenCalled();
  });
});

/* =========================================================
   User-scoped entity identifier generation
========================================================= */

describe.each(
  GROWTH_ORGANIZATION_CREATE_OPERATIONS,
)("%s identifier generation", (operationType) => {
  it("uses the correct user-scoped collection path", () => {
    const dependencies =
      createGrowthOrganizationTransactionDependencies();

    dependencies.generateEntityId(
      USER_ID,
      operationType,
    );

    expect(mocks.collection).toHaveBeenCalledExactlyOnceWith(
      [
        COLLECTIONS.USERS,
        USER_ID,
        EXPECTED_COLLECTIONS[operationType],
      ].join("/"),
    );
  });

  it("requests a Firestore-generated document identifier", () => {
    const dependencies =
      createGrowthOrganizationTransactionDependencies();

    expect(
      dependencies.generateEntityId(
        USER_ID,
        operationType,
      ),
    ).toBe(GENERATED_ID);

    expect(mocks.document).toHaveBeenCalledExactlyOnceWith();
  });

  it("keeps document references scoped to the supplied user", () => {
    const dependencies =
      createGrowthOrganizationTransactionDependencies();

    dependencies.generateEntityId(
      USER_ID,
      operationType,
    );

    dependencies.generateEntityId(
      OTHER_USER_ID,
      operationType,
    );

    expect(mocks.collection).toHaveBeenNthCalledWith(
      1,
      [
        COLLECTIONS.USERS,
        USER_ID,
        EXPECTED_COLLECTIONS[operationType],
      ].join("/"),
    );

    expect(mocks.collection).toHaveBeenNthCalledWith(
      2,
      [
        COLLECTIONS.USERS,
        OTHER_USER_ID,
        EXPECTED_COLLECTIONS[operationType],
      ].join("/"),
    );
  });

  it("allocates a new reference for each identifier request", () => {
    mocks.document
      .mockReturnValueOnce({ id: "generated-first" })
      .mockReturnValueOnce({ id: "generated-second" });

    const dependencies =
      createGrowthOrganizationTransactionDependencies();

    expect(
      dependencies.generateEntityId(
        USER_ID,
        operationType,
      ),
    ).toBe("generated-first");

    expect(
      dependencies.generateEntityId(
        USER_ID,
        operationType,
      ),
    ).toBe("generated-second");

    expect(mocks.document).toHaveBeenCalledTimes(2);
  });

  it("does not reinitialize Firebase for identifier allocation", () => {
    const dependencies =
      createGrowthOrganizationTransactionDependencies();

    dependencies.generateEntityId(
      USER_ID,
      operationType,
    );

    dependencies.generateEntityId(
      USER_ID,
      operationType,
    );

    expect(mocks.getFirestore).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid user paths before allocating references", () => {
    const dependencies =
      createGrowthOrganizationTransactionDependencies();

    expect(() =>
      dependencies.generateEntityId(
        "invalid/user",
        operationType,
      ),
    ).toThrow();

    expect(mocks.collection).not.toHaveBeenCalled();
    expect(mocks.document).not.toHaveBeenCalled();
  });
});
