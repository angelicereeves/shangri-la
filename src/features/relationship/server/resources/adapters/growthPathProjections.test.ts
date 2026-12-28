import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import {
  GROWTH_SHARED_CHILD_LIMIT,
} from "./growthProjections";

import {
  projectGrowthPath,
  projectGrowthPathStep,
} from "./growthPathProjections";

const timestamp = "2026-12-28T12:00:00.000Z";

function makePath(
  overrides: Partial<GrowthPath> = {},
): GrowthPath {
  return {
    id: "path-one",
    userId: "private-owner",
    schemaVersion: 1,
    version: 3,
    createdAt: timestamp,
    updatedAt: timestamp,

    title: "Become a developer",
    normalizedTitle: "become a developer",
    description: "Build technical skills",
    notes: "private-path-notes",

    favorite: true,
    organization: { kind: "domain", id: "private-domain" },
    tagIds: ["private-tag"],

    status: "active",
    skillIds: ["private-skill"],

    totalSteps: 2,
    completedSteps: 1,
    progressBasisPoints: 5000,

    targetCompletionDate: "2027-06-01",
    startedAt: timestamp,
    eventSequence: 4,

    ...overrides,
  };
}

function makeStep(
  overrides: Partial<GrowthPathStep> = {},
): GrowthPathStep {
  return {
    id: "step-one",
    userId: "private-owner",
    pathId: "path-one",

    schemaVersion: 1,
    version: 2,
    createdAt: timestamp,
    updatedAt: timestamp,

    title: "Learn TypeScript",
    description: "Study the fundamentals",
    notes: "private-step-notes",

    status: "completed",
    order: 0,

    dependencyIds: ["private-dependency"],
    skillIds: ["private-step-skill"],
    learningItemIds: ["private-learning"],
    practiceSessionIds: ["private-practice"],

    targetCompletionDate: "2027-01-01",
    completedAt: timestamp,

    ...overrides,
  };
}

function makeIncompleteStep(
  overrides: Partial<GrowthPathStep> = {},
): GrowthPathStep {
  return makeStep({
    id: "step-two",
    order: 1,
    status: "not-started",
    completedAt: undefined,
    ...overrides,
  });
}

describe("shared Growth Path projections", () => {
  it("returns only approved Path fields", () => {
    const result = projectGrowthPath(
      makePath(),
      [makeStep(), makeIncompleteStep()],
    );

    expect(result).toEqual({
      title: "Become a developer",
      description: "Build technical skills",
      version: 3,
      status: "active",
      targetCompletionDate: "2027-06-01",
      startedAt: timestamp,
      completedAt: null,

      progress: {
        totalSteps: 2,
        completedSteps: 1,
        progressBasisPoints: 5000,
      },

      steps: {
        items: [
          projectGrowthPathStep(makeStep()),
          projectGrowthPathStep(
            makeIncompleteStep(),
          ),
        ],
        hasMore: false,
        limit: GROWTH_SHARED_CHILD_LIMIT,
      },
    });
  });

  it("returns only approved Step fields", () => {
    expect(
      projectGrowthPathStep(makeStep()),
    ).toEqual({
      id: "step-one",
      title: "Learn TypeScript",
      description: "Study the fundamentals",
      status: "completed",
      order: 0,
      version: 2,
      completedAt: timestamp,
      targetCompletionDate: "2027-01-01",
    });
  });

  it("does not expose private metadata", () => {
    const result = JSON.stringify(
      projectGrowthPath(
        makePath(),
        [makeStep(), makeIncompleteStep()],
      ),
    );

    expect(result).not.toContain("private-");

    for (const field of [
      "userId",
      "pathId",
      "notes",
      "normalizedTitle",
      "favorite",
      "domainId",
      "organization",
      "categoryId",
      "subcategoryId",
      "tagIds",
      "dependencyIds",
      "skillIds",
      "learningItemIds",
      "practiceSessionIds",
      "eventSequence",
      "schemaVersion",
      "createdAt",
      "updatedAt",
      "archivedAt",
    ]) {
      expect(result).not.toContain(
        JSON.stringify(field),
      );
    }
  });

  it("preserves explicit lifecycle status at 100% progress", () => {
    const result = projectGrowthPath(
      makePath({
        totalSteps: 1,
        completedSteps: 1,
        progressBasisPoints: 10000,
        status: "active",
      }),
      [makeStep()],
    );

    expect(result.status).toBe("active");
    expect(result.completedAt).toBeNull();

    expect(result.progress).toEqual({
      totalSteps: 1,
      completedSteps: 1,
      progressBasisPoints: 10000,
    });
  });

  it("preserves completed Path state", () => {
    const result = projectGrowthPath(
      makePath({
        totalSteps: 1,
        completedSteps: 1,
        progressBasisPoints: 10000,
        status: "completed",
        completedAt: timestamp,
      }),
      [makeStep()],
    );

    expect(result.status).toBe("completed");
    expect(result.completedAt).toBe(timestamp);
  });

  it("supports empty Paths", () => {
    const result = projectGrowthPath(
      makePath({
        totalSteps: 0,
        completedSteps: 0,
        progressBasisPoints: 0,
      }),
      [],
    );

    expect(result.progress).toEqual({
      totalSteps: 0,
      completedSteps: 0,
      progressBasisPoints: 0,
    });

    expect(result.steps).toEqual({
      items: [],
      hasMore: false,
      limit: GROWTH_SHARED_CHILD_LIMIT,
    });
  });

  it("normalizes absent optional fields", () => {
    const result = projectGrowthPath(
      makePath({
        description: undefined,
        targetCompletionDate: undefined,
        startedAt: undefined,
        completedAt: undefined,
        totalSteps: 0,
        completedSteps: 0,
        progressBasisPoints: 0,
      }),
      [],
    );

    expect(result.description).toBeNull();
    expect(result.targetCompletionDate).toBeNull();
    expect(result.startedAt).toBeNull();
    expect(result.completedAt).toBeNull();
  });

  it("normalizes absent optional Step fields", () => {
    const result = projectGrowthPathStep(
      makeIncompleteStep({
        description: undefined,
        targetCompletionDate: undefined,
      }),
    );

    expect(result.description).toBeNull();
    expect(result.targetCompletionDate).toBeNull();
    expect(result.completedAt).toBeNull();
  });

  it("rejects archived Paths", () => {
    expect(() =>
      projectGrowthPath(
        makePath({ archivedAt: timestamp }),
        [],
      ),
    ).toThrow(
      "Archived development paths cannot be shared.",
    );
  });

  it("rejects Steps belonging to another Path", () => {
    expect(() =>
      projectGrowthPath(
        makePath(),
        [makeStep({ pathId: "another-path" })],
      ),
    ).toThrow(
      "Invalid shared development path step identity.",
    );
  });

  it("rejects Steps belonging to another owner", () => {
    expect(() =>
      projectGrowthPath(
        makePath(),
        [makeStep({ userId: "another-owner" })],
      ),
    ).toThrow(
      "Invalid shared development path step identity.",
    );
  });

  it("rejects duplicate Step identifiers", () => {
    expect(() =>
      projectGrowthPath(
        makePath(),
        [makeStep(), makeStep()],
      ),
    ).toThrow(
      "Invalid shared development path step identity.",
    );
  });

  it("validates ownership even for archived Steps", () => {
    expect(() =>
      projectGrowthPath(
        makePath(),
        [
          makeStep({
            archivedAt: timestamp,
            userId: "another-owner",
          }),
        ],
      ),
    ).toThrow(
      "Invalid shared development path step identity.",
    );
  });

  it("excludes archived Steps", () => {
    const result = projectGrowthPath(
      makePath({
        totalSteps: 1,
        completedSteps: 1,
        progressBasisPoints: 10000,
      }),
      [
        makeStep(),
        makeIncompleteStep({
          archivedAt: timestamp,
        }),
      ],
    );

    expect(result.steps).toEqual({
      items: [projectGrowthPathStep(makeStep())],
      hasMore: false,
      limit: GROWTH_SHARED_CHILD_LIMIT,
    });
  });

  it("returns Steps in deterministic order", () => {
    const first = makeStep({
      id: "step-a",
      order: 0,
    });

    const second = makeIncompleteStep({
      id: "step-b",
      order: 1,
    });

    const result = projectGrowthPath(
      makePath(),
      [second, first],
    );

    expect(result.steps).toEqual({
      items: [
        projectGrowthPathStep(first),
        projectGrowthPathStep(second),
      ],
      hasMore: false,
      limit: GROWTH_SHARED_CHILD_LIMIT,
    });
  });

  it("limits visible Steps without truncating aggregate progress", () => {
    const count = GROWTH_SHARED_CHILD_LIMIT + 1;

    const steps = Array.from(
      { length: count },
      (_, index) =>
        makeStep({
          id: `step-${index}`,
          order: index,
        }),
    );

    const result = projectGrowthPath(
      makePath({
        totalSteps: count,
        completedSteps: count,
        progressBasisPoints: 10000,
      }),
      steps,
    );

    expect(result.progress).toEqual({
      totalSteps: count,
      completedSteps: count,
      progressBasisPoints: 10000,
    });

    expect(result.steps).toEqual({
      items: steps
        .slice(0, GROWTH_SHARED_CHILD_LIMIT)
        .map(projectGrowthPathStep),
      hasMore: true,
      limit: GROWTH_SHARED_CHILD_LIMIT,
    });
  });

  it("does not mutate the supplied Path or Steps", () => {
    const path = Object.freeze(makePath());

    const steps = Object.freeze([
      Object.freeze(makeIncompleteStep()),
      Object.freeze(makeStep()),
    ]);

    const before = JSON.stringify({ path, steps });

    projectGrowthPath(path, steps);

    expect(
      JSON.stringify({ path, steps }),
    ).toBe(before);
  });
});
