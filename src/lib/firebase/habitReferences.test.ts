import {
  describe,
  expect,
  it,
  vi,
  afterAll,
} from "vitest";

import {
  habitsCollection,
  habitDocument,
  newHabitDocument,
  habitRevisionsCollection,
  habitRevisionDocument,
  newHabitRevisionDocument,
  habitRecordsCollection,
  habitRecordDocument,
  habitRecordForDateDocument,
  getHabitRecordId,
} from "./habitReferences";

/* =========================================================
   Isolated Firebase initialization

   No authentication or database requests are performed.
========================================================= */

vi.mock("./client", async () => {
  const { initializeApp } =
    await import("firebase/app");

  const { getFirestore } =
    await import("firebase/firestore");

  const app = initializeApp(
    {
      projectId: "demo-habit-reference-tests",
    },
    "habit-reference-tests"
  );

  return {
    app,
    db: getFirestore(app),
  };
});

afterAll(async () => {
  const { getApp, deleteApp } =
    await import("firebase/app");

  await deleteApp(
    getApp("habit-reference-tests")
  );
});

/* =========================================================
   Shared test identifiers
========================================================= */

const USER_ID = "test-user-001";
const HABIT_ID = "test-habit-001";
const REVISION_ID = "test-revision-001";
const DATE_KEY = "2026-12-04";

const RECORD_ID =
  `${HABIT_ID}_${DATE_KEY}`;

/* =========================================================
   Habit references
========================================================= */

describe("Habit collection references", () => {
  it("constructs the user-owned habit collection", () => {
    expect(
      habitsCollection(USER_ID).path
    ).toBe(
      `users/${USER_ID}/habits`
    );
  });

  it("constructs an individual habit document", () => {
    expect(
      habitDocument(
        USER_ID,
        HABIT_ID
      ).path
    ).toBe(
      `users/${USER_ID}/habits/${HABIT_ID}`
    );
  });

  it("generates a new habit identifier", () => {
    const reference =
      newHabitDocument(USER_ID);

    expect(reference.id).toHaveLength(20);

    expect(reference.parent.path).toBe(
      `users/${USER_ID}/habits`
    );
  });

  it("generates unique habit identifiers", () => {
    const first =
      newHabitDocument(USER_ID);

    const second =
      newHabitDocument(USER_ID);

    expect(first.id).not.toBe(second.id);
  });

  it("rejects invalid user identifiers", () => {
    expect(() =>
      habitsCollection("invalid/user")
    ).toThrow();
  });

  it("rejects invalid habit identifiers", () => {
    expect(() =>
      habitDocument(
        USER_ID,
        "invalid/habit"
      )
    ).toThrow();
  });
});

/* =========================================================
   Revision references
========================================================= */

describe("Habit revision references", () => {
  it("constructs the revision collection", () => {
    expect(
      habitRevisionsCollection(USER_ID).path
    ).toBe(
      `users/${USER_ID}/habitRevisions`
    );
  });

  it("constructs an individual revision document", () => {
    expect(
      habitRevisionDocument(
        USER_ID,
        REVISION_ID
      ).path
    ).toBe(
      `users/${USER_ID}/habitRevisions/${REVISION_ID}`
    );
  });

  it("generates a new revision identifier", () => {
    const reference =
      newHabitRevisionDocument(USER_ID);

    expect(reference.id).toHaveLength(20);

    expect(reference.parent.path).toBe(
      `users/${USER_ID}/habitRevisions`
    );
  });

  it("generates unique revision identifiers", () => {
    const first =
      newHabitRevisionDocument(USER_ID);

    const second =
      newHabitRevisionDocument(USER_ID);

    expect(first.id).not.toBe(second.id);
  });

  it("rejects invalid user identifiers", () => {
    expect(() =>
      habitRevisionsCollection("")
    ).toThrow();
  });

  it("rejects invalid revision identifiers", () => {
    expect(() =>
      habitRevisionDocument(
        USER_ID,
        "invalid/revision"
      )
    ).toThrow();
  });
});

/* =========================================================
   Deterministic record identifiers
========================================================= */

describe("Habit record identifiers", () => {
  it("combines a habit identifier and calendar date", () => {
    expect(
      getHabitRecordId(
        HABIT_ID,
        DATE_KEY
      )
    ).toBe(RECORD_ID);
  });

  it("generates the same identifier for repeated calls", () => {
    expect(
      getHabitRecordId(
        HABIT_ID,
        DATE_KEY
      )
    ).toBe(
      getHabitRecordId(
        HABIT_ID,
        DATE_KEY
      )
    );
  });

  it("generates different identifiers for different habits", () => {
    expect(
      getHabitRecordId(
        HABIT_ID,
        DATE_KEY
      )
    ).not.toBe(
      getHabitRecordId(
        "different-habit",
        DATE_KEY
      )
    );
  });

  it("generates different identifiers for different dates", () => {
    expect(
      getHabitRecordId(
        HABIT_ID,
        DATE_KEY
      )
    ).not.toBe(
      getHabitRecordId(
        HABIT_ID,
        "2026-12-05"
      )
    );
  });

  it("supports habit identifiers containing underscores", () => {
    expect(
      getHabitRecordId(
        "my_custom_habit",
        DATE_KEY
      )
    ).toBe(
      "my_custom_habit_2026-12-04"
    );
  });

  it("supports valid leap-year dates", () => {
    expect(
      getHabitRecordId(
        HABIT_ID,
        "2028-02-29"
      )
    ).toBe(
      `${HABIT_ID}_2028-02-29`
    );
  });

  it.each([
    "",
    ".",
    "..",
    "invalid/habit",
  ])(
    "rejects invalid habit identifier %s",
    (habitId) => {
      expect(() =>
        getHabitRecordId(
          habitId,
          DATE_KEY
        )
      ).toThrow();
    }
  );

  it.each([
    "",
    "2026-02-29",
    "2026-13-01",
    "2026-12-32",
    "2026-1-1",
    "2026-12-04T10:00:00Z",
  ])(
    "rejects invalid calendar date %s",
    (dateKey) => {
      expect(() =>
        getHabitRecordId(
          HABIT_ID,
          dateKey
        )
      ).toThrow();
    }
  );

  it("supports the maximum compatible habit identifier length", () => {
    const habitId = "a".repeat(139);

    expect(
      getHabitRecordId(
        habitId,
        DATE_KEY
      )
    ).toHaveLength(150);
  });

  it("rejects identifiers exceeding the combined length limit", () => {
    const habitId = "a".repeat(140);

    expect(() =>
      getHabitRecordId(
        habitId,
        DATE_KEY
      )
    ).toThrow();
  });
});

/* =========================================================
   Record document references
========================================================= */

describe("Habit record references", () => {
  it("constructs the user-owned record collection", () => {
    expect(
      habitRecordsCollection(USER_ID).path
    ).toBe(
      `users/${USER_ID}/habitRecords`
    );
  });

  it("constructs an individual record document", () => {
    expect(
      habitRecordDocument(
        USER_ID,
        RECORD_ID
      ).path
    ).toBe(
      `users/${USER_ID}/habitRecords/${RECORD_ID}`
    );
  });

  it("constructs deterministic daily record references", () => {
    const reference =
      habitRecordForDateDocument(
        USER_ID,
        HABIT_ID,
        DATE_KEY
      );

    expect(reference.id).toBe(RECORD_ID);

    expect(reference.path).toBe(
      `users/${USER_ID}/habitRecords/${RECORD_ID}`
    );
  });

  it("resolves repeated daily references to the same path", () => {
    const first =
      habitRecordForDateDocument(
        USER_ID,
        HABIT_ID,
        DATE_KEY
      );

    const second =
      habitRecordForDateDocument(
        USER_ID,
        HABIT_ID,
        DATE_KEY
      );

    expect(first.path).toBe(second.path);
  });

  it("isolates reference paths between users", () => {
    const first =
      habitRecordForDateDocument(
        USER_ID,
        HABIT_ID,
        DATE_KEY
      );

    const second =
      habitRecordForDateDocument(
        "different-user",
        HABIT_ID,
        DATE_KEY
      );

    expect(first.id).toBe(second.id);
    expect(first.path).not.toBe(second.path);
  });

  it("rejects invalid record identifiers", () => {
    expect(() =>
      habitRecordDocument(
        USER_ID,
        "invalid/record"
      )
    ).toThrow();
  });

  it("rejects invalid user identifiers", () => {
    expect(() =>
      habitRecordsCollection("invalid/user")
    ).toThrow();
  });

  it("rejects invalid dates in daily references", () => {
    expect(() =>
      habitRecordForDateDocument(
        USER_ID,
        HABIT_ID,
        "2026-02-30"
      )
    ).toThrow();
  });
});