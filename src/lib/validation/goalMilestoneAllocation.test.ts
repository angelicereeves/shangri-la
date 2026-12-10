import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  EqualMilestoneAllocation,
  CustomMilestoneAllocation,
  CustomMilestoneWeight,
} from "@/types/goalRevision";

import {
  equalMilestoneAllocationSchema,
  customMilestoneWeightSchema,
  customMilestoneAllocationSchema,
  milestoneAllocationSnapshotSchema,
  getAllocatedMilestoneIds,
} from "./goalMilestoneAllocation";

/* =========================================================
   Test fixtures
   ========================================================= */

function createEqualAllocation(
  overrides: Partial<EqualMilestoneAllocation> = {},
): EqualMilestoneAllocation {
  return {
    type: "equal",

    applicableMilestoneIds: [
      "milestone-1",
      "milestone-2",
      "milestone-3",
    ],

    ...overrides,
  };
}

function createCustomWeight(
  overrides: Partial<CustomMilestoneWeight> = {},
): CustomMilestoneWeight {
  return {
    milestoneId: "milestone-1",

    weight: 10_000,

    ...overrides,
  };
}

function createCustomAllocation(
  overrides: Partial<CustomMilestoneAllocation> = {},
): CustomMilestoneAllocation {
  return {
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

    ...overrides,
  };
}

const invalidIdentifiers = [
  "",
  " ",
  " milestone",
  "milestone ",
  "parent/child",
  ".",
  "..",
  "__reserved__",
  "milestone\u0000invalid",
  "milestone\u001finvalid",
  "milestone\u007finvalid",
  "a".repeat(151),
  null,
  undefined,
  123,
  {},
  [],
];

/* =========================================================
   Equal milestone allocation
   ========================================================= */

describe("equalMilestoneAllocationSchema", () => {
  describe("valid allocations", () => {
    it("accepts a standard equal allocation", () => {
      const allocation = createEqualAllocation();

      expect(
        equalMilestoneAllocationSchema.parse(
          allocation,
        ),
      ).toEqual(allocation);
    });

    it("accepts an empty allocation", () => {
      const allocation = createEqualAllocation({
        applicableMilestoneIds: [],
      });

      expect(
        equalMilestoneAllocationSchema.parse(
          allocation,
        ),
      ).toEqual(allocation);
    });

    it("accepts a single applicable milestone", () => {
      expect(
        equalMilestoneAllocationSchema.safeParse(
          createEqualAllocation({
            applicableMilestoneIds: [
              "milestone-1",
            ],
          }),
        ).success,
      ).toBe(true);
    });

    it("accepts case-sensitive distinct identifiers", () => {
      expect(
        equalMilestoneAllocationSchema.safeParse(
          createEqualAllocation({
            applicableMilestoneIds: [
              "milestone-a",
              "milestone-A",
            ],
          }),
        ).success,
      ).toBe(true);
    });

    it("accepts identifiers at the maximum length", () => {
      expect(
        equalMilestoneAllocationSchema.safeParse(
          createEqualAllocation({
            applicableMilestoneIds: [
              "a".repeat(150),
            ],
          }),
        ).success,
      ).toBe(true);
    });

    it("preserves the supplied milestone order", () => {
      const ids = [
        "milestone-3",
        "milestone-1",
        "milestone-2",
      ];

      const parsed =
        equalMilestoneAllocationSchema.parse(
          createEqualAllocation({
            applicableMilestoneIds: ids,
          }),
        );

      expect(
        parsed.applicableMilestoneIds,
      ).toEqual(ids);
    });

    it.each([
      51,
      100,
      500,
      1000,
    ])(
      "accepts %i unique applicable milestones",
      (count) => {
        const allocation = createEqualAllocation({
          applicableMilestoneIds:
            Array.from(
              { length: count },
              (_, index) =>
                `milestone-${index}`,
            ),
        });

        expect(
          equalMilestoneAllocationSchema.safeParse(
            allocation,
          ).success,
        ).toBe(true);
      },
    );
  });

  /* =======================================================
     Identifier validation
     ======================================================= */

  describe("identifier validation", () => {
    it.each(
      invalidIdentifiers.map((value) => ({
        value,
      })),
    )(
      "rejects invalid milestone identifier $value",
      ({ value }) => {
        expect(
          equalMilestoneAllocationSchema.safeParse({
            type: "equal",

            applicableMilestoneIds: [
              "milestone-1",
              value,
            ],
          }).success,
        ).toBe(false);
      },
    );
  });

  /* =======================================================
     Duplicate identifiers
     ======================================================= */

  describe("duplicate identifiers", () => {
    const duplicateCollections = [
      [
        "milestone-1",
        "milestone-1",
      ],
      [
        "milestone-1",
        "milestone-2",
        "milestone-1",
      ],
      [
        "milestone-1",
        "milestone-2",
        "milestone-2",
      ],
      [
        "milestone-1",
        "milestone-1",
        "milestone-1",
      ],
    ];

    it.each(
      duplicateCollections.map((ids) => ({
        ids,
      })),
    )(
      "rejects duplicate identifiers in $ids",
      ({ ids }) => {
        expect(
          equalMilestoneAllocationSchema.safeParse(
            createEqualAllocation({
              applicableMilestoneIds: ids,
            }),
          ).success,
        ).toBe(false);
      },
    );

    it("reports the duplicate identifier index", () => {
      const result =
        equalMilestoneAllocationSchema.safeParse(
          createEqualAllocation({
            applicableMilestoneIds: [
              "milestone-1",
              "milestone-2",
              "milestone-1",
            ],
          }),
        );

      expect(result.success).toBe(false);

      if (!result.success) {
        expect(
          result.error.issues,
        ).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              path: [
                "applicableMilestoneIds",
                2,
              ],
            }),
          ]),
        );
      }
    });

    it("detects duplicates in a large collection", () => {
      const ids = Array.from(
        { length: 1000 },
        (_, index) =>
          `milestone-${index}`,
      );

      ids.push("milestone-500");

      expect(
        equalMilestoneAllocationSchema.safeParse(
          createEqualAllocation({
            applicableMilestoneIds: ids,
          }),
        ).success,
      ).toBe(false);
    });
  });

  /* =======================================================
     Strict allocation validation
     ======================================================= */

  describe("strict allocation validation", () => {
    it("rejects a missing allocation type", () => {
      expect(
        equalMilestoneAllocationSchema.safeParse({
          applicableMilestoneIds: [],
        }).success,
      ).toBe(false);
    });

    it("rejects missing milestone identifiers", () => {
      expect(
        equalMilestoneAllocationSchema.safeParse({
          type: "equal",
        }).success,
      ).toBe(false);
    });

    it("rejects the custom allocation type", () => {
      expect(
        equalMilestoneAllocationSchema.safeParse({
          ...createEqualAllocation(),

          type: "custom",
        }).success,
      ).toBe(false);
    });

    const invalidCollections = [
      null,
      undefined,
      "",
      "milestone-1",
      123,
      true,
      {},
    ];

    it.each(
      invalidCollections.map((value) => ({
        value,
      })),
    )(
      "rejects invalid identifier collection $value",
      ({ value }) => {
        expect(
          equalMilestoneAllocationSchema.safeParse({
            type: "equal",

            applicableMilestoneIds: value,
          }).success,
        ).toBe(false);
      },
    );

    it.each([
      "weights",
      "unknownField",
      "completedWeight",
      "totalWeight",
      "milestoneCount",
    ])(
      "rejects unexpected field %s",
      (field) => {
        expect(
          equalMilestoneAllocationSchema.safeParse({
            ...createEqualAllocation(),

            [field]: [],
          }).success,
        ).toBe(false);
      },
    );

    it("does not mutate the supplied allocation", () => {
      const allocation =
        createEqualAllocation();

      const original =
        structuredClone(allocation);

      Object.freeze(
        allocation.applicableMilestoneIds,
      );

      Object.freeze(allocation);

      equalMilestoneAllocationSchema.parse(
        allocation,
      );

      expect(allocation).toEqual(original);
    });
  });
});

/* =========================================================
   Individual custom milestone weights
   ========================================================= */

describe("customMilestoneWeightSchema", () => {
  describe("valid weights", () => {
    it.each([
      1,
      2,
      100,
      2500,
      3333,
      5000,
      9999,
      10_000,
    ])(
      "accepts %i basis points",
      (weight) => {
        const entry = createCustomWeight({
          weight,
        });

        expect(
          customMilestoneWeightSchema.parse(
            entry,
          ),
        ).toEqual(entry);
      },
    );
  });

  /* =======================================================
     Invalid weights
     ======================================================= */

  describe("invalid weights", () => {
    const invalidWeights = [
      0,
      -1,
      -100,
      0.1,
      1.5,
      3333.33,
      9999.99,
      10_001,
      20_000,
      Number.MAX_SAFE_INTEGER,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      "5000",
      null,
      undefined,
      true,
      {},
      [],
    ];

    it.each(
      invalidWeights.map((value) => ({
        value,
      })),
    )(
      "rejects invalid weight $value",
      ({ value }) => {
        expect(
          customMilestoneWeightSchema.safeParse({
            milestoneId: "milestone-1",

            weight: value,
          }).success,
        ).toBe(false);
      },
    );
  });

  /* =======================================================
     Identifier validation
     ======================================================= */

  describe("identifier validation", () => {
    it.each(
      invalidIdentifiers.map((value) => ({
        value,
      })),
    )(
      "rejects invalid milestone identifier $value",
      ({ value }) => {
        expect(
          customMilestoneWeightSchema.safeParse({
            milestoneId: value,

            weight: 10_000,
          }).success,
        ).toBe(false);
      },
    );

    it("accepts a maximum-length identifier", () => {
      expect(
        customMilestoneWeightSchema.safeParse(
          createCustomWeight({
            milestoneId: "a".repeat(150),
          }),
        ).success,
      ).toBe(true);
    });
  });

  /* =======================================================
     Strict weight validation
     ======================================================= */

  describe("strict weight validation", () => {
    it("rejects a missing milestone identifier", () => {
      expect(
        customMilestoneWeightSchema.safeParse({
          weight: 10_000,
        }).success,
      ).toBe(false);
    });

    it("rejects a missing weight", () => {
      expect(
        customMilestoneWeightSchema.safeParse({
          milestoneId: "milestone-1",
        }).success,
      ).toBe(false);
    });

    it.each([
      "id",
      "percentage",
      "completed",
      "isApplicable",
      "unknownField",
    ])(
      "rejects unexpected field %s",
      (field) => {
        expect(
          customMilestoneWeightSchema.safeParse({
            ...createCustomWeight(),

            [field]: true,
          }).success,
        ).toBe(false);
      },
    );
  });
});

/* =========================================================
   Custom milestone allocation
   ========================================================= */

describe("customMilestoneAllocationSchema", () => {
  describe("valid allocations", () => {
    it("accepts a standard custom allocation", () => {
      const allocation =
        createCustomAllocation();

      expect(
        customMilestoneAllocationSchema.parse(
          allocation,
        ),
      ).toEqual(allocation);
    });

    it("accepts an empty allocation", () => {
      const allocation =
        createCustomAllocation({
          weights: [],
        });

      expect(
        customMilestoneAllocationSchema.parse(
          allocation,
        ),
      ).toEqual(allocation);
    });

    it("accepts a single milestone weighted at 100%", () => {
      expect(
        customMilestoneAllocationSchema.safeParse(
          createCustomAllocation({
            weights: [
              createCustomWeight(),
            ],
          }),
        ).success,
      ).toBe(true);
    });

    const validWeightCollections = [
      [5000, 5000],
      [6000, 4000],
      [9999, 1],
      [1, 9999],
      [3333, 3333, 3334],
      [2500, 2500, 2500, 2500],
      [1000, 2000, 3000, 4000],
      [1, 1, 1, 9997],
      [100, 900, 9000],
    ];

    it.each(
      validWeightCollections.map((weights) => ({
        weights,
      })),
    )(
      "accepts weights totaling 100%: $weights",
      ({ weights }) => {
        const allocation =
          createCustomAllocation({
            weights: weights.map(
              (weight, index) => ({
                milestoneId:
                  `milestone-${index}`,

                weight,
              }),
            ),
          });

        expect(
          customMilestoneAllocationSchema.safeParse(
            allocation,
          ).success,
        ).toBe(true);
      },
    );

    it("accepts case-sensitive distinct identifiers", () => {
      expect(
        customMilestoneAllocationSchema.safeParse(
          createCustomAllocation({
            weights: [
              {
                milestoneId: "milestone-a",
                weight: 5000,
              },
              {
                milestoneId: "milestone-A",
                weight: 5000,
              },
            ],
          }),
        ).success,
      ).toBe(true);
    });

    it("preserves the supplied allocation order", () => {
      const weights = [
        {
          milestoneId: "milestone-3",
          weight: 3000,
        },
        {
          milestoneId: "milestone-1",
          weight: 2000,
        },
        {
          milestoneId: "milestone-2",
          weight: 5000,
        },
      ];

      const parsed =
        customMilestoneAllocationSchema.parse(
          createCustomAllocation({
            weights,
          }),
        );

      expect(parsed.weights).toEqual(weights);
    });
  });

  /* =======================================================
     Invalid weight totals
     ======================================================= */

  describe("invalid weight totals", () => {
    const invalidWeightCollections = [
      [1],
      [5000],
      [9999],
      [5000, 4999],
      [5000, 5001],
      [6000, 3000],
      [6000, 5000],
      [10_000, 1],
      [10_000, 10_000],
      [3333, 3333, 3333],
      [3334, 3334, 3334],
      [2500, 2500, 2500],
      [1000, 2000, 3000],
    ];

    it.each(
      invalidWeightCollections.map((weights) => ({
        weights,
      })),
    )(
      "rejects invalid total for weights $weights",
      ({ weights }) => {
        const allocation =
          createCustomAllocation({
            weights: weights.map(
              (weight, index) => ({
                milestoneId:
                  `milestone-${index}`,

                weight,
              }),
            ),
          });

        const result =
          customMilestoneAllocationSchema.safeParse(
            allocation,
          );

        expect(result.success).toBe(false);

        if (!result.success) {
          expect(
            result.error.issues,
          ).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                path: ["weights"],
              }),
            ]),
          );
        }
      },
    );

    it("rejects zero weights even when the total is 100%", () => {
      expect(
        customMilestoneAllocationSchema.safeParse(
          createCustomAllocation({
            weights: [
              {
                milestoneId: "milestone-1",
                weight: 10_000,
              },
              {
                milestoneId: "milestone-2",
                weight: 0,
              },
            ],
          }),
        ).success,
      ).toBe(false);
    });

    it("rejects negative weights even when the total is 100%", () => {
      expect(
        customMilestoneAllocationSchema.safeParse(
          createCustomAllocation({
            weights: [
              {
                milestoneId: "milestone-1",
                weight: 5000,
              },
              {
                milestoneId: "milestone-2",
                weight: 5001,
              },
              {
                milestoneId: "milestone-3",
                weight: -1,
              },
            ],
          }),
        ).success,
      ).toBe(false);
    });

    it("rejects fractional weights even when the total is 100%", () => {
      expect(
        customMilestoneAllocationSchema.safeParse(
          createCustomAllocation({
            weights: [
              {
                milestoneId: "milestone-1",
                weight: 3333.5,
              },
              {
                milestoneId: "milestone-2",
                weight: 6666.5,
              },
            ],
          }),
        ).success,
      ).toBe(false);
    });
  });

  /* =======================================================
     Duplicate milestone identifiers
     ======================================================= */

  describe("duplicate milestone identifiers", () => {
    it("rejects duplicate milestones with a valid total", () => {
      expect(
        customMilestoneAllocationSchema.safeParse(
          createCustomAllocation({
            weights: [
              {
                milestoneId: "milestone-1",
                weight: 6000,
              },
              {
                milestoneId: "milestone-1",
                weight: 4000,
              },
            ],
          }),
        ).success,
      ).toBe(false);
    });

    it("rejects non-adjacent duplicate milestones", () => {
      expect(
        customMilestoneAllocationSchema.safeParse(
          createCustomAllocation({
            weights: [
              {
                milestoneId: "milestone-1",
                weight: 3000,
              },
              {
                milestoneId: "milestone-2",
                weight: 4000,
              },
              {
                milestoneId: "milestone-1",
                weight: 3000,
              },
            ],
          }),
        ).success,
      ).toBe(false);
    });

    it("reports the duplicate milestone identifier path", () => {
      const result =
        customMilestoneAllocationSchema.safeParse(
          createCustomAllocation({
            weights: [
              {
                milestoneId: "milestone-1",
                weight: 5000,
              },
              {
                milestoneId: "milestone-1",
                weight: 5000,
              },
            ],
          }),
        );

      expect(result.success).toBe(false);

      if (!result.success) {
        expect(
          result.error.issues,
        ).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              path: [
                "weights",
                1,
                "milestoneId",
              ],
            }),
          ]),
        );
      }
    });
  });

  /* =======================================================
     Large allocation collections
     ======================================================= */

  describe("large allocation collections", () => {
    it.each([
      100,
      500,
      1000,
      10_000,
    ])(
      "accepts a valid allocation containing %i milestones",
      (count) => {
        const weight = 10_000 / count;

        const allocation =
          createCustomAllocation({
            weights: Array.from(
              { length: count },
              (_, index) => ({
                milestoneId:
                  `milestone-${index}`,

                weight,
              }),
            ),
          });

        expect(
          customMilestoneAllocationSchema.safeParse(
            allocation,
          ).success,
        ).toBe(true);
      },
    );

    it("rejects more than 10000 positively weighted milestones", () => {
      const allocation =
        createCustomAllocation({
          weights: Array.from(
            { length: 10_001 },
            (_, index) => ({
              milestoneId:
                `milestone-${index}`,

              weight: 1,
            }),
          ),
        });

      expect(
        customMilestoneAllocationSchema.safeParse(
          allocation,
        ).success,
      ).toBe(false);
    });

    it("detects duplicate identifiers in a large allocation", () => {
      const weights = Array.from(
        { length: 1000 },
        (_, index) => ({
          milestoneId:
            `milestone-${index}`,

          weight: 10,
        }),
      );

      weights[999] = {
        milestoneId: "milestone-500",

        weight: 10,
      };

      expect(
        customMilestoneAllocationSchema.safeParse(
          createCustomAllocation({
            weights,
          }),
        ).success,
      ).toBe(false);
    });
  });

  /* =======================================================
     Strict allocation validation
     ======================================================= */

  describe("strict allocation validation", () => {
    it("rejects a missing allocation type", () => {
      expect(
        customMilestoneAllocationSchema.safeParse({
          weights: [],
        }).success,
      ).toBe(false);
    });

    it("rejects a missing weights collection", () => {
      expect(
        customMilestoneAllocationSchema.safeParse({
          type: "custom",
        }).success,
      ).toBe(false);
    });

    it("rejects the equal allocation type", () => {
      expect(
        customMilestoneAllocationSchema.safeParse({
          ...createCustomAllocation(),

          type: "equal",
        }).success,
      ).toBe(false);
    });

    const invalidCollections = [
      null,
      undefined,
      "",
      "weights",
      123,
      true,
      {},
    ];

    it.each(
      invalidCollections.map((value) => ({
        value,
      })),
    )(
      "rejects invalid weights collection $value",
      ({ value }) => {
        expect(
          customMilestoneAllocationSchema.safeParse({
            type: "custom",

            weights: value,
          }).success,
        ).toBe(false);
      },
    );

    const invalidEntries = [
      null,
      undefined,
      "",
      100,
      true,
      [],
      {},
      {
        milestoneId: "milestone-1",
      },
      {
        weight: 10_000,
      },
      {
        milestoneId: "milestone-1",
        weight: 10_000,
        unknownField: true,
      },
    ];

    it.each(
      invalidEntries.map((value) => ({
        value,
      })),
    )(
      "rejects invalid weight entry $value",
      ({ value }) => {
        expect(
          customMilestoneAllocationSchema.safeParse({
            type: "custom",

            weights: [value],
          }).success,
        ).toBe(false);
      },
    );

    it.each([
      "applicableMilestoneIds",
      "unknownField",
      "totalWeight",
      "completedWeight",
      "milestoneCount",
    ])(
      "rejects unexpected field %s",
      (field) => {
        expect(
          customMilestoneAllocationSchema.safeParse({
            ...createCustomAllocation(),

            [field]: [],
          }).success,
        ).toBe(false);
      },
    );

    it("does not mutate the supplied allocation", () => {
      const allocation =
        createCustomAllocation();

      const original =
        structuredClone(allocation);

      allocation.weights.forEach(
        (entry) => Object.freeze(entry),
      );

      Object.freeze(allocation.weights);

      Object.freeze(allocation);

      customMilestoneAllocationSchema.parse(
        allocation,
      );

      expect(allocation).toEqual(original);
    });
  });
});

/* =========================================================
   Combined allocation schema
   ========================================================= */

describe("milestoneAllocationSnapshotSchema", () => {
  it("accepts equal allocations", () => {
    const allocation =
      createEqualAllocation();

    expect(
      milestoneAllocationSnapshotSchema.parse(
        allocation,
      ),
    ).toEqual(allocation);
  });

  it("accepts custom allocations", () => {
    const allocation =
      createCustomAllocation();

    expect(
      milestoneAllocationSnapshotSchema.parse(
        allocation,
      ),
    ).toEqual(allocation);
  });

  it("accepts empty equal allocations", () => {
    expect(
      milestoneAllocationSnapshotSchema.safeParse(
        createEqualAllocation({
          applicableMilestoneIds: [],
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts empty custom allocations", () => {
    expect(
      milestoneAllocationSnapshotSchema.safeParse(
        createCustomAllocation({
          weights: [],
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    "weighted",
    "automatic",
    "manual",
    "percentage",
    "milestone",
    "unknown",
    "",
  ])(
    "rejects unsupported allocation type %s",
    (type) => {
      expect(
        milestoneAllocationSnapshotSchema.safeParse({
          type,

          weights: [],
        }).success,
      ).toBe(false);
    },
  );

  it("rejects equal allocations containing custom weight fields", () => {
    expect(
      milestoneAllocationSnapshotSchema.safeParse({
        ...createEqualAllocation(),

        weights: [],
      }).success,
    ).toBe(false);
  });

  it("rejects custom allocations containing equal allocation fields", () => {
    expect(
      milestoneAllocationSnapshotSchema.safeParse({
        ...createCustomAllocation(),

        applicableMilestoneIds: [],
      }).success,
    ).toBe(false);
  });

  it("preserves equal allocation uniqueness validation", () => {
    expect(
      milestoneAllocationSnapshotSchema.safeParse(
        createEqualAllocation({
          applicableMilestoneIds: [
            "milestone-1",
            "milestone-1",
          ],
        }),
      ).success,
    ).toBe(false);
  });

  it("preserves custom allocation total validation", () => {
    expect(
      milestoneAllocationSnapshotSchema.safeParse(
        createCustomAllocation({
          weights: [
            {
              milestoneId: "milestone-1",
              weight: 9000,
            },
          ],
        }),
      ).success,
    ).toBe(false);
  });

  const invalidDocuments = [
    null,
    undefined,
    "",
    123,
    true,
    [],
    {},
  ];

  it.each(
    invalidDocuments.map((value) => ({
      value,
    })),
  )(
    "rejects invalid allocation document $value",
    ({ value }) => {
      expect(
        milestoneAllocationSnapshotSchema.safeParse(
          value,
        ).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Allocation identifier extraction
   ========================================================= */

describe("getAllocatedMilestoneIds", () => {
  it("extracts identifiers from equal allocations", () => {
    expect(
      getAllocatedMilestoneIds(
        createEqualAllocation(),
      ),
    ).toEqual([
      "milestone-1",
      "milestone-2",
      "milestone-3",
    ]);
  });

  it("extracts identifiers from custom allocations", () => {
    expect(
      getAllocatedMilestoneIds(
        createCustomAllocation(),
      ),
    ).toEqual([
      "milestone-1",
      "milestone-2",
    ]);
  });

  it("returns an empty array for an empty equal allocation", () => {
    expect(
      getAllocatedMilestoneIds(
        createEqualAllocation({
          applicableMilestoneIds: [],
        }),
      ),
    ).toEqual([]);
  });

  it("returns an empty array for an empty custom allocation", () => {
    expect(
      getAllocatedMilestoneIds(
        createCustomAllocation({
          weights: [],
        }),
      ),
    ).toEqual([]);
  });

  it("preserves equal allocation order", () => {
    const ids = [
      "milestone-3",
      "milestone-1",
      "milestone-2",
    ];

    expect(
      getAllocatedMilestoneIds(
        createEqualAllocation({
          applicableMilestoneIds: ids,
        }),
      ),
    ).toEqual(ids);
  });

  it("preserves custom allocation order", () => {
    const allocation =
      createCustomAllocation({
        weights: [
          {
            milestoneId: "milestone-2",
            weight: 3000,
          },
          {
            milestoneId: "milestone-1",
            weight: 7000,
          },
        ],
      });

    expect(
      getAllocatedMilestoneIds(allocation),
    ).toEqual([
      "milestone-2",
      "milestone-1",
    ]);
  });

  it("returns a separate array for equal allocations", () => {
    const allocation =
      createEqualAllocation();

    const ids =
      getAllocatedMilestoneIds(allocation);

    expect(ids).not.toBe(
      allocation.applicableMilestoneIds,
    );

    ids.push("new-milestone");

    expect(
      allocation.applicableMilestoneIds,
    ).not.toContain("new-milestone");
  });

  it("returns a separate array for custom allocations", () => {
    const allocation =
      createCustomAllocation();

    const ids =
      getAllocatedMilestoneIds(allocation);

    ids[0] = "modified-milestone";

    expect(
      allocation.weights[0].milestoneId,
    ).toBe("milestone-1");
  });

  it("does not mutate equal allocations during extraction", () => {
    const allocation =
      createEqualAllocation();

    const original =
      structuredClone(allocation);

    Object.freeze(
      allocation.applicableMilestoneIds,
    );

    Object.freeze(allocation);

    getAllocatedMilestoneIds(allocation);

    expect(allocation).toEqual(original);
  });

  it("does not mutate custom allocations during extraction", () => {
    const allocation =
      createCustomAllocation();

    const original =
      structuredClone(allocation);

    allocation.weights.forEach(
      (entry) => Object.freeze(entry),
    );

    Object.freeze(allocation.weights);

    Object.freeze(allocation);

    getAllocatedMilestoneIds(allocation);

    expect(allocation).toEqual(original);
  });

  it("extracts identifiers from a large custom allocation", () => {
    const allocation =
      createCustomAllocation({
        weights: Array.from(
          { length: 1000 },
          (_, index) => ({
            milestoneId:
              `milestone-${index}`,

            weight: 10,
          }),
        ),
      });

    const ids =
      getAllocatedMilestoneIds(allocation);

    expect(ids).toHaveLength(1000);

    expect(ids[0]).toBe("milestone-0");

    expect(ids[999]).toBe("milestone-999");

    expect(new Set(ids).size).toBe(1000);
  });
});

/* =========================================================
   Multiple validation issue regression coverage
   ========================================================= */

describe("multiple milestone allocation validation issues", () => {
  it("reports every repeated equal allocation identifier", () => {
    const result = equalMilestoneAllocationSchema.safeParse({
      type: "equal",
      applicableMilestoneIds: [
        "milestone-1",
        "milestone-2",
        "milestone-1",
        "milestone-2",
        "milestone-1",
      ],
    });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.path))
        .toEqual(
          expect.arrayContaining([
            ["applicableMilestoneIds", 2],
            ["applicableMilestoneIds", 3],
            ["applicableMilestoneIds", 4],
          ]),
        );
    }
  });

  it("reports every repeated custom allocation identifier", () => {
    const result = customMilestoneAllocationSchema.safeParse({
      type: "custom",
      weights: [
        { milestoneId: "milestone-1", weight: 2000 },
        { milestoneId: "milestone-2", weight: 2000 },
        { milestoneId: "milestone-1", weight: 2000 },
        { milestoneId: "milestone-2", weight: 2000 },
        { milestoneId: "milestone-1", weight: 2000 },
      ],
    });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.path))
        .toEqual(
          expect.arrayContaining([
            ["weights", 2, "milestoneId"],
            ["weights", 3, "milestoneId"],
            ["weights", 4, "milestoneId"],
          ]),
        );
    }
  });

  it("reports duplicate identifiers and an incorrect weight total", () => {
    const result = customMilestoneAllocationSchema.safeParse({
      type: "custom",
      weights: [
        { milestoneId: "milestone-1", weight: 3000 },
        { milestoneId: "milestone-1", weight: 3000 },
        { milestoneId: "milestone-2", weight: 3000 },
      ],
    });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.path))
        .toEqual(
          expect.arrayContaining([
            ["weights", 1, "milestoneId"],
            ["weights"],
          ]),
        );
    }
  });
});