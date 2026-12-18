import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import type {
  GrowthCareerRole,
  GrowthCareerSkillRequirement,
} from "@/types/growth/career";

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_VALIDATION_LIMITS,
  GROWTH_ASSESSED_PROFICIENCY_LEVELS,
} from "@/config/growth";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import {
  growthCareerRoleSchema,
  growthCareerDirectionIdsSchema,
  growthCareerSkillRequirementSchema,
  growthCareerSkillRequirementsSchema,
} from "./career";

/* =========================================================
   Fixtures
========================================================= */

const CREATED_AT = "2026-12-17T08:00:00.000Z";
const UPDATED_AT = "2026-12-17T10:00:00.000Z";
const ARCHIVED_AT = "2026-12-17T09:00:00.000Z";

const limits = GROWTH_VALIDATION_LIMITS;

function requirement(
  overrides: Partial<GrowthCareerSkillRequirement> = {},
): GrowthCareerSkillRequirement {
  return {
    skillId: "skill-1",
    requiredProficiency: 3,
    ...overrides,
  };
}

function role(
  overrides: Partial<GrowthCareerRole> = {},
): GrowthCareerRole {
  return {
    id: "career-role-1",
    userId: "user-1",
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 1,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    title: "Full-Stack Developer",
    normalizedTitle: normalizeGrowthText(
      "Full-Stack Developer",
    ),
    favorite: false,
    tagIds: [],
    directionIds: [],
    skillRequirements: [],
    ...overrides,
  };
}

function requirements(
  count: number,
): GrowthCareerSkillRequirement[] {
  return Array.from(
    { length: count },
    (_, index) =>
      requirement({
        skillId: `skill-${index + 1}`,
      }),
  );
}

function identifiers(
  prefix: string,
  count: number,
): string[] {
  return Array.from(
    { length: count },
    (_, index) => `${prefix}-${index + 1}`,
  );
}

/* =========================================================
   Type compatibility
========================================================= */

describe("Career role type compatibility", () => {
  it("matches the skill requirement contract", () => {
    expectTypeOf<
      ReturnType<typeof growthCareerSkillRequirementSchema.parse>
    >().toExtend<GrowthCareerSkillRequirement>();
  });

  it("accepts the declared skill requirement type", () => {
    expectTypeOf<GrowthCareerSkillRequirement>()
      .toExtend<
        ReturnType<typeof growthCareerSkillRequirementSchema.parse>
      >();
  });

  it("matches the career role contract", () => {
    expectTypeOf<
      ReturnType<typeof growthCareerRoleSchema.parse>
    >().toExtend<GrowthCareerRole>();
  });

  it("accepts the career role type at the current schema version", () => {
    type CurrentCareerRole =
      GrowthCareerRole & {
        schemaVersion: typeof GROWTH_SCHEMA_VERSION;
      };

    expectTypeOf<CurrentCareerRole>()
      .toExtend<
        ReturnType<typeof growthCareerRoleSchema.parse>
      >();
  });

  it("preserves the literal persisted schema version", () => {
    expectTypeOf<
      ReturnType<typeof growthCareerRoleSchema.parse>["schemaVersion"]
    >().toEqualTypeOf<typeof GROWTH_SCHEMA_VERSION>();
  });
});

/* =========================================================
   Individual skill requirements
========================================================= */

describe("Career skill requirement validation", () => {
  it("accepts a minimal skill requirement", () => {
    const input = requirement();

    expect(
      growthCareerSkillRequirementSchema.parse(input),
    ).toEqual(input);
  });

  it("accepts a fully populated requirement", () => {
    const input = requirement({
      requiredProficiency: 5,
      notes: "Advanced production experience.",
    });

    expect(
      growthCareerSkillRequirementSchema.parse(input),
    ).toEqual(input);
  });

  it.each(GROWTH_ASSESSED_PROFICIENCY_LEVELS)(
    "accepts required proficiency %s",
    (requiredProficiency) => {
      const input = requirement({
        requiredProficiency,
      });

      expect(
        growthCareerSkillRequirementSchema.parse(input),
      ).toEqual(input);
    },
  );

  it.each([
    -100,
    -1,
    0,
    0.5,
    1.5,
    2.5,
    4.9,
    5.1,
    6,
    100,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    "1",
    "3",
    "5",
    "",
    true,
    false,
    null,
    undefined,
    {},
    [],
  ])("rejects invalid required proficiency %j", (value) => {
    expect(
      growthCareerSkillRequirementSchema.safeParse({
        ...requirement(),
        requiredProficiency: value,
      }).success,
    ).toBe(false);
  });

  it.each([
    "",
    " ",
    ".",
    "..",
    "invalid/id",
    " leading",
    "trailing ",
    "__reserved__",
    "control\u0000character",
    "control\u001fcharacter",
    "control\u007fcharacter",
    "a".repeat(limits.entityIdLength + 1),
    123,
    true,
    null,
    undefined,
    {},
    [],
  ])("rejects invalid skill identifier %j", (skillId) => {
    expect(
      growthCareerSkillRequirementSchema.safeParse({
        ...requirement(),
        skillId,
      }).success,
    ).toBe(false);
  });

  it("accepts a maximum-length skill identifier", () => {
    const input = requirement({
      skillId: "a".repeat(limits.entityIdLength),
    });

    expect(
      growthCareerSkillRequirementSchema.parse(input),
    ).toEqual(input);
  });

  it("allows omitted notes", () => {
    expect(
      growthCareerSkillRequirementSchema.parse(
        requirement(),
      ),
    ).not.toHaveProperty("notes");
  });

  it("allows empty notes", () => {
    expect(
      growthCareerSkillRequirementSchema.parse(
        requirement({ notes: "" }),
      ).notes,
    ).toBe("");
  });

  it("trims requirement notes", () => {
    expect(
      growthCareerSkillRequirementSchema.parse(
        requirement({
          notes: "  Example requirement  ",
        }),
      ).notes,
    ).toBe("Example requirement");
  });

  it("accepts maximum-length notes", () => {
    const notes = "a".repeat(limits.notesLength);

    expect(
      growthCareerSkillRequirementSchema.parse(
        requirement({ notes }),
      ).notes,
    ).toBe(notes);
  });

  it.each([
    "a".repeat(limits.notesLength + 1),
    null,
    123,
    true,
    {},
    [],
  ])("rejects invalid requirement notes %j", (notes) => {
    expect(
      growthCareerSkillRequirementSchema.safeParse({
        ...requirement(),
        notes,
      }).success,
    ).toBe(false);
  });

  it.each([
    "skillId",
    "requiredProficiency",
  ] as const)(
    "rejects missing required field %s",
    (field) => {
      const input: Record<string, unknown> = {
        ...requirement(),
      };

      delete input[field];

      expect(
        growthCareerSkillRequirementSchema.safeParse(input)
          .success,
      ).toBe(false);
    },
  );

  const unexpectedFields = [
    ["id", "requirement-1"],
    ["userId", "user-1"],
    ["roleId", "role-1"],
    ["title", "TypeScript"],
    ["skillTitle", "TypeScript"],
    ["currentProficiency", 2],
    ["targetProficiency", 4],
    ["gap", 1],
    ["skillGap", 1],
    ["isSatisfied", false],
    ["archivedAt", ARCHIVED_AT],
    ["version", 1],
    ["unexpected", true],
  ] as const;

  it.each(unexpectedFields)(
    "rejects unexpected requirement field %s",
    (field, value) => {
      expect(
        growthCareerSkillRequirementSchema.safeParse({
          ...requirement(),
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    null,
    undefined,
    "",
    123,
    true,
    [],
    {},
  ])("rejects malformed requirement %j", (value) => {
    expect(
      growthCareerSkillRequirementSchema.safeParse(value)
        .success,
    ).toBe(false);
  });
});

/* =========================================================
   Skill requirement arrays
========================================================= */

describe("Career skill requirement arrays", () => {
  it("accepts an empty requirement array", () => {
    expect(
      growthCareerSkillRequirementsSchema.parse([]),
    ).toEqual([]);
  });

  it("accepts maximum requirement capacity", () => {
    const input = requirements(limits.associationCount);

    expect(
      growthCareerSkillRequirementsSchema.parse(input),
    ).toEqual(input);
  });

  it("rejects excessive requirement capacity", () => {
    expect(
      growthCareerSkillRequirementsSchema.safeParse(
        requirements(limits.associationCount + 1),
      ).success,
    ).toBe(false);
  });

  it("preserves requirement ordering", () => {
    const input = [
      requirement({ skillId: "skill-z" }),
      requirement({ skillId: "skill-a" }),
      requirement({ skillId: "skill-m" }),
    ];

    expect(
      growthCareerSkillRequirementsSchema.parse(input),
    ).toEqual(input);
  });

  it("permits different skills with equal proficiency", () => {
    const input = [
      requirement({
        skillId: "skill-1",
        requiredProficiency: 4,
      }),
      requirement({
        skillId: "skill-2",
        requiredProficiency: 4,
      }),
    ];

    expect(
      growthCareerSkillRequirementsSchema.parse(input),
    ).toEqual(input);
  });

  const proficiencyPairs =
    GROWTH_ASSESSED_PROFICIENCY_LEVELS.flatMap(
      (first) =>
        GROWTH_ASSESSED_PROFICIENCY_LEVELS.map(
          (second) => ({ first, second }),
        ),
    );

  it.each(proficiencyPairs)(
    "rejects duplicate skills with proficiency $first/$second",
    ({ first, second }) => {
      expect(
        growthCareerSkillRequirementsSchema.safeParse([
          requirement({
            requiredProficiency: first,
          }),
          requirement({
            requiredProficiency: second,
          }),
        ]).success,
      ).toBe(false);
    },
  );

  it("rejects duplicate skills with different notes", () => {
    expect(
      growthCareerSkillRequirementsSchema.safeParse([
        requirement({ notes: "First" }),
        requirement({ notes: "Second" }),
      ]).success,
    ).toBe(false);
  });

  it("rejects nonadjacent duplicate skills", () => {
    expect(
      growthCareerSkillRequirementsSchema.safeParse([
        requirement({ skillId: "skill-1" }),
        requirement({ skillId: "skill-2" }),
        requirement({ skillId: "skill-1" }),
      ]).success,
    ).toBe(false);
  });

  it("reports every subsequent duplicate index", () => {
    const result =
      growthCareerSkillRequirementsSchema.safeParse([
        requirement({ skillId: "skill-1" }),
        requirement({ skillId: "skill-2" }),
        requirement({ skillId: "skill-1" }),
        requirement({ skillId: "skill-2" }),
        requirement({ skillId: "skill-1" }),
      ]);

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(
        result.error.issues.map(
          (issue) => issue.path,
        ),
      ).toEqual([
        [2, "skillId"],
        [3, "skillId"],
        [4, "skillId"],
      ]);
    }
  });

  it.each(
    Array.from(
      { length: limits.associationCount - 1 },
      (_, index) => index + 1,
    ),
  )("rejects a duplicate at array index %s", (index) => {
    const input = requirements(limits.associationCount);

    input[index] = requirement({
      skillId: input[0].skillId,
    });

    expect(
      growthCareerSkillRequirementsSchema.safeParse(input)
        .success,
    ).toBe(false);
  });

  it.each([
    null,
    undefined,
    "",
    123,
    true,
    {},
    [null],
    [undefined],
    ["skill-1"],
    [123],
    [[]],
    [{}],
    [{ skillId: "skill-1" }],
    [{ requiredProficiency: 3 }],
    [{ skillId: "skill-1", requiredProficiency: 0 }],
  ])("rejects malformed requirement array %j", (value) => {
    expect(
      growthCareerSkillRequirementsSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("does not mutate requirement arrays or their entries", () => {
    const input = requirements(3);
    const original = structuredClone(input);

    input.forEach((entry) => Object.freeze(entry));
    Object.freeze(input);

    expect(
      growthCareerSkillRequirementsSchema.parse(input),
    ).toEqual(original);

    expect(input).toEqual(original);
  });
});

/* =========================================================
   Direction association primitives
========================================================= */

describe("Career role direction association primitives", () => {
  it("accepts empty direction associations", () => {
    expect(
      growthCareerDirectionIdsSchema.parse([]),
    ).toEqual([]);
  });

  it("accepts maximum direction associations", () => {
    const input = identifiers(
      "direction",
      limits.associationCount,
    );

    expect(
      growthCareerDirectionIdsSchema.parse(input),
    ).toEqual(input);
  });

  it("rejects excessive direction associations", () => {
    expect(
      growthCareerDirectionIdsSchema.safeParse(
        identifiers(
          "direction",
          limits.associationCount + 1,
        ),
      ).success,
    ).toBe(false);
  });

  it.each([
    null,
    undefined,
    "",
    "direction-1",
    123,
    true,
    {},
    [null],
    [123],
    [true],
    [{}],
    [[]],
    [""],
    [" "],
    ["."],
    [".."],
    ["invalid/id"],
    [" leading"],
    ["trailing "],
    ["__reserved__"],
    ["control\u0000character"],
    ["a".repeat(limits.entityIdLength + 1)],
    ["direction-1", "direction-1"],
  ])("rejects invalid direction associations %j", (value) => {
    expect(
      growthCareerDirectionIdsSchema.safeParse(value)
        .success,
    ).toBe(false);
  });
});

/* =========================================================
   Valid career role documents
========================================================= */

describe("Career role document validation", () => {
  it("accepts a minimal role", () => {
    const input = role();

    expect(
      growthCareerRoleSchema.parse(input),
    ).toEqual(input);
  });

  it("accepts a fully populated role", () => {
    const input = role({
      description: "Develop production applications.",
      responsibilities: "Build and maintain software.",
      qualifications: "Strong TypeScript knowledge.",
      notes: "Review requirements quarterly.",
      favorite: true,
      organization: {
        kind: "subcategory",
        id: "subcategory-1",
      },
      tagIds: ["tag-1", "tag-2"],
      directionIds: ["direction-1", "direction-2"],
      skillRequirements: [
        requirement({
          skillId: "typescript",
          requiredProficiency: 4,
          notes: "Production experience.",
        }),
        requirement({
          skillId: "react",
          requiredProficiency: 3,
        }),
      ],
      archivedAt: ARCHIVED_AT,
      version: 8,
    });

    expect(
      growthCareerRoleSchema.parse(input),
    ).toEqual(input);
  });

  it("preserves direction association ordering", () => {
    const input = role({
      directionIds: [
        "direction-z",
        "direction-a",
        "direction-m",
      ],
    });

    expect(
      growthCareerRoleSchema.parse(input),
    ).toEqual(input);
  });

  it("accepts independent maximum association capacities", () => {
    const input = role({
      directionIds: identifiers(
        "direction",
        limits.associationCount,
      ),
      skillRequirements: requirements(
        limits.associationCount,
      ),
      tagIds: identifiers(
        "tag",
        limits.tagCount,
      ),
    });

    expect(
      growthCareerRoleSchema.parse(input),
    ).toEqual(input);
  });

  it("accepts unresolved but structurally valid references", () => {
    const input = role({
      directionIds: ["missing-direction"],
      skillRequirements: [
        requirement({
          skillId: "missing-skill",
        }),
      ],
      tagIds: ["missing-tag"],
      organization: {
        kind: "category",
        id: "missing-category",
      },
    });

    expect(
      growthCareerRoleSchema.parse(input),
    ).toEqual(input);
  });

  it("permits equal identifiers across different collections", () => {
    const input = role({
      id: "shared-id",
      directionIds: ["shared-id"],
      skillRequirements: [
        requirement({
          skillId: "shared-id",
        }),
      ],
      tagIds: ["shared-id"],
      organization: {
        kind: "domain",
        id: "shared-id",
      },
    });

    expect(
      growthCareerRoleSchema.parse(input),
    ).toEqual(input);
  });

  it("does not mutate a role or its nested associations", () => {
    const input = role({
      directionIds: ["direction-1"],
      skillRequirements: requirements(3),
      tagIds: ["tag-1"],
      organization: {
        kind: "domain",
        id: "domain-1",
      },
    });

    const original = structuredClone(input);

    input.skillRequirements.forEach(
      (entry) => Object.freeze(entry),
    );

    Object.freeze(input.skillRequirements);
    Object.freeze(input.directionIds);
    Object.freeze(input.tagIds);
    Object.freeze(input.organization);
    Object.freeze(input);

    expect(
      growthCareerRoleSchema.parse(input),
    ).toEqual(original);

    expect(input).toEqual(original);
  });
});

/* =========================================================
   Required role fields
========================================================= */

describe("Career role required fields", () => {
  const fields = [
    "id",
    "userId",
    "schemaVersion",
    "version",
    "createdAt",
    "updatedAt",
    "title",
    "normalizedTitle",
    "favorite",
    "tagIds",
    "directionIds",
    "skillRequirements",
  ] as const;

  it.each(fields)(
    "rejects missing %s",
    (field) => {
      const input: Record<string, unknown> = {
        ...role(),
      };

      delete input[field];

      expect(
        growthCareerRoleSchema.safeParse(input).success,
      ).toBe(false);
    },
  );

  it.each(fields)(
    "rejects undefined %s",
    (field) => {
      expect(
        growthCareerRoleSchema.safeParse({
          ...role(),
          [field]: undefined,
        }).success,
      ).toBe(false);
    },
  );

  it.each(fields)(
    "rejects null %s",
    (field) => {
      expect(
        growthCareerRoleSchema.safeParse({
          ...role(),
          [field]: null,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Optional role fields
========================================================= */

describe("Career role optional fields", () => {
  const fields = [
    "description",
    "notes",
    "responsibilities",
    "qualifications",
    "organization",
    "archivedAt",
  ] as const;

  it.each(fields)(
    "allows omitted %s",
    (field) => {
      expect(
        growthCareerRoleSchema.parse(role()),
      ).not.toHaveProperty(field);
    },
  );

  it.each(fields)(
    "rejects null %s",
    (field) => {
      expect(
        growthCareerRoleSchema.safeParse({
          ...role(),
          [field]: null,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Role text fields
========================================================= */

describe("Career role text validation", () => {
  const fields = [
    {
      field: "description",
      maximum: limits.descriptionLength,
    },
    {
      field: "notes",
      maximum: limits.notesLength,
    },
    {
      field: "responsibilities",
      maximum: limits.notesLength,
    },
    {
      field: "qualifications",
      maximum: limits.notesLength,
    },
  ] as const;

  it.each(fields)(
    "accepts maximum-length $field",
    ({ field, maximum }) => {
      const value = "a".repeat(maximum);

      expect(
        growthCareerRoleSchema.parse({
          ...role(),
          [field]: value,
        })[field],
      ).toBe(value);
    },
  );

  it.each(fields)(
    "rejects oversized $field",
    ({ field, maximum }) => {
      expect(
        growthCareerRoleSchema.safeParse({
          ...role(),
          [field]: "a".repeat(maximum + 1),
        }).success,
      ).toBe(false);
    },
  );

  it.each(fields)(
    "trims $field",
    ({ field }) => {
      expect(
        growthCareerRoleSchema.parse({
          ...role(),
          [field]: "  Example text  ",
        })[field],
      ).toBe("Example text");
    },
  );

  it.each(fields)(
    "accepts empty $field",
    ({ field }) => {
      expect(
        growthCareerRoleSchema.parse({
          ...role(),
          [field]: "",
        })[field],
      ).toBe("");
    },
  );

  const invalidCases = fields.flatMap(
    ({ field }) =>
      [123, true, {}, [], null].map(
        (value) => ({ field, value }),
      ),
  );

  it.each(invalidCases)(
    "rejects invalid $field: $value",
    ({ field, value }) => {
      expect(
        growthCareerRoleSchema.safeParse({
          ...role(),
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Inherited planning integrity
========================================================= */

describe("Career role inherited planning integrity", () => {
  it.each([
    "Full-Stack Developer",
    "CYBERSECURITY ANALYST",
    "Développeur Logiciel",
    "Cafe\u0301 Manager",
    "软件工程师",
    "a".repeat(limits.titleLength),
  ])("accepts normalized title pair %s", (title) => {
    const input = role({
      title,
      normalizedTitle: normalizeGrowthText(title),
    });

    expect(
      growthCareerRoleSchema.parse(input),
    ).toEqual(input);
  });

  it("trims surrounding title whitespace", () => {
    expect(
      growthCareerRoleSchema.parse(
        role({
          title: "  Full-Stack Developer  ",
        }),
      ).title,
    ).toBe("Full-Stack Developer");
  });

  it.each([
    "",
    " ",
    "\n\t",
    "a".repeat(limits.titleLength + 1),
    123,
    true,
    {},
    [],
  ])("rejects invalid title %j", (title) => {
    expect(
      growthCareerRoleSchema.safeParse({
        ...role(),
        title,
      }).success,
    ).toBe(false);
  });

  it.each([
    "",
    "different title",
    "Full-Stack Developer",
    " full-stack developer",
    "full-stack developer ",
    123,
    true,
    {},
  ])("rejects inconsistent normalized title %j", (normalizedTitle) => {
    expect(
      growthCareerRoleSchema.safeParse({
        ...role(),
        normalizedTitle,
      }).success,
    ).toBe(false);
  });

  it.each([
    true,
    false,
  ])("preserves favorite value %s", (favorite) => {
    expect(
      growthCareerRoleSchema.parse(
        role({ favorite }),
      ).favorite,
    ).toBe(favorite);
  });

  it.each([
    0,
    1,
    "true",
    "false",
    null,
    {},
    [],
  ])("rejects nonboolean favorite %j", (favorite) => {
    expect(
      growthCareerRoleSchema.safeParse({
        ...role(),
        favorite,
      }).success,
    ).toBe(false);
  });

  it.each([
    "domain",
    "category",
    "subcategory",
  ] as const)(
    "accepts organization kind %s",
    (kind) => {
      const organization = {
        kind,
        id: "organization-1",
      };

      expect(
        growthCareerRoleSchema.parse(
          role({ organization }),
        ).organization,
      ).toEqual(organization);
    },
  );

  const invalidMetadata = [
    ["id", ""],
    ["id", "invalid/id"],
    ["userId", ""],
    ["userId", "invalid/id"],
    ["schemaVersion", GROWTH_SCHEMA_VERSION + 1],
    ["schemaVersion", String(GROWTH_SCHEMA_VERSION)],
    ["version", 0],
    ["version", -1],
    ["version", 1.5],
    ["version", limits.maximumVersion + 1],
    ["version", "1"],
    ["tagIds", ["tag-1", "tag-1"]],
    ["tagIds", identifiers("tag", limits.tagCount + 1)],
    ["tagIds", ["invalid/id"]],
    ["organization", { kind: "tag", id: "tag-1" }],
    ["organization", { kind: "domain", id: "" }],
    [
      "organization",
      {
        kind: "domain",
        id: "domain-1",
        userId: "another-user",
      },
    ],
  ] as const;

  it.each(invalidMetadata)(
    "rejects invalid inherited metadata %s",
    (field, value) => {
      expect(
        growthCareerRoleSchema.safeParse({
          ...role(),
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Timestamp integrity
========================================================= */

describe("Career role timestamp integrity", () => {
  it("accepts equal creation and update timestamps", () => {
    expect(
      growthCareerRoleSchema.safeParse(
        role({ updatedAt: CREATED_AT }),
      ).success,
    ).toBe(true);
  });

  it("rejects updates before creation", () => {
    expect(
      growthCareerRoleSchema.safeParse(
        role({
          updatedAt: "2026-12-17T07:59:59.999Z",
        }),
      ).success,
    ).toBe(false);
  });

  it.each([
    CREATED_AT,
    ARCHIVED_AT,
    UPDATED_AT,
  ])("accepts archive timestamp %s", (archivedAt) => {
    expect(
      growthCareerRoleSchema.safeParse(
        role({ archivedAt }),
      ).success,
    ).toBe(true);
  });

  it.each([
    "2026-12-17T07:59:59.999Z",
    "2026-12-17T10:00:00.001Z",
  ])("rejects archive timestamp outside entity lifetime %s", (archivedAt) => {
    expect(
      growthCareerRoleSchema.safeParse(
        role({ archivedAt }),
      ).success,
    ).toBe(false);
  });

  const invalidTimestamps = [
    "",
    "2026-12-17",
    "2026-12-17T08:00:00Z",
    "2026-12-17T08:00:00.000+00:00",
    "2026-12-17T08:00:00.000",
    "2026-02-30T08:00:00.000Z",
    "invalid",
    null,
    123,
    {},
    [],
  ];

  const cases = [
    "createdAt",
    "updatedAt",
    "archivedAt",
  ].flatMap(
    (field) =>
      invalidTimestamps.map(
        (value) => ({ field, value }),
      ),
  );

  it.each(cases)(
    "rejects invalid $field: $value",
    ({ field, value }) => {
      expect(
        growthCareerRoleSchema.safeParse({
          ...role(),
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Nested association integrity
========================================================= */

describe("Career role nested association integrity", () => {
  it("rejects duplicate direction associations", () => {
    expect(
      growthCareerRoleSchema.safeParse(
        role({
          directionIds: [
            "direction-1",
            "direction-1",
          ],
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects excessive direction associations", () => {
    expect(
      growthCareerRoleSchema.safeParse(
        role({
          directionIds: identifiers(
            "direction",
            limits.associationCount + 1,
          ),
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects excessive skill requirements", () => {
    expect(
      growthCareerRoleSchema.safeParse(
        role({
          skillRequirements: requirements(
            limits.associationCount + 1,
          ),
        }),
      ).success,
    ).toBe(false);
  });

  it("reports duplicate requirements at the nested field", () => {
    const result =
      growthCareerRoleSchema.safeParse(
        role({
          skillRequirements: [
            requirement(),
            requirement({
              requiredProficiency: 5,
            }),
          ],
        }),
      );

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(
        result.error.issues.map(
          (issue) => issue.path,
        ),
      ).toContainEqual([
        "skillRequirements",
        1,
        "skillId",
      ]);
    }
  });

  it("reports invalid proficiency at the nested field", () => {
    const result =
      growthCareerRoleSchema.safeParse({
        ...role(),
        skillRequirements: [
          {
            skillId: "skill-1",
            requiredProficiency: 0,
          },
        ],
      });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(
        result.error.issues.map(
          (issue) => issue.path,
        ),
      ).toContainEqual([
        "skillRequirements",
        0,
        "requiredProficiency",
      ]);
    }
  });

  it("rejects unexpected fields within nested requirements", () => {
    expect(
      growthCareerRoleSchema.safeParse({
        ...role(),
        skillRequirements: [
          {
            ...requirement(),
            currentProficiency: 2,
            skillGap: 1,
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("permits associations on archived roles", () => {
    const input = role({
      archivedAt: ARCHIVED_AT,
      directionIds: ["direction-1"],
      skillRequirements: requirements(3),
    });

    expect(
      growthCareerRoleSchema.parse(input),
    ).toEqual(input);
  });
});

/* =========================================================
   Strict role document boundaries
========================================================= */

describe("Career role strict document boundaries", () => {
  const unexpectedFields = [
    ["unexpected", true],
    ["ownerId", "another-user"],
    ["entityId", "entity-1"],
    ["expectedVersion", 1],
    ["operationId", "operation-1"],
    ["operationType", "career.createRole"],
    ["isArchived", false],
    ["archived", false],
    ["deletedAt", UPDATED_AT],
    ["status", "exploring"],
    ["motivation", "Example"],
    ["desiredOutcome", "Example"],
    ["targetDate", "2028-01-01"],
    ["skillIds", []],
    ["pathIds", []],
    ["roleIds", []],
    ["currentProficiency", 2],
    ["skillGaps", []],
    ["readiness", 50],
    ["readinessBasisPoints", 5000],
    ["progressBasisPoints", 5000],
    ["currentRevisionId", "revision-1"],
    ["revisionNumber", 1],
    ["organizationName", "Company"],
    ["experienceType", "employment"],
    ["startDate", { precision: "year", value: "2024" }],
    ["endDate", { precision: "year", value: "2026" }],
    ["isCurrent", true],
    ["salary", 50000],
    ["currency", "EUR"],
    ["companyId", "company-1"],
    ["applicationId", "application-1"],
  ] as const;

  it.each(unexpectedFields)(
    "rejects unexpected role field %s",
    (field, value) => {
      expect(
        growthCareerRoleSchema.safeParse({
          ...role(),
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    null,
    undefined,
    "",
    123,
    true,
    [],
    {},
  ])("rejects malformed role document %j", (value) => {
    expect(
      growthCareerRoleSchema.safeParse(value).success,
    ).toBe(false);
  });

  it("does not silently supply missing creation defaults", () => {
    expect(
      growthCareerRoleSchema.safeParse({
        id: "career-role-1",
        userId: "user-1",
        title: "Full-Stack Developer",
      }).success,
    ).toBe(false);
  });
});
