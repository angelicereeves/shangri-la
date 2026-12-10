import {
  describe,
  expect,
  it,
} from "vitest";

import {
  deriveGoalMilestoneState,
} from "./goalMilestoneDerivation";

const equalAllocation = {
  type: "equal",
  applicableMilestoneIds: [
    "milestone-1",
    "milestone-2",
  ],
};

const customAllocation = {
  type: "custom",
  weights: [
    {
      milestoneId: "milestone-1",
      weight: 6000,
    },
    {
      milestoneId: "milestone-2",
      weight: 4000,
    },
  ],
};

function evidence(
  first: boolean,
  second: boolean,
) {
  return [
    {
      milestoneId: "milestone-1",
      isComplete: first,
    },
    {
      milestoneId: "milestone-2",
      isComplete: second,
    },
  ];
}

describe("equal milestone derivation", () => {
  it.each([
    [false, false, 0],
    [true, false, 1],
    [false, true, 1],
    [true, true, 2],
  ] as const)(
    "derives completion states %s and %s",
    (first, second, completed) => {
      expect(
        deriveGoalMilestoneState(
          equalAllocation,
          evidence(first, second),
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "milestone",
          applicableMilestoneCount: 2,
          completedMilestoneCount: completed,
          completedWeight: null,
        },
      });
    },
  );
});

describe("custom milestone derivation", () => {
  it.each([
    [false, false, 0, 0],
    [true, false, 1, 6000],
    [false, true, 1, 4000],
    [true, true, 2, 10000],
  ] as const)(
    "derives weighted completion states %s and %s",
    (first, second, completed, weight) => {
      expect(
        deriveGoalMilestoneState(
          customAllocation,
          evidence(first, second),
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "milestone",
          applicableMilestoneCount: 2,
          completedMilestoneCount: completed,
          completedWeight: weight,
        },
      });
    },
  );
});

describe("empty milestone allocations", () => {
  it.each([
    {
      type: "equal",
      applicableMilestoneIds: [],
    },
    {
      type: "custom",
      weights: [],
    },
  ])("supports empty $type allocations", (allocation) => {
    expect(
      deriveGoalMilestoneState(allocation, []),
    ).toEqual({
      status: "success",
      state: {
        type: "milestone",
        applicableMilestoneCount: 0,
        completedMilestoneCount: 0,
        completedWeight: null,
      },
    });
  });
});

describe("allocation validation", () => {
  it.each([
    null,
    undefined,
    {},
    [],
    "invalid",
    123,
  ])("rejects malformed allocation %s", (allocation) => {
    expect(
      deriveGoalMilestoneState(allocation, []),
    ).toEqual({
      status: "error",
      errorCode: "invalid_allocation",
    });
  });

  it("rejects duplicate allocated milestones", () => {
    expect(
      deriveGoalMilestoneState(
        {
          type: "equal",
          applicableMilestoneIds: [
            "milestone-1",
            "milestone-1",
          ],
        },
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_allocation",
    });
  });

  it("rejects invalid custom weight totals", () => {
    expect(
      deriveGoalMilestoneState(
        {
          type: "custom",
          weights: [
            {
              milestoneId: "milestone-1",
              weight: 5000,
            },
          ],
        },
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_allocation",
    });
  });
});

describe("historical completion evidence validation", () => {
  it.each([
    null,
    undefined,
    {},
    "invalid",
    123,
  ])("rejects malformed evidence collection %s", (input) => {
    expect(
      deriveGoalMilestoneState(equalAllocation, input),
    ).toEqual({
      status: "error",
      errorCode: "invalid_completion_evidence",
    });
  });

  it.each([
    null,
    {},
    [],
    "invalid",
    {
      milestoneId: "",
      isComplete: true,
    },
    {
      milestoneId: "milestone-1",
      isComplete: "true",
    },
    {
      milestoneId: "milestone-1",
    },
  ])("rejects malformed evidence entry %s", (entry) => {
    expect(
      deriveGoalMilestoneState(
        equalAllocation,
        [entry],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_completion_evidence",
    });
  });

  it("rejects missing evidence", () => {
    expect(
      deriveGoalMilestoneState(
        equalAllocation,
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "missing_completion_evidence",
    });
  });

  it("rejects partially supplied evidence", () => {
    expect(
      deriveGoalMilestoneState(
        equalAllocation,
        evidence(true, false).slice(0, 1),
      ),
    ).toEqual({
      status: "error",
      errorCode: "missing_completion_evidence",
    });
  });

  it("rejects duplicate evidence", () => {
    expect(
      deriveGoalMilestoneState(
        equalAllocation,
        [
          ...evidence(true, false),
          {
            milestoneId: "milestone-1",
            isComplete: true,
          },
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_completion_evidence",
    });
  });

  it("rejects conflicting duplicate evidence", () => {
    expect(
      deriveGoalMilestoneState(
        equalAllocation,
        [
          ...evidence(true, false),
          {
            milestoneId: "milestone-1",
            isComplete: false,
          },
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_completion_evidence",
    });
  });

  it("rejects unallocated milestone evidence", () => {
    expect(
      deriveGoalMilestoneState(
        equalAllocation,
        [
          ...evidence(true, false),
          {
            milestoneId: "milestone-3",
            isComplete: true,
          },
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "unexpected_completion_evidence",
    });
  });
});

describe("derivation determinism and immutability", () => {
  it("is independent of evidence ordering", () => {
    const input = evidence(true, false);

    expect(
      deriveGoalMilestoneState(
        customAllocation,
        input,
      ),
    ).toEqual(
      deriveGoalMilestoneState(
        customAllocation,
        [...input].reverse(),
      ),
    );
  });

  it("is independent of allocation ordering", () => {
    expect(
      deriveGoalMilestoneState(
        customAllocation,
        evidence(true, false),
      ),
    ).toEqual(
      deriveGoalMilestoneState(
        {
          ...customAllocation,
          weights: [...customAllocation.weights].reverse(),
        },
        evidence(true, false),
      ),
    );
  });

  it("preserves frozen input collections", () => {
    const allocation = Object.freeze({
      type: "custom",
      weights: Object.freeze(
        customAllocation.weights.map(
          (entry) => Object.freeze({ ...entry }),
        ),
      ),
    });

    const input = Object.freeze(
      evidence(true, false).map(
        (entry) => Object.freeze(entry),
      ),
    );

    const originalAllocation =
      structuredClone(allocation);

    const originalEvidence =
      structuredClone(input);

    expect(
      deriveGoalMilestoneState(
        allocation,
        input,
      ).status,
    ).toBe("success");

    expect(allocation).toEqual(originalAllocation);
    expect(input).toEqual(originalEvidence);
  });

  it("returns independent state objects", () => {
    const first = deriveGoalMilestoneState(
      customAllocation,
      evidence(true, false),
    );

    const second = deriveGoalMilestoneState(
      customAllocation,
      evidence(true, false),
    );

    expect(first).toEqual(second);

    if (
      first.status !== "success" ||
      second.status !== "success"
    ) {
      throw new Error("Expected successful derivation.");
    }

    expect(first.state).not.toBe(second.state);
  });

  it("supports large milestone collections", () => {
    const count = 10000;

    const ids = Array.from(
      { length: count },
      (_, index) => `milestone-${index + 1}`,
    );

    expect(
      deriveGoalMilestoneState(
        {
          type: "equal",
          applicableMilestoneIds: ids,
        },
        ids.map((milestoneId, index) => ({
          milestoneId,
          isComplete: index % 2 === 0,
        })),
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "milestone",
        applicableMilestoneCount: count,
        completedMilestoneCount: 5000,
        completedWeight: null,
      },
    });
  });
});
