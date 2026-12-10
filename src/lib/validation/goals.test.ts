import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import { z } from "zod";

import type {
  CreateGoalInput,
  GoalAssociations,
  GoalMeasurementConfig,
} from "@/types/goals";

import {
  createGoalInputSchema,
  goalAssociationsSchema,
  goalAssociationInputSchema,
  normalizedCreateGoalInputSchema,
  supportsGoalLinearPacing,
} from "./goals";

/* =========================================================
   Fixtures
   ========================================================= */

const emptyAssociations = {
  visionIds: [],
  valueIds: [],
  aspirationIds: [],
  tags: [],
};

const populatedAssociations = {
  categoryId: "category-career",
  visionIds: ["vision-1", "vision-2"],
  valueIds: ["value-1"],
  aspirationIds: ["aspiration-1"],
  tags: ["Career", "Learning"],
};

const pacingPlanning = {
  type: "open_ended",
  plannedStartDate: "2026-12-07",
  targetDate: "2027-01-07",
  linearPacingEnabled: true,
} as const;

const supportedMeasurements = [
  {
    type: "numerical",
    mode: "increase",
    unit: "hours",
    decimalPlaces: 0,
    baseline: 0,
    target: 100,
  },
  {
    type: "numerical",
    mode: "decrease",
    unit: "minutes",
    decimalPlaces: 0,
    baseline: 100,
    target: 50,
  },
  {
    type: "numerical",
    mode: "accumulate",
    unit: "euros",
    decimalPlaces: 2,
    startingValue: 0,
    target: 100000,
  },
  {
    type: "percentage",
    startingPercentage: 0,
  },
] satisfies GoalMeasurementConfig[];

const unsupportedMeasurements = [
  {
    type: "completion",
  },
  {
    type: "numerical",
    mode: "maintain_range",
    unit: "hours",
    decimalPlaces: 0,
    minimum: 7,
    maximum: 9,
    assessmentFrequency: "daily",
  },
  {
    type: "milestone",
    weightingMode: "equal",
  },
  {
    type: "qualitative",
  },
  {
    type: "hybrid",
    milestoneComponent: {
      type: "milestone",
      weightingMode: "equal",
    },
    secondaryComponent: {
      type: "percentage",
      startingPercentage: 0,
    },
    milestoneWeight: 5000,
    secondaryWeight: 5000,
  },
] satisfies GoalMeasurementConfig[];

/* =========================================================
   Type alignment
   ========================================================= */

describe("Goal creation schema type contracts", () => {
  it("matches the declared creation input type", () => {
    expectTypeOf<
      z.infer<typeof createGoalInputSchema>
    >().toExtend<CreateGoalInput>();

    expectTypeOf<
      CreateGoalInput
    >().toExtend<
      z.infer<typeof createGoalInputSchema>
    >();
  });

  it("matches the declared association type", () => {
    expectTypeOf<
      z.infer<typeof goalAssociationsSchema>
    >().toEqualTypeOf<GoalAssociations>();
  });

  it("supports partial association creation inputs", () => {
    expectTypeOf<
      z.infer<typeof goalAssociationInputSchema>
    >().toEqualTypeOf<Partial<GoalAssociations>>();
  });
});

/* =========================================================
   Persisted association validation
   ========================================================= */

describe("goalAssociationsSchema", () => {
  it("accepts empty associations", () => {
    expect(
      goalAssociationsSchema.parse(emptyAssociations),
    ).toEqual(emptyAssociations);
  });

  it("accepts populated associations", () => {
    expect(
      goalAssociationsSchema.parse(
        populatedAssociations,
      ),
    ).toEqual(populatedAssociations);
  });

  it("allows an omitted category", () => {
    expect(
      goalAssociationsSchema.safeParse(
        emptyAssociations,
      ).success,
    ).toBe(true);
  });

  it("rejects invalid category identifiers", () => {
    expect(
      goalAssociationsSchema.safeParse({
        ...emptyAssociations,
        categoryId: "invalid/path",
      }).success,
    ).toBe(false);
  });

  it("rejects multiple category identifiers", () => {
    expect(
      goalAssociationsSchema.safeParse({
        ...emptyAssociations,
        categoryId: ["category-1", "category-2"],
      }).success,
    ).toBe(false);
  });

  it.each([
    "visionIds",
    "valueIds",
    "aspirationIds",
  ] as const)(
    "rejects duplicate identifiers in %s",
    (field) => {
      expect(
        goalAssociationsSchema.safeParse({
          ...emptyAssociations,
          [field]: ["id-1", "id-1"],
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "visionIds",
    "valueIds",
    "aspirationIds",
  ] as const)(
    "rejects invalid identifiers in %s",
    (field) => {
      expect(
        goalAssociationsSchema.safeParse({
          ...emptyAssociations,
          [field]: ["invalid/path"],
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "visionIds",
    "valueIds",
    "aspirationIds",
    "tags",
  ] as const)(
    "requires persisted association field %s",
    (field) => {
      expect(
        goalAssociationsSchema.safeParse({
          ...emptyAssociations,
          [field]: undefined,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects duplicate tags", () => {
    expect(
      goalAssociationsSchema.safeParse({
        ...emptyAssociations,
        tags: ["Career", "career"],
      }).success,
    ).toBe(false);
  });

  it("rejects unsupported association fields", () => {
    expect(
      goalAssociationsSchema.safeParse({
        ...emptyAssociations,
        habitIds: ["habit-1"],
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Partial association inputs
   ========================================================= */

describe("goalAssociationInputSchema", () => {
  it("accepts an empty association input", () => {
    expect(
      goalAssociationInputSchema.parse({}),
    ).toEqual({});
  });

  it("accepts a category-only input", () => {
    expect(
      goalAssociationInputSchema.parse({
        categoryId: "category-1",
      }),
    ).toEqual({
      categoryId: "category-1",
    });
  });

  it("accepts a tags-only input", () => {
    expect(
      goalAssociationInputSchema.parse({
        tags: ["Learning"],
      }),
    ).toEqual({
      tags: ["Learning"],
    });
  });

  it("rejects duplicate identifiers", () => {
    expect(
      goalAssociationInputSchema.safeParse({
        visionIds: ["vision-1", "vision-1"],
      }).success,
    ).toBe(false);
  });

  it("rejects unknown fields", () => {
    expect(
      goalAssociationInputSchema.safeParse({
        unexpected: true,
      }).success,
    ).toBe(false);
  });

  it("rejects null associations", () => {
    expect(
      goalAssociationInputSchema.safeParse(null).success,
    ).toBe(false);
  });
});

/* =========================================================
   Minimal goal creation
   ========================================================= */

describe("Minimal goal creation", () => {
  it("accepts a title-only goal", () => {
    expect(
      createGoalInputSchema.parse({
        title: "Learn Albanian",
      }),
    ).toEqual({
      title: "Learn Albanian",
    });
  });

  it("trims the title", () => {
    expect(
      createGoalInputSchema.parse({
        title: "  Learn Albanian  ",
      }).title,
    ).toBe("Learn Albanian");
  });

  it.each([
    "",
    " ",
    "\n\t",
    null,
    undefined,
    123,
    "a".repeat(201),
  ])("rejects invalid title %j", (title) => {
    expect(
      createGoalInputSchema.safeParse({
        title,
      }).success,
    ).toBe(false);
  });

  it("rejects a missing title", () => {
    expect(
      createGoalInputSchema.safeParse({}).success,
    ).toBe(false);
  });

  it("supports multilingual goal titles", () => {
    expect(
      createGoalInputSchema.parse({
        title: "Mëso shqip 🌱",
      }).title,
    ).toBe("Mëso shqip 🌱");
  });
});

/* =========================================================
   Optional descriptive fields
   ========================================================= */

describe("Goal creation descriptive fields", () => {
  it.each([
    "description",
    "motivation",
    "successCriteria",
  ] as const)(
    "supports optional %s",
    (field) => {
      const result = createGoalInputSchema.parse({
        title: "Learn Albanian",
        [field]: "  Meaningful text  ",
      });

      expect(result[field]).toBe("Meaningful text");
    },
  );

  it.each([
    "description",
    "motivation",
    "successCriteria",
  ] as const)(
    "rejects empty %s",
    (field) => {
      expect(
        createGoalInputSchema.safeParse({
          title: "Learn Albanian",
          [field]: " ",
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "description",
    "motivation",
    "successCriteria",
  ] as const)(
    "rejects excessive %s length",
    (field) => {
      expect(
        createGoalInputSchema.safeParse({
          title: "Learn Albanian",
          [field]: "a".repeat(5001),
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Priority and preference fields
   ========================================================= */

describe("Goal creation preferences", () => {
  it.each(["low", "medium", "high"])(
    "accepts priority %s",
    (priority) => {
      expect(
        createGoalInputSchema.safeParse({
          title: "My goal",
          priority,
        }).success,
      ).toBe(true);
    },
  );

  it("rejects unsupported priorities", () => {
    expect(
      createGoalInputSchema.safeParse({
        title: "My goal",
        priority: "urgent",
      }).success,
    ).toBe(false);
  });

  it.each([
    "isFavorite",
    "isPinned",
    "startImmediately",
  ] as const)(
    "accepts boolean field %s",
    (field) => {
      expect(
        createGoalInputSchema.safeParse({
          title: "My goal",
          [field]: true,
        }).success,
      ).toBe(true);

      expect(
        createGoalInputSchema.safeParse({
          title: "My goal",
          [field]: false,
        }).success,
      ).toBe(true);
    },
  );

  it.each([
    "isFavorite",
    "isPinned",
    "startImmediately",
  ] as const)(
    "rejects nonboolean field %s",
    (field) => {
      for (const value of ["true", 1, null]) {
        expect(
          createGoalInputSchema.safeParse({
            title: "My goal",
            [field]: value,
          }).success,
        ).toBe(false);
      }
    },
  );

  it("keeps favorites and pins independent", () => {
    expect(
      createGoalInputSchema.parse({
        title: "My goal",
        isFavorite: true,
        isPinned: false,
      }),
    ).toEqual({
      title: "My goal",
      isFavorite: true,
      isPinned: false,
    });
  });
});

/* =========================================================
   Measurement compatibility
   ========================================================= */

describe("supportsGoalLinearPacing", () => {
  it.each(supportedMeasurements)(
    "supports pacing for $type",
    (measurement) => {
      expect(
        supportsGoalLinearPacing(measurement),
      ).toBe(true);
    },
  );

  it.each(unsupportedMeasurements)(
    "rejects pacing for $type",
    (measurement) => {
      expect(
        supportsGoalLinearPacing(measurement),
      ).toBe(false);
    },
  );
});

describe("Goal creation measurement compatibility", () => {
  it.each(supportedMeasurements)(
    "accepts enabled pacing for $type",
    (measurement) => {
      expect(
        createGoalInputSchema.safeParse({
          title: "My goal",
          measurement,
          planning: pacingPlanning,
        }).success,
      ).toBe(true);
    },
  );

  it.each(unsupportedMeasurements)(
    "rejects enabled pacing for $type",
    (measurement) => {
      expect(
        createGoalInputSchema.safeParse({
          title: "My goal",
          measurement,
          planning: pacingPlanning,
        }).success,
      ).toBe(false);
    },
  );

  it.each(unsupportedMeasurements)(
    "allows disabled pacing for $type",
    (measurement) => {
      expect(
        createGoalInputSchema.safeParse({
          title: "My goal",
          measurement,
          planning: {
            ...pacingPlanning,
            linearPacingEnabled: false,
          },
        }).success,
      ).toBe(true);
    },
  );

  it("rejects enabled pacing with default completion measurement", () => {
    expect(
      createGoalInputSchema.safeParse({
        title: "My goal",
        planning: pacingPlanning,
      }).success,
    ).toBe(false);
  });

  it("allows pacing without a target date", () => {
    expect(
      createGoalInputSchema.safeParse({
        title: "My goal",
        measurement: {
          type: "percentage",
          startingPercentage: 0,
        },
        planning: {
          type: "open_ended",
          linearPacingEnabled: true,
        },
      }).success,
    ).toBe(true);
  });

  it("reports pacing errors on the correct field", () => {
    const result = createGoalInputSchema.safeParse({
      title: "My goal",
      measurement: {
        type: "completion",
      },
      planning: pacingPlanning,
    });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(
        result.error.issues.some(
          (issue) =>
            issue.path.join(".") ===
            "planning.linearPacingEnabled",
        ),
      ).toBe(true);
    }
  });
});

/* =========================================================
   Nested validation
   ========================================================= */

describe("Nested goal creation validation", () => {
  it("rejects invalid measurement relationships", () => {
    expect(
      createGoalInputSchema.safeParse({
        title: "My goal",
        measurement: {
          type: "numerical",
          mode: "increase",
          unit: "hours",
          decimalPlaces: 0,
          baseline: 100,
          target: 50,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects invalid planning relationships", () => {
    expect(
      createGoalInputSchema.safeParse({
        title: "My goal",
        planning: {
          type: "open_ended",
          plannedStartDate: "2027-01-01",
          targetDate: "2026-12-01",
          linearPacingEnabled: false,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects invalid nested associations", () => {
    expect(
      createGoalInputSchema.safeParse({
        title: "My goal",
        associations: {
          visionIds: ["invalid/path"],
        },
      }).success,
    ).toBe(false);
  });

  it.each([
    "measurement",
    "planning",
    "associations",
  ])("rejects null %s", (field) => {
    expect(
      createGoalInputSchema.safeParse({
        title: "My goal",
        [field]: null,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Authoritative field protection
   ========================================================= */

describe("Goal creation authoritative field protection", () => {
  it.each([
    "id",
    "userId",
    "version",
    "createdAt",
    "updatedAt",
    "archivedAt",
    "status",
    "lifecycleDates",
    "measurementProjection",
    "configurationRevision",
    "measurementRevision",
    "planningRevision",
    "structuralVersion",
    "historyVersion",
    "order",
  ])("rejects independently supplied %s", (field) => {
    expect(
      createGoalInputSchema.safeParse({
        title: "My goal",
        [field]: 1,
      }).success,
    ).toBe(false);
  });

  it("rejects arbitrary additional fields", () => {
    expect(
      createGoalInputSchema.safeParse({
        title: "My goal",
        unexpected: true,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Creation normalization
   ========================================================= */

describe("normalizedCreateGoalInputSchema", () => {
  it("supplies all default creation preferences", () => {
    expect(
      normalizedCreateGoalInputSchema.parse({
        title: "My goal",
      }),
    ).toEqual({
      title: "My goal",

      measurement: {
        type: "completion",
      },

      planning: {
        type: "open_ended",
        linearPacingEnabled: false,
      },

      associations: emptyAssociations,

      isFavorite: false,
      isPinned: false,
      startImmediately: false,
    });
  });

  it("preserves explicit measurement configuration", () => {
    const measurement = {
      type: "percentage",
      startingPercentage: 2500,
    } as const;

    expect(
      normalizedCreateGoalInputSchema.parse({
        title: "My goal",
        measurement,
      }).measurement,
    ).toEqual(measurement);
  });

  it("preserves explicit planning configuration", () => {
    const planning = {
      type: "daily",
      periodStartDate: "2026-12-07",
      periodEndDate: "2026-12-07",
      linearPacingEnabled: false,
    } as const;

    expect(
      normalizedCreateGoalInputSchema.parse({
        title: "My goal",
        planning,
      }).planning,
    ).toEqual(planning);
  });

  it("fills omitted association collections", () => {
    expect(
      normalizedCreateGoalInputSchema.parse({
        title: "My goal",
        associations: {
          categoryId: "category-1",
          tags: ["Learning"],
        },
      }).associations,
    ).toEqual({
      ...emptyAssociations,
      categoryId: "category-1",
      tags: ["Learning"],
    });
  });

  it("preserves populated associations", () => {
    expect(
      normalizedCreateGoalInputSchema.parse({
        title: "My goal",
        associations: populatedAssociations,
      }).associations,
    ).toEqual(populatedAssociations);
  });

  it("preserves explicitly enabled preferences", () => {
    const result =
      normalizedCreateGoalInputSchema.parse({
        title: "My goal",
        isFavorite: true,
        isPinned: true,
        startImmediately: true,
      });

    expect(result.isFavorite).toBe(true);
    expect(result.isPinned).toBe(true);
    expect(result.startImmediately).toBe(true);
  });

  it("does not fabricate optional descriptive fields", () => {
    const result =
      normalizedCreateGoalInputSchema.parse({
        title: "My goal",
      });

    expect(result.description).toBeUndefined();
    expect(result.motivation).toBeUndefined();
    expect(result.successCriteria).toBeUndefined();
    expect(result.priority).toBeUndefined();
  });

  it("creates independent default association arrays", () => {
    const first =
      normalizedCreateGoalInputSchema.parse({
        title: "First goal",
      });

    const second =
      normalizedCreateGoalInputSchema.parse({
        title: "Second goal",
      });

    first.associations.tags.push("First");

    expect(second.associations.tags).toEqual([]);
  });

  it("does not mutate the supplied input", () => {
    const input = {
      title: "  My goal  ",
      associations: {
        tags: ["  Learning  "],
      },
    };

    const original = structuredClone(input);

    const result =
      normalizedCreateGoalInputSchema.parse(input);

    expect(input).toEqual(original);
    expect(result.title).toBe("My goal");
    expect(result.associations.tags).toEqual([
      "Learning",
    ]);
  });

  it("does not normalize invalid inputs into valid goals", () => {
    expect(
      normalizedCreateGoalInputSchema.safeParse({
        title: "",
      }).success,
    ).toBe(false);
  });

  it("does not bypass pacing compatibility validation", () => {
    expect(
      normalizedCreateGoalInputSchema.safeParse({
        title: "My goal",
        planning: pacingPlanning,
      }).success,
    ).toBe(false);
  });
});