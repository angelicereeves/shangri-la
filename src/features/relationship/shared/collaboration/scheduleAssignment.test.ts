import {
  describe,
  expect,
  it,
} from "vitest";

import {
  createTestScheduleAssignment,
} from "@/features/schedule/testing/fixtures";

import {
  collaborativeAssignmentUpdateSchema,
  collaborativeRecurrenceUpdateSchema,
  SCHEDULE_ASSIGNMENT_OPERATIONS,
} from "./scheduleAssignment";

import {
  buildScheduleAssignmentCandidate,
} from "./scheduleAssignmentCandidate";

import {
  getAssignmentStateFingerprint,
} from "./scheduleAssignmentState";

const now = "2026-12-28T14:00:00.000Z";

const options = {
  occurredAt: now,
  referenceDate: "2026-12-28",
};

function createAssignment() {
  return createTestScheduleAssignment({
    label: "Original assignment",
    enabled: true,
    priority: 10,
    recurrence: {
      type: "daily",
      startDate: "2027-01-01",
    },
  });
}

describe("collaborative assignment contracts", () => {
  const expectedUpdatedAt =
    createAssignment().updatedAt;

  it("defines independent capabilities", () => {
    expect(
      SCHEDULE_ASSIGNMENT_OPERATIONS[
        "assignment.update"
      ].capability,
    ).toBe("assignment.edit");

    expect(
      SCHEDULE_ASSIGNMENT_OPERATIONS[
        "recurrence.update"
      ].capability,
    ).toBe("recurrence.edit");
  });

  it("accepts assignment metadata", () => {
    expect(
      collaborativeAssignmentUpdateSchema.safeParse({
        expectedUpdatedAt,
        expectedStateFingerprint:
          getAssignmentStateFingerprint(createAssignment()),
        changes: {
          label: "Updated",
          priority: 20,
        },
      }).success,
    ).toBe(true);
  });

  it.each([
    "id",
    "userId",
    "templateId",
    "enabled",
    "createdAt",
    "updatedAt",
    "recurrence",
  ])("rejects protected field %s", (field) => {
    expect(
      collaborativeAssignmentUpdateSchema.safeParse({
        expectedUpdatedAt,
        expectedStateFingerprint:
          getAssignmentStateFingerprint(createAssignment()),
        changes: {
          label: "Updated",
          [field]: "unauthorized",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects empty changes", () => {
    expect(
      collaborativeAssignmentUpdateSchema.safeParse({
        expectedUpdatedAt,
        expectedStateFingerprint:
          getAssignmentStateFingerprint(createAssignment()),
        changes: {},
      }).success,
    ).toBe(false);
  });

  it("requires an expected timestamp", () => {
    expect(
      collaborativeAssignmentUpdateSchema.safeParse({
        changes: {
          label: "Updated",
        },
      }).success,
    ).toBe(false);
  });

  it("accepts valid weekly recurrence", () => {
    expect(
      collaborativeRecurrenceUpdateSchema.safeParse({
        expectedUpdatedAt,
        expectedStateFingerprint:
          getAssignmentStateFingerprint(createAssignment()),
        recurrence: {
          type: "weekly",
          startDate: "2027-01-01",
          daysOfWeek: ["monday", "friday"],
        },
      }).success,
    ).toBe(true);
  });

  it.each([
    {
      type: "weekly",
      startDate: "2027-01-01",
    },
    {
      type: "weekly",
      startDate: "2027-01-01",
      daysOfWeek: ["monday", "monday"],
    },
    {
      type: "daily",
      startDate: "2027-01-01",
      daysOfWeek: ["monday"],
    },
    {
      type: "date-range",
      startDate: "2027-01-01",
    },
    {
      type: "daily",
      startDate: "2027-01-01",
      endDate: "2026-12-31",
    },
  ])("rejects invalid recurrence %#", (recurrence) => {
    expect(
      collaborativeRecurrenceUpdateSchema.safeParse({
        expectedUpdatedAt,
        expectedStateFingerprint:
          getAssignmentStateFingerprint(createAssignment()),
        recurrence,
      }).success,
    ).toBe(false);
  });
});

describe("collaborative assignment candidates", () => {
  it("updates upcoming assignment metadata", () => {
    const existing = createAssignment();

    const result =
      buildScheduleAssignmentCandidate(
        existing,
        "assignment.update",
        {
          expectedUpdatedAt: existing.updatedAt,
          expectedStateFingerprint:
            getAssignmentStateFingerprint(existing),
          changes: {
            label: "Updated assignment",
            priority: 20,
          },
        },
        options,
      );

    expect(result.changed).toBe(true);

    expect(result.assignment).toMatchObject({
      id: existing.id,
      userId: existing.userId,
      templateId: existing.templateId,
      enabled: true,
      createdAt: existing.createdAt,
      updatedAt: now,
      label: "Updated assignment",
      priority: 20,
    });
  });

  it("updates upcoming recurrence", () => {
    const existing = createAssignment();

    const recurrence = {
      type: "weekly",
      startDate: "2027-01-02",
      daysOfWeek: ["monday", "friday"],
    };

    const result =
      buildScheduleAssignmentCandidate(
        existing,
        "recurrence.update",
        {
          expectedUpdatedAt: existing.updatedAt,
          expectedStateFingerprint:
            getAssignmentStateFingerprint(existing),
          recurrence,
        },
        options,
      );

    expect(result.changed).toBe(true);

    expect(result.assignment.recurrence)
      .toEqual(recurrence);

    expect(result.changedFields)
      .toEqual(["recurrence"]);
  });

  it("allows current assignment label changes", () => {
    const existing = createTestScheduleAssignment({
      recurrence: {
        type: "daily",
        startDate: "2026-12-01",
      },
    });

    const result =
      buildScheduleAssignmentCandidate(
        existing,
        "assignment.update",
        {
          expectedUpdatedAt: existing.updatedAt,
          expectedStateFingerprint:
            getAssignmentStateFingerprint(existing),
          changes: {
            label: "Updated current assignment",
          },
        },
        options,
      );

    expect(result.changed).toBe(true);
  });

  it("rejects current assignment priority changes", () => {
    const existing = createTestScheduleAssignment({
      priority: 10,
      recurrence: {
        type: "daily",
        startDate: "2026-12-01",
      },
    });

    expect(() =>
      buildScheduleAssignmentCandidate(
        existing,
        "assignment.update",
        {
          expectedUpdatedAt: existing.updatedAt,
          expectedStateFingerprint:
            getAssignmentStateFingerprint(existing),
          changes: {
            priority: 20,
          },
        },
        options,
      ),
    ).toThrow();
  });

  it("rejects current assignment recurrence changes", () => {
    const existing = createTestScheduleAssignment({
      recurrence: {
        type: "daily",
        startDate: "2026-12-01",
      },
    });

    expect(() =>
      buildScheduleAssignmentCandidate(
        existing,
        "recurrence.update",
        {
          expectedUpdatedAt: existing.updatedAt,
          expectedStateFingerprint:
            getAssignmentStateFingerprint(existing),
          recurrence: {
            type: "daily",
            startDate: "2027-01-01",
          },
        },
        options,
      ),
    ).toThrow();
  });

  it.each([
    "2026-12-27",
    "2026-12-28",
  ])("rejects moving an assignment to %s", (startDate) => {
    const existing = createAssignment();

    expect(() =>
      buildScheduleAssignmentCandidate(
        existing,
        "recurrence.update",
        {
          expectedUpdatedAt: existing.updatedAt,
          expectedStateFingerprint:
            getAssignmentStateFingerprint(existing),
          recurrence: {
            type: "daily",
            startDate,
          },
        },
        options,
      ),
    ).toThrow();
  });

  it("rejects historical assignments", () => {
    const existing = createTestScheduleAssignment({
      recurrence: {
        type: "date-range",
        startDate: "2026-12-01",
        endDate: "2026-12-20",
      },
    });

    expect(() =>
      buildScheduleAssignmentCandidate(
        existing,
        "assignment.update",
        {
          expectedUpdatedAt: existing.updatedAt,
          expectedStateFingerprint:
            getAssignmentStateFingerprint(existing),
          changes: {
            label: "Historical edit",
          },
        },
        options,
      ),
    ).toThrow();
  });

  it("rejects disabled assignments", () => {
    const existing = {
      ...createAssignment(),
      enabled: false,
    };

    expect(() =>
      buildScheduleAssignmentCandidate(
        existing,
        "assignment.update",
        {
          expectedUpdatedAt: existing.updatedAt,
          expectedStateFingerprint:
            getAssignmentStateFingerprint(existing),
          changes: {
            label: "Disabled edit",
          },
        },
        options,
      ),
    ).toThrow();
  });

  it("rejects stale timestamps", () => {
    const existing = createAssignment();

    expect(() =>
      buildScheduleAssignmentCandidate(
        existing,
        "assignment.update",
        {
          expectedUpdatedAt:
            "2025-01-01T00:00:00.000Z",
          expectedStateFingerprint:
            getAssignmentStateFingerprint(existing),
          changes: {
            label: "Stale edit",
          },
        },
        options,
      ),
    ).toThrow();
  });

  it("preserves unchanged assignments", () => {
    const existing = createAssignment();

    const result =
      buildScheduleAssignmentCandidate(
        existing,
        "assignment.update",
        {
          expectedUpdatedAt: existing.updatedAt,
          expectedStateFingerprint:
            getAssignmentStateFingerprint(existing),
          changes: {
            label: existing.label,
            priority: existing.priority,
          },
        },
        options,
      );

    expect(result.changed).toBe(false);
    expect(result.assignment).toEqual(existing);
    expect(result.changedFields).toEqual([]);
  });

  it("does not mutate the original assignment", () => {
    const existing = createAssignment();
    const original = structuredClone(existing);

    buildScheduleAssignmentCandidate(
      existing,
      "assignment.update",
      {
        expectedUpdatedAt: existing.updatedAt,
        expectedStateFingerprint:
          getAssignmentStateFingerprint(existing),
        changes: {
          label: "Updated",
        },
      },
      options,
    );

    expect(existing).toEqual(original);
  });
});

describe("assignment concurrency protection", () => {
  it("rejects a missing state fingerprint", () => {
    const existing = createAssignment();

    expect(
      collaborativeAssignmentUpdateSchema.safeParse({
        expectedUpdatedAt: existing.updatedAt,
        changes: {
          label: "Updated",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects stale state with a matching timestamp", () => {
    const original = createAssignment();

    const current = {
      ...original,
      priority: 30,
    };

    expect(() =>
      buildScheduleAssignmentCandidate(
        current,
        "assignment.update",
        {
          expectedUpdatedAt: original.updatedAt,
          expectedStateFingerprint:
            getAssignmentStateFingerprint(original),
          changes: {
            label: "Stale editor",
          },
        },
        options,
      ),
    ).toThrow();
  });

  it("detects changes to enabled state", () => {
    const existing = createAssignment();

    expect(
      getAssignmentStateFingerprint({
        ...existing,
        enabled: false,
      }),
    ).not.toBe(
      getAssignmentStateFingerprint(existing),
    );
  });

  it("does not expose internal resource identifiers", () => {
    const existing = createAssignment();

    const fingerprint =
      getAssignmentStateFingerprint(existing);

    expect(fingerprint).not.toContain(existing.templateId);
    expect(fingerprint).not.toContain(existing.userId);
    expect(fingerprint).not.toContain(existing.id);
  });

  it("treats weekday ordering as semantically equivalent", () => {
    const existing = createTestScheduleAssignment({
      recurrence: {
        type: "weekly",
        startDate: "2027-01-01",
        daysOfWeek: ["monday", "friday"],
      },
    });

    const result = buildScheduleAssignmentCandidate(
      existing,
      "recurrence.update",
      {
        expectedUpdatedAt: existing.updatedAt,
        expectedStateFingerprint:
          getAssignmentStateFingerprint(existing),
        recurrence: {
          type: "weekly",
          startDate: "2027-01-01",
          daysOfWeek: ["friday", "monday"],
        },
      },
      options,
    );

    expect(result.changed).toBe(false);
    expect(result.changedFields).toEqual([]);
  });

  it("treats missing and empty labels as equivalent", () => {
    const existing = createTestScheduleAssignment({
      label: "",
      recurrence: {
        type: "daily",
        startDate: "2027-01-01",
      },
    });

    expect(
      getAssignmentStateFingerprint(existing),
    ).toBe(
      getAssignmentStateFingerprint({
        ...existing,
        label: undefined,
      }),
    );
  });
});
