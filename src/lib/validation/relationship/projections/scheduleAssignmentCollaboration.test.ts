import { describe, expect, it } from "vitest";

import {
  createAssignmentStateFingerprint,
} from "@/features/relationship/shared/collaboration/scheduleAssignmentState";

import {
  sharedScheduleAssignmentContentSchema,
  type SharedScheduleAssignmentState,
} from "./schedule";

const referenceDate = "2026-12-30";

function createState(
  overrides: Partial<SharedScheduleAssignmentState> = {},
): SharedScheduleAssignmentState {
  return {
    label: "Morning routine",
    enabled: true,
    priority: 10,
    recurrence: {
      type: "daily",
      startDate: "2027-01-01",
      endDate: null,
      daysOfWeek: [],
    },
    ...overrides,
  };
}

function createProjection(
  state = createState(),
  collaboration = {
    detailsEditable: true,
    priorityEditable: true,
    recurrenceEditable: true,
    referenceDate: referenceDate as string | null,
  },
) {
  return {
    ...state,
    stateFingerprint: createAssignmentStateFingerprint(state),
    collaboration,
  };
}

const readOnly = {
  detailsEditable: false,
  priorityEditable: false,
  recurrenceEditable: false,
  referenceDate,
};

describe("Shared assignment collaboration projection", () => {
  it("accepts a fully editable future assignment", () => {
    expect(
      sharedScheduleAssignmentContentSchema.safeParse(
        createProjection(),
      ).success,
    ).toBe(true);
  });

  it.each([
    "2026-12-01",
    "2026-12-30",
  ])("allows metadata editing for an active assignment starting %s", (startDate) => {
    const state = createState({
      recurrence: {
        ...createState().recurrence,
        startDate,
      },
    });

    expect(
      sharedScheduleAssignmentContentSchema.safeParse(
        createProjection(state, {
          ...readOnly,
          detailsEditable: true,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts an expired assignment as read-only", () => {
    const state = createState({
      recurrence: {
        ...createState().recurrence,
        startDate: "2026-12-01",
        endDate: "2026-12-29",
      },
    });

    expect(
      sharedScheduleAssignmentContentSchema.safeParse(
        createProjection(state, readOnly),
      ).success,
    ).toBe(true);
  });

  it("accepts a disabled assignment as read-only", () => {
    expect(
      sharedScheduleAssignmentContentSchema.safeParse(
        createProjection(
          createState({ enabled: false }),
          readOnly,
        ),
      ).success,
    ).toBe(true);
  });

  it("fails closed without an owner reference date", () => {
    expect(
      sharedScheduleAssignmentContentSchema.safeParse(
        createProjection(createState(), {
          ...readOnly,
          referenceDate: null,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts historical projections without collaboration metadata", () => {
    const state = createState();

    expect(
      sharedScheduleAssignmentContentSchema.safeParse({
        ...state,
        stateFingerprint:
          createAssignmentStateFingerprint(state),
      }).success,
    ).toBe(true);
  });

  it("rejects editing eligibility on disabled assignments", () => {
    expect(
      sharedScheduleAssignmentContentSchema.safeParse(
        createProjection(createState({ enabled: false })),
      ).success,
    ).toBe(false);
  });

  it("rejects editing eligibility without a reference date", () => {
    const projection = createProjection();

    expect(
      sharedScheduleAssignmentContentSchema.safeParse({
        ...projection,
        collaboration: {
          ...projection.collaboration,
          referenceDate: null,
        },
      }).success,
    ).toBe(false);
  });

  it.each([
    "detailsEditable",
    "priorityEditable",
    "recurrenceEditable",
  ] as const)("rejects inconsistent %s metadata", (field) => {
    const projection = createProjection();

    expect(
      sharedScheduleAssignmentContentSchema.safeParse({
        ...projection,
        collaboration: {
          ...projection.collaboration,
          [field]: false,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects future-only editing on an active assignment", () => {
    const state = createState({
      recurrence: {
        ...createState().recurrence,
        startDate: referenceDate,
      },
    });

    expect(
      sharedScheduleAssignmentContentSchema.safeParse(
        createProjection(state),
      ).success,
    ).toBe(false);
  });

  it("rejects an invalid state fingerprint", () => {
    expect(
      sharedScheduleAssignmentContentSchema.safeParse({
        ...createProjection(),
        stateFingerprint: "invalid-fingerprint",
      }).success,
    ).toBe(false);
  });
});
