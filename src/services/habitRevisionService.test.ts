import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("@/lib/firebase/client", () => ({
  db: {},
}));

import {
  assertCompleteHabitRevisionHistory,
  HabitRevisionIntegrityError,
  HabitRevisionReadConflictError,
} from "./habitRevisionService";

import {
  createTestHabit,
  createTestHabitRevision,
} from "@/features/habits/testing/fixtures";

/* =========================================================
   Valid revision histories
========================================================= */

describe("Complete habit revision histories", () => {
  it("accepts a valid initial revision", () => {
    const habit = createTestHabit();

    const revision = createTestHabitRevision();

    expect(
      assertCompleteHabitRevisionHistory(
        habit,
        [revision]
      )
    ).toEqual([revision]);
  });

  it("accepts multiple sequential revisions", () => {
    const first = createTestHabitRevision();

    const second = createTestHabitRevision({
      id: "revision-002",
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
      name: "Updated Habit",
    });

    const habit = createTestHabit({
      currentRevisionId: second.id,
      name: second.name,
      version: 2,
    });

    expect(
      assertCompleteHabitRevisionHistory(
        habit,
        [first, second]
      )
    ).toEqual([first, second]);
  });

  it("accepts unordered revision histories", () => {
    const first = createTestHabitRevision();

    const second = createTestHabitRevision({
      id: "revision-002",
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
    });

    const habit = createTestHabit({
      currentRevisionId: second.id,
      version: 2,
    });

    expect(
      assertCompleteHabitRevisionHistory(
        habit,
        [second, first]
      )
    ).toEqual([first, second]);
  });

  it("accepts multiple revisions with the same effective date", () => {
    const first = createTestHabitRevision();

    const second = createTestHabitRevision({
      id: "revision-002",
      revisionNumber: 2,
      effectiveFrom: first.effectiveFrom,
      name: "Renamed Habit",
    });

    const habit = createTestHabit({
      currentRevisionId: second.id,
      name: second.name,
      version: 2,
    });

    expect(
      assertCompleteHabitRevisionHistory(
        habit,
        [second, first]
      )
    ).toEqual([first, second]);
  });

  it("accepts future-effective revisions", () => {
    const first = createTestHabitRevision();

    const future = createTestHabitRevision({
      id: "revision-future",
      revisionNumber: 2,
      effectiveFrom: "2027-01-01",
      tracking: {
        type: "duration",
        target: 45,
      },
    });

    const habit = createTestHabit({
      currentRevisionId: future.id,
      tracking: future.tracking,
      version: 2,
    });

    expect(
      assertCompleteHabitRevisionHistory(
        habit,
        [first, future]
      )
    ).toEqual([first, future]);
  });

  it("does not mutate the supplied revision array", () => {
    const first = createTestHabitRevision();

    const second = createTestHabitRevision({
      id: "revision-002",
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
    });

    const habit = createTestHabit({
      currentRevisionId: second.id,
      version: 2,
    });

    const revisions = [second, first];

    assertCompleteHabitRevisionHistory(
      habit,
      revisions
    );

    expect(revisions).toEqual([
      second,
      first,
    ]);
  });
});

/* =========================================================
   Missing revision detection
========================================================= */

describe("Missing habit revisions", () => {
  it("rejects empty revision histories", () => {
    expect(() =>
      assertCompleteHabitRevisionHistory(
        createTestHabit(),
        []
      )
    ).toThrow(HabitRevisionIntegrityError);
  });

  it("rejects histories missing revision one", () => {
    const revision = createTestHabitRevision({
      revisionNumber: 2,
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        createTestHabit(),
        [revision]
      )
    ).toThrow(/missing revision 1/i);
  });

  it("rejects gaps between revision numbers", () => {
    const first = createTestHabitRevision();

    const third = createTestHabitRevision({
      id: "revision-003",
      revisionNumber: 3,
      effectiveFrom: "2026-12-03",
    });

    const habit = createTestHabit({
      currentRevisionId: third.id,
      version: 3,
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        habit,
        [first, third]
      )
    ).toThrow(/missing revision 2/i);
  });

  it("rejects histories missing the referenced latest revision", () => {
    const habit = createTestHabit({
      currentRevisionId: "missing-revision",
      version: 2,
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        habit,
        [createTestHabitRevision()]
      )
    ).toThrow(HabitRevisionIntegrityError);
  });
});

/* =========================================================
   Revision identity and ownership
========================================================= */

describe("Revision ownership and identity", () => {
  it("rejects revisions belonging to another user", () => {
    const revision = createTestHabitRevision({
      userId: "another-user",
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        createTestHabit(),
        [revision]
      )
    ).toThrow(HabitRevisionIntegrityError);
  });

  it("rejects revisions belonging to another habit", () => {
    const revision = createTestHabitRevision({
      habitId: "another-habit",
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        createTestHabit(),
        [revision]
      )
    ).toThrow(HabitRevisionIntegrityError);
  });

  it("rejects duplicate revision identifiers", () => {
    const first = createTestHabitRevision();

    const second = createTestHabitRevision({
      id: first.id,
      revisionNumber: 2,
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        createTestHabit(),
        [first, second]
      )
    ).toThrow(HabitRevisionIntegrityError);
  });

  it("rejects duplicate revision numbers", () => {
    const first = createTestHabitRevision();

    const second = createTestHabitRevision({
      id: "revision-duplicate",
      revisionNumber: 1,
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        createTestHabit(),
        [first, second]
      )
    ).toThrow(HabitRevisionIntegrityError);
  });

  it("rejects a habit pointing to an older revision", () => {
    const first = createTestHabitRevision();

    const second = createTestHabitRevision({
      id: "revision-002",
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        createTestHabit(),
        [first, second]
      )
    ).toThrow(/latest saved revision/i);
  });
});

/* =========================================================
   Historical date integrity
========================================================= */

describe("Revision effective date integrity", () => {
  it("rejects an initial revision effective after the habit starts", () => {
    const revision = createTestHabitRevision({
      effectiveFrom: "2026-12-01",
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        createTestHabit(),
        [revision]
      )
    ).toThrow(HabitRevisionIntegrityError);
  });

  it("rejects revisions with a different original start date", () => {
    const revision = createTestHabitRevision({
      startDate: "2026-11-29",
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        createTestHabit(),
        [revision]
      )
    ).toThrow(HabitRevisionIntegrityError);
  });

  it("rejects later revisions effective before the habit starts", () => {
    const first = createTestHabitRevision();

    const second = {
      ...first,
      id: "revision-002",
      revisionNumber: 2,
      effectiveFrom: "2026-11-29",
    };

    const habit = createTestHabit({
      currentRevisionId: second.id,
      version: 2,
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        habit,
        [first, second]
      )
    ).toThrow(HabitRevisionIntegrityError);
  });
});

/* =========================================================
   Configuration consistency
========================================================= */

describe("Latest saved revision consistency", () => {
  it("rejects mismatched habit names", () => {
    const habit = createTestHabit({
      name: "Different Habit",
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        habit,
        [createTestHabitRevision()]
      )
    ).toThrow(/configuration does not match/i);
  });

  it("rejects mismatched descriptions", () => {
    const habit = createTestHabit({
      description: "Different description.",
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        habit,
        [createTestHabitRevision()]
      )
    ).toThrow(HabitRevisionIntegrityError);
  });

  it("rejects mismatched categories", () => {
    const habit = createTestHabit({
      category: "personal-growth",
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        habit,
        [createTestHabitRevision()]
      )
    ).toThrow(HabitRevisionIntegrityError);
  });

  it("rejects mismatched colors", () => {
    const habit = createTestHabit({
      color: "purple",
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        habit,
        [createTestHabitRevision()]
      )
    ).toThrow(HabitRevisionIntegrityError);
  });

  it("rejects mismatched tracking configurations", () => {
    const habit = createTestHabit({
      tracking: {
        type: "duration",
        target: 30,
      },
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        habit,
        [createTestHabitRevision()]
      )
    ).toThrow(HabitRevisionIntegrityError);
  });

  it("rejects mismatched tracking targets", () => {
    const habit = createTestHabit({
      tracking: {
        type: "quantity",
        target: 20,
        unit: "pages",
      },
    });

    const revision = createTestHabitRevision({
      tracking: {
        type: "quantity",
        target: 10,
        unit: "pages",
      },
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        habit,
        [revision]
      )
    ).toThrow(HabitRevisionIntegrityError);
  });

  it("rejects mismatched recurrence configurations", () => {
    const habit = createTestHabit({
      recurrence: {
        type: "selected-days",
        days: ["monday", "friday"],
      },
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        habit,
        [createTestHabitRevision()]
      )
    ).toThrow(HabitRevisionIntegrityError);
  });

  it("rejects mismatched ending dates", () => {
    const habit = createTestHabit({
      endDate: "2026-12-31",
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        habit,
        [createTestHabitRevision()]
      )
    ).toThrow(HabitRevisionIntegrityError);
  });

  it("rejects mismatched timezones", () => {
    const habit = createTestHabit({
      timezone: "America/Chicago",
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        habit,
        [createTestHabitRevision()]
      )
    ).toThrow(HabitRevisionIntegrityError);
  });

  it("rejects mismatched lifecycle statuses", () => {
    const habit = createTestHabit({
      status: "paused",
    });

    expect(() =>
      assertCompleteHabitRevisionHistory(
        habit,
        [createTestHabitRevision()]
      )
    ).toThrow(HabitRevisionIntegrityError);
  });

  it("accepts matching paused configurations", () => {
    const first = createTestHabitRevision();

    const paused = createTestHabitRevision({
      id: "revision-paused",
      revisionNumber: 2,
      effectiveFrom: "2026-12-04",
      status: "paused",
    });

    const habit = createTestHabit({
      status: "paused",
      currentRevisionId: paused.id,
      version: 2,
    });

    expect(
      assertCompleteHabitRevisionHistory(
        habit,
        [first, paused]
      )
    ).toEqual([first, paused]);
  });

  it("accepts matching archived configurations", () => {
    const first = createTestHabitRevision();

    const archived = createTestHabitRevision({
      id: "revision-archived",
      revisionNumber: 2,
      effectiveFrom: "2026-12-04",
      status: "archived",
    });

    const habit = createTestHabit({
      status: "archived",
      currentRevisionId: archived.id,
      version: 2,
    });

    expect(
      assertCompleteHabitRevisionHistory(
        habit,
        [first, archived]
      )
    ).toEqual([first, archived]);
  });

  it("accepts equivalent weekday configurations in different orders", () => {
    const habit = createTestHabit({
      recurrence: {
        type: "selected-days",
        days: ["monday", "friday"],
      },
    });

    const revision = createTestHabitRevision({
      recurrence: {
        type: "selected-days",
        days: ["friday", "monday"],
      },
    });

    expect(
      assertCompleteHabitRevisionHistory(
        habit,
        [revision]
      )
    ).toEqual([revision]);
  });
});

/* =========================================================
   Service error contracts
========================================================= */

describe("Habit revision service errors", () => {
  it("provides a recognizable integrity error", () => {
    const error = new HabitRevisionIntegrityError(
      "Invalid revision history."
    );

    expect(error).toBeInstanceOf(Error);

    expect(error.name).toBe(
      "HabitRevisionIntegrityError"
    );

    expect(error.message).toBe(
      "Invalid revision history."
    );
  });

  it("provides a recognizable concurrent read error", () => {
    const error =
      new HabitRevisionReadConflictError();

    expect(error).toBeInstanceOf(Error);

    expect(error.name).toBe(
      "HabitRevisionReadConflictError"
    );

    expect(error.message).toContain(
      "Please try again."
    );
  });

  it("distinguishes integrity failures from concurrent changes", () => {
    const integrityError =
      new HabitRevisionIntegrityError(
        "Invalid history."
      );

    const conflictError =
      new HabitRevisionReadConflictError();

    expect(integrityError).not.toBeInstanceOf(
      HabitRevisionReadConflictError
    );

    expect(conflictError).not.toBeInstanceOf(
      HabitRevisionIntegrityError
    );
  });
});