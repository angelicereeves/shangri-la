import { describe, expect, it } from "vitest";

import {
  GROWTH_SHARED_CHILD_LIMIT,
  projectGrowthPresentation,
  projectGrowthChild,
  projectGrowthChildren,
} from "./growthProjections";

const privateFields = {
  userId: "private-owner",
  notes: "private-notes",
  motivation: "private-motivation",
  desiredOutcome: "private-outcome",
  domainId: "private-domain",
  categoryId: "private-category",
  subcategoryId: "private-subcategory",
  tagIds: ["private-tag"],
  associations: ["private-association"],
  dependencyIds: ["private-dependency"],
  skillIds: ["private-skill"],
  learningItemIds: ["private-learning-item"],
  practiceSessionIds: ["private-practice"],
  currentAssessmentId: "private-assessment",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-02T00:00:00.000Z",
};

function makeChild(
  id: string,
  order: number,
  archivedAt?: string,
) {
  return {
    ...privateFields,
    id,
    title: `Child ${id}`,
    description: "Shared description",
    status: "not_started",
    order,
    version: 1,
    archivedAt,
  };
}

describe("Growth presentation projection", () => {
  it("returns only explicitly permitted fields", () => {
    const resource = {
      ...privateFields,
      id: "resource",
      title: "Learn TypeScript",
      description: "Shared description",
      version: 3,
    };

    expect(projectGrowthPresentation(resource)).toEqual({
      title: "Learn TypeScript",
      description: "Shared description",
      version: 3,
    });
  });

  it("normalizes an absent description", () => {
    expect(
      projectGrowthPresentation({
        title: "Skill",
        version: 1,
      }),
    ).toEqual({
      title: "Skill",
      description: null,
      version: 1,
    });
  });

  it("preserves an explicitly empty description", () => {
    expect(
      projectGrowthPresentation({
        title: "Skill",
        description: "",
        version: 1,
      }).description,
    ).toBe("");
  });

  it("does not expose private values", () => {
    const projected = projectGrowthPresentation({
      ...privateFields,
      title: "Public title",
      version: 1,
    });

    expect(JSON.stringify(projected)).not.toContain("private-");
  });
});

describe("Growth child projection", () => {
  it("returns only explicitly permitted fields", () => {
    expect(projectGrowthChild(makeChild("a", 2))).toEqual({
      id: "a",
      title: "Child a",
      description: "Shared description",
      status: "not_started",
      order: 2,
      version: 1,
      completedAt: null,
    });
  });

  it("preserves completion and concurrency information", () => {
    const child = {
      ...makeChild("a", 0),
      status: "completed",
      version: 4,
      completedAt: "2026-12-28T12:00:00.000Z",
    };

    expect(projectGrowthChild(child)).toMatchObject({
      status: "completed",
      version: 4,
      completedAt: "2026-12-28T12:00:00.000Z",
    });
  });

  it("does not expose private child values", () => {
    expect(
      JSON.stringify(projectGrowthChild(makeChild("a", 0))),
    ).not.toContain("private-");
  });
});

describe("Growth child collection projection", () => {
  it("excludes archived children", () => {
    const result = projectGrowthChildren([
      makeChild("active", 0),
      makeChild(
        "archived",
        1,
        "2026-12-28T00:00:00.000Z",
      ),
    ]);

    expect(result.items).toEqual([
      projectGrowthChild(makeChild("active", 0)),
    ]);
  });

  it("sorts by order and then identifier", () => {
    const result = projectGrowthChildren([
      makeChild("c", 2),
      makeChild("b", 1),
      makeChild("a", 1),
    ]);

    expect(result.items).toEqual([
      projectGrowthChild(makeChild("a", 1)),
      projectGrowthChild(makeChild("b", 1)),
      projectGrowthChild(makeChild("c", 2)),
    ]);
  });

  it("does not mutate the original collection", () => {
    const children = Object.freeze([
      Object.freeze(makeChild("b", 2)),
      Object.freeze(makeChild("a", 1)),
    ]);

    const before = JSON.stringify(children);

    projectGrowthChildren(children);

    expect(JSON.stringify(children)).toBe(before);
  });

  it("returns an empty collection correctly", () => {
    expect(projectGrowthChildren([])).toEqual({
      items: [],
      hasMore: false,
      limit: GROWTH_SHARED_CHILD_LIMIT,
    });
  });

  it("does not report truncation at the exact limit", () => {
    const children = Array.from(
      { length: GROWTH_SHARED_CHILD_LIMIT },
      (_, index) => makeChild(`child-${index}`, index),
    );

    const result = projectGrowthChildren(children);

    expect(result.items).toHaveLength(
      GROWTH_SHARED_CHILD_LIMIT,
    );
    expect(result.hasMore).toBe(false);
  });

  it("reports truncation above the limit", () => {
    const children = Array.from(
      { length: GROWTH_SHARED_CHILD_LIMIT + 1 },
      (_, index) => makeChild(`child-${index}`, index),
    );

    const result = projectGrowthChildren(children);

    expect(result.items).toHaveLength(
      GROWTH_SHARED_CHILD_LIMIT,
    );
    expect(result.hasMore).toBe(true);
  });

  it("excludes archived children before applying the limit", () => {
    const children = Array.from(
      { length: GROWTH_SHARED_CHILD_LIMIT },
      (_, index) => makeChild(`child-${index}`, index),
    );

    const result = projectGrowthChildren([
      makeChild(
        "archived",
        -1,
        "2026-12-28T00:00:00.000Z",
      ),
      ...children,
    ]);

    expect(result.items).toHaveLength(
      GROWTH_SHARED_CHILD_LIMIT,
    );
    expect(result.hasMore).toBe(false);
  });

  it("does not expose private values in nested collections", () => {
    const result = projectGrowthChildren([
      makeChild("a", 0),
      makeChild("b", 1),
    ]);

    expect(JSON.stringify(result)).not.toContain("private-");
  });
});
