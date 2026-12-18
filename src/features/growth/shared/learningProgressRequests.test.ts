import { describe, expect, it } from "vitest";

import type {
  GrowthLearningItem,
} from "@/types/growth/learning";

import {
  parseLearningPercentage,
  buildLearningProgressRequest,
  buildLearningProgressModeRequest,
  buildLearningStatusRequest,
} from "./learningProgressRequests";

const operationId =
  "00000000-0000-4000-8000-000000000001";

const timestamp = "2026-12-17T12:00:00.000Z";

function item(
  changes: Partial<GrowthLearningItem> = {},
): GrowthLearningItem {
  return {
    id: "learning-1",
    userId: "user-1",
    schemaVersion: 1,
    version: 3,
    createdAt: timestamp,
    updatedAt: timestamp,
    title: "React course",
    normalizedTitle: "react course",
    type: "course",
    status: "planned",
    progressMode: "manual",
    progressBasisPoints: 0,
    totalUnits: 0,
    completedUnits: 0,
    progressSequence: 1,
    favorite: false,
    tagIds: [],
    skillIds: [],
    ...changes,
  };
}

describe("Learning percentage parsing", () => {
  it.each([
    ["0", 0],
    ["0.01", 1],
    ["0.1", 10],
    ["1.01", 101],
    ["25", 2500],
    ["33.33", 3333],
    ["50.5", 5050],
    ["99.99", 9999],
    ["100", 10000],
    ["100.00", 10000],
    [" 25.50 ", 2550],
  ])("converts %s to %i basis points", (input, expected) => {
    expect(
      parseLearningPercentage(input),
    ).toBe(expected);
  });

  it.each([
    "",
    " ",
    "-1",
    "-0.01",
    "100.01",
    "101",
    "33.333",
    "1e2",
    "NaN",
    "Infinity",
    "50%",
    "1,5",
    ".5",
    "25.",
    "abc",
  ])("rejects invalid percentage %s", (input) => {
    expect(
      parseLearningPercentage(input),
    ).toBeNull();
  });
});

describe("Learning progress requests", () => {
  it("builds an exact versioned progress request", () => {
    const result = buildLearningProgressRequest(
      item(),
      "99.99",
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data).toEqual({
        operationId,
        operationType: "learning.setProgress",
        payload: {
          entityId: "learning-1",
          expectedVersion: 3,
          progressBasisPoints: 9999,
        },
      });
    }
  });

  it("rejects invalid percentages", () => {
    expect(
      buildLearningProgressRequest(
        item(),
        "100.01",
        operationId,
      ).success,
    ).toBe(false);
  });

  it("preserves the original entity version", () => {
    const result = buildLearningProgressRequest(
      item({ version: 19 }),
      "25",
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(
        result.data.payload.expectedVersion,
      ).toBe(19);
    }
  });

  it("rejects invalid versions", () => {
    expect(
      buildLearningProgressRequest(
        item({ version: 0 }),
        "25",
        operationId,
      ).success,
    ).toBe(false);
  });

  it("does not mutate the original item", () => {
    const original = item();
    const before = structuredClone(original);

    buildLearningProgressRequest(
      original,
      "75",
      operationId,
    );

    expect(original).toEqual(before);
  });
});

describe("Learning tracking method requests", () => {
  it("builds a unit-based mode request", () => {
    const result = buildLearningProgressModeRequest(
      item(),
      "units",
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data).toEqual({
        operationId,
        operationType: "learning.setProgressMode",
        payload: {
          entityId: "learning-1",
          expectedVersion: 3,
          progressMode: "units",
        },
      });
    }
  });

  it("builds a manual mode request", () => {
    const result = buildLearningProgressModeRequest(
      item({ progressMode: "units" }),
      "manual",
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(
        result.data.payload.progressMode,
      ).toBe("manual");
    }
  });
});

describe("Learning status requests", () => {
  it.each([
    "planned",
    "in-progress",
    "paused",
    "completed",
    "abandoned",
  ] as const)(
    "builds a versioned %s request",
    (status) => {
      const result = buildLearningStatusRequest(
        item(),
        status,
        operationId,
      );

      expect(result.success).toBe(true);

      if (result.success) {
        expect(result.data).toEqual({
          operationId,
          operationType: "learning.setStatus",
          payload: {
            entityId: "learning-1",
            expectedVersion: 3,
            status,
          },
        });
      }
    },
  );
});
