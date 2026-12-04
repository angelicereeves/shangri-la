import {
  describe,
  expect,
  it,
} from "vitest";

import {
  createTestHabit,
  createTestHabitRevision,
  createWeeklyFrequencyHabitFixture,
  createWeeklyTotalHabitFixture,
  TEST_TODAY,
} from "@/features/habits/testing/fixtures";

import {
  extractHabitConfiguration,
  getHabitRevisionForDate,
} from "./revisions";

import {
  HabitUpdateConflictError,
  HabitPendingRevisionError,
  planHabitUpdate,
} from "./updates";

import {
  HABIT_LIFECYCLE_ACTIONS,
  HabitInvalidLifecycleActionError,
  HabitInvalidLifecycleTransitionError,
  HabitLifecycleIntegrityError,
  isHabitLifecycleAction,
  validateHabitLifecycleAction,
  getAvailableHabitLifecycleActions,
  canApplyHabitLifecycleAction,
  getNextHabitLifecycleStatus,
  getHabitLifecycleEffectiveDate,
  planHabitLifecycleTransition,
  type HabitLifecycleAction,
  type PlanHabitLifecycleTransitionInput,
} from "./lifecycle";

import type {
  Habit,
  HabitRevision,
  HabitStatus,
} from "@/types/habits";

/* =========================================================
   Test constants and helpers
========================================================= */

const NEW_REVISION_ID =
  "lifecycle-revision-002";

const NOW =
  "2026-12-04T12:00:00.000Z";

function createPlanInput(
  overrides: Partial<PlanHabitLifecycleTransitionInput> = {}
): PlanHabitLifecycleTransitionInput {
  return {
    habit: createTestHabit(),

    revisions: [
      createTestHabitRevision(),
    ],

    action: "pause",

    expectedVersion: 1,

    revisionId: NEW_REVISION_ID,

    today: TEST_TODAY,

    timestamp: NOW,

    ...overrides,
  };
}

function createStatusFixture(
  status: HabitStatus
) {
  return {
    habit: createTestHabit({
      status,
    }),

    revisions: [
      createTestHabitRevision({
        status,
      }),
    ],
  };
}

/* =========================================================
   Lifecycle action validation
========================================================= */

describe("Habit lifecycle action validation", () => {
  it("defines all supported lifecycle actions", () => {
    expect(HABIT_LIFECYCLE_ACTIONS).toEqual([
      "pause",
      "resume",
      "archive",
      "restore",
    ]);
  });

  it.each(HABIT_LIFECYCLE_ACTIONS)(
    "recognizes the %s action",
    (action) => {
      expect(
        isHabitLifecycleAction(action)
      ).toBe(true);

      expect(
        validateHabitLifecycleAction(action)
      ).toBe(action);
    }
  );

  it.each([
    "",
    "delete",
    "activate",
    "PAUSE",
    " pause ",
    null,
    undefined,
    1,
    true,
    {},
    [],
  ])(
    "rejects unsupported lifecycle action %j",
    (action) => {
      expect(
        isHabitLifecycleAction(action)
      ).toBe(false);

      expect(() =>
        validateHabitLifecycleAction(action)
      ).toThrow(
        HabitInvalidLifecycleActionError
      );
    }
  );
});

/* =========================================================
   Available lifecycle actions
========================================================= */

describe("Available habit lifecycle actions", () => {
  it("allows active habits to be paused or archived", () => {
    expect(
      getAvailableHabitLifecycleActions(
        "active"
      )
    ).toEqual([
      "pause",
      "archive",
    ]);
  });

  it("allows paused habits to be resumed or archived", () => {
    expect(
      getAvailableHabitLifecycleActions(
        "paused"
      )
    ).toEqual([
      "resume",
      "archive",
    ]);
  });

  it("allows archived habits to be restored", () => {
    expect(
      getAvailableHabitLifecycleActions(
        "archived"
      )
    ).toEqual([
      "restore",
    ]);
  });

  it("returns independent action arrays", () => {
    const first =
      getAvailableHabitLifecycleActions(
        "active"
      );

    first.push("restore");

    expect(
      getAvailableHabitLifecycleActions(
        "active"
      )
    ).toEqual([
      "pause",
      "archive",
    ]);
  });
});

/* =========================================================
   Supported transition matrix
========================================================= */

const validTransitions: Array<{
  status: HabitStatus;
  action: HabitLifecycleAction;
  nextStatus: HabitStatus;
}> = [
  {
    status: "active",
    action: "pause",
    nextStatus: "paused",
  },
  {
    status: "paused",
    action: "resume",
    nextStatus: "active",
  },
  {
    status: "active",
    action: "archive",
    nextStatus: "archived",
  },
  {
    status: "paused",
    action: "archive",
    nextStatus: "archived",
  },
  {
    status: "archived",
    action: "restore",
    nextStatus: "active",
  },
];

const invalidTransitions: Array<{
  status: HabitStatus;
  action: HabitLifecycleAction;
}> = [
  {
    status: "active",
    action: "resume",
  },
  {
    status: "active",
    action: "restore",
  },
  {
    status: "paused",
    action: "pause",
  },
  {
    status: "paused",
    action: "restore",
  },
  {
    status: "archived",
    action: "pause",
  },
  {
    status: "archived",
    action: "resume",
  },
  {
    status: "archived",
    action: "archive",
  },
];

describe("Supported habit lifecycle transitions", () => {
  it.each(validTransitions)(
    "allows $status → $nextStatus through $action",
    ({
      status,
      action,
      nextStatus,
    }) => {
      expect(
        canApplyHabitLifecycleAction(
          status,
          action
        )
      ).toBe(true);

      expect(
        getNextHabitLifecycleStatus(
          status,
          action
        )
      ).toBe(nextStatus);
    }
  );

  it.each(invalidTransitions)(
    "rejects $action for a $status habit",
    ({
      status,
      action,
    }) => {
      expect(
        canApplyHabitLifecycleAction(
          status,
          action
        )
      ).toBe(false);

      expect(() =>
        getNextHabitLifecycleStatus(
          status,
          action
        )
      ).toThrow(
        HabitInvalidLifecycleTransitionError
      );
    }
  );
});

/* =========================================================
   Successful lifecycle planning
========================================================= */

describe("Successful habit lifecycle planning", () => {
  it.each(validTransitions)(
    "plans $action from $status to $nextStatus",
    ({
      status,
      action,
      nextStatus,
    }) => {
      const fixture =
        createStatusFixture(status);

      const result =
        planHabitLifecycleTransition(
          createPlanInput({
            ...fixture,
            action,
          })
        );

      expect(result.changed).toBe(true);

      expect(result.action).toBe(action);

      expect(result.previousStatus).toBe(
        status
      );

      expect(result.nextStatus).toBe(
        nextStatus
      );

      expect(result.habit.status).toBe(
        nextStatus
      );

      expect(result.revision.status).toBe(
        nextStatus
      );
    }
  );

  it.each(invalidTransitions)(
    "rejects planning $action for a $status habit",
    ({
      status,
      action,
    }) => {
      const fixture =
        createStatusFixture(status);

      expect(() =>
        planHabitLifecycleTransition(
          createPlanInput({
            ...fixture,
            action,
          })
        )
      ).toThrow(
        HabitInvalidLifecycleTransitionError
      );
    }
  );

  it("increments the habit version", () => {
    const result =
      planHabitLifecycleTransition(
        createPlanInput()
      );

    expect(result.habit.version).toBe(2);
  });

  it("increments the revision number", () => {
    const result =
      planHabitLifecycleTransition(
        createPlanInput()
      );

    expect(
      result.revision.revisionNumber
    ).toBe(2);
  });

  it("updates the current revision pointer", () => {
    const result =
      planHabitLifecycleTransition(
        createPlanInput()
      );

    expect(
      result.habit.currentRevisionId
    ).toBe(NEW_REVISION_ID);

    expect(result.revision.id).toBe(
      NEW_REVISION_ID
    );
  });

  it("preserves the original habit identity", () => {
    const input = createPlanInput();

    const result =
      planHabitLifecycleTransition(input);

    expect(result.habit.id).toBe(
      input.habit.id
    );

    expect(result.habit.userId).toBe(
      input.habit.userId
    );

    expect(result.revision.habitId).toBe(
      input.habit.id
    );

    expect(result.revision.userId).toBe(
      input.habit.userId
    );
  });

  it("preserves the original creation timestamp", () => {
    const input = createPlanInput();

    const result =
      planHabitLifecycleTransition(input);

    expect(result.habit.createdAt).toBe(
      input.habit.createdAt
    );
  });

  it("assigns the new modification timestamp", () => {
    const result =
      planHabitLifecycleTransition(
        createPlanInput()
      );

    expect(result.habit.updatedAt).toBe(
      NOW
    );

    expect(result.revision.createdAt).toBe(
      NOW
    );
  });
});

/* =========================================================
   Configuration preservation
========================================================= */

describe("Habit lifecycle configuration preservation", () => {
  it.each(validTransitions)(
    "preserves configuration during $action from $status",
    ({
      status,
      action,
    }) => {
      const fixture =
        createStatusFixture(status);

      const result =
        planHabitLifecycleTransition(
          createPlanInput({
            ...fixture,
            action,
          })
        );

      const originalConfiguration =
        extractHabitConfiguration(
          fixture.habit
        );

      expect(
        extractHabitConfiguration(
          result.habit
        )
      ).toEqual(originalConfiguration);

      expect(
        extractHabitConfiguration(
          result.revision
        )
      ).toEqual(originalConfiguration);
    }
  );

  it("preserves numerical tracking targets", () => {
    const tracking = {
      type: "quantity",
      target: 25,
      unit: "pages",
    } as const;

    const result =
      planHabitLifecycleTransition(
        createPlanInput({
          habit: createTestHabit({
            tracking,
          }),

          revisions: [
            createTestHabitRevision({
              tracking,
            }),
          ],
        })
      );

    expect(result.habit.tracking).toEqual(
      tracking
    );

    expect(result.revision.tracking).toEqual(
      tracking
    );
  });

  it("preserves zero-value limit targets", () => {
    const tracking = {
      type: "limit",
      target: 0,
      unit: "cigarettes",
    } as const;

    const result =
      planHabitLifecycleTransition(
        createPlanInput({
          habit: createTestHabit({
            tracking,
          }),

          revisions: [
            createTestHabitRevision({
              tracking,
            }),
          ],
        })
      );

    expect(result.habit.tracking).toEqual(
      tracking
    );
  });

  it("preserves the original end date when restoring", () => {
    const habit = createTestHabit({
      status: "archived",
      endDate: "2026-12-01",
    });

    const revision =
      createTestHabitRevision({
        status: "archived",
        endDate: "2026-12-01",
      });

    const result =
      planHabitLifecycleTransition(
        createPlanInput({
          habit,
          revisions: [revision],
          action: "restore",
        })
      );

    expect(result.habit.endDate).toBe(
      "2026-12-01"
    );

    expect(result.habit.status).toBe(
      "active"
    );
  });

  it("identifies the lifecycle status change", () => {
    const result =
      planHabitLifecycleTransition(
        createPlanInput()
      );

    expect(result.changes.status).toBe(
      true
    );

    expect(result.changes.any).toBe(true);

    expect(
      result.changes.presentation
    ).toBe(false);

    expect(result.changes.tracking).toBe(
      false
    );

    expect(result.changes.recurrence).toBe(
      false
    );

    expect(result.changes.lifespan).toBe(
      false
    );

    expect(result.changes.timezone).toBe(
      false
    );
  });
});

/* =========================================================
   Daily effective dates
========================================================= */

describe("Daily habit lifecycle effective dates", () => {
  it.each(validTransitions)(
    "applies $action prospectively",
    ({
      status,
      action,
    }) => {
      const fixture =
        createStatusFixture(status);

      const result =
        planHabitLifecycleTransition(
          createPlanInput({
            ...fixture,
            action,
          })
        );

      expect(result.effectiveFrom).toBe(
        "2026-12-05"
      );

      expect(
        result.revision.effectiveFrom
      ).toBe("2026-12-05");
    }
  );

  it("handles month boundaries", () => {
    expect(
      getHabitLifecycleEffectiveDate(
        createTestHabit(),
        "2026-12-31"
      )
    ).toBe("2027-01-01");
  });

  it("handles leap years", () => {
    expect(
      getHabitLifecycleEffectiveDate(
        createTestHabit(),
        "2028-02-28"
      )
    ).toBe("2028-02-29");
  });

  it("handles non-leap years", () => {
    expect(
      getHabitLifecycleEffectiveDate(
        createTestHabit(),
        "2027-02-28"
      )
    ).toBe("2027-03-01");
  });

  it("applies selected-weekday changes tomorrow", () => {
    const habit = createTestHabit({
      recurrence: {
        type: "selected-days",

        days: [
          "monday",
          "wednesday",
          "friday",
        ],
      },
    });

    expect(
      getHabitLifecycleEffectiveDate(
        habit,
        TEST_TODAY
      )
    ).toBe("2026-12-05");
  });
});

/* =========================================================
   Weekly effective dates
========================================================= */

describe("Weekly habit lifecycle effective dates", () => {
  it("pauses weekly frequency habits at the next week boundary", () => {
    const { habit, revision } =
      createWeeklyFrequencyHabitFixture(3);

    const result =
      planHabitLifecycleTransition(
        createPlanInput({
          habit,
          revisions: [revision],
        })
      );

    expect(result.effectiveFrom).toBe(
      "2026-12-07"
    );
  });

  it("archives weekly total habits at the next week boundary", () => {
    const { habit, revision } =
      createWeeklyTotalHabitFixture(150);

    const result =
      planHabitLifecycleTransition(
        createPlanInput({
          habit,
          revisions: [revision],
          action: "archive",
        })
      );

    expect(result.effectiveFrom).toBe(
      "2026-12-07"
    );
  });

  it("respects Sunday-based tracking weeks", () => {
    const habit = createTestHabit({
      recurrence: {
        type: "weekly-frequency",
        targetDays: 3,
        weekStartsOn: "sunday",
      },
    });

    expect(
      getHabitLifecycleEffectiveDate(
        habit,
        TEST_TODAY
      )
    ).toBe("2026-12-06");
  });

  it("respects Wednesday-based tracking weeks", () => {
    const habit = createTestHabit({
      recurrence: {
        type: "weekly-frequency",
        targetDays: 3,
        weekStartsOn: "wednesday",
      },
    });

    expect(
      getHabitLifecycleEffectiveDate(
        habit,
        TEST_TODAY
      )
    ).toBe("2026-12-09");
  });

  it("uses the following week when today is already a week boundary", () => {
    const { habit } =
      createWeeklyFrequencyHabitFixture(3);

    expect(
      getHabitLifecycleEffectiveDate(
        habit,
        "2026-12-07"
      )
    ).toBe("2026-12-14");
  });

  it.each(validTransitions)(
    "preserves the current weekly period during $action",
    ({
      status,
      action,
    }) => {
      const recurrence = {
        type: "weekly-frequency",
        targetDays: 3,
        weekStartsOn: "monday",
      } as const;

      const habit = createTestHabit({
        status,
        recurrence,
      });

      const revision =
        createTestHabitRevision({
          status,
          recurrence,
        });

      const result =
        planHabitLifecycleTransition(
          createPlanInput({
            habit,
            revisions: [revision],
            action,
          })
        );

      expect(result.effectiveFrom).toBe(
        "2026-12-07"
      );
    }
  );
});

/* =========================================================
   Future habit lifecycle changes
========================================================= */

describe("Future habit lifecycle changes", () => {
  it.each(validTransitions)(
    "applies $action on the original future start date",
    ({
      status,
      action,
    }) => {
      const startDate = "2027-01-01";

      const habit = createTestHabit({
        status,
        startDate,
      });

      const revision =
        createTestHabitRevision({
          status,
          startDate,
          effectiveFrom: startDate,
        });

      const result =
        planHabitLifecycleTransition(
          createPlanInput({
            habit,
            revisions: [revision],
            action,
          })
        );

      expect(result.effectiveFrom).toBe(
        startDate
      );

      expect(result.habit.startDate).toBe(
        startDate
      );
    }
  );

  it("allows repeated lifecycle transitions before the habit starts", () => {
    const startDate = "2027-01-01";

    const habit = createTestHabit({
      startDate,
    });

    const initialRevision =
      createTestHabitRevision({
        startDate,
        effectiveFrom: startDate,
      });

    const paused =
      planHabitLifecycleTransition(
        createPlanInput({
          habit,
          revisions: [initialRevision],
        })
      );

    const resumed =
      planHabitLifecycleTransition(
        createPlanInput({
          habit: paused.habit,

          revisions: [
            initialRevision,
            paused.revision,
          ],

          action: "resume",

          expectedVersion: 2,

          revisionId:
            "lifecycle-revision-003",
        })
      );

    expect(resumed.habit.status).toBe(
      "active"
    );

    expect(resumed.habit.version).toBe(3);

    expect(resumed.effectiveFrom).toBe(
      startDate
    );
  });
});

/* =========================================================
   Historical revision preservation
========================================================= */

describe("Historical lifecycle revision preservation", () => {
  it("preserves today's active status after planning a pause", () => {
    const input = createPlanInput();

    const result =
      planHabitLifecycleTransition(input);

    const revisions = [
      ...input.revisions,
      result.revision,
    ];

    expect(
      getHabitRevisionForDate(
        revisions,
        TEST_TODAY
      )?.status
    ).toBe("active");

    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-05"
      )?.status
    ).toBe("paused");
  });

  it("preserves historical active status after archiving", () => {
    const input = createPlanInput({
      action: "archive",
    });

    const result =
      planHabitLifecycleTransition(input);

    const revisions = [
      ...input.revisions,
      result.revision,
    ];

    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-01"
      )?.status
    ).toBe("active");

    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-05"
      )?.status
    ).toBe("archived");
  });

  it("preserves paused days when resuming", () => {
    const input = createPlanInput();

    const paused =
      planHabitLifecycleTransition(input);

    const resumed =
      planHabitLifecycleTransition(
        createPlanInput({
          habit: paused.habit,

          revisions: [
            ...input.revisions,
            paused.revision,
          ],

          action: "resume",

          expectedVersion: 2,

          revisionId:
            "lifecycle-revision-003",

          today: "2026-12-08",

          timestamp:
            "2026-12-08T12:00:00.000Z",
        })
      );

    const revisions = [
      ...input.revisions,
      paused.revision,
      resumed.revision,
    ];

    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-04"
      )?.status
    ).toBe("active");

    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-06"
      )?.status
    ).toBe("paused");

    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-08"
      )?.status
    ).toBe("paused");

    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-09"
      )?.status
    ).toBe("active");
  });

  it("preserves the entire current tracking week", () => {
    const { habit, revision } =
      createWeeklyFrequencyHabitFixture(3);

    const result =
      planHabitLifecycleTransition(
        createPlanInput({
          habit,
          revisions: [revision],
        })
      );

    const revisions = [
      revision,
      result.revision,
    ];

    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-06"
      )?.status
    ).toBe("active");

    expect(
      getHabitRevisionForDate(
        revisions,
        "2026-12-07"
      )?.status
    ).toBe("paused");
  });
});

/* =========================================================
   Pending revision protection
========================================================= */

describe("Habit lifecycle pending revision protection", () => {
  it("rejects pausing while a structural update is pending", () => {
    const habit = createTestHabit();

    const revision =
      createTestHabitRevision();

    const updated = planHabitUpdate({
      habit,

      revisions: [revision],

      updates: {
        tracking: {
          type: "duration",
          target: 30,
        },
      },

      expectedVersion: 1,

      revisionId:
        "pending-configuration-revision",

      today: TEST_TODAY,

      timestamp: NOW,
    });

    if (!updated.changed) {
      throw new Error(
        "Expected a structural update."
      );
    }

    expect(() =>
      planHabitLifecycleTransition(
        createPlanInput({
          habit: updated.habit,

          revisions: [
            revision,
            updated.revision,
          ],

          expectedVersion: 2,
        })
      )
    ).toThrow(HabitPendingRevisionError);
  });

  it("rejects resuming before a pending pause becomes effective", () => {
    const input = createPlanInput();

    const paused =
      planHabitLifecycleTransition(input);

    expect(() =>
      planHabitLifecycleTransition(
        createPlanInput({
          habit: paused.habit,

          revisions: [
            ...input.revisions,
            paused.revision,
          ],

          action: "resume",

          expectedVersion: 2,

          revisionId:
            "lifecycle-revision-003",
        })
      )
    ).toThrow(HabitPendingRevisionError);
  });

  it("allows resuming after a pause becomes effective", () => {
    const input = createPlanInput();

    const paused =
      planHabitLifecycleTransition(input);

    const resumed =
      planHabitLifecycleTransition(
        createPlanInput({
          habit: paused.habit,

          revisions: [
            ...input.revisions,
            paused.revision,
          ],

          action: "resume",

          expectedVersion: 2,

          revisionId:
            "lifecycle-revision-003",

          today: "2026-12-05",

          timestamp:
            "2026-12-05T12:00:00.000Z",
        })
      );

    expect(resumed.habit.status).toBe(
      "active"
    );

    expect(resumed.effectiveFrom).toBe(
      "2026-12-06"
    );
  });
});

/* =========================================================
   Optimistic concurrency
========================================================= */

describe("Habit lifecycle concurrency protection", () => {
  it("rejects an outdated expected version", () => {
    expect(() =>
      planHabitLifecycleTransition(
        createPlanInput({
          expectedVersion: 2,
        })
      )
    ).toThrow(HabitUpdateConflictError);
  });

  it("rejects an older expected version", () => {
    const habit = createTestHabit({
      version: 2,
    });

    expect(() =>
      planHabitLifecycleTransition(
        createPlanInput({
          habit,
          expectedVersion: 1,
        })
      )
    ).toThrow(HabitUpdateConflictError);
  });

  it("rejects version overflow", () => {
    const habit = createTestHabit({
      version: Number.MAX_SAFE_INTEGER,
    });

    expect(() =>
      planHabitLifecycleTransition(
        createPlanInput({
          habit,

          expectedVersion:
            Number.MAX_SAFE_INTEGER,
        })
      )
    ).toThrow();
  });
});

/* =========================================================
   Revision history integrity
========================================================= */

describe("Habit lifecycle revision integrity", () => {
  it("rejects missing revision history", () => {
    expect(() =>
      planHabitLifecycleTransition(
        createPlanInput({
          revisions: [],
        })
      )
    ).toThrow(HabitLifecycleIntegrityError);
  });

  it("rejects an invalid initial revision number", () => {
    expect(() =>
      planHabitLifecycleTransition(
        createPlanInput({
          revisions: [
            createTestHabitRevision({
              revisionNumber: 2,
            }),
          ],
        })
      )
    ).toThrow(HabitLifecycleIntegrityError);
  });

  it("rejects an invalid initial effective date", () => {
    expect(() =>
      planHabitLifecycleTransition(
        createPlanInput({
          revisions: [
            createTestHabitRevision({
              effectiveFrom: "2026-12-01",
            }),
          ],
        })
      )
    ).toThrow(HabitLifecycleIntegrityError);
  });

  it("rejects revision history with missing revision numbers", () => {
    const latestRevision =
      createTestHabitRevision({
        id: "revision-003",

        revisionNumber: 3,

        effectiveFrom: "2026-12-02",
      });

    const habit = createTestHabit({
      version: 3,

      currentRevisionId:
        latestRevision.id,
    });

    expect(() =>
      planHabitLifecycleTransition(
        createPlanInput({
          habit,

          revisions: [
            createTestHabitRevision(),
            latestRevision,
          ],

          expectedVersion: 3,
        })
      )
    ).toThrow(HabitLifecycleIntegrityError);
  });

  it("rejects a revision owned by another user", () => {
    expect(() =>
      planHabitLifecycleTransition(
        createPlanInput({
          revisions: [
            createTestHabitRevision({
              userId: "different-user",
            }),
          ],
        })
      )
    ).toThrow();
  });

  it("rejects a revision belonging to another habit", () => {
    expect(() =>
      planHabitLifecycleTransition(
        createPlanInput({
          revisions: [
            createTestHabitRevision({
              habitId: "different-habit",
            }),
          ],
        })
      )
    ).toThrow();
  });

  it("rejects an inconsistent current revision pointer", () => {
    expect(() =>
      planHabitLifecycleTransition(
        createPlanInput({
          habit: createTestHabit({
            currentRevisionId:
              "missing-revision",
          }),
        })
      )
    ).toThrow(HabitLifecycleIntegrityError);
  });

  it("rejects inconsistent lifecycle status", () => {
    expect(() =>
      planHabitLifecycleTransition(
        createPlanInput({
          revisions: [
            createTestHabitRevision({
              status: "paused",
            }),
          ],
        })
      )
    ).toThrow(HabitLifecycleIntegrityError);
  });

  it("rejects inconsistent configuration", () => {
    expect(() =>
      planHabitLifecycleTransition(
        createPlanInput({
          revisions: [
            createTestHabitRevision({
              name: "Different Habit",
            }),
          ],
        })
      )
    ).toThrow(HabitLifecycleIntegrityError);
  });

  it("rejects an existing revision identifier", () => {
    const input = createPlanInput();

    expect(() =>
      planHabitLifecycleTransition({
        ...input,

        revisionId:
          input.revisions[0].id,
      })
    ).toThrow(HabitLifecycleIntegrityError);
  });

  it("rejects duplicate historical revision identifiers", () => {
    const revision =
      createTestHabitRevision();

    expect(() =>
      planHabitLifecycleTransition(
        createPlanInput({
          revisions: [
            revision,
            {
              ...revision,

              revisionNumber: 2,
            },
          ],
        })
      )
    ).toThrow();
  });

  it("rejects out-of-order effective dates", () => {
    const revisions: HabitRevision[] = [
      createTestHabitRevision(),

      createTestHabitRevision({
        id: "revision-002",

        revisionNumber: 2,

        effectiveFrom: "2026-12-03",
      }),

      createTestHabitRevision({
        id: "revision-003",

        revisionNumber: 3,

        effectiveFrom: "2026-12-02",
      }),
    ];

    const habit = createTestHabit({
      version: 3,

      currentRevisionId:
        "revision-003",
    });

    expect(() =>
      planHabitLifecycleTransition(
        createPlanInput({
          habit,
          revisions,
          expectedVersion: 3,
        })
      )
    ).toThrow(HabitLifecycleIntegrityError);
  });

  it("accepts valid history supplied in reverse order", () => {
    const initialRevision =
      createTestHabitRevision();

    const latestRevision =
      createTestHabitRevision({
        id: "revision-002",

        revisionNumber: 2,

        effectiveFrom: "2026-12-02",
      });

    const habit = createTestHabit({
      version: 2,

      currentRevisionId:
        latestRevision.id,
    });

    const result =
      planHabitLifecycleTransition(
        createPlanInput({
          habit,

          revisions: [
            latestRevision,
            initialRevision,
          ],

          expectedVersion: 2,

          revisionId:
            "revision-003",
        })
      );

    expect(
      result.revision.revisionNumber
    ).toBe(3);

    expect(result.habit.version).toBe(3);
  });
});

/* =========================================================
   Lifecycle immutability
========================================================= */

describe("Habit lifecycle immutability", () => {
  it("does not mutate the original habit", () => {
    const input = createPlanInput();

    const original =
      structuredClone(input.habit);

    planHabitLifecycleTransition(input);

    expect(input.habit).toEqual(original);
  });

  it("does not mutate existing revisions", () => {
    const input = createPlanInput();

    const original =
      structuredClone(input.revisions);

    planHabitLifecycleTransition(input);

    expect(input.revisions).toEqual(
      original
    );
  });

  it("returns an independent habit object", () => {
    const input = createPlanInput();

    const result =
      planHabitLifecycleTransition(input);

    expect(result.habit).not.toBe(
      input.habit
    );
  });

  it("returns an independent revision object", () => {
    const input = createPlanInput();

    const result =
      planHabitLifecycleTransition(input);

    expect(result.revision).not.toBe(
      input.revisions[0]
    );
  });

  it("produces deterministic plans for identical inputs", () => {
    const input = createPlanInput();

    const first =
      planHabitLifecycleTransition(input);

    const second =
      planHabitLifecycleTransition(input);

    expect(first).toEqual(second);

    expect(first).not.toBe(second);
  });
});

/* =========================================================
   Invalid lifecycle planner inputs
========================================================= */

describe("Invalid habit lifecycle planner inputs", () => {
  it.each([
    "",
    ".",
    "..",
    "invalid/revision",
  ])(
    "rejects invalid revision identifier %j",
    (revisionId) => {
      expect(() =>
        planHabitLifecycleTransition(
          createPlanInput({
            revisionId,
          })
        )
      ).toThrow();
    }
  );

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])(
    "rejects invalid expected version %s",
    (expectedVersion) => {
      expect(() =>
        planHabitLifecycleTransition(
          createPlanInput({
            expectedVersion,
          })
        )
      ).toThrow();
    }
  );

  it.each([
    "",
    "invalid-date",
    "2026-02-29",
    "2026-13-01",
    "2026-12-32",
  ])(
    "rejects invalid current date %j",
    (today) => {
      expect(() =>
        planHabitLifecycleTransition(
          createPlanInput({
            today,
          })
        )
      ).toThrow();
    }
  );

  it.each([
    "",
    "invalid-timestamp",
    "2026-12-04",
  ])(
    "rejects invalid timestamps %j",
    (timestamp) => {
      expect(() =>
        planHabitLifecycleTransition(
          createPlanInput({
            timestamp,
          })
        )
      ).toThrow();
    }
  );

  it("rejects an invalid lifecycle action", () => {
    expect(() =>
      planHabitLifecycleTransition(
        createPlanInput({
          action:
            "delete" as HabitLifecycleAction,
        })
      )
    ).toThrow(
      HabitInvalidLifecycleActionError
    );
  });

  it("rejects an invalid habit definition", () => {
    const habit: Habit = {
      ...createTestHabit(),

      id: "invalid/habit",
    };

    expect(() =>
      planHabitLifecycleTransition(
        createPlanInput({
          habit,
        })
      )
    ).toThrow();
  });
});

/* =========================================================
   Lifecycle error contracts
========================================================= */

describe("Habit lifecycle error contracts", () => {
  it("provides a recognizable invalid action error", () => {
    const error =
      new HabitInvalidLifecycleActionError(
        "delete"
      );

    expect(error).toBeInstanceOf(Error);

    expect(error.name).toBe(
      "HabitInvalidLifecycleActionError"
    );

    expect(error.message).toContain(
      "delete"
    );
  });

  it("preserves the rejected transition details", () => {
    const error =
      new HabitInvalidLifecycleTransitionError(
        "archived",
        "pause"
      );

    expect(error.name).toBe(
      "HabitInvalidLifecycleTransitionError"
    );

    expect(error.status).toBe(
      "archived"
    );

    expect(error.action).toBe("pause");
  });

  it("provides a recognizable integrity error", () => {
    const error =
      new HabitLifecycleIntegrityError(
        "Invalid revision history."
      );

    expect(error).toBeInstanceOf(Error);

    expect(error.name).toBe(
      "HabitLifecycleIntegrityError"
    );

    expect(error.message).toBe(
      "Invalid revision history."
    );
  });
});