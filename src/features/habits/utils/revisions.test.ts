import { describe, expect, it } from "vitest";

import {
  compareHabitRevisions,
  sortHabitRevisions,
  validateHabitRevisionHistory,
  getHabitRevisionById,
  getHabitRevisionForDate,
  getLatestHabitRevision,
  getCurrentHabitRevision,
  getHistoricalHabitEligibility,
  resolveHistoricalHabitDates,
  getHistoricalEligibleHabitDates,
  extractHabitConfiguration,
  hasHabitTrackingChanged,
  hasHabitRecurrenceChanged,
  getHabitConfigurationChanges,
  getInitialHabitRevisionDate,
  getHabitStructuralRevisionDate,
  getNextHabitRevisionNumber,
  createHabitRevisionSnapshot,
} from "./revisions";

import {
  createTestHabit,
  createTestHabitConfiguration,
  createTestHabitRevision,
  createQuantityHabitFixture,
  createWeeklyFrequencyHabitFixture,
  createWeeklyTotalHabitFixture,
  TEST_TIMESTAMP,
  TEST_REVISION_ID,
} from "../testing/fixtures";

/* =========================================================
   Revision ordering
========================================================= */

describe("Habit revision ordering", () => {
  const first = createTestHabitRevision();

  const second = createTestHabitRevision({
    id: "revision-002",
    effectiveFrom: "2026-12-02",
    revisionNumber: 2,
  });

  const third = createTestHabitRevision({
    id: "revision-003",
    effectiveFrom: "2026-12-04",
    revisionNumber: 3,
  });

  it("orders earlier effective dates first", () => {
    expect(
      compareHabitRevisions(first, second)
    ).toBeLessThan(0);
  });

  it("orders later effective dates last", () => {
    expect(
      compareHabitRevisions(third, first)
    ).toBeGreaterThan(0);
  });

  it("uses revision numbers to resolve identical effective dates", () => {
    const newer = createTestHabitRevision({
      id: "revision-newer",
      effectiveFrom: first.effectiveFrom,
      revisionNumber: 2,
    });

    expect(
      compareHabitRevisions(first, newer)
    ).toBeLessThan(0);
  });

  it("returns zero when comparing identical revisions", () => {
    expect(
      compareHabitRevisions(first, first)
    ).toBe(0);
  });

  it("sorts unordered revision histories", () => {
    expect(
      sortHabitRevisions([
        third,
        first,
        second,
      ]).map((revision) => revision.id)
    ).toEqual([
      first.id,
      second.id,
      third.id,
    ]);
  });

  it("does not mutate the original revision array", () => {
    const revisions = [
      third,
      first,
      second,
    ];

    sortHabitRevisions(revisions);

    expect(revisions).toEqual([
      third,
      first,
      second,
    ]);
  });
});

/* =========================================================
   Revision history validation
========================================================= */

describe("Habit revision history validation", () => {
  const habit = createTestHabit();

  const revision = createTestHabitRevision();

  it("accepts a valid revision history", () => {
    expect(() =>
      validateHabitRevisionHistory(
        habit,
        [revision]
      )
    ).not.toThrow();
  });

  it("rejects revisions belonging to another habit", () => {
    const unrelated = createTestHabitRevision({
      habitId: "another-habit",
    });

    expect(() =>
      validateHabitRevisionHistory(
        habit,
        [unrelated]
      )
    ).toThrow();
  });

  it("rejects revisions belonging to another user", () => {
    const unrelated = createTestHabitRevision({
      userId: "another-user",
    });

    expect(() =>
      validateHabitRevisionHistory(
        habit,
        [unrelated]
      )
    ).toThrow();
  });

  it("rejects changes to the original starting date", () => {
    const invalid = createTestHabitRevision({
      startDate: "2026-11-29",
    });

    expect(() =>
      validateHabitRevisionHistory(
        habit,
        [invalid]
      )
    ).toThrow();
  });

  it("rejects duplicate revision identifiers", () => {
    const duplicate = createTestHabitRevision({
      id: revision.id,
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
    });

    expect(() =>
      validateHabitRevisionHistory(
        habit,
        [revision, duplicate]
      )
    ).toThrow();
  });

  it("rejects duplicate revision numbers", () => {
    const duplicate = createTestHabitRevision({
      id: "revision-duplicate",
      revisionNumber: revision.revisionNumber,
      effectiveFrom: "2026-12-02",
    });

    expect(() =>
      validateHabitRevisionHistory(
        habit,
        [revision, duplicate]
      )
    ).toThrow();
  });
});

/* =========================================================
   Revision lookup
========================================================= */

describe("Habit revision lookup", () => {
  const first = createTestHabitRevision();

  const second = createTestHabitRevision({
    id: "revision-002",
    name: "Updated Habit",
    effectiveFrom: "2026-12-02",
    revisionNumber: 2,
  });

  const third = createTestHabitRevision({
    id: "revision-003",
    name: "Future Habit",
    effectiveFrom: "2026-12-10",
    revisionNumber: 3,
  });

  const revisions = [
    third,
    first,
    second,
  ];

  it("finds a revision by its identifier", () => {
    expect(
      getHabitRevisionById(
        revisions,
        second.id
      )
    ).toEqual(second);
  });

  it("returns null for unknown identifiers", () => {
    expect(
      getHabitRevisionById(
        revisions,
        "missing-revision"
      )
    ).toBeNull();
  });

  it("returns null before the first revision", () => {
    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-11-29"
      )
    ).toBeNull();
  });

  it("resolves the initial effective date", () => {
    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-11-30"
      )
    ).toEqual(first);
  });

  it("preserves the original configuration before an update", () => {
    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-01"
      )
    ).toEqual(first);
  });

  it("applies an update on its effective date", () => {
    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-02"
      )
    ).toEqual(second);
  });

  it("does not apply future revisions prematurely", () => {
    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-04"
      )
    ).toEqual(second);
  });

  it("applies future revisions when their effective date arrives", () => {
    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-10"
      )
    ).toEqual(third);
  });

  it("resolves identical effective dates using the highest revision number", () => {
    const replacement = createTestHabitRevision({
      id: "revision-replacement",
      effectiveFrom: second.effectiveFrom,
      revisionNumber: 4,
    });

    expect(
      getHabitRevisionForDate(
        [...revisions, replacement],
        "2026-12-04"
      )
    ).toEqual(replacement);
  });

  it("returns the latest created revision", () => {
    expect(
      getLatestHabitRevision(revisions)
    ).toEqual(third);
  });

  it("distinguishes the latest revision from the currently effective revision", () => {
    expect(
      getCurrentHabitRevision(
        revisions,
        "2026-12-04"
      )
    ).toEqual(second);

    expect(
      getLatestHabitRevision(revisions)
    ).toEqual(third);
  });

  it("handles empty revision histories", () => {
    expect(
      getLatestHabitRevision([])
    ).toBeNull();

    expect(
      getHabitRevisionForDate(
        [],
        "2026-12-04"
      )
    ).toBeNull();
  });
});

/* =========================================================
   Historical tracking configurations
========================================================= */

describe("Historical habit tracking configurations", () => {
  const { revision: original } =
    createQuantityHabitFixture(10, "pages");

  const updated = createTestHabitRevision({
    ...original,
    id: "revision-target-update",
    revisionNumber: 2,
    effectiveFrom: "2026-12-03",
    tracking: {
      type: "quantity",
      target: 20,
      unit: "pages",
    },
  });

  const revisions = [
    original,
    updated,
  ];

  it("preserves the original target for historical dates", () => {
    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-02"
      )?.tracking
    ).toEqual({
      type: "quantity",
      target: 10,
      unit: "pages",
    });
  });

  it("uses the new target after its effective date", () => {
    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-03"
      )?.tracking
    ).toEqual({
      type: "quantity",
      target: 20,
      unit: "pages",
    });
  });

  it("does not mutate the original historical configuration", () => {
    expect(original.tracking).toEqual({
      type: "quantity",
      target: 10,
      unit: "pages",
    });
  });
});

/* =========================================================
   Historical lifecycle eligibility
========================================================= */

describe("Historical habit lifecycle eligibility", () => {
  const active = createTestHabitRevision();

  const paused = createTestHabitRevision({
    id: "revision-paused",
    revisionNumber: 2,
    effectiveFrom: "2026-12-02",
    status: "paused",
  });

  const resumed = createTestHabitRevision({
    id: "revision-resumed",
    revisionNumber: 3,
    effectiveFrom: "2026-12-04",
    status: "active",
  });

  const archived = createTestHabitRevision({
    id: "revision-archived",
    revisionNumber: 4,
    effectiveFrom: "2026-12-06",
    status: "archived",
  });

  const revisions = [
    active,
    paused,
    resumed,
    archived,
  ];

  it("includes dates before a habit is paused", () => {
    expect(
      getHistoricalHabitEligibility(
        revisions,
        "2026-12-01"
      )
    ).toEqual({
      eligible: true,
      reason: "eligible",
      revision: active,
    });
  });

  it("excludes the first paused date", () => {
    expect(
      getHistoricalHabitEligibility(
        revisions,
        "2026-12-02"
      )
    ).toEqual({
      eligible: false,
      reason: "paused",
      revision: paused,
    });
  });

  it("excludes subsequent paused dates", () => {
    expect(
      getHistoricalHabitEligibility(
        revisions,
        "2026-12-03"
      ).eligible
    ).toBe(false);
  });

  it("restores eligibility when the habit resumes", () => {
    expect(
      getHistoricalHabitEligibility(
        revisions,
        "2026-12-04"
      )
    ).toEqual({
      eligible: true,
      reason: "eligible",
      revision: resumed,
    });
  });

  it("excludes archived dates", () => {
    expect(
      getHistoricalHabitEligibility(
        revisions,
        "2026-12-06"
      )
    ).toEqual({
      eligible: false,
      reason: "archived",
      revision: archived,
    });
  });

  it("preserves historical eligibility after archiving", () => {
    expect(
      getHistoricalHabitEligibility(
        revisions,
        "2026-12-01"
      ).eligible
    ).toBe(true);
  });

  it("excludes dates without an effective revision", () => {
    expect(
      getHistoricalHabitEligibility(
        revisions,
        "2026-11-29"
      )
    ).toEqual({
      eligible: false,
      reason: "before-revision",
      revision: null,
    });
  });

  it("excludes future dates when today is supplied", () => {
    expect(
      getHistoricalHabitEligibility(
        revisions,
        "2026-12-05",
        "2026-12-04"
      ).eligible
    ).toBe(false);
  });

  it("resolves every date in a historical range", () => {
    const dates = resolveHistoricalHabitDates(
      revisions,
      "2026-11-30",
      "2026-12-06"
    );

    expect(dates).toHaveLength(7);

    expect(
      dates.map((date) => ({
        dateKey: date.dateKey,
        eligible: date.eligible,
      }))
    ).toEqual([
      {
        dateKey: "2026-11-30",
        eligible: true,
      },
      {
        dateKey: "2026-12-01",
        eligible: true,
      },
      {
        dateKey: "2026-12-02",
        eligible: false,
      },
      {
        dateKey: "2026-12-03",
        eligible: false,
      },
      {
        dateKey: "2026-12-04",
        eligible: true,
      },
      {
        dateKey: "2026-12-05",
        eligible: true,
      },
      {
        dateKey: "2026-12-06",
        eligible: false,
      },
    ]);
  });

  it("returns only historically eligible dates", () => {
    const dates =
      getHistoricalEligibleHabitDates(
        revisions,
        "2026-11-30",
        "2026-12-06"
      );

    expect(dates).toHaveLength(4);
  });
});

/* =========================================================
   Historical recurrence changes
========================================================= */

describe("Historical habit recurrence changes", () => {
  const original = createTestHabitRevision();

  const updated = createTestHabitRevision({
    id: "revision-recurrence-update",
    revisionNumber: 2,
    effectiveFrom: "2026-12-02",
    recurrence: {
      type: "selected-days",
      days: [
        "monday",
        "wednesday",
        "friday",
      ],
    },
  });

  const revisions = [
    original,
    updated,
  ];

  it("preserves daily eligibility before a recurrence change", () => {
    expect(
      getHistoricalHabitEligibility(
        revisions,
        "2026-12-01"
      ).eligible
    ).toBe(true);
  });

  it("includes scheduled days under the new recurrence", () => {
    expect(
      getHistoricalHabitEligibility(
        revisions,
        "2026-12-02"
      ).eligible
    ).toBe(true);
  });

  it("excludes unscheduled days under the new recurrence", () => {
    expect(
      getHistoricalHabitEligibility(
        revisions,
        "2026-12-03"
      ).eligible
    ).toBe(false);
  });
});

/* =========================================================
   Configuration extraction
========================================================= */

describe("Habit configuration extraction", () => {
  it("extracts configuration without entity metadata", () => {
    const habit = createTestHabit();

    const configuration =
      extractHabitConfiguration(habit);

    expect(configuration).toEqual(
      createTestHabitConfiguration()
    );

    expect(configuration).not.toHaveProperty("id");

    expect(configuration).not.toHaveProperty("userId");

    expect(configuration).not.toHaveProperty("version");

    expect(configuration).not.toHaveProperty("status");

    expect(configuration).not.toHaveProperty(
      "currentRevisionId"
    );
  });

  it("extracts configuration from historical revisions", () => {
    const revision = createTestHabitRevision();

    const configuration =
      extractHabitConfiguration(revision);

    expect(configuration).toEqual(
      createTestHabitConfiguration()
    );

    expect(configuration).not.toHaveProperty(
      "effectiveFrom"
    );

    expect(configuration).not.toHaveProperty(
      "revisionNumber"
    );
  });
});

/* =========================================================
   Tracking change detection
========================================================= */

describe("Habit tracking change detection", () => {
  const original = createTestHabitConfiguration();

  it("detects no change for identical tracking configurations", () => {
    expect(
      hasHabitTrackingChanged(
        original,
        createTestHabitConfiguration()
      )
    ).toBe(false);
  });

  it("detects a tracking method change", () => {
    const updated = createTestHabitConfiguration({
      tracking: {
        type: "duration",
        target: 30,
      },
    });

    expect(
      hasHabitTrackingChanged(
        original,
        updated
      )
    ).toBe(true);
  });

  it("detects a quantity target change", () => {
    const first = createTestHabitConfiguration({
      tracking: {
        type: "quantity",
        target: 10,
        unit: "pages",
      },
    });

    const second = createTestHabitConfiguration({
      tracking: {
        type: "quantity",
        target: 20,
        unit: "pages",
      },
    });

    expect(
      hasHabitTrackingChanged(first, second)
    ).toBe(true);
  });

  it("detects measurement unit changes", () => {
    const first = createTestHabitConfiguration({
      tracking: {
        type: "quantity",
        target: 10,
        unit: "pages",
      },
    });

    const second = createTestHabitConfiguration({
      tracking: {
        type: "quantity",
        target: 10,
        unit: "chapters",
      },
    });

    expect(
      hasHabitTrackingChanged(first, second)
    ).toBe(true);
  });

  it("detects duration target changes", () => {
    const first = createTestHabitConfiguration({
      tracking: {
        type: "duration",
        target: 30,
      },
    });

    const second = createTestHabitConfiguration({
      tracking: {
        type: "duration",
        target: 45,
      },
    });

    expect(
      hasHabitTrackingChanged(first, second)
    ).toBe(true);
  });

  it("detects limit target changes", () => {
    const first = createTestHabitConfiguration({
      tracking: {
        type: "limit",
        target: 5,
        unit: "items",
      },
    });

    const second = createTestHabitConfiguration({
      tracking: {
        type: "limit",
        target: 0,
        unit: "items",
      },
    });

    expect(
      hasHabitTrackingChanged(first, second)
    ).toBe(true);
  });

  it("ignores presentation changes", () => {
    const updated = createTestHabitConfiguration({
      name: "Renamed Habit",
      color: "purple",
    });

    expect(
      hasHabitTrackingChanged(
        original,
        updated
      )
    ).toBe(false);
  });
});

/* =========================================================
   Recurrence change detection
========================================================= */

describe("Habit recurrence change detection", () => {
  it("detects no change for identical daily recurrence", () => {
    expect(
      hasHabitRecurrenceChanged(
        createTestHabitConfiguration(),
        createTestHabitConfiguration()
      )
    ).toBe(false);
  });

  it("detects a recurrence method change", () => {
    const original = createTestHabitConfiguration();

    const updated = createTestHabitConfiguration({
      recurrence: {
        type: "selected-days",
        days: ["monday", "friday"],
      },
    });

    expect(
      hasHabitRecurrenceChanged(
        original,
        updated
      )
    ).toBe(true);
  });

  it("detects changes to scheduled weekdays", () => {
    const original = createTestHabitConfiguration({
      recurrence: {
        type: "selected-days",
        days: ["monday", "friday"],
      },
    });

    const updated = createTestHabitConfiguration({
      recurrence: {
        type: "selected-days",
        days: ["monday", "wednesday"],
      },
    });

    expect(
      hasHabitRecurrenceChanged(
        original,
        updated
      )
    ).toBe(true);
  });

  it("ignores changes to weekday array ordering", () => {
    const original = createTestHabitConfiguration({
      recurrence: {
        type: "selected-days",
        days: ["monday", "friday"],
      },
    });

    const updated = createTestHabitConfiguration({
      recurrence: {
        type: "selected-days",
        days: ["friday", "monday"],
      },
    });

    expect(
      hasHabitRecurrenceChanged(
        original,
        updated
      )
    ).toBe(false);
  });

  it("detects weekly frequency target changes", () => {
    const first =
      createWeeklyFrequencyHabitFixture(3);

    const second =
      createWeeklyFrequencyHabitFixture(5);

    expect(
      hasHabitRecurrenceChanged(
        first.habit,
        second.habit
      )
    ).toBe(true);
  });

  it("detects changes to weekly boundaries", () => {
    const first =
      createWeeklyTotalHabitFixture();

    const second =
      createWeeklyTotalHabitFixture(150, {
        recurrence: {
          type: "weekly-total",
          weekStartsOn: "sunday",
        },
      });

    expect(
      hasHabitRecurrenceChanged(
        first.habit,
        second.habit
      )
    ).toBe(true);
  });
});

/* =========================================================
   Configuration change classification
========================================================= */

describe("Habit configuration change classification", () => {
  const original = createTestHabitConfiguration();

  it("detects no changes between identical configurations", () => {
    const changes = getHabitConfigurationChanges(
      original,
      createTestHabitConfiguration(),
      "active",
      "active"
    );

    expect(changes.any).toBe(false);

    expect(changes.structural).toBe(false);
  });

  it("classifies presentation changes as nonstructural", () => {
    const updated = createTestHabitConfiguration({
      name: "Renamed Habit",
      description: "Updated description.",
      color: "purple",
      icon: "heart",
    });

    const changes = getHabitConfigurationChanges(
      original,
      updated,
      "active",
      "active"
    );

    expect(changes.presentation).toBe(true);

    expect(changes.structural).toBe(false);

    expect(changes.any).toBe(true);
  });

  it("classifies tracking changes as structural", () => {
    const updated = createTestHabitConfiguration({
      tracking: {
        type: "duration",
        target: 30,
      },
    });

    const changes = getHabitConfigurationChanges(
      original,
      updated,
      "active",
      "active"
    );

    expect(changes.tracking).toBe(true);

    expect(changes.structural).toBe(true);
  });

  it("classifies recurrence changes as structural", () => {
    const updated = createTestHabitConfiguration({
      recurrence: {
        type: "selected-days",
        days: ["monday"],
      },
    });

    const changes = getHabitConfigurationChanges(
      original,
      updated,
      "active",
      "active"
    );

    expect(changes.recurrence).toBe(true);

    expect(changes.structural).toBe(true);
  });

  it("detects lifespan changes", () => {
    const updated = createTestHabitConfiguration({
      endDate: "2026-12-31",
    });

    const changes = getHabitConfigurationChanges(
      original,
      updated,
      "active",
      "active"
    );

    expect(changes.lifespan).toBe(true);

    expect(changes.any).toBe(true);
  });

  it("detects timezone changes", () => {
    const updated = createTestHabitConfiguration({
      timezone: "America/Chicago",
    });

    const changes = getHabitConfigurationChanges(
      original,
      updated,
      "active",
      "active"
    );

    expect(changes.timezone).toBe(true);

    expect(changes.structural).toBe(true);
  });

  it("detects lifecycle status changes", () => {
    const changes = getHabitConfigurationChanges(
      original,
      original,
      "active",
      "paused"
    );

    expect(changes.status).toBe(true);

    expect(changes.any).toBe(true);
  });

  it("detects multiple simultaneous changes", () => {
    const updated = createTestHabitConfiguration({
      name: "Updated Habit",
      tracking: {
        type: "duration",
        target: 45,
      },
      recurrence: {
        type: "selected-days",
        days: ["monday", "friday"],
      },
    });

    const changes = getHabitConfigurationChanges(
      original,
      updated,
      "active",
      "paused"
    );

    expect(changes.presentation).toBe(true);

    expect(changes.tracking).toBe(true);

    expect(changes.recurrence).toBe(true);

    expect(changes.status).toBe(true);

    expect(changes.structural).toBe(true);

    expect(changes.any).toBe(true);
  });
});

/* =========================================================
   Revision effective dates
========================================================= */

describe("Habit revision effective dates", () => {
  it("starts the initial revision on the habit starting date", () => {
    const configuration =
      createTestHabitConfiguration({
        startDate: "2027-01-01",
      });

    expect(
      getInitialHabitRevisionDate(configuration)
    ).toBe("2027-01-01");
  });

  it("applies daily structural changes tomorrow", () => {
    const habit = createTestHabit();

    expect(
      getHabitStructuralRevisionDate(
        habit,
        "2026-12-04"
      )
    ).toBe("2026-12-05");
  });

  it("handles daily structural changes across year boundaries", () => {
    const habit = createTestHabit();

    expect(
      getHabitStructuralRevisionDate(
        habit,
        "2026-12-31"
      )
    ).toBe("2027-01-01");
  });

  it("applies selected-day structural changes tomorrow", () => {
    const habit = createTestHabit({
      recurrence: {
        type: "selected-days",
        days: ["monday", "friday"],
      },
    });

    expect(
      getHabitStructuralRevisionDate(
        habit,
        "2026-12-04"
      )
    ).toBe("2026-12-05");
  });

  it("applies weekly frequency changes at the next week boundary", () => {
    const { habit } =
      createWeeklyFrequencyHabitFixture();

    expect(
      getHabitStructuralRevisionDate(
        habit,
        "2026-12-04"
      )
    ).toBe("2026-12-07");
  });

  it("applies cumulative weekly changes at the next week boundary", () => {
    const { habit } =
      createWeeklyTotalHabitFixture();

    expect(
      getHabitStructuralRevisionDate(
        habit,
        "2026-12-04"
      )
    ).toBe("2026-12-07");
  });

  it("respects Sunday-based tracking weeks", () => {
    const { habit } =
      createWeeklyTotalHabitFixture(150, {
        recurrence: {
          type: "weekly-total",
          weekStartsOn: "sunday",
        },
      });

    expect(
      getHabitStructuralRevisionDate(
        habit,
        "2026-12-04"
      )
    ).toBe("2026-12-06");
  });

  it("does not delay changes beyond the start of a future habit", () => {
    const habit = createTestHabit({
      startDate: "2027-01-01",
    });

    expect(
      getHabitStructuralRevisionDate(
        habit,
        "2026-12-04"
      )
    ).toBe("2027-01-01");
  });
});

/* =========================================================
   Revision number generation
========================================================= */

describe("Habit revision number generation", () => {
  it("starts empty revision histories at one", () => {
    expect(
      getNextHabitRevisionNumber([])
    ).toBe(1);
  });

  it("increments an existing revision number", () => {
    expect(
      getNextHabitRevisionNumber([
        createTestHabitRevision(),
      ])
    ).toBe(2);
  });

  it("uses the highest revision number in unordered histories", () => {
    const first = createTestHabitRevision();

    const second = createTestHabitRevision({
      id: "revision-002",
      revisionNumber: 2,
    });

    const third = createTestHabitRevision({
      id: "revision-003",
      revisionNumber: 3,
    });

    expect(
      getNextHabitRevisionNumber([
        third,
        first,
        second,
      ])
    ).toBe(4);
  });

  it("rejects revision number overflow", () => {
    const revision = createTestHabitRevision({
      revisionNumber: Number.MAX_SAFE_INTEGER,
    });

    expect(() =>
      getNextHabitRevisionNumber([
        revision,
      ])
    ).toThrow();
  });
});

/* =========================================================
   Revision snapshot creation
========================================================= */

describe("Habit revision snapshot creation", () => {
  const habit = createTestHabit();

  it("creates a complete historical snapshot", () => {
    const configuration =
      extractHabitConfiguration(habit);

    const snapshot =
      createHabitRevisionSnapshot({
        id: TEST_REVISION_ID,
        habit,
        configuration,
        status: "active",
        effectiveFrom: habit.startDate,
        revisionNumber: 1,
        createdAt: TEST_TIMESTAMP,
      });

    expect(snapshot).toEqual(
      createTestHabitRevision()
    );
  });

  it("preserves entity ownership and relationships", () => {
    const snapshot =
      createHabitRevisionSnapshot({
        id: "revision-002",
        habit,
        configuration:
          extractHabitConfiguration(habit),
        status: "paused",
        effectiveFrom: "2026-12-04",
        revisionNumber: 2,
        createdAt: TEST_TIMESTAMP,
      });

    expect(snapshot.habitId).toBe(habit.id);

    expect(snapshot.userId).toBe(habit.userId);

    expect(snapshot.status).toBe("paused");

    expect(snapshot.revisionNumber).toBe(2);
  });

  it("captures updated configuration values", () => {
    const configuration =
      createTestHabitConfiguration({
        name: "Updated Exercise",
        tracking: {
          type: "duration",
          target: 45,
        },
      });

    const snapshot =
      createHabitRevisionSnapshot({
        id: "revision-002",
        habit,
        configuration,
        status: "active",
        effectiveFrom: "2026-12-05",
        revisionNumber: 2,
        createdAt: TEST_TIMESTAMP,
      });

    expect(snapshot.name).toBe(
      "Updated Exercise"
    );

    expect(snapshot.tracking).toEqual({
      type: "duration",
      target: 45,
    });

    expect(habit.tracking).toEqual({
      type: "boolean",
    });
  });

  it("rejects changes to the original habit starting date", () => {
    const configuration =
      createTestHabitConfiguration({
        startDate: "2026-12-01",
      });

    expect(() =>
      createHabitRevisionSnapshot({
        id: "revision-invalid",
        habit,
        configuration,
        status: "active",
        effectiveFrom: "2026-12-05",
        revisionNumber: 2,
        createdAt: TEST_TIMESTAMP,
      })
    ).toThrow();
  });

  it("rejects invalid revision numbers", () => {
    expect(() =>
      createHabitRevisionSnapshot({
        id: "revision-invalid",
        habit,
        configuration:
          extractHabitConfiguration(habit),
        status: "active",
        effectiveFrom: "2026-12-05",
        revisionNumber: 0,
        createdAt: TEST_TIMESTAMP,
      })
    ).toThrow();
  });
});