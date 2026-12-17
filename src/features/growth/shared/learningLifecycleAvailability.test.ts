import { describe, expect, it } from "vitest";

import {
  getAvailableLearningStatuses,
  getLearningStatusRestriction,
  getLearningProgressActionRestriction,
  getLearningUnitRestriction,
  type LearningLifecycleSnapshot,
} from "./learningLifecycleAvailability";

function item(
  overrides: Partial<LearningLifecycleSnapshot> = {},
): LearningLifecycleSnapshot {
  return {
    status: "planned",
    progressMode: "manual",
    progressBasisPoints: 0,
    ...overrides,
  };
}

describe("Learning status availability", () => {
  it("allows valid transitions from planned", () => {
    expect(getAvailableLearningStatuses(item())).toEqual(
      expect.arrayContaining([
        "planned",
        "in-progress",
        "completed",
        "abandoned",
      ]),
    );

    expect(getAvailableLearningStatuses(item()))
      .not.toContain("paused");
  });

  it("prevents started learning from returning to planned", () => {
    expect(getLearningStatusRestriction(
      item({
        status: "in-progress",
        startedAt: "2026-12-17T12:00:00.000Z",
      }),
      "planned",
    )).not.toBeNull();
  });

  it("prevents nonzero progress from returning to planned", () => {
    expect(getLearningStatusRestriction(
      item({
        status: "in-progress",
        progressBasisPoints: 100,
      }),
      "planned",
    )).not.toBeNull();
  });

  it("allows in-progress learning to pause", () => {
    expect(getLearningStatusRestriction(
      item({ status: "in-progress" }),
      "paused",
    )).toBeNull();
  });

  it("allows paused learning to resume", () => {
    expect(getLearningStatusRestriction(
      item({ status: "paused" }),
      "in-progress",
    )).toBeNull();
  });

  it("allows abandoned learning to resume", () => {
    expect(getLearningStatusRestriction(
      item({ status: "abandoned" }),
      "in-progress",
    )).toBeNull();
  });

  it("prevents direct completion of abandoned learning", () => {
    expect(getLearningStatusRestriction(
      item({ status: "abandoned" }),
      "completed",
    )).not.toBeNull();
  });

  it("allows unstarted abandoned learning to return to planned", () => {
    expect(getLearningStatusRestriction(
      item({ status: "abandoned" }),
      "planned",
    )).toBeNull();
  });

  it("requires full unit progress before completion", () => {
    expect(getLearningStatusRestriction(
      item({
        progressMode: "units",
        progressBasisPoints: 9999,
      }),
      "completed",
    )).not.toBeNull();
  });

  it("allows completion at full unit progress", () => {
    expect(getLearningStatusRestriction(
      item({
        progressMode: "units",
        progressBasisPoints: 10000,
      }),
      "completed",
    )).toBeNull();
  });

  it("prevents reopening at full progress", () => {
    expect(getLearningStatusRestriction(
      item({
        status: "completed",
        progressBasisPoints: 10000,
      }),
      "in-progress",
    )).not.toBeNull();
  });

  it("prevents abandoning completed learning", () => {
    expect(getLearningStatusRestriction(
      item({ status: "completed" }),
      "abandoned",
    )).not.toBeNull();
  });

  it("provides no editable statuses for archived learning", () => {
    expect(getAvailableLearningStatuses(
      item({
        archivedAt: "2026-12-17T12:00:00.000Z",
      }),
    )).toEqual([]);
  });
});

describe("Learning action availability", () => {
  it.each(["progress", "mode"] as const)(
    "blocks %s changes for abandoned learning",
    (action) => {
      expect(getLearningProgressActionRestriction(
        item({ status: "abandoned" }),
        action,
      )).not.toBeNull();
    },
  );

  it("preserves status changes for abandoned learning", () => {
    expect(getLearningProgressActionRestriction(
      item({ status: "abandoned" }),
      "status",
    )).toBeNull();
  });

  it("blocks manual progress changes in unit mode", () => {
    expect(getLearningProgressActionRestriction(
      item({ progressMode: "units" }),
      "progress",
    )).not.toBeNull();
  });

  it("preserves manual progress changes for completed learning", () => {
    expect(getLearningProgressActionRestriction(
      item({
        status: "completed",
        progressBasisPoints: 10000,
      }),
      "progress",
    )).toBeNull();
  });

  it("preserves tracking changes for completed learning", () => {
    expect(getLearningProgressActionRestriction(
      item({ status: "completed" }),
      "mode",
    )).toBeNull();
  });

  it.each(["progress", "status", "mode"] as const)(
    "blocks %s changes for archived learning",
    (action) => {
      expect(getLearningProgressActionRestriction(
        item({
          archivedAt: "2026-12-17T12:00:00.000Z",
        }),
        action,
      )).not.toBeNull();
    },
  );

  it("blocks unit changes for abandoned learning", () => {
    expect(getLearningUnitRestriction(
      item({ status: "abandoned" }),
    )).not.toBeNull();
  });

  it("blocks unit changes for archived learning", () => {
    expect(getLearningUnitRestriction(
      item({
        archivedAt: "2026-12-17T12:00:00.000Z",
      }),
    )).not.toBeNull();
  });

  it("preserves unit changes for completed learning", () => {
    expect(getLearningUnitRestriction(
      item({ status: "completed" }),
    )).toBeNull();
  });

  it("preserves unit changes for manual tracking", () => {
    expect(getLearningUnitRestriction(item())).toBeNull();
  });
});
