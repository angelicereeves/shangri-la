import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  COLLECTIONS,
  DOCUMENTS,
} from "@/config/database";

import {
  habitConsistencyDocument,
} from "./habitConsistencyReferences";

/* =========================================================
   Firebase Mocks
========================================================= */

const mocks = vi.hoisted(() => ({
  db: {
    name: "mock-firestore",
  },

  doc: vi.fn(),
}));

vi.mock("./client", () => ({
  db: mocks.db,
}));

vi.mock("firebase/firestore", () => ({
  doc: mocks.doc,
}));

/* =========================================================
   Test Constants
========================================================= */

const USER_ID = "test-user-001";

const SECOND_USER_ID = "test-user-002";

const EXPECTED_PATH =
  "users/test-user-001/habitMetadata/consistency";

/* =========================================================
   Test Setup
========================================================= */

beforeEach(() => {
  vi.resetAllMocks();

  mocks.doc.mockImplementation(
    (_database: unknown, ...segments: string[]) => ({
      id: segments[segments.length - 1],
      path: segments.join("/"),
    }),
  );
});

/* =========================================================
   Centralized Database Configuration
========================================================= */

describe("Habit consistency database configuration", () => {
  it("defines the expected metadata collection", () => {
    expect(COLLECTIONS.HABIT_METADATA).toBe(
      "habitMetadata",
    );
  });

  it("defines the expected consistency document ID", () => {
    expect(DOCUMENTS.HABIT_CONSISTENCY).toBe(
      "consistency",
    );
  });
});

/* =========================================================
   Deterministic Document References
========================================================= */

describe("habitConsistencyDocument", () => {
  it("constructs the expected account-specific path", () => {
    const reference =
      habitConsistencyDocument(USER_ID);

    expect(reference.path).toBe(EXPECTED_PATH);
  });

  it("uses the deterministic consistency document ID", () => {
    const reference =
      habitConsistencyDocument(USER_ID);

    expect(reference.id).toBe("consistency");
  });

  it("uses the configured Firebase database instance", () => {
    habitConsistencyDocument(USER_ID);

    expect(mocks.doc).toHaveBeenCalledWith(
      mocks.db,
      COLLECTIONS.USERS,
      USER_ID,
      COLLECTIONS.HABIT_METADATA,
      DOCUMENTS.HABIT_CONSISTENCY,
    );
  });

  it("constructs exactly one document reference", () => {
    habitConsistencyDocument(USER_ID);

    expect(mocks.doc).toHaveBeenCalledTimes(1);
  });

  it("returns the constructed Firebase reference", () => {
    const expectedReference = {
      id: "consistency",
      path: EXPECTED_PATH,
    };

    mocks.doc.mockReturnValueOnce(
      expectedReference,
    );

    expect(
      habitConsistencyDocument(USER_ID),
    ).toBe(expectedReference);
  });

  it("constructs the same path for repeated requests", () => {
    const first =
      habitConsistencyDocument(USER_ID);

    const second =
      habitConsistencyDocument(USER_ID);

    expect(first.path).toBe(second.path);

    expect(first.id).toBe(second.id);

    expect(mocks.doc).toHaveBeenCalledTimes(2);
  });

  it("preserves the supplied valid account identifier", () => {
    const userId = "FirebaseUser123456789";

    const reference =
      habitConsistencyDocument(userId);

    expect(reference.path).toBe(
      `users/${userId}/habitMetadata/consistency`,
    );
  });
});

/* =========================================================
   Account Isolation
========================================================= */

describe("Habit consistency reference account isolation", () => {
  it("constructs distinct paths for different accounts", () => {
    const first =
      habitConsistencyDocument(USER_ID);

    const second =
      habitConsistencyDocument(SECOND_USER_ID);

    expect(first.path).not.toBe(second.path);

    expect(first.path).toBe(
      "users/test-user-001/habitMetadata/consistency",
    );

    expect(second.path).toBe(
      "users/test-user-002/habitMetadata/consistency",
    );
  });

  it("uses the same deterministic document ID across accounts", () => {
    const first =
      habitConsistencyDocument(USER_ID);

    const second =
      habitConsistencyDocument(SECOND_USER_ID);

    expect(first.id).toBe("consistency");

    expect(second.id).toBe("consistency");
  });

  it("does not retain the previous account identifier", () => {
    habitConsistencyDocument(USER_ID);

    habitConsistencyDocument(SECOND_USER_ID);

    expect(mocks.doc).toHaveBeenNthCalledWith(
      1,
      mocks.db,
      COLLECTIONS.USERS,
      USER_ID,
      COLLECTIONS.HABIT_METADATA,
      DOCUMENTS.HABIT_CONSISTENCY,
    );

    expect(mocks.doc).toHaveBeenNthCalledWith(
      2,
      mocks.db,
      COLLECTIONS.USERS,
      SECOND_USER_ID,
      COLLECTIONS.HABIT_METADATA,
      DOCUMENTS.HABIT_CONSISTENCY,
    );
  });

  it("supports alternating requests between accounts", () => {
    const first =
      habitConsistencyDocument(USER_ID);

    const second =
      habitConsistencyDocument(SECOND_USER_ID);

    const third =
      habitConsistencyDocument(USER_ID);

    expect(first.path).toBe(third.path);

    expect(second.path).not.toBe(third.path);

    expect(mocks.doc).toHaveBeenCalledTimes(3);
  });
});

/* =========================================================
   Invalid Account Identifiers
========================================================= */

describe("Habit consistency reference identifier validation", () => {
  it.each([
    "",
    " ",
    "\t",
    "\n",
    "   ",
    "user/another-user",
    "user/habitMetadata/consistency",
    "/",
  ])(
    "rejects invalid account identifier %j",
    (userId) => {
      expect(() =>
        habitConsistencyDocument(userId),
      ).toThrow();

      expect(mocks.doc).not.toHaveBeenCalled();
    },
  );

  it.each([
    undefined,
    null,
    42,
    true,
    false,
    {},
    [],
  ].map((value) => [value]))(
    "rejects invalid runtime account identifier %j",
    (userId) => {
      expect(() =>
        habitConsistencyDocument(
          userId as unknown as string,
        ),
      ).toThrow();

      expect(mocks.doc).not.toHaveBeenCalled();
    },
  );

  it("remains usable after rejecting an invalid identifier", () => {
    expect(() =>
      habitConsistencyDocument(""),
    ).toThrow();

    const reference =
      habitConsistencyDocument(USER_ID);

    expect(reference.path).toBe(EXPECTED_PATH);

    expect(mocks.doc).toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Failure Propagation
========================================================= */

describe("Habit consistency reference failure propagation", () => {
  it("propagates Firebase reference construction errors", () => {
    const error = new Error(
      "Firestore reference construction failed.",
    );

    mocks.doc.mockImplementationOnce(() => {
      throw error;
    });

    expect(() =>
      habitConsistencyDocument(USER_ID),
    ).toThrow(error);
  });

  it("does not retry failed reference construction", () => {
    mocks.doc.mockImplementationOnce(() => {
      throw new Error("Reference construction failed.");
    });

    expect(() =>
      habitConsistencyDocument(USER_ID),
    ).toThrow();

    expect(mocks.doc).toHaveBeenCalledTimes(1);
  });

  it("supports a subsequent request after a construction failure", () => {
    mocks.doc.mockImplementationOnce(() => {
      throw new Error("Reference construction failed.");
    });

    expect(() =>
      habitConsistencyDocument(USER_ID),
    ).toThrow();

    const reference =
      habitConsistencyDocument(USER_ID);

    expect(reference.path).toBe(EXPECTED_PATH);

    expect(mocks.doc).toHaveBeenCalledTimes(2);
  });
});