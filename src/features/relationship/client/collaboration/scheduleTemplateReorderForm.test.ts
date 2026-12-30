import {
  describe,
  expect,
  it,
} from "vitest";

import { SCHEDULE_LIMITS } from "@/config/schedule";

import {
  createTemplateActivityOrder,
  isTemplateActivityOrderDirty,
  moveTemplateActivity,
  validateTemplateActivityOrder,
} from "./scheduleTemplateReorderForm";

describe("createTemplateActivityOrder", () => {
  it("sorts activities without mutating the source", () => {
    const activities = Object.freeze([
      Object.freeze({ id: "c", sortOrder: 2 }),
      Object.freeze({ id: "a", sortOrder: 0 }),
      Object.freeze({ id: "b", sortOrder: 1 }),
    ]);

    expect(
      createTemplateActivityOrder(activities),
    ).toEqual(["a", "b", "c"]);

    expect(
      activities.map((activity) => activity.id),
    ).toEqual(["c", "a", "b"]);
  });

  it("preserves relative order for equal sort orders", () => {
    expect(
      createTemplateActivityOrder([
        { id: "b", sortOrder: 0 },
        { id: "a", sortOrder: 0 },
        { id: "c", sortOrder: 1 },
      ]),
    ).toEqual(["b", "a", "c"]);
  });

  it("handles an empty activity list", () => {
    expect(createTemplateActivityOrder([])).toEqual([]);
  });
});

describe("isTemplateActivityOrderDirty", () => {
  it.each([
    [["a", "b"], ["a", "b"], false],
    [["a", "b"], ["b", "a"], true],
    [["a", "b"], ["a"], true],
    [["a"], ["a", "b"], true],
    [[], [], false],
    [["a", "b"], ["a", "c"], true],
  ] as const)(
    "compares original %j with draft %j",
    (original, draft, expected) => {
      expect(
        isTemplateActivityOrderDirty(original, draft),
      ).toBe(expected);
    },
  );
});

describe("moveTemplateActivity", () => {
  const original = Object.freeze(["a", "b", "c"]);

  it.each([
    ["b", "up", ["b", "a", "c"]],
    ["b", "down", ["a", "c", "b"]],
    ["a", "up", ["a", "b", "c"]],
    ["c", "down", ["a", "b", "c"]],
    ["missing", "up", ["a", "b", "c"]],
    ["missing", "down", ["a", "b", "c"]],
  ] as const)(
    "moves %s %s safely",
    (activityId, direction, expected) => {
      const result = moveTemplateActivity(
        original,
        activityId,
        direction,
      );

      expect(result).toEqual(expected);
      expect(original).toEqual(["a", "b", "c"]);
      expect(result).not.toBe(original);
    },
  );

  it("supports repeated movements", () => {
    const first = moveTemplateActivity(
      original,
      "c",
      "up",
    );

    const second = moveTemplateActivity(
      first,
      "c",
      "up",
    );

    expect(second).toEqual(["c", "a", "b"]);
  });

  it("restores a clean draft when movement is reversed", () => {
    const moved = moveTemplateActivity(
      original,
      "b",
      "up",
    );

    const restored = moveTemplateActivity(
      moved,
      "b",
      "down",
    );

    expect(
      isTemplateActivityOrderDirty(original, restored),
    ).toBe(false);
  });

  it("handles an empty order", () => {
    expect(
      moveTemplateActivity([], "a", "up"),
    ).toEqual([]);
  });
});

describe("validateTemplateActivityOrder", () => {
  const original = ["activity-a", "activity-b"];

  it("returns a versioned payload for a changed order", () => {
    expect(
      validateTemplateActivityOrder(
        3,
        original,
        ["activity-b", "activity-a"],
      ),
    ).toEqual({
      success: true,
      dirty: true,
      payload: {
        expectedVersion: 3,
        activityIds: ["activity-b", "activity-a"],
      },
    });
  });

  it("does not produce a payload for an unchanged order", () => {
    expect(
      validateTemplateActivityOrder(
        3,
        original,
        [...original],
      ),
    ).toEqual({
      success: true,
      dirty: false,
      payload: null,
    });
  });

  it.each([
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects unavailable version %s", (version) => {
    expect(
      validateTemplateActivityOrder(
        version,
        original,
        [...original].reverse(),
      ).success,
    ).toBe(false);
  });

  it("allows the final writable version", () => {
    expect(
      validateTemplateActivityOrder(
        Number.MAX_SAFE_INTEGER - 1,
        original,
        [...original].reverse(),
      ).success,
    ).toBe(true);
  });

  it.each([
    { draft: ["activity-a"] },
    { draft: ["activity-a", "activity-a"] },
    { draft: ["activity-a", "activity-c"] },
    { draft: ["activity-a", "activity-b", "activity-c"] },
    { draft: [] },
  ])("rejects an invalid activity permutation $draft", ({ draft }) => {
    expect(
      validateTemplateActivityOrder(
        3,
        original,
        draft,
      ).success,
    ).toBe(false);
  });

  it("rejects duplicate identifiers in the original order", () => {
    expect(
      validateTemplateActivityOrder(
        3,
        ["activity-a", "activity-a"],
        ["activity-a", "activity-a"],
      ).success,
    ).toBe(false);
  });

  it("rejects templates with fewer than two activities", () => {
    expect(
      validateTemplateActivityOrder(3, [], []).success,
    ).toBe(false);

    expect(
      validateTemplateActivityOrder(
        3,
        ["activity-a"],
        ["activity-a"],
      ).success,
    ).toBe(false);
  });

  it("allows reordering at maximum template capacity", () => {
    const ids = Array.from(
      { length: SCHEDULE_LIMITS.activitiesPerTemplate },
      (_, index) => `activity-${index}`,
    );

    expect(
      validateTemplateActivityOrder(
        3,
        ids,
        [...ids].reverse(),
      ).success,
    ).toBe(true);
  });

  it("rejects activity orders exceeding template capacity", () => {
    const ids = Array.from(
      { length: SCHEDULE_LIMITS.activitiesPerTemplate + 1 },
      (_, index) => `activity-${index}`,
    );

    expect(
      validateTemplateActivityOrder(
        3,
        ids,
        [...ids].reverse(),
      ).success,
    ).toBe(false);
  });

  it("does not mutate the original or draft arrays", () => {
    const before = Object.freeze([
      "activity-a",
      "activity-b",
    ]);

    const draft = Object.freeze([
      "activity-b",
      "activity-a",
    ]);

    const result = validateTemplateActivityOrder(
      3,
      before,
      draft,
    );

    expect(result.success).toBe(true);
    expect(before).toEqual(["activity-a", "activity-b"]);
    expect(draft).toEqual(["activity-b", "activity-a"]);

    if (result.success && result.payload) {
      expect(result.payload.activityIds).not.toBe(draft);
    }
  });
});
