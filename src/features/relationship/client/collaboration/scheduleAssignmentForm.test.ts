import { describe, expect, it } from "vitest";

import {
  createScheduleAssignmentDraft,
  createScheduleRecurrenceDraft,
} from "./scheduleAssignmentForm";

const concurrency = {
  expectedUpdatedAt: "2026-12-30T12:00:00.000Z",
  expectedStateFingerprint: "assignment-fingerprint",
};

describe("Schedule assignment mutation drafts", () => {
  it("creates a label-only mutation", () => {
    const payload = {
      ...concurrency,
      changes: { label: "Updated routine" },
    };

    expect(createScheduleAssignmentDraft(payload)).toEqual({
      operation: "assignment.update",
      payload,
    });
  });

  it("creates a priority-only mutation", () => {
    const payload = {
      ...concurrency,
      changes: { priority: 2 },
    };

    expect(createScheduleAssignmentDraft(payload)).toEqual({
      operation: "assignment.update",
      payload,
    });
  });

  it("supports updating both editable fields", () => {
    const payload = {
      ...concurrency,
      changes: {
        label: "Updated routine",
        priority: 2,
      },
    };

    expect(createScheduleAssignmentDraft(payload)).toEqual({
      operation: "assignment.update",
      payload,
    });
  });

  it("rejects empty changes", () => {
    expect(() =>
      createScheduleAssignmentDraft({
        ...concurrency,
        changes: {},
      }),
    ).toThrow();
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects invalid priority %s",
    (priority) => {
      expect(() =>
        createScheduleAssignmentDraft({
          ...concurrency,
          changes: { priority },
        }),
      ).toThrow();
    },
  );

  it("rejects protected assignment fields", () => {
    const changes = {
      label: "Updated routine",
      enabled: false,
    };

    expect(() =>
      createScheduleAssignmentDraft({
        ...concurrency,
        changes,
      }),
    ).toThrow();
  });

  it("requires a valid update timestamp", () => {
    expect(() =>
      createScheduleAssignmentDraft({
        ...concurrency,
        expectedUpdatedAt: "invalid",
        changes: { label: "Updated routine" },
      }),
    ).toThrow();
  });

  it("requires a state fingerprint", () => {
    expect(() =>
      createScheduleAssignmentDraft({
        ...concurrency,
        expectedStateFingerprint: "",
        changes: { label: "Updated routine" },
      }),
    ).toThrow();
  });

  it("does not mutate the supplied payload", () => {
    const payload = Object.freeze({
      ...concurrency,
      changes: Object.freeze({
        label: "Updated routine",
      }),
    });

    const before = JSON.stringify(payload);

    createScheduleAssignmentDraft(payload);

    expect(JSON.stringify(payload)).toBe(before);
  });
});

describe("Schedule recurrence mutation drafts", () => {
  it("creates an independent daily recurrence mutation", () => {
    const payload = {
      ...concurrency,
      recurrence: {
        type: "daily" as const,
        startDate: "2027-01-01",
      },
    };

    expect(createScheduleRecurrenceDraft(payload)).toEqual({
      operation: "recurrence.update",
      payload,
    });
  });

  it("supports weekly recurrence", () => {
    const draft = createScheduleRecurrenceDraft({
      ...concurrency,
      recurrence: {
        type: "weekly",
        startDate: "2027-01-01",
        daysOfWeek: ["monday", "friday"],
      },
    });

    expect(draft.operation).toBe("recurrence.update");

    expect(draft.payload).toMatchObject({
      recurrence: {
        type: "weekly",
        startDate: "2027-01-01",
        daysOfWeek: expect.arrayContaining([
          "monday",
          "friday",
        ]),
      },
    });
  });

  it("supports bounded date ranges", () => {
    expect(
      createScheduleRecurrenceDraft({
        ...concurrency,
        recurrence: {
          type: "date-range",
          startDate: "2027-01-01",
          endDate: "2027-01-31",
        },
      }),
    ).toMatchObject({
      operation: "recurrence.update",
      payload: {
        recurrence: {
          type: "date-range",
          startDate: "2027-01-01",
          endDate: "2027-01-31",
        },
      },
    });
  });

  it("rejects weekly recurrence without weekdays", () => {
    expect(() =>
      createScheduleRecurrenceDraft({
        ...concurrency,
        recurrence: {
          type: "weekly",
          startDate: "2027-01-01",
          daysOfWeek: [],
        },
      }),
    ).toThrow();
  });

  it("rejects reversed date ranges", () => {
    expect(() =>
      createScheduleRecurrenceDraft({
        ...concurrency,
        recurrence: {
          type: "date-range",
          startDate: "2027-01-31",
          endDate: "2027-01-01",
        },
      }),
    ).toThrow();
  });

  it("rejects invalid start dates", () => {
    expect(() =>
      createScheduleRecurrenceDraft({
        ...concurrency,
        recurrence: {
          type: "daily",
          startDate: "invalid",
        },
      }),
    ).toThrow();
  });

  it("rejects a missing state fingerprint", () => {
    expect(() =>
      createScheduleRecurrenceDraft({
        ...concurrency,
        expectedStateFingerprint: "",
        recurrence: {
          type: "daily",
          startDate: "2027-01-01",
        },
      }),
    ).toThrow();
  });
});
