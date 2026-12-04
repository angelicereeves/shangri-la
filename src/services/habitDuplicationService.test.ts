import {
  beforeEach,
  afterEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  createTestHabit,
  createTestHabitRevision,
  TEST_USER_ID,
  TEST_HABIT_ID,
} from "@/features/habits/testing/fixtures";

import {
  extractHabitConfiguration,
} from "@/features/habits/utils/revisions";

import type {
  HabitStatus,
} from "@/types/habits";

/* =========================================================
   Mock Firebase client
========================================================= */

vi.mock("@/lib/firebase/client", () => ({
  db: {},
}));

vi.mock(
  "@/lib/firebase/habitDeletionProtection",
  async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import(
          "@/lib/firebase/habitDeletionProtection"
        )
      >();

    return {
      ...original,

      assertHabitMutationAllowedFromServer:
        vi.fn(),
    };
  }
);

import {
  assertHabitMutationAllowedFromServer,
} from "@/lib/firebase/habitDeletionProtection";

import {
  HabitDeletionInProgressError,
  HabitDeletionIntegrityError,
} from "@/features/habits/utils/deletion";

const mockDeletionProtection = vi.mocked(
  assertHabitMutationAllowedFromServer
);

/* =========================================================
   Mock persistence services

   Preserve the real error classes and pure integrity
   utilities while replacing network operations.
========================================================= */

vi.mock("./habitService", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("./habitService")
    >();

  return {
    ...original,

    createHabit: vi.fn(),

    requireHabit: vi.fn(),
  };
});

vi.mock(
  "./habitRevisionService",
  async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import("./habitRevisionService")
      >();

    return {
      ...original,

      getValidatedHabitRevisionHistory:
        vi.fn(),
    };
  }
);

import {
  createHabit,
  requireHabit,
  HabitConflictError,
  HabitNotFoundError,
  HabitCreationVerificationError,
} from "./habitService";

import {
  getValidatedHabitRevisionHistory,
} from "./habitRevisionService";

import {
  duplicateHabit,
} from "./habitDuplicationService";

/* =========================================================
   Mock references
========================================================= */

const mockCreateHabit =
  vi.mocked(createHabit);

const mockRequireHabit =
  vi.mocked(requireHabit);

const mockGetRevisionHistory =
  vi.mocked(
    getValidatedHabitRevisionHistory
  );

/* =========================================================
   Test constants
========================================================= */

const DUPLICATE_HABIT_ID =
  "duplicate-habit-001";

const DUPLICATE_REVISION_ID =
  "duplicate-revision-001";

const CURRENT_DATE =
  "2026-12-04";

const CURRENT_TIMESTAMP =
  "2026-12-04T12:00:00.000Z";

/* =========================================================
   Test setup
========================================================= */

beforeEach(() => {
  vi.resetAllMocks();

  mockDeletionProtection.mockResolvedValue(
    undefined
  );

  vi.useFakeTimers();

  vi.setSystemTime(
    new Date(CURRENT_TIMESTAMP)
  );

  const habit = createTestHabit();

  const revision =
    createTestHabitRevision();

  mockRequireHabit.mockResolvedValue(
    habit
  );

  mockGetRevisionHistory.mockResolvedValue([
    revision,
  ]);

  mockCreateHabit.mockImplementation(
    async (uid, configuration) =>
      createTestHabit({
        ...configuration,

        id: DUPLICATE_HABIT_ID,

        userId: uid,

        currentRevisionId:
          DUPLICATE_REVISION_ID,

        status: "active",

        version: 1,

        createdAt: CURRENT_TIMESTAMP,

        updatedAt: CURRENT_TIMESTAMP,
      })
  );
});

afterEach(() => {
  vi.useRealTimers();
});

/* =========================================================
   Successful duplication
========================================================= */

describe("Successful habit duplication", () => {
  it("duplicates an existing habit", async () => {
    const result = await duplicateHabit(
      TEST_USER_ID,

      TEST_HABIT_ID,

      {
        expectedVersion: 1,
      }
    );

    expect(result.id).toBe(
      DUPLICATE_HABIT_ID
    );

    expect(result.id).not.toBe(
      TEST_HABIT_ID
    );
  });

  it("delegates creation to the existing habit service", async () => {
    await duplicateHabit(
      TEST_USER_ID,

      TEST_HABIT_ID,

      {
        expectedVersion: 1,
      }
    );

    expect(
      mockCreateHabit
    ).toHaveBeenCalledTimes(1);

    expect(
      mockCreateHabit
    ).toHaveBeenCalledWith(
      TEST_USER_ID,

      expect.objectContaining({
        name: "Daily Exercise (Copy)",

        startDate: CURRENT_DATE,

        endDate: null,
      }),
      {
        sourceHabit: createTestHabit(),
      }
    );
  });

  it("returns the persisted duplicate", async () => {
    const result = await duplicateHabit(
      TEST_USER_ID,

      TEST_HABIT_ID,

      {
        expectedVersion: 1,
      }
    );

    expect(result).toMatchObject({
      id: DUPLICATE_HABIT_ID,

      userId: TEST_USER_ID,

      currentRevisionId:
        DUPLICATE_REVISION_ID,

      status: "active",

      version: 1,
    });
  });

  it("uses a new initial revision identifier", async () => {
    const result = await duplicateHabit(
      TEST_USER_ID,

      TEST_HABIT_ID,

      {
        expectedVersion: 1,
      }
    );

    expect(
      result.currentRevisionId
    ).not.toBe(
      createTestHabit().currentRevisionId
    );
  });

  it("retrieves the source habit twice", async () => {
    await duplicateHabit(
      TEST_USER_ID,

      TEST_HABIT_ID,

      {
        expectedVersion: 1,
      }
    );

    expect(
      mockRequireHabit
    ).toHaveBeenCalledTimes(2);

    expect(
      mockRequireHabit
    ).toHaveBeenCalledWith(
      TEST_USER_ID,

      TEST_HABIT_ID
    );
  });

  it("retrieves the validated source revision history", async () => {
    await duplicateHabit(
      TEST_USER_ID,

      TEST_HABIT_ID,

      {
        expectedVersion: 1,
      }
    );

    expect(
      mockGetRevisionHistory
    ).toHaveBeenCalledTimes(1);

    expect(
      mockGetRevisionHistory
    ).toHaveBeenCalledWith(
      TEST_USER_ID,

      TEST_HABIT_ID
    );
  });

  it("does not modify the source habit", async () => {
    const habit = createTestHabit();

    const original = structuredClone(habit);

    mockRequireHabit.mockResolvedValue(
      habit
    );

    await duplicateHabit(
      TEST_USER_ID,

      TEST_HABIT_ID,

      {
        expectedVersion: 1,
      }
    );

    expect(habit).toEqual(original);
  });
});

/* =========================================================
   Custom duplicate names
========================================================= */

describe("Duplicate habit naming", () => {
  it("accepts a custom name", async () => {
    const result = await duplicateHabit(
      TEST_USER_ID,

      TEST_HABIT_ID,

      {
        expectedVersion: 1,

        name: "Evening Exercise",
      }
    );

    expect(result.name).toBe(
      "Evening Exercise"
    );
  });

  it("trims a custom name", async () => {
    const result = await duplicateHabit(
      TEST_USER_ID,

      TEST_HABIT_ID,

      {
        expectedVersion: 1,

        name: "  Morning Exercise  ",
      }
    );

    expect(result.name).toBe(
      "Morning Exercise"
    );
  });

  it("rejects an invalid custom name before reading Firestore", async () => {
    await expect(
      duplicateHabit(
        TEST_USER_ID,

        TEST_HABIT_ID,

        {
          expectedVersion: 1,

          name: "   ",
        }
      )
    ).rejects.toThrow();

    expect(
      mockRequireHabit
    ).not.toHaveBeenCalled();

    expect(
      mockCreateHabit
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Timezone-aware duplication
========================================================= */

describe("Timezone-aware habit duplication", () => {
  it.each([
    {
      timezone: "Europe/Tirane",

      timestamp:
        "2026-12-04T23:30:00.000Z",

      expectedDate: "2026-12-05",
    },
    {
      timezone: "America/Los_Angeles",

      timestamp:
        "2026-12-04T02:00:00.000Z",

      expectedDate: "2026-12-03",
    },
    {
      timezone: "Asia/Tokyo",

      timestamp:
        "2026-12-04T18:00:00.000Z",

      expectedDate: "2026-12-05",
    },
    {
      timezone: "UTC",

      timestamp:
        "2026-12-04T23:59:00.000Z",

      expectedDate: "2026-12-04",
    },
  ])(
    "uses the local calendar date in $timezone",
    async ({
      timezone,
      timestamp,
      expectedDate,
    }) => {
      vi.setSystemTime(
        new Date(timestamp)
      );

      const habit = createTestHabit({
        timezone,
      });

      const revision =
        createTestHabitRevision({
          timezone,
        });

      mockRequireHabit.mockResolvedValue(
        habit
      );

      mockGetRevisionHistory.mockResolvedValue([
        revision,
      ]);

      const result =
        await duplicateHabit(
          TEST_USER_ID,

          TEST_HABIT_ID,

          {
            expectedVersion: 1,
          }
        );

      expect(result.startDate).toBe(
        expectedDate
      );

      expect(result.timezone).toBe(
        timezone
      );
    }
  );
});

/* =========================================================
   Lifecycle independence
========================================================= */

describe("Duplicate habit lifecycle independence", () => {
  const statuses: HabitStatus[] = [
    "active",
    "paused",
    "archived",
  ];

  it.each(statuses)(
    "creates an active duplicate from a %s habit",
    async (status) => {
      const habit = createTestHabit({
        status,
      });

      const revision =
        createTestHabitRevision({
          status,
        });

      mockRequireHabit.mockResolvedValue(
        habit
      );

      mockGetRevisionHistory.mockResolvedValue([
        revision,
      ]);

      const result =
        await duplicateHabit(
          TEST_USER_ID,

          TEST_HABIT_ID,

          {
            expectedVersion: 1,
          }
        );

      expect(result.status).toBe(
        "active"
      );

      expect(habit.status).toBe(status);
    }
  );

  it("duplicates an expired habit with a fresh lifespan", async () => {
    const habit = createTestHabit({
      startDate: "2026-01-01",

      endDate: "2026-02-01",
    });

    const revision =
      createTestHabitRevision({
        startDate: habit.startDate,

        endDate: habit.endDate,

        effectiveFrom: habit.startDate,
      });

    mockRequireHabit.mockResolvedValue(
      habit
    );

    mockGetRevisionHistory.mockResolvedValue([
      revision,
    ]);

    const result = await duplicateHabit(
      TEST_USER_ID,

      TEST_HABIT_ID,

      {
        expectedVersion: 1,
      }
    );

    expect(result.startDate).toBe(
      CURRENT_DATE
    );

    expect(result.endDate).toBeNull();
  });
});

/* =========================================================
   Pending configuration changes
========================================================= */

describe("Duplicate latest saved configuration", () => {
  it("copies a pending future tracking target", async () => {
    const initialRevision =
      createTestHabitRevision({
        tracking: {
          type: "quantity",

          target: 10,

          unit: "pages",
        },
      });

    const latestRevision =
      createTestHabitRevision({
        id: "future-revision-002",

        revisionNumber: 2,

        effectiveFrom: "2026-12-05",

        tracking: {
          type: "quantity",

          target: 25,

          unit: "pages",
        },
      });

    const habit = createTestHabit({
      ...extractHabitConfiguration(
        latestRevision
      ),

      version: 2,

      currentRevisionId:
        latestRevision.id,
    });

    mockRequireHabit.mockResolvedValue(
      habit
    );

    mockGetRevisionHistory.mockResolvedValue([
      initialRevision,

      latestRevision,
    ]);

    const result = await duplicateHabit(
      TEST_USER_ID,

      TEST_HABIT_ID,

      {
        expectedVersion: 2,
      }
    );

    expect(result.tracking).toEqual({
      type: "quantity",

      target: 25,

      unit: "pages",
    });

    expect(result.startDate).toBe(
      CURRENT_DATE
    );

    expect(result.version).toBe(1);
  });
});

/* =========================================================
   Metadata isolation
========================================================= */

describe("Duplicate habit metadata isolation", () => {
  it("passes only configuration fields to the creation service", async () => {
    await duplicateHabit(
      TEST_USER_ID,

      TEST_HABIT_ID,

      {
        expectedVersion: 1,
      }
    );

    const configuration =
      mockCreateHabit.mock.calls[0][1];

    expect(
      Object.keys(configuration).sort()
    ).toEqual(
      [
        "name",
        "description",
        "category",
        "customCategory",
        "color",
        "icon",
        "tracking",
        "recurrence",
        "startDate",
        "endDate",
        "timezone",
      ].sort()
    );
  });

  it("does not pass source identifiers to the creation service", async () => {
    await duplicateHabit(
      TEST_USER_ID,

      TEST_HABIT_ID,

      {
        expectedVersion: 1,
      }
    );

    const configuration =
      mockCreateHabit.mock.calls[0][1];

    expect(configuration).not.toHaveProperty(
      "id"
    );

    expect(configuration).not.toHaveProperty(
      "currentRevisionId"
    );

    expect(configuration).not.toHaveProperty(
      "version"
    );

    expect(configuration).not.toHaveProperty(
      "status"
    );
  });
});

/* =========================================================
   Optimistic concurrency
========================================================= */

describe("Habit duplication concurrency", () => {
  it("rejects a stale expected version", async () => {
    await expect(
      duplicateHabit(
        TEST_USER_ID,

        TEST_HABIT_ID,

        {
          expectedVersion: 2,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitConflictError
    );

    expect(
      mockGetRevisionHistory
    ).not.toHaveBeenCalled();

    expect(
      mockCreateHabit
    ).not.toHaveBeenCalled();
  });

  it("rejects a source habit modified during retrieval", async () => {
    const original = createTestHabit();

    const updated = createTestHabit({
      version: 2,

      name: "Updated Exercise",

      currentRevisionId:
        "updated-revision-002",
    });

    mockRequireHabit
      .mockResolvedValueOnce(original)
      .mockResolvedValueOnce(updated);

    await expect(
      duplicateHabit(
        TEST_USER_ID,

        TEST_HABIT_ID,

        {
          expectedVersion: 1,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitConflictError
    );

    expect(
      mockCreateHabit
    ).not.toHaveBeenCalled();
  });

  it("rejects inconsistent configuration without a version change", async () => {
    const original = createTestHabit();

    const updated = createTestHabit({
      name: "Unexpected Name",
    });

    mockRequireHabit
      .mockResolvedValueOnce(original)
      .mockResolvedValueOnce(updated);

    await expect(
      duplicateHabit(
        TEST_USER_ID,

        TEST_HABIT_ID,

        {
          expectedVersion: 1,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitConflictError
    );

    expect(
      mockCreateHabit
    ).not.toHaveBeenCalled();
  });

  it("rejects a source habit deleted during retrieval", async () => {
    mockRequireHabit
      .mockResolvedValueOnce(
        createTestHabit()
      )
      .mockRejectedValueOnce(
        new HabitNotFoundError()
      );

    await expect(
      duplicateHabit(
        TEST_USER_ID,

        TEST_HABIT_ID,

        {
          expectedVersion: 1,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitNotFoundError
    );

    expect(
      mockCreateHabit
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Revision history integrity
========================================================= */

describe("Habit duplication revision integrity", () => {
  it("rejects missing revision history", async () => {
    mockGetRevisionHistory.mockResolvedValue(
      []
    );

    await expect(
      duplicateHabit(
        TEST_USER_ID,

        TEST_HABIT_ID,

        {
          expectedVersion: 1,
        }
      )
    ).rejects.toThrow();

    expect(
      mockCreateHabit
    ).not.toHaveBeenCalled();
  });

  it("rejects revision history belonging to another habit", async () => {
    mockGetRevisionHistory.mockResolvedValue([
      createTestHabitRevision({
        habitId: "different-habit",
      }),
    ]);

    await expect(
      duplicateHabit(
        TEST_USER_ID,

        TEST_HABIT_ID,

        {
          expectedVersion: 1,
        }
      )
    ).rejects.toThrow();

    expect(
      mockCreateHabit
    ).not.toHaveBeenCalled();
  });

  it("rejects revision history belonging to another user", async () => {
    mockGetRevisionHistory.mockResolvedValue([
      createTestHabitRevision({
        userId: "different-user",
      }),
    ]);

    await expect(
      duplicateHabit(
        TEST_USER_ID,

        TEST_HABIT_ID,

        {
          expectedVersion: 1,
        }
      )
    ).rejects.toThrow();

    expect(
      mockCreateHabit
    ).not.toHaveBeenCalled();
  });

  it("rejects revision configuration inconsistent with the source habit", async () => {
    mockGetRevisionHistory.mockResolvedValue([
      createTestHabitRevision({
        name: "Inconsistent Name",
      }),
    ]);

    await expect(
      duplicateHabit(
        TEST_USER_ID,

        TEST_HABIT_ID,

        {
          expectedVersion: 1,
        }
      )
    ).rejects.toThrow();

    expect(
      mockCreateHabit
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Input validation
========================================================= */

describe("Habit duplication input validation", () => {
  it.each([
    "",
    ".",
    "..",
    "invalid/user",
  ])(
    "rejects invalid user identifier %j",
    async (uid) => {
      await expect(
        duplicateHabit(
          uid,

          TEST_HABIT_ID,

          {
            expectedVersion: 1,
          }
        )
      ).rejects.toThrow();

      expect(
        mockRequireHabit
      ).not.toHaveBeenCalled();

      expect(
        mockCreateHabit
      ).not.toHaveBeenCalled();
    }
  );

  it.each([
    "",
    ".",
    "..",
    "invalid/habit",
  ])(
    "rejects invalid habit identifier %j",
    async (habitId) => {
      await expect(
        duplicateHabit(
          TEST_USER_ID,

          habitId,

          {
            expectedVersion: 1,
          }
        )
      ).rejects.toThrow();

      expect(
        mockRequireHabit
      ).not.toHaveBeenCalled();

      expect(
        mockCreateHabit
      ).not.toHaveBeenCalled();
    }
  );

  it.each([
    0,
    -1,
    1.5,
    Infinity,
    NaN,
    Number.MAX_SAFE_INTEGER + 1,
  ])(
    "rejects invalid expected version %s",
    async (expectedVersion) => {
      await expect(
        duplicateHabit(
          TEST_USER_ID,

          TEST_HABIT_ID,

          {
            expectedVersion,
          }
        )
      ).rejects.toThrow();

      expect(
        mockRequireHabit
      ).not.toHaveBeenCalled();

      expect(
        mockCreateHabit
      ).not.toHaveBeenCalled();
    }
  );
});

/* =========================================================
   Persistence error propagation
========================================================= */

describe("Habit duplication persistence errors", () => {
  it("propagates a missing source habit error", async () => {
    mockRequireHabit.mockRejectedValue(
      new HabitNotFoundError()
    );

    await expect(
      duplicateHabit(
        TEST_USER_ID,

        TEST_HABIT_ID,

        {
          expectedVersion: 1,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitNotFoundError
    );

    expect(
      mockCreateHabit
    ).not.toHaveBeenCalled();
  });

  it("propagates revision retrieval failures", async () => {
    const error = new Error(
      "Revision retrieval failed."
    );

    mockGetRevisionHistory.mockRejectedValue(
      error
    );

    await expect(
      duplicateHabit(
        TEST_USER_ID,

        TEST_HABIT_ID,

        {
          expectedVersion: 1,
        }
      )
    ).rejects.toBe(error);

    expect(
      mockCreateHabit
    ).not.toHaveBeenCalled();
  });

  it("propagates transactional creation failures", async () => {
    const error = new Error(
      "Habit creation failed."
    );

    mockCreateHabit.mockRejectedValue(
      error
    );

    await expect(
      duplicateHabit(
        TEST_USER_ID,

        TEST_HABIT_ID,

        {
          expectedVersion: 1,
        }
      )
    ).rejects.toBe(error);

    expect(
      mockCreateHabit
    ).toHaveBeenCalledTimes(1);
  });

  it("preserves post-commit verification errors", async () => {
    const error =
      new HabitCreationVerificationError(
        DUPLICATE_HABIT_ID
      );

    mockCreateHabit.mockRejectedValue(
      error
    );

    await expect(
      duplicateHabit(
        TEST_USER_ID,

        TEST_HABIT_ID,

        {
          expectedVersion: 1,
        }
      )
    ).rejects.toBe(error);

    expect(
      mockCreateHabit
    ).toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Permanent deletion protection
========================================================= */

describe("Habit duplication deletion protection", () => {
  it("checks the source habit before retrieving revision history", async () => {
    const habit = createTestHabit();

    await duplicateHabit(
      TEST_USER_ID,
      TEST_HABIT_ID,
      {
        expectedVersion: 1,
      }
    );

    expect(
      mockDeletionProtection
    ).toHaveBeenCalledWith(habit);

    expect(
      mockDeletionProtection
        .mock.invocationCallOrder[0]
    ).toBeLessThan(
      mockGetRevisionHistory
        .mock.invocationCallOrder[0]
    );
  });

  it.each([
    "active",
    "paused",
    "archived",
  ] as const)(
    "blocks duplication of a deleting %s habit",
    async (status) => {
      mockRequireHabit.mockResolvedValue(
        createTestHabit({ status })
      );

      mockDeletionProtection.mockRejectedValue(
        new HabitDeletionInProgressError(
          TEST_HABIT_ID
        )
      );

      await expect(
        duplicateHabit(
          TEST_USER_ID,
          TEST_HABIT_ID,
          {
            expectedVersion: 1,
          }
        )
      ).rejects.toBeInstanceOf(
        HabitDeletionInProgressError
      );

      expect(
        mockGetRevisionHistory
      ).not.toHaveBeenCalled();

      expect(
        mockCreateHabit
      ).not.toHaveBeenCalled();
    }
  );

  it("fails closed when the deletion lock cannot be retrieved", async () => {
    const error = new Error(
      "Deletion lock retrieval failed."
    );

    mockDeletionProtection.mockRejectedValue(
      error
    );

    await expect(
      duplicateHabit(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          expectedVersion: 1,
        }
      )
    ).rejects.toBe(error);

    expect(
      mockGetRevisionHistory
    ).not.toHaveBeenCalled();

    expect(
      mockCreateHabit
    ).not.toHaveBeenCalled();
  });

  it("rejects inconsistent deletion lock metadata", async () => {
    const error = new HabitDeletionIntegrityError(
      "Inconsistent deletion lock metadata."
    );

    mockDeletionProtection.mockRejectedValue(
      error
    );

    await expect(
      duplicateHabit(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          expectedVersion: 1,
        }
      )
    ).rejects.toBe(error);

    expect(
      mockCreateHabit
    ).not.toHaveBeenCalled();
  });

  it("passes the verified source snapshot to transactional creation", async () => {
    const habit = createTestHabit();

    mockRequireHabit.mockResolvedValue(habit);

    await duplicateHabit(
      TEST_USER_ID,
      TEST_HABIT_ID,
      {
        expectedVersion: 1,
      }
    );

    expect(
      mockCreateHabit
    ).toHaveBeenCalledWith(
      TEST_USER_ID,
      expect.objectContaining({
        startDate: CURRENT_DATE,
        endDate: null,
      }),
      {
        sourceHabit: habit,
      }
    );
  });

  it("propagates deletion detected during transactional creation", async () => {
    mockCreateHabit.mockRejectedValue(
      new HabitDeletionInProgressError(
        TEST_HABIT_ID
      )
    );

    await expect(
      duplicateHabit(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          expectedVersion: 1,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitDeletionInProgressError
    );

    expect(
      mockDeletionProtection
    ).toHaveBeenCalledTimes(1);

    expect(
      mockCreateHabit
    ).toHaveBeenCalledTimes(1);
  });

  it("propagates a source habit conflict detected during creation", async () => {
    mockCreateHabit.mockRejectedValue(
      new HabitConflictError()
    );

    await expect(
      duplicateHabit(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          expectedVersion: 1,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitConflictError
    );
  });

  it("propagates source deletion detected during creation", async () => {
    mockCreateHabit.mockRejectedValue(
      new HabitNotFoundError()
    );

    await expect(
      duplicateHabit(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          expectedVersion: 1,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitNotFoundError
    );
  });

  it("preserves stale version protection before checking deletion", async () => {
    await expect(
      duplicateHabit(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          expectedVersion: 2,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitConflictError
    );

    expect(
      mockDeletionProtection
    ).not.toHaveBeenCalled();

    expect(
      mockCreateHabit
    ).not.toHaveBeenCalled();
  });

  it("preserves ordinary duplication when no deletion lock exists", async () => {
    const result = await duplicateHabit(
      TEST_USER_ID,
      TEST_HABIT_ID,
      {
        expectedVersion: 1,
      }
    );

    expect(result.id).toBe(
      DUPLICATE_HABIT_ID
    );

    expect(result.status).toBe("active");

    expect(result.version).toBe(1);

    expect(result.endDate).toBeNull();

    expect(result.startDate).toBe(
      CURRENT_DATE
    );
  });
});
