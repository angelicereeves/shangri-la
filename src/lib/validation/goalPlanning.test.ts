import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import { z } from "zod";

import type {
  GoalPlanningConfig,
} from "@/types/goals";

import {
  goalPlanningConfigSchema,
} from "./goalPlanning";

/* =========================================================
   Test fixtures
   ========================================================= */

const openEnded = {
  type: "open_ended",
  linearPacingEnabled: false,
} as const;

const daily = {
  type: "daily",
  periodStartDate: "2026-12-07",
  periodEndDate: "2026-12-07",
  linearPacingEnabled: false,
} as const;

const weekly = {
  type: "weekly",
  periodStartDate: "2026-12-07",
  periodEndDate: "2026-12-13",
  weekStartsOn: "monday",
  linearPacingEnabled: false,
} as const;

const monthly = {
  type: "monthly",
  periodStartDate: "2026-12-01",
  periodEndDate: "2026-12-31",
  linearPacingEnabled: false,
} as const;

const quarterly = {
  type: "quarterly",
  periodStartDate: "2026-10-01",
  periodEndDate: "2026-12-31",
  linearPacingEnabled: false,
} as const;

const annual = {
  type: "annual",
  periodStartDate: "2026-01-01",
  periodEndDate: "2026-12-31",
  linearPacingEnabled: false,
} as const;

const multiYear = {
  type: "multi_year",
  periodStartDate: "2026-01-01",
  periodEndDate: "2028-12-31",
  linearPacingEnabled: false,
} as const;

const custom = {
  type: "custom",
  periodStartDate: "2026-12-07",
  periodEndDate: "2027-03-15",
  linearPacingEnabled: false,
} as const;

const configurations = [
  openEnded,
  daily,
  weekly,
  monthly,
  quarterly,
  annual,
  multiYear,
  custom,
];

/* =========================================================
   Schema type alignment
   ========================================================= */

describe("Planning schema type contracts", () => {
  it("matches the declared planning configuration type", () => {
    expectTypeOf<
      z.infer<typeof goalPlanningConfigSchema>
    >().toExtend<GoalPlanningConfig>();

    expectTypeOf<
      GoalPlanningConfig
    >().toExtend<
      z.infer<typeof goalPlanningConfigSchema>
    >();
  });
});

/* =========================================================
   Open-ended planning
   ========================================================= */

describe("Open-ended planning", () => {
  it("accepts planning without any dates", () => {
    expect(
      goalPlanningConfigSchema.parse(openEnded),
    ).toEqual(openEnded);
  });

  it("supports an optional planned start date", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...openEnded,
        plannedStartDate: "2026-12-07",
      }).success,
    ).toBe(true);
  });

  it("supports an optional target date", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...openEnded,
        targetDate: "2027-12-31",
      }).success,
    ).toBe(true);
  });

  it("rejects fixed planning period boundaries", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...openEnded,
        periodStartDate: "2026-12-07",
        periodEndDate: "2026-12-31",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Daily planning
   ========================================================= */

describe("Daily planning", () => {
  it("accepts a single calendar day", () => {
    expect(
      goalPlanningConfigSchema.parse(daily),
    ).toEqual(daily);
  });

  it("supports leap day", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...daily,
        periodStartDate: "2028-02-29",
        periodEndDate: "2028-02-29",
      }).success,
    ).toBe(true);
  });

  it("rejects multiple calendar days", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...daily,
        periodEndDate: "2026-12-08",
      }).success,
    ).toBe(false);
  });

  it("rejects reversed dates", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...daily,
        periodEndDate: "2026-12-06",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Weekly planning
   ========================================================= */

describe("Weekly planning", () => {
  it("accepts a Monday-first calendar week", () => {
    expect(
      goalPlanningConfigSchema.parse(weekly),
    ).toEqual(weekly);
  });

  it.each([
    ["sunday", "2026-12-06", "2026-12-12"],
    ["monday", "2026-12-07", "2026-12-13"],
    ["tuesday", "2026-12-08", "2026-12-14"],
    ["wednesday", "2026-12-09", "2026-12-15"],
    ["thursday", "2026-12-10", "2026-12-16"],
    ["friday", "2026-12-11", "2026-12-17"],
    ["saturday", "2026-12-12", "2026-12-18"],
  ])(
    "supports weeks beginning on %s",
    (
      weekStartsOn,
      periodStartDate,
      periodEndDate,
    ) => {
      expect(
        goalPlanningConfigSchema.safeParse({
          ...weekly,
          weekStartsOn,
          periodStartDate,
          periodEndDate,
        }).success,
      ).toBe(true);
    },
  );

  it("supports weeks crossing calendar months", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...weekly,
        periodStartDate: "2026-11-30",
        periodEndDate: "2026-12-06",
      }).success,
    ).toBe(true);
  });

  it("supports weeks crossing calendar years", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...weekly,
        periodStartDate: "2026-12-28",
        periodEndDate: "2027-01-03",
      }).success,
    ).toBe(true);
  });

  it("supports weeks containing leap day", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...weekly,
        periodStartDate: "2028-02-28",
        periodEndDate: "2028-03-05",
      }).success,
    ).toBe(true);
  });

  it("uses calendar days across daylight saving changes", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...weekly,
        periodStartDate: "2026-03-23",
        periodEndDate: "2026-03-29",
      }).success,
    ).toBe(true);
  });

  it.each([
    "2026-12-12",
    "2026-12-14",
    "2026-12-20",
  ])(
    "rejects incorrect week ending %s",
    (periodEndDate) => {
      expect(
        goalPlanningConfigSchema.safeParse({
          ...weekly,
          periodEndDate,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects mismatched week start preferences", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...weekly,
        weekStartsOn: "sunday",
      }).success,
    ).toBe(false);
  });

  it("requires a week start preference", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...weekly,
        weekStartsOn: undefined,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Monthly planning
   ========================================================= */

describe("Monthly planning", () => {
  it.each([
    ["2026-01-01", "2026-01-31"],
    ["2026-02-01", "2026-02-28"],
    ["2028-02-01", "2028-02-29"],
    ["2000-02-01", "2000-02-29"],
    ["1900-02-01", "1900-02-28"],
    ["2026-04-01", "2026-04-30"],
    ["2026-12-01", "2026-12-31"],
  ])(
    "accepts complete month %s through %s",
    (periodStartDate, periodEndDate) => {
      expect(
        goalPlanningConfigSchema.safeParse({
          ...monthly,
          periodStartDate,
          periodEndDate,
        }).success,
      ).toBe(true);
    },
  );

  it.each([
    ["2026-12-02", "2026-12-31"],
    ["2026-12-01", "2026-12-30"],
    ["2026-11-01", "2026-12-31"],
    ["2026-12-01", "2027-01-31"],
    ["2028-02-01", "2028-02-28"],
    ["2026-02-01", "2026-02-29"],
  ])(
    "rejects invalid month %s through %s",
    (periodStartDate, periodEndDate) => {
      expect(
        goalPlanningConfigSchema.safeParse({
          ...monthly,
          periodStartDate,
          periodEndDate,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Quarterly planning
   ========================================================= */

describe("Quarterly planning", () => {
  it.each([
    ["2026-01-01", "2026-03-31"],
    ["2026-04-01", "2026-06-30"],
    ["2026-07-01", "2026-09-30"],
    ["2026-10-01", "2026-12-31"],
    ["2028-01-01", "2028-03-31"],
  ])(
    "accepts calendar quarter %s through %s",
    (periodStartDate, periodEndDate) => {
      expect(
        goalPlanningConfigSchema.safeParse({
          ...quarterly,
          periodStartDate,
          periodEndDate,
        }).success,
      ).toBe(true);
    },
  );

  it.each([
    ["2026-02-01", "2026-04-30"],
    ["2026-11-01", "2027-01-31"],
    ["2026-10-02", "2026-12-31"],
    ["2026-10-01", "2026-12-30"],
    ["2026-10-01", "2026-11-30"],
    ["2026-10-01", "2027-01-31"],
  ])(
    "rejects invalid quarter %s through %s",
    (periodStartDate, periodEndDate) => {
      expect(
        goalPlanningConfigSchema.safeParse({
          ...quarterly,
          periodStartDate,
          periodEndDate,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Annual planning
   ========================================================= */

describe("Annual planning", () => {
  it.each(["2026", "2028", "2000", "1900"])(
    "accepts complete calendar year %s",
    (year) => {
      expect(
        goalPlanningConfigSchema.safeParse({
          ...annual,
          periodStartDate: `${year}-01-01`,
          periodEndDate: `${year}-12-31`,
        }).success,
      ).toBe(true);
    },
  );

  it.each([
    ["2026-01-02", "2026-12-31"],
    ["2026-01-01", "2026-12-30"],
    ["2026-02-01", "2027-01-31"],
    ["2026-01-01", "2027-12-31"],
  ])(
    "rejects invalid annual period %s through %s",
    (periodStartDate, periodEndDate) => {
      expect(
        goalPlanningConfigSchema.safeParse({
          ...annual,
          periodStartDate,
          periodEndDate,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Multi-year planning
   ========================================================= */

describe("Multi-year planning", () => {
  it.each([
    ["2026-01-01", "2027-12-31"],
    ["2026-01-01", "2028-12-31"],
    ["2026-01-01", "2036-12-31"],
  ])(
    "accepts multi-year period %s through %s",
    (periodStartDate, periodEndDate) => {
      expect(
        goalPlanningConfigSchema.safeParse({
          ...multiYear,
          periodStartDate,
          periodEndDate,
        }).success,
      ).toBe(true);
    },
  );

  it.each([
    ["2026-01-01", "2026-12-31"],
    ["2026-01-02", "2028-12-31"],
    ["2026-01-01", "2028-12-30"],
    ["2026-06-01", "2028-05-31"],
  ])(
    "rejects invalid multi-year period %s through %s",
    (periodStartDate, periodEndDate) => {
      expect(
        goalPlanningConfigSchema.safeParse({
          ...multiYear,
          periodStartDate,
          periodEndDate,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Custom planning
   ========================================================= */

describe("Custom planning", () => {
  it("accepts arbitrary ordered dates", () => {
    expect(
      goalPlanningConfigSchema.parse(custom),
    ).toEqual(custom);
  });

  it("accepts a single-day custom period", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...custom,
        periodEndDate: custom.periodStartDate,
      }).success,
    ).toBe(true);
  });

  it("rejects reversed custom periods", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...custom,
        periodEndDate: "2026-12-06",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Planned start and target dates
   ========================================================= */

describe("Planned date relationships", () => {
  describe.each(configurations)(
    "$type",
    (configuration) => {
      it("allows omitted planned dates", () => {
        expect(
          goalPlanningConfigSchema.safeParse(
            configuration,
          ).success,
        ).toBe(true);
      });

      it("accepts ordered planned dates", () => {
        expect(
          goalPlanningConfigSchema.safeParse({
            ...configuration,
            plannedStartDate: "2026-12-07",
            targetDate: "2027-01-01",
          }).success,
        ).toBe(true);
      });

      it("accepts matching start and target dates", () => {
        expect(
          goalPlanningConfigSchema.safeParse({
            ...configuration,
            plannedStartDate: "2026-12-07",
            targetDate: "2026-12-07",
          }).success,
        ).toBe(true);
      });

      it("rejects target dates before planned starts", () => {
        expect(
          goalPlanningConfigSchema.safeParse({
            ...configuration,
            plannedStartDate: "2026-12-08",
            targetDate: "2026-12-07",
          }).success,
        ).toBe(false);
      });

      it("rejects invalid planned start dates", () => {
        expect(
          goalPlanningConfigSchema.safeParse({
            ...configuration,
            plannedStartDate: "2026-02-30",
          }).success,
        ).toBe(false);
      });

      it("rejects invalid target dates", () => {
        expect(
          goalPlanningConfigSchema.safeParse({
            ...configuration,
            targetDate: "2026-13-01",
          }).success,
        ).toBe(false);
      });

      it("rejects null planned dates", () => {
        expect(
          goalPlanningConfigSchema.safeParse({
            ...configuration,
            plannedStartDate: null,
          }).success,
        ).toBe(false);
      });
    },
  );

  it("allows planned starts before the planning period", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...monthly,
        plannedStartDate: "2026-11-15",
      }).success,
    ).toBe(true);
  });

  it("allows targets after the planning period", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...monthly,
        targetDate: "2027-01-15",
      }).success,
    ).toBe(true);
  });

  it("allows historical planning periods", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...annual,
        periodStartDate: "2020-01-01",
        periodEndDate: "2020-12-31",
      }).success,
    ).toBe(true);
  });
});

/* =========================================================
   Shared bounded planning constraints
   ========================================================= */

describe("Bounded planning constraints", () => {
  describe.each([
    daily,
    weekly,
    monthly,
    quarterly,
    annual,
    multiYear,
    custom,
  ])("$type", (configuration) => {
    it("requires a period start date", () => {
      expect(
        goalPlanningConfigSchema.safeParse({
          ...configuration,
          periodStartDate: undefined,
        }).success,
      ).toBe(false);
    });

    it("requires a period end date", () => {
      expect(
        goalPlanningConfigSchema.safeParse({
          ...configuration,
          periodEndDate: undefined,
        }).success,
      ).toBe(false);
    });

    it("rejects invalid calendar boundaries", () => {
      expect(
        goalPlanningConfigSchema.safeParse({
          ...configuration,
          periodStartDate: "2026-02-30",
        }).success,
      ).toBe(false);
    });

    it("rejects reversed period boundaries", () => {
      expect(
        goalPlanningConfigSchema.safeParse({
          ...configuration,
          periodStartDate: "2027-01-01",
          periodEndDate: "2026-01-01",
        }).success,
      ).toBe(false);
    });
  });
});

/* =========================================================
   Linear pacing configuration
   ========================================================= */

describe("Linear pacing configuration", () => {
  it.each(configurations)(
    "supports a pacing preference for $type",
    (configuration) => {
      expect(
        goalPlanningConfigSchema.safeParse({
          ...configuration,
          linearPacingEnabled: true,
        }).success,
      ).toBe(true);
    },
  );

  it.each([
    undefined,
    null,
    "true",
    1,
    0,
  ])(
    "rejects invalid pacing preference %j",
    (linearPacingEnabled) => {
      expect(
        goalPlanningConfigSchema.safeParse({
          ...openEnded,
          linearPacingEnabled,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Combined schema behavior
   ========================================================= */

describe("Combined planning configuration", () => {
  it.each(configurations)(
    "accepts valid $type planning",
    (configuration) => {
      expect(
        goalPlanningConfigSchema.parse(configuration),
      ).toEqual(configuration);
    },
  );

  it.each([
    {},
    null,
    undefined,
    [],
    "weekly",
    123,
    { type: "unsupported" },
  ])(
    "rejects malformed planning configuration %j",
    (configuration) => {
      expect(
        goalPlanningConfigSchema.safeParse(
          configuration,
        ).success,
      ).toBe(false);
    },
  );

  it.each(configurations)(
    "rejects unknown fields in $type planning",
    (configuration) => {
      expect(
        goalPlanningConfigSchema.safeParse({
          ...configuration,
          unexpected: true,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects independently supplied completion dates", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...annual,
        completionDateKey: "2026-12-07",
      }).success,
    ).toBe(false);
  });

  it("rejects authoritative revision fields", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...annual,
        planningRevision: 1,
      }).success,
    ).toBe(false);
  });

  it("rejects week preferences on non-weekly periods", () => {
    expect(
      goalPlanningConfigSchema.safeParse({
        ...monthly,
        weekStartsOn: "monday",
      }).success,
    ).toBe(false);
  });

  it("reports planned date ordering errors on the target field", () => {
    const result =
      goalPlanningConfigSchema.safeParse({
        ...openEnded,
        plannedStartDate: "2026-12-08",
        targetDate: "2026-12-07",
      });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(
        result.error.issues.some(
          (issue) => issue.path[0] === "targetDate",
        ),
      ).toBe(true);
    }
  });

  it("reports week alignment errors on the period start field", () => {
    const result =
      goalPlanningConfigSchema.safeParse({
        ...weekly,
        weekStartsOn: "sunday",
      });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(
        result.error.issues.some(
          (issue) => issue.path[0] === "periodStartDate",
        ),
      ).toBe(true);
    }
  });

  it("does not mutate the supplied configuration", () => {
    const input = Object.freeze({
      ...weekly,
    });

    expect(
      goalPlanningConfigSchema.parse(input),
    ).toEqual(weekly);

    expect(input).toEqual(weekly);
  });
});