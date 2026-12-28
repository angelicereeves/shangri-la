import { describe, expect, it } from "vitest";

import {
  GOAL_SHARED_HISTORY_LIMIT,
  GOAL_SHARED_CHILD_LIMIT,
  projectGoalChildren,
  projectGoalMilestone,
  projectGoalAction,
  projectGoalProgressRecord,
} from "./goalChildProjections";

type Milestone = Parameters<typeof projectGoalMilestone>[0];
type Action = Parameters<typeof projectGoalAction>[0];
type ProgressRecord = Parameters<typeof projectGoalProgressRecord>[0];

function milestone(
  overrides: Partial<Milestone> = {},
): Milestone {
  return {
    id: "milestone-a",
    title: "Shared milestone",
    status: "completed",
    order: 1,
    version: 2,
    notes: "PRIVATE_MILESTONE_NOTE",
    description: "PRIVATE_MILESTONE_DESCRIPTION",
    successCriteria: "PRIVATE_SUCCESS_CRITERIA",
    ...overrides,
  } as Milestone;
}

function action(
  overrides: Partial<Action> = {},
): Action {
  return {
    id: "action-a",
    title: "Shared action",
    status: "completed",
    order: 1,
    version: 2,
    isRequired: true,
    notes: "PRIVATE_ACTION_NOTE",
    description: "PRIVATE_ACTION_DESCRIPTION",
    ...overrides,
  } as Action;
}

function record(
  sequence: number,
  overrides: Partial<ProgressRecord> = {},
): ProgressRecord {
  return {
    id: `record-${sequence}`,
    sequence,
    version: 1,
    currentRevision: 1,
    measurementRevision: 1,
    effectiveDateKey: "2026-12-28",
    recordedAt: "2026-12-28T12:00:00.000Z",
    status: "effective",
    operationId: "PRIVATE_OPERATION_ID",
    operation: {
      type: "set_percentage",
      percentage: 5000,
    },
    ...overrides,
  } as ProgressRecord;
}

describe("Shared Goal child projections", () => {
  it("excludes private milestone writing", () => {
    const result = projectGoalMilestone(milestone());

    expect(result).toMatchObject({
      id: "milestone-a",
      title: "Shared milestone",
      status: "completed",
      version: 2,
    });

    expect(JSON.stringify(result)).not.toContain("PRIVATE_");
  });

  it("excludes private action writing", () => {
    const result = projectGoalAction(action());

    expect(result).toMatchObject({
      id: "action-a",
      title: "Shared action",
      isRequired: true,
      version: 2,
    });

    expect(JSON.stringify(result)).not.toContain("PRIVATE_");
  });

  it("exposes progress values without internal operation IDs", () => {
    const result = projectGoalProgressRecord(record(1));

    expect(result).toMatchObject({
      id: "record-1",
      version: 1,
      measurementRevision: 1,
      operation: {
        type: "set_percentage",
        percentage: 5000,
      },
    });

    expect(JSON.stringify(result)).not.toContain("PRIVATE_");
  });

  it("excludes archived children", () => {
    const archivedAt = "2026-12-28T12:00:00.000Z";

    const result = projectGoalChildren(
      [milestone({ archivedAt })],
      [action({ archivedAt })],
      [],
    );

    expect(result).toMatchObject({
      milestones: { items: [], hasMore: false },
      actions: { items: [], hasMore: false },
    });
  });

  it("includes voided progress records with their status", () => {
    const result = projectGoalChildren(
      [],
      [],
      [
        record(1),
        record(2, { status: "voided" }),
      ],
    );

    expect(result.progressHistory).toMatchObject({
      items: [
        { id: "record-2", status: "voided" },
        { id: "record-1", status: "effective" },
      ],
      hasMore: false,
    });
  });

  it("preserves observation assessment slot keys", () => {
    const result = projectGoalProgressRecord(
      record(1, {
        operation: {
          type: "record_observation",
          value: 7250,
          assessmentSlotKey: "2026-12-28",
        },
      }),
    );

    expect(result).toMatchObject({
      operation: {
        type: "record_observation",
        value: 7250,
        assessmentSlotKey: "2026-12-28",
      },
    });
  });

  it("formats numerical progress using historical precision", () => {
    const result = projectGoalProgressRecord(
      record(1, {
        operation: {
          type: "set_value",
          value: 1250,
        },
      }),
      {
        type: "numerical",
        mode: "increase",
        unit: "kg",
        decimalPlaces: 2,
        baseline: 0,
        target: 10000,
      },
    );

    expect(result).toMatchObject({
      formattedValue: "12.5 kg",
      operation: {
        type: "set_value",
        value: 1250,
      },
    });
  });

  it("formats historical percentages from basis points", () => {
    const result = projectGoalProgressRecord(
      record(1),
      {
        type: "percentage",
        startingPercentage: 0,
      },
    );

    expect(result).toMatchObject({
      formattedValue: "50%",
    });
  });

  it("does not expose private historical assessment prompts", () => {
    const result = projectGoalProgressRecord(
      record(1, {
        operation: {
          type: "record_assessment",
          assessment: 4,
        },
      }),
      {
        type: "qualitative",
        assessmentPrompt: "PRIVATE_ASSESSMENT_PROMPT",
        initialAssessment: 1,
        targetAssessment: 5,
      },
    );

    expect(result).toMatchObject({
      formattedValue: "4 / 5",
    });

    expect(JSON.stringify(result))
      .not.toContain("PRIVATE_ASSESSMENT_PROMPT");
  });

  it("does not guess formatting without measurement context", () => {
    expect(
      projectGoalProgressRecord(record(1)),
    ).toMatchObject({
      formattedValue: null,
    });
  });

  it("limits history and preserves descending sequence", () => {
    const records = Array.from(
      { length: GOAL_SHARED_HISTORY_LIMIT + 1 },
      (_, index) => record(index + 1),
    );

    const result = projectGoalChildren([], [], records);

    expect(result.progressHistory).toMatchObject({
      items: Array.from(
        { length: GOAL_SHARED_HISTORY_LIMIT },
        (_, index) => ({
          sequence: GOAL_SHARED_HISTORY_LIMIT + 1 - index,
        }),
      ),
      hasMore: true,
      limit: GOAL_SHARED_HISTORY_LIMIT,
    });
  });

  it("does not mutate the supplied history order", () => {
    const records = [record(1), record(3), record(2)];

    projectGoalChildren([], [], records);

    expect(records.map((item) => item.sequence))
      .toEqual([1, 3, 2]);
  });

  it("preserves milestone ordering", () => {
    const result = projectGoalChildren(
      [
        milestone({ id: "second", order: 2 }),
        milestone({ id: "first", order: 1 }),
      ],
      [],
      [],
    );

    expect(result.milestones).toMatchObject({
      items: [
        { id: "first" },
        { id: "second" },
      ],
      hasMore: false,
    });
  });

  it("limits shared milestone collections", () => {
    const milestones = Array.from(
      { length: GOAL_SHARED_CHILD_LIMIT + 1 },
      (_, index) => milestone({
        id: `milestone-${index}`,
        order: index,
      }),
    );

    const result = projectGoalChildren(
      milestones,
      [],
      [],
    );

    expect(result.milestones).toMatchObject({
      items: Array.from(
        { length: GOAL_SHARED_CHILD_LIMIT },
        (_, index) => ({
          id: `milestone-${index}`,
        }),
      ),
      hasMore: true,
    });
  });

  it("returns empty collections consistently", () => {
    expect(projectGoalChildren([], [], [])).toEqual({
      milestones: {
        items: [],
        hasMore: false,
      },
      actions: {
        items: [],
        hasMore: false,
      },
      progressHistory: {
        items: [],
        hasMore: false,
        limit: GOAL_SHARED_HISTORY_LIMIT,
      },
    });
  });
});
