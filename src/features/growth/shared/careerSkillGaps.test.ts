import {
  describe,
  expect,
  it,
} from "vitest";

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_PROFICIENCY_LEVELS,
  GROWTH_ASSESSED_PROFICIENCY_LEVELS,
} from "@/config/growth";

import type {
  GrowthSkill,
  GrowthProficiency,
  GrowthAssessedProficiency,
} from "@/types/growth/skills";

import type {
  GrowthCareerRole,
  GrowthCareerSkillRequirement,
} from "@/types/growth/career";

import {
  GrowthDomainError,
} from "./mutationError";

import {
  createGrowthCareerSkillIndex,
  evaluateGrowthCareerSkillRequirement,
  evaluateGrowthCareerSkillRequirements,
} from "./careerSkillGaps";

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

function requirement(
  overrides: Partial<GrowthCareerSkillRequirement> = {},
): GrowthCareerSkillRequirement {
  return {
    skillId: "skill-1",
    requiredProficiency: 4,
    ...overrides,
  };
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
    skillRequirements: [requirement()],
    ...overrides,
  };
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
   Exhaustive proficiency combinations
========================================================= */

const proficiencyCases =
  GROWTH_PROFICIENCY_LEVELS.flatMap(
    (currentProficiency) =>
      GROWTH_ASSESSED_PROFICIENCY_LEVELS.map(
        (requiredProficiency) => ({
          currentProficiency,
          requiredProficiency,
        }),
      ),
  );

describe("Career active skill proficiency evaluation", () => {
  it.each(proficiencyCases)(
    "evaluates current $currentProficiency against required $requiredProficiency",
    ({
      currentProficiency,
      requiredProficiency,
    }) => {
      const result =
        evaluateGrowthCareerSkillRequirement(
          USER_ID,
          requirement({ requiredProficiency }),
          skill({ currentProficiency }),
        );

      expect(result.skillId).toBe("skill-1");

      expect(result.skillTitle)
        .toBe("TypeScript");

      expect(result.currentProficiency)
        .toBe(currentProficiency);

      expect(result.requiredProficiency)
        .toBe(requiredProficiency);

      if (currentProficiency === 0) {
        expect(result.status)
          .toBe("unassessed");

        expect(result)
          .not.toHaveProperty("gap");

        return;
      }

      if (
        currentProficiency <
        requiredProficiency
      ) {
        expect(result.status)
          .toBe("below-requirement");

        expect(result.gap).toBe(
          requiredProficiency -
          currentProficiency,
        );

        return;
      }

      if (
        currentProficiency ===
        requiredProficiency
      ) {
        expect(result.status).toBe("met");
        expect(result.gap).toBe(0);

        return;
      }

      expect(result.status).toBe("exceeded");
      expect(result.gap).toBe(0);
    },
  );
});

/* =========================================================
   Archived proficiency combinations
========================================================= */

describe("Career archived skill evaluation", () => {
  it.each(proficiencyCases)(
    "prioritizes archive state for current $currentProficiency and required $requiredProficiency",
    ({
      currentProficiency,
      requiredProficiency,
    }) => {
      const result =
        evaluateGrowthCareerSkillRequirement(
          USER_ID,
          requirement({ requiredProficiency }),
          skill({
            currentProficiency,
            archivedAt: ARCHIVED_AT,
          }),
        );

      expect(result).toEqual({
        skillId: "skill-1",
        skillTitle: "TypeScript",
        requiredProficiency,
        currentProficiency,
        status: "archived",
      });

      expect(result)
        .not.toHaveProperty("gap");
    },
  );
});

/* =========================================================
   Missing skill evaluation
========================================================= */

describe("Career missing skill evaluation", () => {
  it.each(
    GROWTH_ASSESSED_PROFICIENCY_LEVELS,
  )(
    "preserves missing requirement at proficiency %s",
    (requiredProficiency) => {
      const result =
        evaluateGrowthCareerSkillRequirement(
          USER_ID,
          requirement({ requiredProficiency }),
        );

      expect(result).toEqual({
        skillId: "skill-1",
        requiredProficiency,
        status: "missing",
      });

      expect(result)
        .not.toHaveProperty("skillTitle");

      expect(result)
        .not.toHaveProperty("currentProficiency");

      expect(result)
        .not.toHaveProperty("gap");
    },
  );
});

/* =========================================================
   Invalid proficiency values
========================================================= */

const invalidCurrentProficiencies = [
  -1,
  -100,
  6,
  100,
  0.5,
  1.5,
  4.9,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  Number.MAX_SAFE_INTEGER,
  "0",
  "3",
  "",
  true,
  false,
  null,
  undefined,
  {},
  [],
  [3],
];

const invalidRequiredProficiencies = [
  0,
  ...invalidCurrentProficiencies,
];

describe("Career proficiency integrity", () => {
  it.each(
    invalidCurrentProficiencies.map(
      (value, index) => ({
        value,
        index,
      }),
    ),
  )(
    "rejects invalid current proficiency case $index",
    ({ value }) => {
      const invalid = skill({
        currentProficiency:
          value as GrowthProficiency,
      });

      expectIntegrityError(() =>
        evaluateGrowthCareerSkillRequirement(
          USER_ID,
          requirement(),
          invalid,
        ),
      );
    },
  );

  it.each(
    invalidCurrentProficiencies.map(
      (value, index) => ({
        value,
        index,
      }),
    ),
  )(
    "rejects invalid archived proficiency case $index",
    ({ value }) => {
      const invalid = skill({
        currentProficiency:
          value as GrowthProficiency,
        archivedAt: ARCHIVED_AT,
      });

      expectIntegrityError(() =>
        evaluateGrowthCareerSkillRequirement(
          USER_ID,
          requirement(),
          invalid,
        ),
      );
    },
  );

  it.each(
    invalidCurrentProficiencies.map(
      (value, index) => ({
        value,
        index,
      }),
    ),
  )(
    "rejects invalid indexed proficiency case $index",
    ({ value }) => {
      expectIntegrityError(() =>
        createGrowthCareerSkillIndex(
          USER_ID,
          [
            skill({
              currentProficiency:
                value as GrowthProficiency,
            }),
          ],
        ),
      );
    },
  );

  const invalidRequirementCases =
    invalidRequiredProficiencies.flatMap(
      (value, index) => [
        {
          value,
          index,
          state: "active",
          resolvedSkill: skill(),
        },
        {
          value,
          index,
          state: "archived",
          resolvedSkill: skill({
            archivedAt: ARCHIVED_AT,
          }),
        },
        {
          value,
          index,
          state: "missing",
          resolvedSkill: undefined,
        },
      ],
    );

  it.each(invalidRequirementCases)(
    "rejects invalid required proficiency case $index for $state skill",
    ({
      value,
      resolvedSkill,
    }) => {
      expectIntegrityError(() =>
        evaluateGrowthCareerSkillRequirement(
          USER_ID,
          requirement({
            requiredProficiency:
              value as GrowthAssessedProficiency,
          }),
          resolvedSkill,
        ),
      );
    },
  );
});

/* =========================================================
   Ownership and identity integrity
========================================================= */

describe("Career skill ownership and identity", () => {
  it.each(
    GROWTH_PROFICIENCY_LEVELS,
  )(
    "rejects foreign ownership at proficiency %s",
    (currentProficiency) => {
      expectIntegrityError(() =>
        evaluateGrowthCareerSkillRequirement(
          USER_ID,
          requirement(),
          skill({
            userId: "another-user",
            currentProficiency,
          }),
        ),
      );
    },
  );

  it("rejects foreign-owned archived skills", () => {
    expectIntegrityError(() =>
      evaluateGrowthCareerSkillRequirement(
        USER_ID,
        requirement(),
        skill({
          userId: "another-user",
          archivedAt: ARCHIVED_AT,
        }),
      ),
    );
  });

  it.each(
    GROWTH_PROFICIENCY_LEVELS,
  )(
    "rejects incorrect skill identity at proficiency %s",
    (currentProficiency) => {
      expectIntegrityError(() =>
        evaluateGrowthCareerSkillRequirement(
          USER_ID,
          requirement(),
          skill({
            id: "incorrect-skill",
            currentProficiency,
          }),
        ),
      );
    },
  );

  it("rejects incorrect archived skill identity", () => {
    expectIntegrityError(() =>
      evaluateGrowthCareerSkillRequirement(
        USER_ID,
        requirement(),
        skill({
          id: "incorrect-skill",
          archivedAt: ARCHIVED_AT,
        }),
      ),
    );
  });
});

/* =========================================================
   Skill lookup construction
========================================================= */

describe("Career skill index construction", () => {
  it("constructs an empty index", () => {
    const index =
      createGrowthCareerSkillIndex(
        USER_ID,
        [],
      );

    expect(index.size).toBe(0);
  });

  it("indexes all active and archived skills", () => {
    const active = skill({
      id: "active-skill",
    });

    const archived = skill({
      id: "archived-skill",
      archivedAt: ARCHIVED_AT,
    });

    const unassessed = skill({
      id: "unassessed-skill",
      currentProficiency: 0,
    });

    const index =
      createGrowthCareerSkillIndex(
        USER_ID,
        [
          active,
          archived,
          unassessed,
        ],
      );

    expect(index.size).toBe(3);

    expect(index.get(active.id))
      .toBe(active);

    expect(index.get(archived.id))
      .toBe(archived);

    expect(index.get(unassessed.id))
      .toBe(unassessed);
  });

  it("returns undefined for unknown identifiers", () => {
    const index =
      createGrowthCareerSkillIndex(
        USER_ID,
        [skill()],
      );

    expect(index.get("unknown"))
      .toBeUndefined();
  });

  it("rejects duplicate object references", () => {
    const stored = skill();

    expectIntegrityError(() =>
      createGrowthCareerSkillIndex(
        USER_ID,
        [stored, stored],
      ),
    );
  });

  it("rejects identical duplicate documents", () => {
    const stored = skill();

    expectIntegrityError(() =>
      createGrowthCareerSkillIndex(
        USER_ID,
        [
          stored,
          structuredClone(stored),
        ],
      ),
    );
  });

  it("rejects conflicting duplicate documents", () => {
    expectIntegrityError(() =>
      createGrowthCareerSkillIndex(
        USER_ID,
        [
          skill({
            currentProficiency: 1,
          }),
          skill({
            currentProficiency: 5,
          }),
        ],
      ),
    );
  });

  it("rejects active and archived duplicates", () => {
    expectIntegrityError(() =>
      createGrowthCareerSkillIndex(
        USER_ID,
        [
          skill(),
          skill({
            archivedAt: ARCHIVED_AT,
          }),
        ],
      ),
    );
  });

  it("rejects foreign-owned records", () => {
    expectIntegrityError(() =>
      createGrowthCareerSkillIndex(
        USER_ID,
        [
          skill({
            userId: "another-user",
          }),
        ],
      ),
    );
  });

  it("rejects unrelated foreign-owned records", () => {
    expectIntegrityError(() =>
      createGrowthCareerSkillIndex(
        USER_ID,
        [
          skill(),
          skill({
            id: "unrelated",
            userId: "another-user",
          }),
        ],
      ),
    );
  });

  it("handles prototype-like identifiers safely", () => {
    const identifiers = [
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "hasOwnProperty",
    ];

    const records = identifiers.map(
      (id) => skill({ id }),
    );

    const index =
      createGrowthCareerSkillIndex(
        USER_ID,
        records,
      );

    expect(index.size)
      .toBe(identifiers.length);

    for (const record of records) {
      expect(index.get(record.id))
        .toBe(record);
    }
  });
});

/* =========================================================
   Complete role requirement evaluation
========================================================= */

describe("Career role skill requirement evaluation", () => {
  it("returns an empty result for no requirements", () => {
    expect(
      evaluateGrowthCareerSkillRequirements(
        role({
          skillRequirements: [],
        }),
        [],
      ),
    ).toEqual([]);
  });

  it("returns missing results for an empty skill collection", () => {
    const result =
      evaluateGrowthCareerSkillRequirements(
        role({
          skillRequirements: [
            requirement({
              skillId: "skill-a",
            }),
            requirement({
              skillId: "skill-b",
            }),
          ],
        }),
        [],
      );

    expect(result).toEqual([
      {
        skillId: "skill-a",
        requiredProficiency: 4,
        status: "missing",
      },
      {
        skillId: "skill-b",
        requiredProficiency: 4,
        status: "missing",
      },
    ]);
  });

  it("preserves requirement order across all six states", () => {
    const storedRole = role({
      skillRequirements: [
        requirement({ skillId: "missing" }),
        requirement({ skillId: "met" }),
        requirement({ skillId: "archived" }),
        requirement({ skillId: "exceeded" }),
        requirement({ skillId: "unassessed" }),
        requirement({ skillId: "below" }),
      ],
    });

    const records = [
      skill({
        id: "below",
        currentProficiency: 2,
      }),
      skill({
        id: "unassessed",
        currentProficiency: 0,
      }),
      skill({
        id: "exceeded",
        currentProficiency: 5,
      }),
      skill({
        id: "archived",
        archivedAt: ARCHIVED_AT,
      }),
      skill({
        id: "met",
        currentProficiency: 4,
      }),
    ];

    const result =
      evaluateGrowthCareerSkillRequirements(
        storedRole,
        records,
      );

    expect(
      result.map((entry) => entry.skillId),
    ).toEqual([
      "missing",
      "met",
      "archived",
      "exceeded",
      "unassessed",
      "below",
    ]);

    expect(
      result.map((entry) => entry.status),
    ).toEqual([
      "missing",
      "met",
      "archived",
      "exceeded",
      "unassessed",
      "below-requirement",
    ]);
  });

  it("does not depend on skill collection ordering", () => {
    const storedRole = role({
      skillRequirements: [
        requirement({ skillId: "skill-a" }),
        requirement({ skillId: "skill-b" }),
        requirement({ skillId: "skill-c" }),
      ],
    });

    const records = [
      skill({ id: "skill-a" }),
      skill({ id: "skill-b" }),
      skill({ id: "skill-c" }),
    ];

    expect(
      evaluateGrowthCareerSkillRequirements(
        storedRole,
        records,
      ),
    ).toEqual(
      evaluateGrowthCareerSkillRequirements(
        storedRole,
        [...records].reverse(),
      ),
    );
  });

  it("excludes unrelated same-owner skills", () => {
    const result =
      evaluateGrowthCareerSkillRequirements(
        role(),
        [
          skill(),
          skill({ id: "unrelated-1" }),
          skill({ id: "unrelated-2" }),
        ],
      );

    expect(result).toHaveLength(1);
    expect(result[0]?.skillId).toBe("skill-1");
  });

  it("rejects identical duplicate requirements", () => {
    expectIntegrityError(() =>
      evaluateGrowthCareerSkillRequirements(
        role({
          skillRequirements: [
            requirement(),
            requirement(),
          ],
        }),
        [skill()],
      ),
    );
  });

  it("rejects conflicting duplicate requirements", () => {
    expectIntegrityError(() =>
      evaluateGrowthCareerSkillRequirements(
        role({
          skillRequirements: [
            requirement({
              requiredProficiency: 1,
            }),
            requirement({
              requiredProficiency: 5,
            }),
          ],
        }),
        [skill()],
      ),
    );
  });

  it("rejects duplicate missing requirements", () => {
    expectIntegrityError(() =>
      evaluateGrowthCareerSkillRequirements(
        role({
          skillRequirements: [
            requirement(),
            requirement(),
          ],
        }),
        [],
      ),
    );
  });

  it("rejects duplicate archived requirements", () => {
    expectIntegrityError(() =>
      evaluateGrowthCareerSkillRequirements(
        role({
          skillRequirements: [
            requirement(),
            requirement(),
          ],
        }),
        [
          skill({
            archivedAt: ARCHIVED_AT,
          }),
        ],
      ),
    );
  });

  it("rejects unrelated duplicate skill records", () => {
    expectIntegrityError(() =>
      evaluateGrowthCareerSkillRequirements(
        role(),
        [
          skill(),
          skill({ id: "unrelated" }),
          skill({ id: "unrelated" }),
        ],
      ),
    );
  });

  it("rejects unrelated foreign-owned skill records", () => {
    expectIntegrityError(() =>
      evaluateGrowthCareerSkillRequirements(
        role(),
        [
          skill(),
          skill({
            id: "unrelated",
            userId: "another-user",
          }),
        ],
      ),
    );
  });

  it("rejects unrelated invalid proficiency records", () => {
    expectIntegrityError(() =>
      evaluateGrowthCareerSkillRequirements(
        role(),
        [
          skill(),
          skill({
            id: "unrelated",
            currentProficiency:
              99 as GrowthProficiency,
          }),
        ],
      ),
    );
  });

  it("validates supplied skills even without requirements", () => {
    expectIntegrityError(() =>
      evaluateGrowthCareerSkillRequirements(
        role({
          skillRequirements: [],
        }),
        [
          skill({
            userId: "another-user",
          }),
        ],
      ),
    );
  });

  it("supports archived role evaluation", () => {
    const activeRole = role();

    const archivedRole = role({
      archivedAt: ARCHIVED_AT,
    });

    expect(
      evaluateGrowthCareerSkillRequirements(
        archivedRole,
        [skill()],
      ),
    ).toEqual(
      evaluateGrowthCareerSkillRequirements(
        activeRole,
        [skill()],
      ),
    );
  });

  it("uses the role owner's identity", () => {
    const result =
      evaluateGrowthCareerSkillRequirements(
        role({
          userId: "user-2",
        }),
        [
          skill({
            userId: "user-2",
          }),
        ],
      );

    expect(result[0]?.status)
      .toBe("below-requirement");
  });
});

/* =========================================================
   Projection and requirement independence
========================================================= */

describe("Career requirement evaluation independence", () => {
  it.each(
    GROWTH_ASSESSED_PROFICIENCY_LEVELS,
  )(
    "ignores personal target proficiency %s",
    (targetProficiency) => {
      const result =
        evaluateGrowthCareerSkillRequirement(
          USER_ID,
          requirement({
            requiredProficiency: 4,
          }),
          skill({
            currentProficiency: 3,
            targetProficiency,
          }),
        );

      expect(result.status)
        .toBe("below-requirement");

      expect(result.gap).toBe(1);
    },
  );

  it("does not treat requirement notes as calculation inputs", () => {
    expect(
      evaluateGrowthCareerSkillRequirement(
        USER_ID,
        requirement({
          notes: "Additional role information.",
        }),
        skill(),
      ),
    ).toEqual(
      evaluateGrowthCareerSkillRequirement(
        USER_ID,
        requirement(),
        skill(),
      ),
    );
  });

  it("reflects a later proficiency projection", () => {
    const storedRequirement = requirement();

    const before =
      evaluateGrowthCareerSkillRequirement(
        USER_ID,
        storedRequirement,
        skill({
          currentProficiency: 2,
        }),
      );

    const after =
      evaluateGrowthCareerSkillRequirement(
        USER_ID,
        storedRequirement,
        skill({
          currentProficiency: 4,
        }),
      );

    expect(before.status)
      .toBe("below-requirement");

    expect(before.gap).toBe(2);

    expect(after.status).toBe("met");
    expect(after.gap).toBe(0);
  });

  it("reflects skill archival and restoration", () => {
    const active = skill({
      currentProficiency: 4,
    });

    const archived = {
      ...active,
      archivedAt: ARCHIVED_AT,
    };

    const restored = structuredClone(archived);

    const restoredSkill: GrowthSkill = restored;

    delete restoredSkill.archivedAt;

    expect(
      evaluateGrowthCareerSkillRequirement(
        USER_ID,
        requirement(),
        active,
      ).status,
    ).toBe("met");

    expect(
      evaluateGrowthCareerSkillRequirement(
        USER_ID,
        requirement(),
        archived,
      ).status,
    ).toBe("archived");

    expect(
      evaluateGrowthCareerSkillRequirement(
        USER_ID,
        requirement(),
        restoredSkill,
      ).status,
    ).toBe("met");
  });
});

/* =========================================================
   Input isolation and determinism
========================================================= */

describe("Career skill evaluation isolation", () => {
  it("does not modify an individual requirement or skill", () => {
    const storedRequirement = requirement();
    const storedSkill = skill();

    const originalRequirement =
      structuredClone(storedRequirement);

    const originalSkill =
      structuredClone(storedSkill);

    evaluateGrowthCareerSkillRequirement(
      USER_ID,
      storedRequirement,
      storedSkill,
    );

    expect(storedRequirement)
      .toEqual(originalRequirement);

    expect(storedSkill)
      .toEqual(originalSkill);
  });

  it("supports deeply frozen individual inputs", () => {
    const storedRequirement =
      deepFreeze(requirement());

    const storedSkill =
      deepFreeze(skill());

    expect(() =>
      evaluateGrowthCareerSkillRequirement(
        USER_ID,
        storedRequirement,
        storedSkill,
      ),
    ).not.toThrow();
  });

  it("supports deeply frozen role and skill collections", () => {
    const storedRole = deepFreeze(role());

    const records = deepFreeze([
      skill(),
      skill({
        id: "unrelated",
      }),
    ]);

    expect(() =>
      evaluateGrowthCareerSkillRequirements(
        storedRole,
        records,
      ),
    ).not.toThrow();
  });

  it("does not modify role or skill collection ordering", () => {
    const storedRole = role();

    const records = [
      skill({ id: "unrelated" }),
      skill(),
    ];

    const originalRole =
      structuredClone(storedRole);

    const originalRecords =
      structuredClone(records);

    evaluateGrowthCareerSkillRequirements(
      storedRole,
      records,
    );

    expect(storedRole)
      .toEqual(originalRole);

    expect(records)
      .toEqual(originalRecords);
  });

  it("produces deterministic independent evaluations", () => {
    const storedRole = role();
    const records = [skill()];

    const first =
      evaluateGrowthCareerSkillRequirements(
        storedRole,
        records,
      );

    const second =
      evaluateGrowthCareerSkillRequirements(
        storedRole,
        records,
      );

    expect(first).toEqual(second);
    expect(first).not.toBe(second);

    expect(first[0])
      .not.toBe(second[0]);
  });

  it("does not expose mutable input objects in results", () => {
    const storedSkill = skill();
    const storedRequirement = requirement();

    const result =
      evaluateGrowthCareerSkillRequirement(
        USER_ID,
        storedRequirement,
        storedSkill,
      );

    storedSkill.title = "Renamed skill";
    storedSkill.currentProficiency = 5;

    storedRequirement.requiredProficiency = 1;

    expect(result.skillTitle)
      .toBe("TypeScript");

    expect(result.currentProficiency)
      .toBe(3);

    expect(result.requiredProficiency)
      .toBe(4);

    expect(result.status)
      .toBe("below-requirement");
  });
});
