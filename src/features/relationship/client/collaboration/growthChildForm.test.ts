import { describe, expect, it } from "vitest";

import type {
  SharedGrowthLearningUnit,
  SharedGrowthPathStep,
} from "@/lib/validation/relationship/projections/growth";

import {
  createInitialGrowthChildForm,
  isGrowthChildFormDirty,
  buildGrowthChildCreateDraft,
  buildGrowthChildUpdateDraft,
  buildGrowthChildProgressDraft,
  buildGrowthPathReorderDraft,
} from "./growthChildForm";

const parent = {
  id: "parent-a",
  version: 7,
};

const unit: SharedGrowthLearningUnit = {
  id: "unit-a",
  title: "First unit",
  description: "Existing description",
  order: 0,
  version: 3,
  status: "not-started",
  completedAt: null,
  estimatedDurationMs: 1800000,
};

const step: SharedGrowthPathStep = {
  id: "step-a",
  title: "First step",
  description: "Existing description",
  order: 0,
  version: 4,
  status: "not-started",
  completedAt: null,
  targetCompletionDate: null,
};

describe("Growth child form initialization", () => {
  it("initializes an empty creation form", () => {
    expect(createInitialGrowthChildForm(null, 4)).toEqual({
      title: "",
      description: "",
      order: "4",
      estimatedDurationMinutes: "",
    });
  });

  it("initializes learning unit values", () => {
    expect(createInitialGrowthChildForm(unit)).toEqual({
      title: "First unit",
      description: "Existing description",
      order: "0",
      estimatedDurationMinutes: "30",
    });
  });

  it("initializes path step values", () => {
    expect(createInitialGrowthChildForm(step)).toEqual({
      title: "First step",
      description: "Existing description",
      order: "0",
      estimatedDurationMinutes: "",
    });
  });

  it("normalizes nullable presentation fields", () => {
    expect(createInitialGrowthChildForm({
      ...unit,
      description: null,
      estimatedDurationMs: null,
    })).toEqual({
      title: "First unit",
      description: "",
      order: "0",
      estimatedDurationMinutes: "",
    });
  });

  it("recognizes an unchanged draft", () => {
    const initial = createInitialGrowthChildForm(unit);

    expect(isGrowthChildFormDirty(
      { ...initial },
      initial,
    )).toBe(false);
  });

  it.each([
    ["title", "Changed"],
    ["description", "Changed"],
    ["order", "2"],
    ["estimatedDurationMinutes", "45"],
  ] as const)("detects changes to %s", (field, value) => {
    const initial = createInitialGrowthChildForm(unit);

    expect(isGrowthChildFormDirty({
      ...initial,
      [field]: value,
    }, initial)).toBe(true);
  });
});

describe("Growth learning unit creation", () => {
  const form = {
    title: " New unit ",
    description: " Description ",
    order: "2",
    estimatedDurationMinutes: "30",
  };

  it("creates the exact learning unit payload", () => {
    expect(buildGrowthChildCreateDraft(
      "learning-item",
      parent,
      form,
    )).toEqual({
      operation: "children.create",
      payload: {
        learningItemId: "parent-a",
        title: "New unit",
        description: "Description",
        order: 2,
        estimatedDurationMs: 1800000,
      },
    });
  });

  it("omits empty optional fields", () => {
    expect(buildGrowthChildCreateDraft(
      "learning-item",
      parent,
      {
        ...form,
        description: " ",
        estimatedDurationMinutes: "",
      },
    )).toEqual({
      operation: "children.create",
      payload: {
        learningItemId: "parent-a",
        title: "New unit",
        order: 2,
      },
    });
  });

  it("supports fractional minutes", () => {
    expect(buildGrowthChildCreateDraft(
      "learning-item",
      parent,
      {
        ...form,
        estimatedDurationMinutes: "1.5",
      },
    ).payload).toMatchObject({
      estimatedDurationMs: 90000,
    });
  });

  it.each([
    "-1",
    "1.5",
    "abc",
    "",
    "Infinity",
    "9007199254740992",
  ])("rejects invalid order %s", order => {
    expect(() => buildGrowthChildCreateDraft(
      "learning-item",
      parent,
      { ...form, order },
    )).toThrow();
  });

  it.each([
    "-1",
    "0",
    "NaN",
    "Infinity",
    "abc",
    "9007199254740992",
  ])("rejects invalid duration %s", duration => {
    expect(() => buildGrowthChildCreateDraft(
      "learning-item",
      parent,
      {
        ...form,
        estimatedDurationMinutes: duration,
      },
    )).toThrow();
  });

  it("rejects an empty title", () => {
    expect(() => buildGrowthChildCreateDraft(
      "learning-item",
      parent,
      { ...form, title: " " },
    )).toThrow();
  });
});

describe("Growth path step creation", () => {
  it("includes the parent version", () => {
    expect(buildGrowthChildCreateDraft(
      "path",
      parent,
      {
        title: " New step ",
        description: " Description ",
        order: "2",
        estimatedDurationMinutes: "30",
      },
    )).toEqual({
      operation: "children.create",
      payload: {
        pathId: "parent-a",
        expectedPathVersion: 7,
        title: "New step",
        description: "Description",
      },
    });
  });

  it("omits empty descriptions", () => {
    expect(buildGrowthChildCreateDraft(
      "path",
      parent,
      {
        ...createInitialGrowthChildForm(null),
        title: "New step",
      },
    )).toEqual({
      operation: "children.create",
      payload: {
        pathId: "parent-a",
        expectedPathVersion: 7,
        title: "New step",
      },
    });
  });

  it("rejects invalid parent versions", () => {
    expect(() => buildGrowthChildCreateDraft(
      "path",
      { ...parent, version: 0 },
      {
        ...createInitialGrowthChildForm(null),
        title: "New step",
      },
    )).toThrow();
  });
});

describe("Growth child configuration updates", () => {
  it("updates only changed learning unit fields", () => {
    expect(buildGrowthChildUpdateDraft(
      "learning-item",
      parent,
      unit,
      {
        ...createInitialGrowthChildForm(unit),
        title: " Updated unit ",
      },
    )).toEqual({
      operation: "children.update",
      payload: {
        entityId: "unit-a",
        expectedVersion: 3,
        changes: {
          title: "Updated unit",
        },
      },
    });
  });

  it("clears an existing description", () => {
    expect(buildGrowthChildUpdateDraft(
      "learning-item",
      parent,
      unit,
      {
        ...createInitialGrowthChildForm(unit),
        description: " ",
      },
    ).payload).toMatchObject({
      changes: {
        description: null,
      },
    });
  });

  it("supports learning unit ordering", () => {
    expect(buildGrowthChildUpdateDraft(
      "learning-item",
      parent,
      unit,
      {
        ...createInitialGrowthChildForm(unit),
        order: "3",
      },
    ).payload).toMatchObject({
      changes: {
        order: 3,
      },
    });
  });

  it("includes both versions for path step updates", () => {
    expect(buildGrowthChildUpdateDraft(
      "path",
      parent,
      step,
      {
        ...createInitialGrowthChildForm(step),
        title: "Updated step",
        description: "",
      },
    )).toEqual({
      operation: "children.update",
      payload: {
        entityId: "step-a",
        expectedVersion: 4,
        pathId: "parent-a",
        expectedPathVersion: 7,
        changes: {
          title: "Updated step",
          description: null,
        },
      },
    });
  });

  it("rejects unchanged learning unit drafts", () => {
    expect(() => buildGrowthChildUpdateDraft(
      "learning-item",
      parent,
      unit,
      createInitialGrowthChildForm(unit),
    )).toThrow();
  });

  it("rejects unchanged path step drafts", () => {
    expect(() => buildGrowthChildUpdateDraft(
      "path",
      parent,
      step,
      createInitialGrowthChildForm(step),
    )).toThrow();
  });

  it("rejects whitespace-only changes", () => {
    expect(() => buildGrowthChildUpdateDraft(
      "learning-item",
      parent,
      unit,
      {
        ...createInitialGrowthChildForm(unit),
        title: " First unit ",
      },
    )).toThrow();
  });

  it("rejects unsupported duration-only updates", () => {
    expect(() => buildGrowthChildUpdateDraft(
      "learning-item",
      parent,
      unit,
      {
        ...createInitialGrowthChildForm(unit),
        estimatedDurationMinutes: "45",
      },
    )).toThrow();
  });
});

describe("Growth child progress payloads", () => {
  it("creates the learning unit progress payload", () => {
    expect(buildGrowthChildProgressDraft(
      "learning-item",
      parent,
      unit,
      "in-progress",
    )).toEqual({
      operation: "children.progress",
      payload: {
        entityId: "unit-a",
        expectedVersion: 3,
        status: "in-progress",
      },
    });
  });

  it("creates the path step progress payload", () => {
    expect(buildGrowthChildProgressDraft(
      "path",
      parent,
      step,
      "in-progress",
    )).toEqual({
      operation: "children.progress",
      payload: {
        entityId: "step-a",
        expectedVersion: 4,
        pathId: "parent-a",
        expectedPathVersion: 7,
        status: "in-progress",
      },
    });
  });

  it("rejects unchanged learning unit status", () => {
    expect(() => buildGrowthChildProgressDraft(
      "learning-item",
      parent,
      unit,
      "not-started",
    )).toThrow();
  });

  it("rejects unchanged path step status", () => {
    expect(() => buildGrowthChildProgressDraft(
      "path",
      parent,
      step,
      "not-started",
    )).toThrow();
  });
});

describe("Growth path step reordering", () => {
  it("includes the parent and child concurrency versions", () => {
    expect(buildGrowthPathReorderDraft(
      parent,
      step,
      2,
    )).toEqual({
      operation: "children.reorder",
      payload: {
        entityId: "step-a",
        expectedVersion: 4,
        pathId: "parent-a",
        expectedPathVersion: 7,
        order: 2,
      },
    });
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects invalid or unchanged position %s", order => {
    expect(() => buildGrowthPathReorderDraft(
      parent,
      step,
      order,
    )).toThrow();
  });
});
