import { describe, expect, it } from "vitest";

import type {
  GrowthLearningUnit,
} from "@/types/growth/learning";

import {
  buildLearningUnitArchiveRequest,
  buildLearningUnitCreationRequest,
  buildLearningUnitRestoreRequest,
  buildLearningUnitStatusRequest,
  buildLearningUnitUpdateRequest,
  createLearningUnitDraft,
  getLearningUnitChanges,
  getNextLearningUnitOrder,
  isLearningUnitDraftDirty,
  parseLearningUnitDuration,
  parseLearningUnitOrder,
} from "./learningUnitRequests";

const operationId =
  "00000000-0000-4000-8000-000000000001";

const timestamp = "2026-12-17T12:00:00.000Z";

function unit(
  changes: Partial<GrowthLearningUnit> = {},
): GrowthLearningUnit {
  return {
    id: "unit-1",
    userId: "user-1",
    learningItemId: "learning-1",
    schemaVersion: 1,
    version: 3,
    createdAt: timestamp,
    updatedAt: timestamp,
    title: "Chapter one",
    order: 0,
    status: "not-started",
    ...changes,
  };
}

describe("Learning unit draft", () => {
  it("creates an empty draft with the next order", () => {
    expect(createLearningUnitDraft(undefined, 5)).toEqual({
      title: "",
      description: "",
      notes: "",
      order: "5",
      estimatedMinutes: "",
      status: "not-started",
    });
  });

  it("copies existing metadata", () => {
    const original = unit({
      description: "Introduction",
      notes: "Review later",
      estimatedDurationMs: 90000,
      order: 3,
      status: "in-progress",
    });

    expect(createLearningUnitDraft(original)).toEqual({
      title: "Chapter one",
      description: "Introduction",
      notes: "Review later",
      order: "3",
      estimatedMinutes: "1.5",
      status: "in-progress",
    });
  });

  it("detects dirty drafts", () => {
    const initial = createLearningUnitDraft();

    expect(
      isLearningUnitDraftDirty(initial, initial),
    ).toBe(false);

    expect(
      isLearningUnitDraftDirty(initial, {
        ...initial,
        title: "New chapter",
      }),
    ).toBe(true);
  });

  it("starts ordering at zero", () => {
    expect(getNextLearningUnitOrder([])).toBe(0);
  });

  it("includes archived units when assigning order", () => {
    expect(
      getNextLearningUnitOrder([
        unit({ order: 2 }),
        unit({
          id: "unit-2",
          order: 8,
          archivedAt: timestamp,
        }),
      ]),
    ).toBe(9);
  });
});

describe("Learning unit numeric fields", () => {
  it.each([
    ["0", 0],
    ["1", 1],
    [" 25 ", 25],
  ])("parses order %s", (input, expected) => {
    expect(parseLearningUnitOrder(input)).toBe(expected);
  });

  it.each([
    "",
    "-1",
    "1.5",
    "1e2",
    "Infinity",
    "9007199254740992",
  ])("rejects order %s", (input) => {
    expect(parseLearningUnitOrder(input)).toBeNull();
  });

  it.each([
    ["1", 60000],
    ["1.5", 90000],
    ["30", 1800000],
    ["0.25", 15000],
  ])("converts %s minutes", (input, expected) => {
    expect(
      parseLearningUnitDuration(input),
    ).toBe(expected);
  });

  it.each([
    "",
    "0",
    "-1",
    "NaN",
    "Infinity",
    "1e2",
  ])("rejects duration %s", (input) => {
    expect(parseLearningUnitDuration(input)).toBeNull();
  });
});

describe("Learning unit creation", () => {
  it("creates a unit for the selected learning item", () => {
    const parsed = buildLearningUnitCreationRequest(
      "learning-1",
      {
        ...createLearningUnitDraft(undefined, 4),
        title: "  Chapter two  ",
        estimatedMinutes: "30",
      },
      operationId,
    );

    expect(parsed.success).toBe(true);

    if (parsed.success) {
      expect(parsed.data.operationType).toBe(
        "learning.createUnit",
      );

      expect(parsed.data.payload).toMatchObject({
        learningItemId: "learning-1",
        title: "Chapter two",
        order: 4,
        estimatedDurationMs: 1800000,
      });
    }
  });

  it("rejects blank titles", () => {
    expect(
      buildLearningUnitCreationRequest(
        "learning-1",
        createLearningUnitDraft(),
        operationId,
      ).success,
    ).toBe(false);
  });

  it("rejects invalid order", () => {
    expect(
      buildLearningUnitCreationRequest(
        "learning-1",
        {
          ...createLearningUnitDraft(),
          title: "Chapter",
          order: "-1",
        },
        operationId,
      ).success,
    ).toBe(false);
  });
});

describe("Learning unit updates", () => {
  it("does not include unchanged fields", () => {
    const original = unit();

    expect(
      getLearningUnitChanges(
        original,
        createLearningUnitDraft(original),
      ),
    ).toEqual({});
  });

  it("clears optional metadata explicitly", () => {
    const original = unit({
      description: "Description",
      notes: "Notes",
      estimatedDurationMs: 60000,
    });

    expect(
      getLearningUnitChanges(original, {
        ...createLearningUnitDraft(original),
        description: "",
        notes: "",
        estimatedMinutes: "",
      }),
    ).toEqual({
      description: null,
      notes: null,
      estimatedDurationMs: null,
    });
  });

  it("preserves unchanged duration precision", () => {
    const original = unit({
      estimatedDurationMs: 60001,
    });

    expect(
      getLearningUnitChanges(original, {
        ...createLearningUnitDraft(original),
        title: "Updated",
      }),
    ).toEqual({ title: "Updated" });
  });

  it("preserves the original version", () => {
    const original = unit({ version: 9 });

    const parsed = buildLearningUnitUpdateRequest(
      original,
      {
        ...createLearningUnitDraft(original),
        order: "5",
      },
      operationId,
    );

    expect(parsed.success).toBe(true);

    if (parsed.success) {
      expect(parsed.data.payload).toEqual({
        entityId: "unit-1",
        expectedVersion: 9,
        changes: { order: 5 },
      });
    }
  });

  it("rejects invalid duration updates", () => {
    const original = unit();

    expect(
      buildLearningUnitUpdateRequest(
        original,
        {
          ...createLearningUnitDraft(original),
          estimatedMinutes: "-1",
        },
        operationId,
      ).success,
    ).toBe(false);
  });

  it.each([
    "not-started",
    "in-progress",
    "completed",
  ] as const)(
    "builds a status request for %s",
    (status) => {
      const parsed = buildLearningUnitStatusRequest(
        unit(),
        status,
        operationId,
      );

      expect(parsed.success).toBe(true);

      if (parsed.success) {
        expect(parsed.data.payload).toEqual({
          entityId: "unit-1",
          expectedVersion: 3,
          changes: { status },
        });
      }
    },
  );
});

describe("Learning unit lifecycle", () => {
  it("builds a versioned archive request", () => {
    const parsed = buildLearningUnitArchiveRequest(
      unit(),
      operationId,
    );

    expect(parsed.success).toBe(true);

    if (parsed.success) {
      expect(parsed.data).toEqual({
        operationId,
        operationType: "learning.archiveUnit",
        payload: {
          entityId: "unit-1",
          expectedVersion: 3,
        },
      });
    }
  });

  it("builds a versioned restore request", () => {
    const parsed = buildLearningUnitRestoreRequest(
      unit({ archivedAt: timestamp }),
      operationId,
    );

    expect(parsed.success).toBe(true);

    if (parsed.success) {
      expect(parsed.data.operationType).toBe(
        "learning.restoreUnit",
      );

      expect(parsed.data.payload.expectedVersion).toBe(3);
    }
  });

  it("rejects invalid versions", () => {
    expect(
      buildLearningUnitArchiveRequest(
        unit({ version: 0 }),
        operationId,
      ).success,
    ).toBe(false);
  });
});
