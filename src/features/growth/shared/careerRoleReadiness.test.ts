import {
  describe,
  expect,
  it,
} from "vitest";

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import type {
  GrowthSkill,
  GrowthProficiency,
} from "@/types/growth/skills";

import type {
  GrowthCareerRole,
  GrowthCareerSkillRequirement,
} from "@/types/growth/career";

import {
  GROWTH_CAREER_SKILL_GAP_STATUSES,
  type GrowthCareerSkillGapStatus,
  type GrowthCareerRoleReadiness,
} from "@/types/growth/careerInsights";

import {
  GrowthDomainError,
} from "./mutationError";

import {
  calculateGrowthCareerRoleReadiness,
} from "./careerRoleReadiness";

/* =========================================================
   Test fixtures
========================================================= */

const USER_ID = "user-1";
const CREATED_AT = "2026-12-17T08:00:00.000Z";
const UPDATED_AT = "2026-12-17T10:00:00.000Z";
const ARCHIVED_AT = "2026-12-17T09:00:00.000Z";

function skill(
  overrides: Partial<GrowthSkill> = {},
): GrowthSkill {
  const result: GrowthSkill = {
    id: "skill-1",
    userId: USER_ID,
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 3,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    title: "TypeScript",
    normalizedTitle: "typescript",
    favorite: false,
    tagIds: [],
    dependencyIds: [],
    currentProficiency: 3,
    ...overrides,
  };

  if (result.currentProficiency !== 0) {
    result.currentAssessmentId =
      `assessment-${result.id}`;
  } else {
    delete result.currentAssessmentId;
  }

  return result;
}

function role(
  overrides: Partial<GrowthCareerRole> = {},
): GrowthCareerRole {
  return {
    id: "role-1",
    userId: USER_ID,
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 2,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    title: "Full-Stack Developer",
    normalizedTitle: "full-stack developer",
    favorite: false,
    tagIds: [],
    directionIds: [],
    skillRequirements: [],
    ...overrides,
  };
}

function scenario(
  statuses: readonly GrowthCareerSkillGapStatus[],
): {
  role: GrowthCareerRole;
  skills: GrowthSkill[];
} {
  const requirements:
    GrowthCareerSkillRequirement[] = [];

  const skills: GrowthSkill[] = [];

  statuses.forEach((status, index) => {
    const id = `skill-${index + 1}`;

    requirements.push({
      skillId: id,
      requiredProficiency: 4,
    });

    if (status === "missing") {
      return;
    }

    const proficiencyByStatus = {
      met: 4,
      exceeded: 5,
      "below-requirement": 2,
      unassessed: 0,
      archived: 3,
    } as const;

    skills.push(
      skill({
        id,
        currentProficiency:
          proficiencyByStatus[status],

        ...(status === "archived"
          ? { archivedAt: ARCHIVED_AT }
          : {}),
      }),
    );
  });

  return {
    role: role({
      skillRequirements: requirements,
    }),
    skills,
  };
}

function evaluate(
  statuses: readonly GrowthCareerSkillGapStatus[],
): GrowthCareerRoleReadiness {
  const input = scenario(statuses);

  return calculateGrowthCareerRoleReadiness(
    input.role,
    input.skills,
  );
}

function expectIntegrityError(
  execute: () => unknown,
): void {
  expect(execute).toThrow(GrowthDomainError);

  expect(execute).toThrow(
    expect.objectContaining({
      code: "INTEGRITY_ERROR",
    }),
  );
}

function deepFreeze<T>(value: T): T {
  if (
    value !== null &&
    typeof value === "object"
  ) {
    for (const nested of Object.values(value)) {
      deepFreeze(nested);
    }

    Object.freeze(value);
  }

  return value;
}

/* =========================================================
   Independent expected result calculations
========================================================= */

function assertExpectedReadiness(
  statuses: readonly GrowthCareerSkillGapStatus[],
  result: GrowthCareerRoleReadiness,
): void {
  const count = (
    status: GrowthCareerSkillGapStatus,
  ) =>
    statuses.filter(
      (entry) => entry === status,
    ).length;

  const total = statuses.length;

  const met = count("met");
  const exceeded = count("exceeded");
  const below = count("below-requirement");
  const unassessed = count("unassessed");
  const archived = count("archived");
  const missing = count("missing");

  const satisfied = met + exceeded;
  const assessed = satisfied + below;

  expect(result.counts).toEqual({
    totalRequirements: total,
    assessedRequirements: assessed,
    satisfiedRequirements: satisfied,
    metRequirements: met,
    exceededRequirements: exceeded,
    belowRequirementRequirements: below,
    unassessedRequirements: unassessed,
    archivedRequirements: archived,
    missingRequirements: missing,
  });

  expect(
    result.metrics.totalKnownProficiencyGap,
  ).toBe(below * 2);

  if (total === 0) {
    expect(
      result.metrics.assessmentCoveragePercentage,
    ).toBeUndefined();

    expect(
      result.metrics.requirementSatisfactionPercentage,
    ).toBeUndefined();
  } else {
    expect(
      result.metrics.assessmentCoveragePercentage,
    ).toBeCloseTo(
      (assessed * 100) / total,
      12,
    );

    expect(
      result.metrics.requirementSatisfactionPercentage,
    ).toBeCloseTo(
      (satisfied * 100) / total,
      12,
    );
  }

  if (assessed === 0) {
    expect(
      result.metrics.assessedSatisfactionPercentage,
    ).toBeUndefined();
  } else {
    expect(
      result.metrics.assessedSatisfactionPercentage,
    ).toBeCloseTo(
      (satisfied * 100) / assessed,
      12,
    );
  }

  expect(
    result.requirements.map(
      (requirement) => requirement.status,
    ),
  ).toEqual(statuses);

  expect(
    result.requirements.map(
      (requirement) => requirement.skillId,
    ),
  ).toEqual(
    statuses.map(
      (_, index) => `skill-${index + 1}`,
    ),
  );

  expect(result.roleId).toBe("role-1");
}

/* =========================================================
   Empty requirement boundaries
========================================================= */

describe("Career readiness empty requirements", () => {
  it("returns an empty evaluation with undefined percentages", () => {
    const result = evaluate([]);

    assertExpectedReadiness([], result);

    expect(result.requirements).toEqual([]);

    expect(result.metrics).toEqual({
      totalKnownProficiencyGap: 0,
      assessmentCoveragePercentage: undefined,
      requirementSatisfactionPercentage: undefined,
      assessedSatisfactionPercentage: undefined,
    });
  });

  it("does not include unrelated valid skills", () => {
    const result =
      calculateGrowthCareerRoleReadiness(
        role(),
        [
          skill(),
          skill({ id: "skill-2" }),
        ],
      );

    assertExpectedReadiness([], result);
  });
});

/* =========================================================
   Individual status aggregation
========================================================= */

describe("Career readiness single requirements", () => {
  it.each(
    GROWTH_CAREER_SKILL_GAP_STATUSES,
  )(
    "aggregates a single %s requirement",
    (status) => {
      assertExpectedReadiness(
        [status],
        evaluate([status]),
      );
    },
  );

  it.each(
    GROWTH_CAREER_SKILL_GAP_STATUSES,
  )(
    "aggregates multiple %s requirements",
    (status) => {
      const statuses = [
        status,
        status,
        status,
      ];

      assertExpectedReadiness(
        statuses,
        evaluate(statuses),
      );
    },
  );
});

/* =========================================================
   Exhaustive aggregate combinations
========================================================= */

function generateCombinations(
  length: number,
): GrowthCareerSkillGapStatus[][] {
  let combinations:
    GrowthCareerSkillGapStatus[][] = [[]];

  for (
    let index = 0;
    index < length;
    index += 1
  ) {
    combinations = combinations.flatMap(
      (combination) =>
        GROWTH_CAREER_SKILL_GAP_STATUSES.map(
          (status) => [
            ...combination,
            status,
          ],
        ),
    );
  }

  return combinations;
}

const aggregateCases =
  generateCombinations(4).map(
    (statuses) => ({
      name: statuses.join(" / "),
      statuses,
    }),
  );

describe("Career readiness exhaustive aggregate combinations", () => {
  it("generates every ordered four-requirement combination", () => {
    expect(aggregateCases).toHaveLength(
      6 ** 4,
    );

    expect(
      new Set(
        aggregateCases.map(
          (entry) => entry.name,
        ),
      ).size,
    ).toBe(6 ** 4);
  });

  it.each(aggregateCases)(
    "aggregates $name",
    ({ statuses }) => {
      const result = evaluate(statuses);

      assertExpectedReadiness(
        statuses,
        result,
      );

      const { counts, metrics } = result;

      expect(
        counts.satisfiedRequirements,
      ).toBeLessThanOrEqual(
        counts.assessedRequirements,
      );

      expect(
        counts.assessedRequirements,
      ).toBeLessThanOrEqual(
        counts.totalRequirements,
      );

      expect(
        counts.satisfiedRequirements,
      ).toBeGreaterThanOrEqual(0);

      expect(
        counts.metRequirements +
        counts.exceededRequirements +
        counts.belowRequirementRequirements +
        counts.unassessedRequirements +
        counts.archivedRequirements +
        counts.missingRequirements,
      ).toBe(counts.totalRequirements);

      const percentages = [
        metrics.assessmentCoveragePercentage,
        metrics.requirementSatisfactionPercentage,
        metrics.assessedSatisfactionPercentage,
      ];

      for (const percentage of percentages) {
        if (percentage === undefined) {
          continue;
        }

        expect(
          Number.isFinite(percentage),
        ).toBe(true);

        expect(percentage)
          .toBeGreaterThanOrEqual(0);

        expect(percentage)
          .toBeLessThanOrEqual(100);
      }

      expect(
        metrics.totalKnownProficiencyGap,
      ).toBeGreaterThanOrEqual(0);

      expect(
        Number.isInteger(
          metrics.totalKnownProficiencyGap,
        ),
      ).toBe(true);
    },
  );
});

/* =========================================================
   Percentage semantics and precision
========================================================= */

describe("Career readiness percentage semantics", () => {
  it("distinguishes assessment coverage from satisfaction", () => {
    const result = evaluate([
      "met",
      "unassessed",
    ]);

    expect(result.metrics).toEqual({
      totalKnownProficiencyGap: 0,
      assessmentCoveragePercentage: 50,
      requirementSatisfactionPercentage: 50,
      assessedSatisfactionPercentage: 100,
    });
  });

  it("distinguishes confirmed deficits from unknown proficiency", () => {
    const below = evaluate([
      "below-requirement",
    ]);

    const unknown = evaluate([
      "unassessed",
    ]);

    expect(
      below.metrics.assessmentCoveragePercentage,
    ).toBe(100);

    expect(
      unknown.metrics.assessmentCoveragePercentage,
    ).toBe(0);

    expect(
      below.metrics.assessedSatisfactionPercentage,
    ).toBe(0);

    expect(
      unknown.metrics.assessedSatisfactionPercentage,
    ).toBeUndefined();
  });

  it("retains fractional percentage precision", () => {
    const result = evaluate([
      "met",
      "below-requirement",
      "missing",
    ]);

    expect(
      result.metrics.assessmentCoveragePercentage,
    ).toBe((2 / 3) * 100);

    expect(
      result.metrics.requirementSatisfactionPercentage,
    ).toBe((1 / 3) * 100);

    expect(
      result.metrics.assessedSatisfactionPercentage,
    ).toBe(50);
  });

  it("does not round repeating decimal percentages", () => {
    const result = evaluate([
      "met",
      "met",
      "met",
      "met",
      "exceeded",
      "exceeded",
      "below-requirement",
      "unassessed",
      "archived",
      "missing",
    ]);

    expect(
      result.metrics.assessmentCoveragePercentage,
    ).toBe(70);

    expect(
      result.metrics.requirementSatisfactionPercentage,
    ).toBe(60);

    expect(
      result.metrics.assessedSatisfactionPercentage,
    ).toBe((6 / 7) * 100);
  });

  it("returns undefined assessed satisfaction when no active skills are assessed", () => {
    const result = evaluate([
      "unassessed",
      "archived",
      "missing",
    ]);

    expect(result.metrics).toEqual({
      totalKnownProficiencyGap: 0,
      assessmentCoveragePercentage: 0,
      requirementSatisfactionPercentage: 0,
      assessedSatisfactionPercentage: undefined,
    });
  });

  it("does not classify a zero known gap as full satisfaction", () => {
    const result = evaluate([
      "met",
      "missing",
      "archived",
      "unassessed",
    ]);

    expect(
      result.metrics.totalKnownProficiencyGap,
    ).toBe(0);

    expect(
      result.metrics.requirementSatisfactionPercentage,
    ).toBe(25);
  });
});

/* =========================================================
   Proficiency deficit aggregation
========================================================= */

describe("Career readiness proficiency deficits", () => {
  it("sums deficits without offsetting them with exceeded requirements", () => {
    const storedRole = role({
      skillRequirements: [
        {
          skillId: "skill-1",
          requiredProficiency: 1,
        },
        {
          skillId: "skill-2",
          requiredProficiency: 5,
        },
        {
          skillId: "skill-3",
          requiredProficiency: 4,
        },
      ],
    });

    const result =
      calculateGrowthCareerRoleReadiness(
        storedRole,
        [
          skill({
            id: "skill-1",
            currentProficiency: 5,
          }),
          skill({
            id: "skill-2",
            currentProficiency: 1,
          }),
          skill({
            id: "skill-3",
            currentProficiency: 3,
          }),
        ],
      );

    expect(
      result.metrics.totalKnownProficiencyGap,
    ).toBe(5);

    expect(
      result.requirements.map(
        (entry) => entry.gap,
      ),
    ).toEqual([0, 4, 1]);
  });

  it.each([1, 2, 3, 4] as const)(
    "aggregates a confirmed proficiency deficit of %s",
    (gap) => {
      const result =
        calculateGrowthCareerRoleReadiness(
          role({
            skillRequirements: [
              {
                skillId: "skill-1",
                requiredProficiency: 5,
              },
            ],
          }),
          [
            skill({
              currentProficiency:
                (5 - gap) as GrowthProficiency,
            }),
          ],
        );

      expect(
        result.metrics.totalKnownProficiencyGap,
      ).toBe(gap);
    },
  );

  it("excludes archived proficiency deficits", () => {
    const result =
      calculateGrowthCareerRoleReadiness(
        role({
          skillRequirements: [
            {
              skillId: "skill-1",
              requiredProficiency: 5,
            },
          ],
        }),
        [
          skill({
            currentProficiency: 1,
            archivedAt: ARCHIVED_AT,
          }),
        ],
      );

    expect(
      result.metrics.totalKnownProficiencyGap,
    ).toBe(0);

    expect(
      result.counts.archivedRequirements,
    ).toBe(1);
  });
});

/* =========================================================
   Maximum requirement capacity
========================================================= */

describe("Career readiness maximum requirement capacity", () => {
  const maximum =
    GROWTH_VALIDATION_LIMITS.associationCount;

  it.each(
    GROWTH_CAREER_SKILL_GAP_STATUSES,
  )(
    "supports maximum capacity of %s requirements",
    (status) => {
      const statuses = Array.from(
        { length: maximum },
        () => status,
      );

      assertExpectedReadiness(
        statuses,
        evaluate(statuses),
      );
    },
  );

  it("supports maximum capacity with mixed requirement states", () => {
    const statuses = Array.from(
      { length: maximum },
      (_, index) =>
        GROWTH_CAREER_SKILL_GAP_STATUSES[
          index %
          GROWTH_CAREER_SKILL_GAP_STATUSES.length
        ]!,
    );

    assertExpectedReadiness(
      statuses,
      evaluate(statuses),
    );
  });

  it("calculates the maximum possible known proficiency gap", () => {
    const requirements = Array.from(
      { length: maximum },
      (_, index): GrowthCareerSkillRequirement => ({
        skillId: `skill-${index + 1}`,
        requiredProficiency: 5,
      }),
    );

    const records = requirements.map(
      (requirement) =>
        skill({
          id: requirement.skillId,
          currentProficiency: 1,
        }),
    );

    const result =
      calculateGrowthCareerRoleReadiness(
        role({
          skillRequirements: requirements,
        }),
        records,
      );

    expect(
      result.metrics.totalKnownProficiencyGap,
    ).toBe(maximum * 4);

    expect(
      result.counts.belowRequirementRequirements,
    ).toBe(maximum);

    expect(
      result.metrics.assessmentCoveragePercentage,
    ).toBe(100);

    expect(
      result.metrics.requirementSatisfactionPercentage,
    ).toBe(0);
  });
});

/* =========================================================
   Integrity propagation
========================================================= */

describe("Career readiness integrity propagation", () => {
  it("rejects foreign-owned skill projections", () => {
    const input = scenario(["met"]);

    expectIntegrityError(() =>
      calculateGrowthCareerRoleReadiness(
        input.role,
        [
          {
            ...input.skills[0]!,
            userId: "another-user",
          },
        ],
      ),
    );
  });

  it("rejects duplicate skill projections", () => {
    const input = scenario(["met"]);

    expectIntegrityError(() =>
      calculateGrowthCareerRoleReadiness(
        input.role,
        [
          ...input.skills,
          structuredClone(input.skills[0]!),
        ],
      ),
    );
  });

  it("rejects duplicate role requirements", () => {
    const input = scenario(["met"]);

    input.role.skillRequirements.push(
      structuredClone(
        input.role.skillRequirements[0]!,
      ),
    );

    expectIntegrityError(() =>
      calculateGrowthCareerRoleReadiness(
        input.role,
        input.skills,
      ),
    );
  });

  it("rejects invalid current proficiency", () => {
    const input = scenario(["met"]);

    input.skills[0]!.currentProficiency =
      99 as GrowthProficiency;

    expectIntegrityError(() =>
      calculateGrowthCareerRoleReadiness(
        input.role,
        input.skills,
      ),
    );
  });

  it("rejects unrelated foreign-owned records even for empty roles", () => {
    expectIntegrityError(() =>
      calculateGrowthCareerRoleReadiness(
        role(),
        [
          skill({
            userId: "another-user",
          }),
        ],
      ),
    );
  });
});

/* =========================================================
   Recalculation behavior
========================================================= */

describe("Career readiness recalculation", () => {
  it("reflects improved skill proficiency", () => {
    const input = scenario([
      "below-requirement",
    ]);

    const before =
      calculateGrowthCareerRoleReadiness(
        input.role,
        input.skills,
      );

    const after =
      calculateGrowthCareerRoleReadiness(
        input.role,
        [
          {
            ...input.skills[0]!,
            currentProficiency: 4,
          },
        ],
      );

    expect(
      before.metrics.totalKnownProficiencyGap,
    ).toBe(2);

    expect(
      after.metrics.totalKnownProficiencyGap,
    ).toBe(0);

    expect(
      before.metrics.requirementSatisfactionPercentage,
    ).toBe(0);

    expect(
      after.metrics.requirementSatisfactionPercentage,
    ).toBe(100);
  });

  it("reflects changed role requirements", () => {
    const input = scenario(["met"]);

    const before =
      calculateGrowthCareerRoleReadiness(
        input.role,
        input.skills,
      );

    const updatedRole: GrowthCareerRole = {
      ...input.role,
      skillRequirements: [
        {
          skillId: "skill-1",
          requiredProficiency: 5,
        },
      ],
    };

    const after =
      calculateGrowthCareerRoleReadiness(
        updatedRole,
        input.skills,
      );

    expect(
      before.metrics.totalKnownProficiencyGap,
    ).toBe(0);

    expect(
      after.metrics.totalKnownProficiencyGap,
    ).toBe(1);
  });

  it("reflects archival and restoration", () => {
    const input = scenario(["met"]);

    const active =
      calculateGrowthCareerRoleReadiness(
        input.role,
        input.skills,
      );

    const archived =
      calculateGrowthCareerRoleReadiness(
        input.role,
        [
          {
            ...input.skills[0]!,
            archivedAt: ARCHIVED_AT,
          },
        ],
      );

    const restored =
      calculateGrowthCareerRoleReadiness(
        input.role,
        input.skills,
      );

    expect(
      active.counts.satisfiedRequirements,
    ).toBe(1);

    expect(
      archived.counts.satisfiedRequirements,
    ).toBe(0);

    expect(
      archived.counts.archivedRequirements,
    ).toBe(1);

    expect(restored).toEqual(active);
  });

  it("reflects resolution of a previously missing skill", () => {
    const input = scenario(["missing"]);

    const before =
      calculateGrowthCareerRoleReadiness(
        input.role,
        [],
      );

    const after =
      calculateGrowthCareerRoleReadiness(
        input.role,
        [
          skill({
            id: "skill-1",
            currentProficiency: 4,
          }),
        ],
      );

    expect(
      before.counts.missingRequirements,
    ).toBe(1);

    expect(
      after.counts.missingRequirements,
    ).toBe(0);

    expect(
      after.counts.satisfiedRequirements,
    ).toBe(1);
  });

  it("reflects removal of an active assessment projection", () => {
    const input = scenario(["met"]);

    const result =
      calculateGrowthCareerRoleReadiness(
        input.role,
        [
          skill({
            id: "skill-1",
            currentProficiency: 0,
          }),
        ],
      );

    expect(
      result.counts.unassessedRequirements,
    ).toBe(1);

    expect(
      result.counts.assessedRequirements,
    ).toBe(0);

    expect(
      result.metrics.assessedSatisfactionPercentage,
    ).toBeUndefined();
  });
});

/* =========================================================
   Input isolation and determinism
========================================================= */

describe("Career readiness isolation", () => {
  it("supports deeply frozen inputs", () => {
    const input = deepFreeze(
      scenario([
        "met",
        "exceeded",
        "below-requirement",
        "unassessed",
        "archived",
        "missing",
      ]),
    );

    expect(() =>
      calculateGrowthCareerRoleReadiness(
        input.role,
        input.skills,
      ),
    ).not.toThrow();
  });

  it("does not modify role or skill inputs", () => {
    const input = scenario([
      "met",
      "archived",
      "below-requirement",
    ]);

    const original = structuredClone(input);

    calculateGrowthCareerRoleReadiness(
      input.role,
      input.skills,
    );

    expect(input).toEqual(original);
  });

  it("produces independent deterministic results", () => {
    const input = scenario([
      "met",
      "missing",
    ]);

    const first =
      calculateGrowthCareerRoleReadiness(
        input.role,
        input.skills,
      );

    const second =
      calculateGrowthCareerRoleReadiness(
        input.role,
        input.skills,
      );

    expect(first).toEqual(second);
    expect(first).not.toBe(second);

    expect(first.counts)
      .not.toBe(second.counts);

    expect(first.metrics)
      .not.toBe(second.metrics);

    expect(first.requirements)
      .not.toBe(second.requirements);

    expect(first.requirements[0])
      .not.toBe(second.requirements[0]);
  });

  it("does not depend on skill collection ordering", () => {
    const input = scenario([
      "met",
      "exceeded",
      "below-requirement",
      "archived",
    ]);

    expect(
      calculateGrowthCareerRoleReadiness(
        input.role,
        input.skills,
      ),
    ).toEqual(
      calculateGrowthCareerRoleReadiness(
        input.role,
        [...input.skills].reverse(),
      ),
    );
  });

  it("preserves previous results after later input changes", () => {
    const input = scenario(["met"]);

    const previous =
      calculateGrowthCareerRoleReadiness(
        input.role,
        input.skills,
      );

    const original =
      structuredClone(previous);

    input.skills[0]!.currentProficiency = 1;

    input.role.skillRequirements[0]!
      .requiredProficiency = 5;

    const next =
      calculateGrowthCareerRoleReadiness(
        input.role,
        input.skills,
      );

    expect(previous).toEqual(original);

    expect(
      next.metrics.totalKnownProficiencyGap,
    ).toBe(4);
  });

  it("supports analytical evaluation of archived roles", () => {
    const input = scenario([
      "met",
      "below-requirement",
    ]);

    const active =
      calculateGrowthCareerRoleReadiness(
        input.role,
        input.skills,
      );

    const archived =
      calculateGrowthCareerRoleReadiness(
        {
          ...input.role,
          archivedAt: ARCHIVED_AT,
        },
        input.skills,
      );

    expect(archived).toEqual(active);
  });
});
