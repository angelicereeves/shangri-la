import {
  describe,
  expect,
  it,
} from "vitest";

import {
  validateGoalDependencyGraph,
} from "./goalDependencyGraph";

import type {
  GoalDependencyNode,
  GoalDependencyGraphResult,
} from "./goalDependencyGraph";

/* =========================================================
   Fixtures
   ========================================================= */

const context = {
  userId: "user-1",
  goalId: "goal-1",
};

function createNode(
  id: string,
  dependencyIds: string[] = [],
  overrides: Partial<GoalDependencyNode> = {},
): GoalDependencyNode {
  return {
    id,

    userId: context.userId,

    goalId: context.goalId,

    dependencyIds,

    ...overrides,
  };
}

/* =========================================================
   Test assertions
   ========================================================= */

function expectValidGraph(
  nodes: readonly GoalDependencyNode[],
  result: GoalDependencyGraphResult,
): void {
  expect(result.valid).toBe(true);

  if (!result.valid) {
    throw new Error(
      "Expected a valid dependency graph.",
    );
  }

  expect(result.issues).toEqual([]);

  expect(
    result.topologicalOrder,
  ).toHaveLength(nodes.length);

  expect(
    new Set(result.topologicalOrder).size,
  ).toBe(nodes.length);

  expect(
    new Set(result.topologicalOrder),
  ).toEqual(
    new Set(nodes.map((node) => node.id)),
  );

  const positions = new Map(
    result.topologicalOrder.map(
      (id, index) => [id, index],
    ),
  );

  for (const node of nodes) {
    for (const dependencyId of node.dependencyIds) {
      expect(
        positions.get(dependencyId)!,
      ).toBeLessThan(
        positions.get(node.id)!,
      );
    }
  }
}

function expectInvalidGraph(
  result: GoalDependencyGraphResult,
): void {
  expect(result.valid).toBe(false);

  expect(result.topologicalOrder).toBeNull();

  expect(result.issues.length).toBeGreaterThan(0);
}

/* =========================================================
   Empty and independent graphs
   ========================================================= */

describe("Empty and independent dependency graphs", () => {
  it("accepts an empty graph", () => {
    expect(
      validateGoalDependencyGraph([], context),
    ).toEqual({
      valid: true,
      topologicalOrder: [],
      issues: [],
    });
  });

  it("accepts a single independent milestone", () => {
    const nodes = [
      createNode("milestone-a"),
    ];

    const result =
      validateGoalDependencyGraph(
        nodes,
        context,
      );

    expectValidGraph(nodes, result);

    expect(result.topologicalOrder).toEqual([
      "milestone-a",
    ]);
  });

  it("accepts multiple independent milestones", () => {
    const nodes = [
      createNode("milestone-c"),
      createNode("milestone-a"),
      createNode("milestone-b"),
    ];

    const result =
      validateGoalDependencyGraph(
        nodes,
        context,
      );

    expectValidGraph(nodes, result);

    expect(result.topologicalOrder).toEqual([
      "milestone-a",
      "milestone-b",
      "milestone-c",
    ]);
  });
});

/* =========================================================
   Valid dependency structures
   ========================================================= */

describe("Valid dependency structures", () => {
  it("accepts a direct dependency", () => {
    const nodes = [
      createNode("b", ["a"]),
      createNode("a"),
    ];

    const result =
      validateGoalDependencyGraph(
        nodes,
        context,
      );

    expectValidGraph(nodes, result);

    expect(result.topologicalOrder).toEqual([
      "a",
      "b",
    ]);
  });

  it("accepts a transitive dependency chain", () => {
    const nodes = [
      createNode("d", ["c"]),
      createNode("c", ["b"]),
      createNode("b", ["a"]),
      createNode("a"),
    ];

    const result =
      validateGoalDependencyGraph(
        nodes,
        context,
      );

    expectValidGraph(nodes, result);

    expect(result.topologicalOrder).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });

  it("accepts multiple prerequisites", () => {
    const nodes = [
      createNode("c", ["a", "b"]),
      createNode("a"),
      createNode("b"),
    ];

    expectValidGraph(
      nodes,
      validateGoalDependencyGraph(
        nodes,
        context,
      ),
    );
  });

  it("accepts a shared prerequisite", () => {
    const nodes = [
      createNode("a"),
      createNode("b", ["a"]),
      createNode("c", ["a"]),
    ];

    expectValidGraph(
      nodes,
      validateGoalDependencyGraph(
        nodes,
        context,
      ),
    );
  });

  it("accepts diamond-shaped dependency graphs", () => {
    const nodes = [
      createNode("a"),
      createNode("b", ["a"]),
      createNode("c", ["a"]),
      createNode("d", ["b", "c"]),
    ];

    expectValidGraph(
      nodes,
      validateGoalDependencyGraph(
        nodes,
        context,
      ),
    );
  });

  it("accepts disconnected graph components", () => {
    const nodes = [
      createNode("a"),
      createNode("b", ["a"]),
      createNode("c"),
      createNode("d", ["c"]),
      createNode("e"),
    ];

    expectValidGraph(
      nodes,
      validateGoalDependencyGraph(
        nodes,
        context,
      ),
    );
  });

  it("accepts redundant transitive prerequisites", () => {
    const nodes = [
      createNode("a"),
      createNode("b", ["a"]),
      createNode("c", ["a", "b"]),
    ];

    expectValidGraph(
      nodes,
      validateGoalDependencyGraph(
        nodes,
        context,
      ),
    );
  });
});

/* =========================================================
   Identifier integrity
   ========================================================= */

describe("Dependency graph identifier integrity", () => {
  it("rejects duplicate milestone identifiers", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("a"),
          createNode("a"),
        ],
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues).toContainEqual({
      code: "duplicate_milestone",
      milestoneId: "a",
    });
  });

  it("rejects duplicate prerequisite identifiers", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("a"),
          createNode("b", ["a", "a"]),
        ],
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues).toContainEqual({
      code: "duplicate_dependency",
      milestoneId: "b",
      dependencyId: "a",
    });
  });

  it("rejects direct self-dependency", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("a", ["a"]),
        ],
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues).toContainEqual({
      code: "self_dependency",
      milestoneId: "a",
      dependencyId: "a",
    });
  });

  it("treats identifiers as case-sensitive", () => {
    const nodes = [
      createNode("A"),
      createNode("a", ["A"]),
    ];

    expectValidGraph(
      nodes,
      validateGoalDependencyGraph(
        nodes,
        context,
      ),
    );
  });
});

/* =========================================================
   Missing prerequisites
   ========================================================= */

describe("Missing dependency references", () => {
  it("rejects a missing prerequisite", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("a", ["missing"]),
        ],
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues).toContainEqual({
      code: "missing_dependency",
      milestoneId: "a",
      dependencyId: "missing",
    });
  });

  it("reports multiple missing prerequisites", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("a", [
            "missing-1",
            "missing-2",
          ]),
        ],
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        {
          code: "missing_dependency",
          milestoneId: "a",
          dependencyId: "missing-1",
        },
        {
          code: "missing_dependency",
          milestoneId: "a",
          dependencyId: "missing-2",
        },
      ]),
    );
  });

  it("does not silently remove missing dependencies", () => {
    const nodes = [
      createNode("a", ["missing"]),
    ];

    const original =
      structuredClone(nodes);

    validateGoalDependencyGraph(
      nodes,
      context,
    );

    expect(nodes).toEqual(original);
  });

  it("rejects case-mismatched prerequisite identifiers", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("A"),
          createNode("b", ["a"]),
        ],
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues).toContainEqual({
      code: "missing_dependency",
      milestoneId: "b",
      dependencyId: "a",
    });
  });
});

/* =========================================================
   Ownership and goal isolation
   ========================================================= */

describe("Dependency graph ownership isolation", () => {
  it("rejects a milestone owned by another account", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("a", [], {
            userId: "user-2",
          }),
        ],
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues).toContainEqual({
      code: "ownership_mismatch",
      milestoneId: "a",
    });
  });

  it("rejects a milestone belonging to another goal", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("a", [], {
            goalId: "goal-2",
          }),
        ],
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues).toContainEqual({
      code: "goal_mismatch",
      milestoneId: "a",
    });
  });

  it("rejects cross-account prerequisites", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("a", ["b"]),

          createNode("b", [], {
            userId: "user-2",
          }),
        ],
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues).toContainEqual({
      code: "ownership_mismatch",
      milestoneId: "b",
    });
  });

  it("rejects cross-goal prerequisites", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("a", ["b"]),

          createNode("b", [], {
            goalId: "goal-2",
          }),
        ],
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues).toContainEqual({
      code: "goal_mismatch",
      milestoneId: "b",
    });
  });

  it("reports both ownership and goal mismatches", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("a", [], {
            userId: "user-2",
            goalId: "goal-2",
          }),
        ],
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        {
          code: "ownership_mismatch",
          milestoneId: "a",
        },
        {
          code: "goal_mismatch",
          milestoneId: "a",
        },
      ]),
    );
  });

  it("does not infer ownership from the first node", () => {
    const nodes = [
      createNode("a", [], {
        userId: "user-2",
      }),

      createNode("b", [], {
        userId: "user-2",
      }),
    ];

    expectInvalidGraph(
      validateGoalDependencyGraph(
        nodes,
        context,
      ),
    );
  });
});

/* =========================================================
   Circular dependencies
   ========================================================= */

describe("Circular dependency detection", () => {
  it("rejects a two-node cycle", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("a", ["b"]),
          createNode("b", ["a"]),
        ],
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues).toContainEqual({
      code: "circular_dependency",
      milestoneId: "b",
      dependencyId: "a",
      cycle: ["a", "b", "a"],
    });
  });

  it("rejects a three-node cycle", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("a", ["b"]),
          createNode("b", ["c"]),
          createNode("c", ["a"]),
        ],
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues).toContainEqual({
      code: "circular_dependency",
      milestoneId: "c",
      dependencyId: "a",
      cycle: ["a", "b", "c", "a"],
    });
  });

  it("rejects a longer indirect cycle", () => {
    const nodes = [
      createNode("a", ["b"]),
      createNode("b", ["c"]),
      createNode("c", ["d"]),
      createNode("d", ["e"]),
      createNode("e", ["a"]),
    ];

    const result =
      validateGoalDependencyGraph(
        nodes,
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues[0].cycle).toEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
      "a",
    ]);
  });

  it("detects cycles inside disconnected components", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("a"),
          createNode("b", ["a"]),

          createNode("c", ["d"]),
          createNode("d", ["c"]),
        ],
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues[0].cycle).toEqual([
      "c",
      "d",
      "c",
    ]);
  });

  it("excludes unrelated path nodes from the cycle", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("a", ["b"]),
          createNode("b", ["c"]),
          createNode("c", ["b"]),
        ],
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues[0].cycle).toEqual([
      "b",
      "c",
      "b",
    ]);
  });

  it("detects a cycle among multiple prerequisites", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("a"),
          createNode("b", ["a", "c"]),
          createNode("c", ["a", "b"]),
        ],
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues[0].cycle).toEqual([
      "b",
      "c",
      "b",
    ]);
  });

  it("does not return partial ordering for invalid graphs", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("a"),
          createNode("b", ["c"]),
          createNode("c", ["b"]),
        ],
        context,
      );

    expect(result.topologicalOrder).toBeNull();
  });
});

/* =========================================================
   Multiple structural issues
   ========================================================= */

describe("Multiple dependency graph issues", () => {
  it("reports independent structural errors together", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("a", ["a"]),

          createNode("b", ["missing"]),

          createNode("c", [], {
            userId: "user-2",
          }),
        ],
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        {
          code: "self_dependency",
          milestoneId: "a",
          dependencyId: "a",
        },
        {
          code: "missing_dependency",
          milestoneId: "b",
          dependencyId: "missing",
        },
        {
          code: "ownership_mismatch",
          milestoneId: "c",
        },
      ]),
    );
  });

  it("does not traverse structurally invalid graphs", () => {
    const result =
      validateGoalDependencyGraph(
        [
          createNode("a", ["b"]),
          createNode("b", ["a"]),
          createNode("c", ["missing"]),
        ],
        context,
      );

    expectInvalidGraph(result);

    expect(
      result.issues.some(
        (issue) =>
          issue.code === "missing_dependency",
      ),
    ).toBe(true);

    expect(
      result.issues.some(
        (issue) =>
          issue.code === "circular_dependency",
      ),
    ).toBe(false);
  });
});

/* =========================================================
   Deterministic ordering
   ========================================================= */

describe("Deterministic dependency graph ordering", () => {
  it("produces the same ordering regardless of input order", () => {
    const nodes = [
      createNode("a"),
      createNode("b", ["a"]),
      createNode("c", ["a"]),
      createNode("d", ["b", "c"]),
    ];

    const first =
      validateGoalDependencyGraph(
        nodes,
        context,
      );

    const second =
      validateGoalDependencyGraph(
        [...nodes].reverse(),
        context,
      );

    expect(first).toEqual(second);
  });

  it("produces the same ordering regardless of dependency order", () => {
    const firstNodes = [
      createNode("a"),
      createNode("b"),
      createNode("c", ["a", "b"]),
    ];

    const secondNodes = [
      createNode("a"),
      createNode("b"),
      createNode("c", ["b", "a"]),
    ];

    expect(
      validateGoalDependencyGraph(
        firstNodes,
        context,
      ),
    ).toEqual(
      validateGoalDependencyGraph(
        secondNodes,
        context,
      ),
    );
  });

  it("produces deterministic cycle reporting", () => {
    const nodes = [
      createNode("a", ["b"]),
      createNode("b", ["c"]),
      createNode("c", ["a"]),
    ];

    expect(
      validateGoalDependencyGraph(
        nodes,
        context,
      ),
    ).toEqual(
      validateGoalDependencyGraph(
        [...nodes].reverse(),
        context,
      ),
    );
  });
});

/* =========================================================
   Proposed dependency changes
   ========================================================= */

describe("Proposed dependency graph changes", () => {
  it("accepts a valid dependency addition", () => {
    const nodes = [
      createNode("a"),
      createNode("b", ["a"]),
      createNode("c", ["b"]),
    ];

    const proposed = nodes.map((node) =>
      node.id === "c"
        ? {
            ...node,
            dependencyIds: ["a", "b"],
          }
        : node,
    );

    expectValidGraph(
      proposed,
      validateGoalDependencyGraph(
        proposed,
        context,
      ),
    );
  });

  it("rejects an addition that creates a cycle", () => {
    const nodes = [
      createNode("a"),
      createNode("b", ["a"]),
      createNode("c", ["b"]),
    ];

    const proposed = nodes.map((node) =>
      node.id === "a"
        ? {
            ...node,
            dependencyIds: ["c"],
          }
        : node,
    );

    expectInvalidGraph(
      validateGoalDependencyGraph(
        proposed,
        context,
      ),
    );

    expectValidGraph(
      nodes,
      validateGoalDependencyGraph(
        nodes,
        context,
      ),
    );
  });

  it("rejects removing a referenced milestone", () => {
    const nodes = [
      createNode("a"),
      createNode("b", ["a"]),
    ];

    const proposed = nodes.filter(
      (node) => node.id !== "a",
    );

    const result =
      validateGoalDependencyGraph(
        proposed,
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues).toContainEqual({
      code: "missing_dependency",
      milestoneId: "b",
      dependencyId: "a",
    });
  });

  it("accepts removing a milestone after resolving references", () => {
    const nodes = [
      createNode("b"),
    ];

    expectValidGraph(
      nodes,
      validateGoalDependencyGraph(
        nodes,
        context,
      ),
    );
  });
});

/* =========================================================
   Input immutability
   ========================================================= */

describe("Dependency graph input immutability", () => {
  it("does not mutate a valid graph", () => {
    const nodes = [
      createNode("c", ["b", "a"]),
      createNode("b"),
      createNode("a"),
    ];

    const original =
      structuredClone(nodes);

    validateGoalDependencyGraph(
      nodes,
      context,
    );

    expect(nodes).toEqual(original);
  });

  it("does not mutate an invalid graph", () => {
    const nodes = [
      createNode("a", ["b"]),
      createNode("b", ["a"]),
    ];

    const original =
      structuredClone(nodes);

    validateGoalDependencyGraph(
      nodes,
      context,
    );

    expect(nodes).toEqual(original);
  });

  it("supports frozen inputs", () => {
    const nodes = [
      createNode("a"),
      createNode("b", ["a"]),
    ];

    for (const node of nodes) {
      Object.freeze(node.dependencyIds);
      Object.freeze(node);
    }

    Object.freeze(nodes);

    expectValidGraph(
      nodes,
      validateGoalDependencyGraph(
        nodes,
        context,
      ),
    );
  });
});

/* =========================================================
   Larger graph validation
   ========================================================= */

describe("Larger dependency graphs", () => {
  it("supports 100 independent milestones", () => {
    const nodes = Array.from(
      { length: 100 },
      (_, index) =>
        createNode(`milestone-${index}`),
    );

    expectValidGraph(
      nodes,
      validateGoalDependencyGraph(
        nodes,
        context,
      ),
    );
  });

  it("supports a chain of 1000 milestones", () => {
    const nodes = Array.from(
      { length: 1000 },
      (_, index) =>
        createNode(
          `milestone-${index}`,

          index === 0
            ? []
            : [`milestone-${index - 1}`],
        ),
    );

    expectValidGraph(
      nodes,
      validateGoalDependencyGraph(
        nodes,
        context,
      ),
    );
  });

  it("detects a cycle in a chain of 1000 milestones", () => {
    const nodes = Array.from(
      { length: 1000 },
      (_, index) =>
        createNode(
          `milestone-${index}`,

          index === 0
            ? ["milestone-999"]
            : [`milestone-${index - 1}`],
        ),
    );

    const result =
      validateGoalDependencyGraph(
        nodes,
        context,
      );

    expectInvalidGraph(result);

    expect(result.issues[0].code).toBe(
      "circular_dependency",
    );

    expect(
      result.issues[0].cycle,
    ).toHaveLength(1001);
  });

  it("handles deep graphs without recursive stack exhaustion", () => {
    const count = 20_000;

    const nodes = Array.from(
      { length: count },
      (_, index) => {
        const id =
          String(index).padStart(5, "0");

        const nextId =
          String(index + 1).padStart(5, "0");

        return createNode(
          id,

          index === count - 1
            ? []
            : [nextId],
        );
      },
    );

    const result =
      validateGoalDependencyGraph(
        nodes,
        context,
      );

    expect(result.valid).toBe(true);

    expect(
      result.topologicalOrder,
    ).toHaveLength(count);

    expect(
      result.topologicalOrder?.[0],
    ).toBe("19999");

    expect(
      result.topologicalOrder?.[count - 1],
    ).toBe("00000");
  });
});

/* =========================================================
   Generated dependency structures
   ========================================================= */

describe("Generated acyclic dependency structures", () => {
  it.each([
    5,
    10,
    25,
    50,
    100,
  ])(
    "validates a generated graph of %s milestones",
    (count) => {
      const nodes = Array.from(
        { length: count },
        (_, index) => {
          const dependencies: string[] = [];

          for (
            let previous = 0;
            previous < index;
            previous += 1
          ) {
            if (
              (index + previous) % 4 === 0
            ) {
              dependencies.push(
                `milestone-${previous}`,
              );
            }
          }

          return createNode(
            `milestone-${index}`,
            dependencies,
          );
        },
      );

      expectValidGraph(
        nodes,
        validateGoalDependencyGraph(
          nodes,
          context,
        ),
      );
    },
  );
});