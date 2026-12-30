import {
  describe,
  expect,
  it,
} from "vitest";

import { SCHEDULE_LIMITS } from "@/config/schedule";

import {
  createAssignmentStateFingerprint,
} from "@/features/relationship/shared/collaboration/scheduleAssignmentState";

import {
  sharedScheduleRecurrenceSchema,
  sharedScheduleAssignmentStateSchema,
  sharedScheduleAssignmentContentSchema,
} from "./schedule";

import type {
  SharedScheduleAssignmentState,
  SharedScheduleRecurrence,
} from "./schedule";

function recurrence(
  overrides: Partial<SharedScheduleRecurrence> = {},
): SharedScheduleRecurrence {
  return {
    type: "daily",
    startDate: "2026-12-29",
    endDate: null,
    daysOfWeek: [],
    ...overrides,
  };
}

function assignmentState(
  overrides: Partial<SharedScheduleAssignmentState> = {},
): SharedScheduleAssignmentState {
  return {
    label: "Morning routine",
    enabled: true,
    priority: 1,
    recurrence: recurrence(),
    ...overrides,
  };
}

function assignment(
  overrides: Partial<SharedScheduleAssignmentState> = {},
) {
  const state = assignmentState(overrides);

  return {
    ...state,
    stateFingerprint:
      createAssignmentStateFingerprint(state),
  };
}

/* =========================================================
   Recurrence validation
========================================================= */

describe("sharedScheduleRecurrenceSchema", () => {
  it("accepts daily recurrence", () => {
    const value = recurrence();

    expect(
      sharedScheduleRecurrenceSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts weekly recurrence", () => {
    const value = recurrence({
      type: "weekly",
      daysOfWeek: [
        "friday",
        "monday",
        "wednesday",
      ],
    });

    expect(
      sharedScheduleRecurrenceSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts date-range recurrence", () => {
    const value = recurrence({
      type: "date-range",
      endDate: "2027-01-15",
    });

    expect(
      sharedScheduleRecurrenceSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts all seven weekdays in canonical order", () => {
    const value = recurrence({
      type: "weekly",
      daysOfWeek: [
        "friday",
        "monday",
        "saturday",
        "sunday",
        "thursday",
        "tuesday",
        "wednesday",
      ],
    });

    expect(
      sharedScheduleRecurrenceSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts a valid leap-year date", () => {
    expect(
      sharedScheduleRecurrenceSchema.safeParse(
        recurrence({
          startDate: "2028-02-29",
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    { type: "monthly" },
    { type: "unknown" },
    { type: null },
    { startDate: "" },
    { startDate: "2026-02-29" },
    { startDate: "2026-04-31" },
    { startDate: "2026-13-01" },
    { startDate: "2026-00-01" },
    { startDate: "2026-12-32" },
    { startDate: "2026-1-1" },
    { startDate: "29/12/2026" },
    { startDate: "2026-12-29T00:00:00Z" },
    { startDate: null },
    { startDate: undefined },
    { endDate: "2026-02-30" },
    { endDate: "2026-12-28" },
    { endDate: undefined },
    { daysOfWeek: null },
    { daysOfWeek: undefined },
    { daysOfWeek: "monday" },
    { daysOfWeek: ["Monday"] },
    { daysOfWeek: ["holiday"] },
    { timezone: "UTC" },
    { notes: "private" },
  ])("rejects invalid recurrence %#", (changes) => {
    expect(
      sharedScheduleRecurrenceSchema.safeParse({
        ...recurrence(),
        ...changes,
      }).success,
    ).toBe(false);
  });

  it("rejects weekly recurrence without weekdays", () => {
    expect(
      sharedScheduleRecurrenceSchema.safeParse(
        recurrence({
          type: "weekly",
          daysOfWeek: [],
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects duplicate weekdays", () => {
    expect(
      sharedScheduleRecurrenceSchema.safeParse(
        recurrence({
          type: "weekly",
          daysOfWeek: [
            "monday",
            "monday",
          ],
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects noncanonical weekday ordering", () => {
    expect(
      sharedScheduleRecurrenceSchema.safeParse(
        recurrence({
          type: "weekly",
          daysOfWeek: [
            "monday",
            "friday",
          ],
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects date-range recurrence without an end date", () => {
    expect(
      sharedScheduleRecurrenceSchema.safeParse(
        recurrence({
          type: "date-range",
          endDate: null,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects more than seven weekdays", () => {
    expect(
      sharedScheduleRecurrenceSchema.safeParse(
        recurrence({
          type: "weekly",
          daysOfWeek: [
            "friday",
            "monday",
            "saturday",
            "sunday",
            "thursday",
            "tuesday",
            "wednesday",
            "wednesday",
          ],
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Assignment state validation
========================================================= */

describe("sharedScheduleAssignmentStateSchema", () => {
  it("preserves valid assignment state", () => {
    const value = assignmentState();

    expect(
      sharedScheduleAssignmentStateSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts a null label", () => {
    expect(
      sharedScheduleAssignmentStateSchema.safeParse(
        assignmentState({
          label: null,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts disabled assignments", () => {
    expect(
      sharedScheduleAssignmentStateSchema.safeParse(
        assignmentState({
          enabled: false,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts minimum priority", () => {
    expect(
      sharedScheduleAssignmentStateSchema.safeParse(
        assignmentState({
          priority: 0,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts maximum priority", () => {
    expect(
      sharedScheduleAssignmentStateSchema.safeParse(
        assignmentState({
          priority:
            SCHEDULE_LIMITS.maximumAssignmentPriority,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts the maximum label length", () => {
    expect(
      sharedScheduleAssignmentStateSchema.safeParse(
        assignmentState({
          label: "a".repeat(
            SCHEDULE_LIMITS.assignmentLabel,
          ),
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    { label: "" },
    { label: " " },
    { label: " Morning routine" },
    { label: "Morning routine " },
    { label: undefined },
    { label: 123 },
    {
      label: "a".repeat(
        SCHEDULE_LIMITS.assignmentLabel + 1,
      ),
    },
    { enabled: "true" },
    { enabled: 1 },
    { enabled: null },
    { enabled: undefined },
    { priority: -1 },
    { priority: 0.5 },
    { priority: NaN },
    { priority: Infinity },
    { priority: "1" },
    { priority: undefined },
    {
      priority:
        SCHEDULE_LIMITS.maximumAssignmentPriority + 1,
    },
    { recurrence: null },
    { recurrence: undefined },
  ])("rejects invalid assignment state %#", (changes) => {
    expect(
      sharedScheduleAssignmentStateSchema.safeParse({
        ...assignmentState(),
        ...changes,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Fingerprint integrity
========================================================= */

describe("sharedScheduleAssignmentContentSchema", () => {
  it("accepts a matching state fingerprint", () => {
    const value = assignment();

    expect(
      sharedScheduleAssignmentContentSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts a null label with its matching fingerprint", () => {
    const value = assignment({
      label: null,
    });

    expect(
      sharedScheduleAssignmentContentSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts disabled state with its matching fingerprint", () => {
    const value = assignment({
      enabled: false,
    });

    expect(
      sharedScheduleAssignmentContentSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts weekly recurrence with its matching fingerprint", () => {
    const value = assignment({
      recurrence: recurrence({
        type: "weekly",
        daysOfWeek: [
          "friday",
          "monday",
        ],
      }),
    });

    expect(
      sharedScheduleAssignmentContentSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts date-range recurrence with its matching fingerprint", () => {
    const value = assignment({
      recurrence: recurrence({
        type: "date-range",
        endDate: "2027-01-15",
      }),
    });

    expect(
      sharedScheduleAssignmentContentSchema.parse(value),
    ).toEqual(value);
  });

  it.each([
    "",
    "invalid-fingerprint",
    "a".repeat(8193),
    null,
    undefined,
    123,
  ])("rejects malformed fingerprints %#", (stateFingerprint) => {
    expect(
      sharedScheduleAssignmentContentSchema.safeParse({
        ...assignment(),
        stateFingerprint,
      }).success,
    ).toBe(false);
  });

  it.each([
    { label: "Different label" },
    { label: null },
    { enabled: false },
    { priority: 0 },
    {
      recurrence: recurrence({
        startDate: "2026-12-30",
      }),
    },
    {
      recurrence: recurrence({
        type: "date-range",
        endDate: "2027-01-15",
      }),
    },
    {
      recurrence: recurrence({
        type: "weekly",
        daysOfWeek: ["monday"],
      }),
    },
  ])("rejects changed state with a stale fingerprint %#", (changes) => {
    expect(
      sharedScheduleAssignmentContentSchema.safeParse({
        ...assignment(),
        ...changes,
      }).success,
    ).toBe(false);
  });

  it("detects changes to the recurrence end date", () => {
    const value = assignment({
      recurrence: recurrence({
        type: "date-range",
        endDate: "2027-01-15",
      }),
    });

    expect(
      sharedScheduleAssignmentContentSchema.safeParse({
        ...value,
        recurrence: {
          ...value.recurrence,
          endDate: "2027-01-16",
        },
      }).success,
    ).toBe(false);
  });

  it("detects changes to recurrence weekdays", () => {
    const value = assignment({
      recurrence: recurrence({
        type: "weekly",
        daysOfWeek: ["monday"],
      }),
    });

    expect(
      sharedScheduleAssignmentContentSchema.safeParse({
        ...value,
        recurrence: {
          ...value.recurrence,
          daysOfWeek: [
            "friday",
            "monday",
          ],
        },
      }).success,
    ).toBe(false);
  });

  it("accepts changed state with a recomputed fingerprint", () => {
    const original = assignment();

    const updated = assignment({
      label: "Updated routine",
      enabled: false,
      priority: 0,
    });

    expect(updated.stateFingerprint)
      .not.toBe(original.stateFingerprint);

    expect(
      sharedScheduleAssignmentContentSchema.parse(updated),
    ).toEqual(updated);
  });

  it("does not allow a fingerprint to bypass recurrence validation", () => {
    const value = assignment({
      recurrence: recurrence({
        type: "weekly",
        daysOfWeek: [],
      }),
    });

    expect(
      sharedScheduleAssignmentContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("does not allow a fingerprint to bypass priority validation", () => {
    const value = assignment({
      priority: -1,
    });

    expect(
      sharedScheduleAssignmentContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("requires all projected fields", () => {
    for (const field of Object.keys(assignment())) {
      const value = assignment();

      Reflect.deleteProperty(value, field);

      expect(
        sharedScheduleAssignmentContentSchema.safeParse(value)
          .success,
      ).toBe(false);
    }
  });
});

/* =========================================================
   Assignment privacy boundaries
========================================================= */

describe("shared schedule assignment privacy", () => {
  it.each([
    "id",
    "userId",
    "ownerUserId",
    "templateId",
    "assignmentId",
    "createdAt",
    "updatedAt",
    "notes",
    "privateNotes",
    "archived",
    "permissions",
    "grantId",
    "version",
  ])("rejects protected assignment field %s", (field) => {
    expect(
      sharedScheduleAssignmentContentSchema.safeParse({
        ...assignment(),
        [field]: "private",
      }).success,
    ).toBe(false);
  });

  it.each([
    "id",
    "userId",
    "templateId",
    "timezone",
    "notes",
    "exceptions",
    "privateNotes",
  ])("rejects unexpected recurrence field %s", (field) => {
    const value = assignment();

    expect(
      sharedScheduleAssignmentContentSchema.safeParse({
        ...value,
        recurrence: {
          ...value.recurrence,
          [field]: "private",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects protected fields even with a matching fingerprint", () => {
    const state = {
      ...assignmentState(),
      privateNotes: "Private information",
    };

    expect(
      sharedScheduleAssignmentContentSchema.safeParse({
        ...state,
        stateFingerprint:
          createAssignmentStateFingerprint(state),
      }).success,
    ).toBe(false);
  });
});
