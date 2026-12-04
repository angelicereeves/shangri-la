import {
  describe,
  expect,
  it,
} from "vitest";

import {
  mergeHabitConfigurationUpdates,
  getPendingHabitRevision,
  assertSupportedHabitTransition,
  getHabitUpdateEffectiveDate,
  planHabitUpdate,
  HabitUpdateConflictError,
  HabitPendingRevisionError,
  HabitUnsupportedTransitionError,
  type PlanHabitUpdateInput,
} from "./updates";

import {
  getHabitConfigurationChanges,
  getHabitRevisionForDate,
} from "./revisions";

import {
  createTestHabit,
  createTestHabitRevision,
  createTestHabitConfiguration,
  createQuantityHabitFixture,
  createWeeklyFrequencyHabitFixture,
  createWeeklyTotalHabitFixture,
} from "../testing/fixtures";

const TODAY = "2026-12-04";

const TIMESTAMP =
  "2026-12-04T10:00:00.000Z";

const NEW_REVISION_ID =
  "test-revision-002";

function createUpdateInput(
  overrides: Partial<PlanHabitUpdateInput> = {}
): PlanHabitUpdateInput {
  return {
    habit: createTestHabit(),

    revisions: [
      createTestHabitRevision(),
    ],

    updates: {
      name: "Updated Habit",
    },

    expectedVersion: 1,

    revisionId: NEW_REVISION_ID,

    today: TODAY,

    timestamp: TIMESTAMP,

    ...overrides,
  };
}

/* =========================================================
   Configuration merging
========================================================= */

describe("Habit configuration merging", () => {
  it("merges a new name", () => {
    const configuration =
      createTestHabitConfiguration();

    const result =
      mergeHabitConfigurationUpdates(
        configuration,
        { name: "New Habit" }
      );

    expect(result.name).toBe("New Habit");
  });

  it("preserves unrelated configuration", () => {
    const configuration =
      createTestHabitConfiguration();

    const result =
      mergeHabitConfigurationUpdates(
        configuration,
        { name: "New Habit" }
      );

    expect(result.tracking).toEqual(
      configuration.tracking
    );

    expect(result.recurrence).toEqual(
      configuration.recurrence
    );

    expect(result.timezone).toBe(
      configuration.timezone
    );
  });

  it("does not mutate the original configuration", () => {
    const configuration =
      createTestHabitConfiguration();

    const original =
      structuredClone(configuration);

    mergeHabitConfigurationUpdates(
      configuration,
      { name: "New Habit" }
    );

    expect(configuration).toEqual(original);
  });

  it("ignores undefined optional values", () => {
    const configuration =
      createTestHabitConfiguration();

    const result =
      mergeHabitConfigurationUpdates(
        configuration,
        { name: undefined }
      );

    expect(result).toEqual(configuration);
  });

  it("allows clearing an ending date", () => {
    const configuration =
      createTestHabitConfiguration({
        endDate: "2026-12-31",
      });

    const result =
      mergeHabitConfigurationUpdates(
        configuration,
        { endDate: null }
      );

    expect(result.endDate).toBeNull();
  });

  it("trims updated names", () => {
    const result =
      mergeHabitConfigurationUpdates(
        createTestHabitConfiguration(),
        { name: "  Reading  " }
      );

    expect(result.name).toBe("Reading");
  });

  it("rejects an empty name", () => {
    expect(() =>
      mergeHabitConfigurationUpdates(
        createTestHabitConfiguration(),
        { name: "" }
      )
    ).toThrow();
  });

  it("rejects an invalid tracking target", () => {
    expect(() =>
      mergeHabitConfigurationUpdates(
        createTestHabitConfiguration(),
        {
          tracking: {
            type: "duration",
            target: -10,
          },
        }
      )
    ).toThrow();
  });

  it("validates merged category requirements", () => {
    expect(() =>
      mergeHabitConfigurationUpdates(
        createTestHabitConfiguration(),
        { category: "custom" }
      )
    ).toThrow();
  });

  it("allows a valid custom category", () => {
    const result =
      mergeHabitConfigurationUpdates(
        createTestHabitConfiguration(),
        {
          category: "custom",
          customCategory: "Creativity",
        }
      );

    expect(result.category).toBe("custom");

    expect(result.customCategory).toBe(
      "Creativity"
    );
  });

  it("rejects an ending date before the starting date", () => {
    expect(() =>
      mergeHabitConfigurationUpdates(
        createTestHabitConfiguration(),
        { endDate: "2026-01-01" }
      )
    ).toThrow();
  });

  it("rejects boolean weekly totals", () => {
    expect(() =>
      mergeHabitConfigurationUpdates(
        createTestHabitConfiguration(),
        {
          recurrence: {
            type: "weekly-total",
            weekStartsOn: "monday",
          },
        }
      )
    ).toThrow();
  });
});

/* =========================================================
   Pending revision detection
========================================================= */

describe("Pending habit revisions", () => {
  it("returns null for an empty history", () => {
    expect(
      getPendingHabitRevision([], TODAY)
    ).toBeNull();
  });

  it("returns null for an effective revision", () => {
    expect(
      getPendingHabitRevision(
        [createTestHabitRevision()],
        TODAY
      )
    ).toBeNull();
  });

  it("detects a scheduled revision", () => {
    const revision =
      createTestHabitRevision({
        id: NEW_REVISION_ID,
        revisionNumber: 2,
        effectiveFrom: "2026-12-07",
      });

    expect(
      getPendingHabitRevision(
        [
          createTestHabitRevision(),
          revision,
        ],
        TODAY
      )
    ).toEqual(revision);
  });

  it("stops treating a revision as pending on its effective date", () => {
    const revision =
      createTestHabitRevision({
        effectiveFrom: TODAY,
      });

    expect(
      getPendingHabitRevision(
        [revision],
        TODAY
      )
    ).toBeNull();
  });

  it("does not block editing a habit that has not started", () => {
    const revision =
      createTestHabitRevision({
        startDate: "2026-12-10",
        effectiveFrom: "2026-12-10",
      });

    expect(
      getPendingHabitRevision(
        [revision],
        TODAY
      )
    ).toBeNull();
  });

  it("rejects an invalid current date", () => {
    expect(() =>
      getPendingHabitRevision(
        [],
        "2026-02-30"
      )
    ).toThrow();
  });
});

/* =========================================================
   Supported configuration transitions
========================================================= */

describe("Supported habit transitions", () => {
  it("allows ordinary presentation changes", () => {
    const previous =
      createTestHabitConfiguration();

    expect(() =>
      assertSupportedHabitTransition(
        previous,
        {
          ...previous,
          name: "New Name",
        },
        TODAY
      )
    ).not.toThrow();
  });

  it("rejects changes to the original starting date", () => {
    const previous =
      createTestHabitConfiguration();

    expect(() =>
      assertSupportedHabitTransition(
        previous,
        {
          ...previous,
          startDate: "2026-12-01",
        },
        TODAY
      )
    ).toThrow(
      HabitUnsupportedTransitionError
    );
  });

  it("rejects timezone changes after starting", () => {
    const previous =
      createTestHabitConfiguration();

    expect(() =>
      assertSupportedHabitTransition(
        previous,
        {
          ...previous,
          timezone: "America/New_York",
        },
        TODAY
      )
    ).toThrow(
      HabitUnsupportedTransitionError
    );
  });

  it("allows timezone changes before starting", () => {
    const previous =
      createTestHabitConfiguration({
        startDate: "2026-12-10",
      });

    expect(() =>
      assertSupportedHabitTransition(
        previous,
        {
          ...previous,
          timezone: "America/New_York",
        },
        TODAY
      )
    ).not.toThrow();
  });

  it("rejects changing an established weekly boundary", () => {
    const previous =
      createTestHabitConfiguration({
        recurrence: {
          type: "weekly-frequency",
          targetDays: 3,
          weekStartsOn: "monday",
        },
      });

    expect(() =>
      assertSupportedHabitTransition(
        previous,
        {
          ...previous,
          recurrence: {
            type: "weekly-frequency",
            targetDays: 3,
            weekStartsOn: "sunday",
          },
        },
        TODAY
      )
    ).toThrow(
      HabitUnsupportedTransitionError
    );
  });

  it("allows changing a weekly boundary before starting", () => {
    const previous =
      createTestHabitConfiguration({
        startDate: "2026-12-10",

        recurrence: {
          type: "weekly-frequency",
          targetDays: 3,
          weekStartsOn: "monday",
        },
      });

    expect(() =>
      assertSupportedHabitTransition(
        previous,
        {
          ...previous,
          recurrence: {
            type: "weekly-frequency",
            targetDays: 3,
            weekStartsOn: "sunday",
          },
        },
        TODAY
      )
    ).not.toThrow();
  });
});

/* =========================================================
   Effective date calculation
========================================================= */

describe("Habit update effective dates", () => {
  it("applies presentation changes today", () => {
    const previous =
      createTestHabitConfiguration();

    const next = {
      ...previous,
      name: "New Name",
    };

    const changes =
      getHabitConfigurationChanges(
        previous,
        next,
        "active",
        "active"
      );

    expect(
      getHabitUpdateEffectiveDate(
        previous,
        next,
        changes,
        TODAY
      )
    ).toBe(TODAY);
  });

  it("applies daily target changes tomorrow", () => {
    const { habit } =
      createQuantityHabitFixture(10);

    const next = {
      ...habit,

      tracking: {
        type: "quantity" as const,
        target: 20,
        unit: "pages",
      },
    };

    const changes =
      getHabitConfigurationChanges(
        habit,
        next,
        "active",
        "active"
      );

    expect(
      getHabitUpdateEffectiveDate(
        habit,
        next,
        changes,
        TODAY
      )
    ).toBe("2026-12-05");
  });

  it("applies weekly changes next Monday", () => {
    const { habit } =
      createWeeklyFrequencyHabitFixture(3);

    const next = {
      ...habit,

      recurrence: {
        type: "weekly-frequency" as const,
        targetDays: 5,
        weekStartsOn: "monday" as const,
      },
    };

    const changes =
      getHabitConfigurationChanges(
        habit,
        next,
        "active",
        "active"
      );

    expect(
      getHabitUpdateEffectiveDate(
        habit,
        next,
        changes,
        TODAY
      )
    ).toBe("2026-12-07");
  });

  it("aligns daily-to-weekly transitions with the new week", () => {
    const previous =
      createTestHabitConfiguration();

    const next = {
      ...previous,

      recurrence: {
        type: "weekly-frequency" as const,
        targetDays: 3,
        weekStartsOn: "sunday" as const,
      },
    };

    const changes =
      getHabitConfigurationChanges(
        previous,
        next,
        "active",
        "active"
      );

    expect(
      getHabitUpdateEffectiveDate(
        previous,
        next,
        changes,
        TODAY
      )
    ).toBe("2026-12-06");
  });

  it("finishes the existing week before becoming daily", () => {
    const { habit } =
      createWeeklyFrequencyHabitFixture();

    const next = {
      ...habit,

      recurrence: {
        type: "daily" as const,
      },
    };

    const changes =
      getHabitConfigurationChanges(
        habit,
        next,
        "active",
        "active"
      );

    expect(
      getHabitUpdateEffectiveDate(
        habit,
        next,
        changes,
        TODAY
      )
    ).toBe("2026-12-07");
  });

  it("applies future habit changes on its starting date", () => {
    const previous =
      createTestHabitConfiguration({
        startDate: "2026-12-15",
      });

    const next = {
      ...previous,
      name: "Future Habit",
    };

    const changes =
      getHabitConfigurationChanges(
        previous,
        next,
        "active",
        "active"
      );

    expect(
      getHabitUpdateEffectiveDate(
        previous,
        next,
        changes,
        TODAY
      )
    ).toBe("2026-12-15");
  });
});

/* =========================================================
   Update planning
========================================================= */

describe("Habit update planning", () => {
  it("creates a new immutable revision", () => {
    const result =
      planHabitUpdate(createUpdateInput());

    expect(result.changed).toBe(true);

    expect(result.revision).not.toBeNull();

    expect(result.revision?.id).toBe(
      NEW_REVISION_ID
    );

    expect(
      result.revision?.revisionNumber
    ).toBe(2);
  });

  it("increments the habit version", () => {
    const result =
      planHabitUpdate(createUpdateInput());

    expect(result.habit.version).toBe(2);
  });

  it("updates the current revision pointer", () => {
    const result =
      planHabitUpdate(createUpdateInput());

    expect(
      result.habit.currentRevisionId
    ).toBe(NEW_REVISION_ID);
  });

  it("preserves the original habit identifier", () => {
    const input = createUpdateInput();

    const result = planHabitUpdate(input);

    expect(result.habit.id).toBe(
      input.habit.id
    );
  });

  it("preserves ownership", () => {
    const input = createUpdateInput();

    const result = planHabitUpdate(input);

    expect(result.habit.userId).toBe(
      input.habit.userId
    );

    expect(result.revision?.userId).toBe(
      input.habit.userId
    );
  });

  it("preserves the original creation timestamp", () => {
    const input = createUpdateInput();

    const result = planHabitUpdate(input);

    expect(result.habit.createdAt).toBe(
      input.habit.createdAt
    );
  });

  it("updates the modification timestamp", () => {
    const result =
      planHabitUpdate(createUpdateInput());

    expect(result.habit.updatedAt).toBe(
      TIMESTAMP
    );
  });

  it("preserves the original starting date", () => {
    const input = createUpdateInput();

    const result = planHabitUpdate(input);

    expect(result.habit.startDate).toBe(
      input.habit.startDate
    );

    expect(result.revision?.startDate).toBe(
      input.habit.startDate
    );
  });

  it("does not mutate its inputs", () => {
    const input = createUpdateInput();

    const original =
      structuredClone(input);

    planHabitUpdate(input);

    expect(input).toEqual(original);
  });

  it("does not create a revision for an empty update", () => {
    const result = planHabitUpdate(
      createUpdateInput({
        updates: {},
      })
    );

    expect(result.changed).toBe(false);

    expect(result.revision).toBeNull();

    expect(result.effectiveFrom).toBeNull();

    expect(result.habit.version).toBe(1);
  });

  it("does not create a revision for an unchanged name", () => {
    const habit = createTestHabit();

    const result = planHabitUpdate(
      createUpdateInput({
        habit,

        updates: {
          name: habit.name,
        },
      })
    );

    expect(result.changed).toBe(false);
  });

  it("treats reordered selected weekdays as unchanged", () => {
    const recurrence = {
      type: "selected-days" as const,

      days: [
        "monday",
        "wednesday",
        "friday",
      ] as (
        | "monday"
        | "wednesday"
        | "friday"
      )[],
    };

    const result = planHabitUpdate(
      createUpdateInput({
        habit: createTestHabit({
          recurrence,
        }),

        revisions: [
          createTestHabitRevision({
            recurrence,
          }),
        ],

        updates: {
          recurrence: {
            type: "selected-days",

            days: [
              "friday",
              "monday",
              "wednesday",
            ],
          },
        },
      })
    );

    expect(result.changed).toBe(false);
  });

  it("rejects outdated versions", () => {
    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          expectedVersion: 2,
        })
      )
    ).toThrow(HabitUpdateConflictError);
  });

  it("rejects invalid expected versions", () => {
    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          expectedVersion: 0,
        })
      )
    ).toThrow();
  });

  it("rejects duplicate revision identifiers", () => {
    const revision =
      createTestHabitRevision();

    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          revisionId: revision.id,
        })
      )
    ).toThrow();
  });

  it("rejects invalid revision identifiers", () => {
    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          revisionId: "invalid/id",
        })
      )
    ).toThrow();
  });

  it("rejects invalid timestamps for changed updates", () => {
    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          timestamp: "invalid",
        })
      )
    ).toThrow();
  });

  it("allows editing a paused habit", () => {
    const result = planHabitUpdate(
      createUpdateInput({
        habit: createTestHabit({
          status: "paused",
        }),

        revisions: [
          createTestHabitRevision({
            status: "paused",
          }),
        ],
      })
    );

    expect(result.changed).toBe(true);

    expect(result.habit.status).toBe(
      "paused"
    );

    expect(result.revision?.status).toBe(
      "paused"
    );
  });

  it("rejects configuration edits to archived habits", () => {
    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          habit: createTestHabit({
            status: "archived",
          }),

          revisions: [
            createTestHabitRevision({
              status: "archived",
            }),
          ],
        })
      )
    ).toThrow(/restore/i);
  });
});

/* =========================================================
   Historical configuration preservation
========================================================= */

describe("Historical configuration preservation", () => {
  it("preserves yesterday's presentation", () => {
    const input = createUpdateInput();

    const result = planHabitUpdate(input);

    if (!result.changed) {
      throw new Error(
        "Expected a changed update."
      );
    }

    const revisions = [
      ...input.revisions,
      result.revision,
    ];

    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-03"
      )?.name
    ).toBe(input.habit.name);

    expect(
      getHabitRevisionForDate(
        revisions,
        TODAY
      )?.name
    ).toBe("Updated Habit");
  });

  it("preserves today's target when increasing a daily target", () => {
    const { habit, revision } =
      createQuantityHabitFixture(10);

    const result = planHabitUpdate(
      createUpdateInput({
        habit,

        revisions: [revision],

        updates: {
          tracking: {
            type: "quantity",
            target: 20,
            unit: "pages",
          },
        },
      })
    );

    if (!result.changed) {
      throw new Error(
        "Expected a changed update."
      );
    }

    const revisions = [
      revision,
      result.revision,
    ];

    expect(
      getHabitRevisionForDate(
        revisions,
        TODAY
      )?.tracking
    ).toEqual({
      type: "quantity",
      target: 10,
      unit: "pages",
    });

    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-05"
      )?.tracking
    ).toEqual({
      type: "quantity",
      target: 20,
      unit: "pages",
    });
  });

  it("preserves the current weekly cumulative target", () => {
    const { habit, revision } =
      createWeeklyTotalHabitFixture(150);

    const result = planHabitUpdate(
      createUpdateInput({
        habit,

        revisions: [revision],

        updates: {
          tracking: {
            type: "duration",
            target: 200,
          },
        },
      })
    );

    if (!result.changed) {
      throw new Error(
        "Expected a changed update."
      );
    }

    const revisions = [
      revision,
      result.revision,
    ];

    expect(result.effectiveFrom).toBe(
      "2026-12-07"
    );

    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-06"
      )?.tracking
    ).toEqual({
      type: "duration",
      target: 150,
    });

    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-07"
      )?.tracking
    ).toEqual({
      type: "duration",
      target: 200,
    });
  });

  it("schedules combined presentation and structural changes together", () => {
    const { habit, revision } =
      createQuantityHabitFixture(10);

    const result = planHabitUpdate(
      createUpdateInput({
        habit,

        revisions: [revision],

        updates: {
          name: "Read More",

          tracking: {
            type: "quantity",
            target: 20,
            unit: "pages",
          },
        },
      })
    );

    expect(result.effectiveFrom).toBe(
      "2026-12-05"
    );

    expect(result.revision?.name).toBe(
      "Read More"
    );

    expect(result.changes.presentation).toBe(
      true
    );

    expect(result.changes.structural).toBe(
      true
    );
  });
});

/* =========================================================
   Pending update protection
========================================================= */

describe("Pending configuration update protection", () => {
  function createPendingUpdate() {
    const { habit, revision } =
      createQuantityHabitFixture(10);

    const result = planHabitUpdate(
      createUpdateInput({
        habit,

        revisions: [revision],

        updates: {
          tracking: {
            type: "quantity",
            target: 20,
            unit: "pages",
          },
        },
      })
    );

    if (!result.changed) {
      throw new Error(
        "Expected a changed update."
      );
    }

    return {
      habit: result.habit,

      revisions: [
        revision,
        result.revision,
      ],
    };
  }

  it("rejects a second structural update while one is pending", () => {
    const pending = createPendingUpdate();

    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          ...pending,

          expectedVersion: 2,

          revisionId: "test-revision-003",

          updates: {
            tracking: {
              type: "quantity",
              target: 30,
              unit: "pages",
            },
          },
        })
      )
    ).toThrow(HabitPendingRevisionError);
  });

  it("rejects presentation edits while a structural update is pending", () => {
    const pending = createPendingUpdate();

    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          ...pending,

          expectedVersion: 2,

          revisionId: "test-revision-003",

          updates: {
            name: "Another Name",
          },
        })
      )
    ).toThrow(HabitPendingRevisionError);
  });

  it("allows a no-op while a revision is pending", () => {
    const pending = createPendingUpdate();

    const result = planHabitUpdate(
      createUpdateInput({
        ...pending,

        expectedVersion: 2,

        revisionId: "test-revision-003",

        updates: {},
      })
    );

    expect(result.changed).toBe(false);

    expect(result.habit.version).toBe(2);
  });

  it("allows another update once the pending revision becomes effective", () => {
    const pending = createPendingUpdate();

    const result = planHabitUpdate(
      createUpdateInput({
        ...pending,

        expectedVersion: 2,

        revisionId: "test-revision-003",

        today: "2026-12-05",

        timestamp:
          "2026-12-05T10:00:00.000Z",

        updates: {
          name: "Another Name",
        },
      })
    );

    expect(result.changed).toBe(true);

    expect(result.habit.version).toBe(3);

    expect(
      result.revision?.revisionNumber
    ).toBe(3);
  });

  it("allows repeated edits before a future habit starts", () => {
    const startDate = "2026-12-15";

    const habit = createTestHabit({
      startDate,
    });

    const revision =
      createTestHabitRevision({
        startDate,
        effectiveFrom: startDate,
      });

    const first = planHabitUpdate(
      createUpdateInput({
        habit,
        revisions: [revision],
      })
    );

    if (!first.changed) {
      throw new Error(
        "Expected a changed update."
      );
    }

    const second = planHabitUpdate(
      createUpdateInput({
        habit: first.habit,

        revisions: [
          revision,
          first.revision,
        ],

        expectedVersion: 2,

        revisionId: "test-revision-003",

        updates: {
          name: "Final Future Name",
        },
      })
    );

    expect(second.changed).toBe(true);

    expect(second.effectiveFrom).toBe(
      startDate
    );

    expect(second.habit.version).toBe(3);
  });
});

/* =========================================================
   Revision history integrity
========================================================= */

describe("Update revision history integrity", () => {
  it("rejects missing revision history", () => {
    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          revisions: [],
        })
      )
    ).toThrow();
  });

  it("rejects revisions belonging to another user", () => {
    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          revisions: [
            createTestHabitRevision({
              userId: "another-user",
            }),
          ],
        })
      )
    ).toThrow();
  });

  it("rejects revisions belonging to another habit", () => {
    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          revisions: [
            createTestHabitRevision({
              habitId: "another-habit",
            }),
          ],
        })
      )
    ).toThrow();
  });

  it("rejects an incorrect current revision pointer", () => {
    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          habit: createTestHabit({
            currentRevisionId:
              "missing-revision",
          }),
        })
      )
    ).toThrow();
  });

  it("rejects configuration mismatches", () => {
    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          revisions: [
            createTestHabitRevision({
              name: "Incorrect Name",
            }),
          ],
        })
      )
    ).toThrow();
  });

  it("rejects lifecycle status mismatches", () => {
    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          revisions: [
            createTestHabitRevision({
              status: "paused",
            }),
          ],
        })
      )
    ).toThrow();
  });

  it("rejects missing revision numbers", () => {
    const revision =
      createTestHabitRevision({
        revisionNumber: 2,
      });

    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          revisions: [revision],
        })
      )
    ).toThrow();
  });

  it("rejects duplicate revision numbers", () => {
    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          revisions: [
            createTestHabitRevision(),

            createTestHabitRevision({
              id: NEW_REVISION_ID,
              revisionNumber: 1,
            }),
          ],
        })
      )
    ).toThrow();
  });

  it("rejects an incorrect initial effective date", () => {
    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          revisions: [
            createTestHabitRevision({
              effectiveFrom: "2026-12-01",
            }),
          ],
        })
      )
    ).toThrow();
  });

  it("rejects nonchronological revision effective dates", () => {
    const initial =
      createTestHabitRevision();

    const second =
      createTestHabitRevision({
        id: "test-revision-002",
        revisionNumber: 2,
        effectiveFrom: "2026-12-03",
      });

    const third =
      createTestHabitRevision({
        id: "test-revision-003",
        revisionNumber: 3,
        effectiveFrom: "2026-12-02",
      });

    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          habit: createTestHabit({
            currentRevisionId: third.id,
            version: 3,
          }),

          revisions: [
            initial,
            second,
            third,
          ],

          expectedVersion: 3,

          revisionId: "test-revision-004",
        })
      )
    ).toThrow();
  });

  it("rejects version overflow", () => {
    expect(() =>
      planHabitUpdate(
        createUpdateInput({
          habit: createTestHabit({
            version: Number.MAX_SAFE_INTEGER,
          }),

          expectedVersion:
            Number.MAX_SAFE_INTEGER,
        })
      )
    ).toThrow();
  });
});