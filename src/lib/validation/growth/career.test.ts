import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import type {
  GrowthCareerDirection,
  GrowthCareerPlanningEntity,
} from "@/types/growth/career";

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GROWTH_CAREER_DIRECTION_STATUSES,
} from "@/types/growth/lifecycle";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import {
  growthCareerPlanningEntitySchema,
  growthCareerDirectionSchema,
  growthCareerDirectionStatusSchema,
  growthCareerSkillIdsSchema,
  growthCareerPathIdsSchema,
} from "./career";

/* =========================================================
   Fixtures
========================================================= */

const CREATED_AT = "2026-12-17T08:00:00.000Z";
const UPDATED_AT = "2026-12-17T10:00:00.000Z";
const ARCHIVED_AT = "2026-12-17T09:00:00.000Z";

const limits = GROWTH_VALIDATION_LIMITS;

function planningEntity(
  overrides: Partial<GrowthCareerPlanningEntity> = {},
): GrowthCareerPlanningEntity {
  return {
    id: "career-direction-1",
    userId: "user-1",
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 1,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    title: "Software Engineering",
    normalizedTitle: "software engineering",
    favorite: false,
    tagIds: [],
    ...overrides,
  };
}

function direction(
  overrides: Partial<GrowthCareerDirection> = {},
): GrowthCareerDirection {
  return {
    ...planningEntity(),
    status: "exploring",
    skillIds: [],
    pathIds: [],
    ...overrides,
  };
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

describe("Career document type compatibility", () => {
  it("matches the career planning entity contract", () => {
    expectTypeOf(
      growthCareerPlanningEntitySchema.parse(
        planningEntity(),
      ),
    ).toExtend<GrowthCareerPlanningEntity>();
  });

  it("matches the career direction contract", () => {
    expectTypeOf(
      growthCareerDirectionSchema.parse(direction()),
    ).toExtend<GrowthCareerDirection>();
  });

  it("accepts the declared career direction type at the current schema version", () => {
    type CurrentCareerDirection =
      GrowthCareerDirection & {
        schemaVersion: typeof GROWTH_SCHEMA_VERSION;
      };

    expectTypeOf<CurrentCareerDirection>()
      .toExtend<
        ReturnType<typeof growthCareerDirectionSchema.parse>
      >();
  });

  it("preserves the literal persisted schema version", () => {
    expectTypeOf<
      ReturnType<typeof growthCareerDirectionSchema.parse>["schemaVersion"]
    >().toEqualTypeOf<typeof GROWTH_SCHEMA_VERSION>();
  });
});

/* =========================================================
   Valid career planning documents
========================================================= */

describe("Career planning document validation", () => {
  it("accepts a minimal planning entity", () => {
    const input = planningEntity();

    expect(
      growthCareerPlanningEntitySchema.parse(input),
    ).toEqual(input);
  });

  it("accepts a fully populated planning entity", () => {
    const input = planningEntity({
      description: "Professional development.",
      notes: "Review progress monthly.",
      favorite: true,
      organization: {
        kind: "category",
        id: "category-1",
      },
      tagIds: ["tag-1", "tag-2"],
      archivedAt: ARCHIVED_AT,
      version: 5,
    });

    expect(
      growthCareerPlanningEntitySchema.parse(input),
    ).toEqual(input);
  });

  it("rejects direction-specific fields on the base schema", () => {
    expect(
      growthCareerPlanningEntitySchema.safeParse(
        direction(),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Valid career direction documents
========================================================= */

describe("Career direction document validation", () => {
  it("accepts a minimal direction", () => {
    const input = direction();

    expect(
      growthCareerDirectionSchema.parse(input),
    ).toEqual(input);
  });

  it("accepts a fully populated direction", () => {
    const input = direction({
      description: "Build a sustainable technical career.",
      motivation: "Solve meaningful problems.",
      desiredOutcome: "Become a senior engineer.",
      notes: "Review quarterly.",
      status: "pursuing",
      skillIds: ["skill-1", "skill-2"],
      pathIds: ["path-1", "path-2"],
      targetDate: "2028-12-31",
      favorite: true,
      organization: {
        kind: "subcategory",
        id: "subcategory-1",
      },
      tagIds: ["tag-1", "tag-2"],
      archivedAt: ARCHIVED_AT,
      version: 8,
    });

    expect(
      growthCareerDirectionSchema.parse(input),
    ).toEqual(input);
  });

  it("preserves association ordering", () => {
    const input = direction({
      skillIds: ["skill-z", "skill-a", "skill-m"],
      pathIds: ["path-3", "path-1", "path-2"],
      tagIds: ["tag-2", "tag-1"],
    });

    expect(
      growthCareerDirectionSchema.parse(input),
    ).toEqual(input);
  });

  it("does not mutate the supplied document", () => {
    const input = direction({
      skillIds: ["skill-1"],
      pathIds: ["path-1"],
      tagIds: ["tag-1"],
    });

    const original = structuredClone(input);

    Object.freeze(input.skillIds);
    Object.freeze(input.pathIds);
    Object.freeze(input.tagIds);
    Object.freeze(input);

    expect(
      growthCareerDirectionSchema.parse(input),
    ).toEqual(original);

    expect(input).toEqual(original);
  });
});

/* =========================================================
   Required stored fields
========================================================= */

describe("Career direction required fields", () => {
  const requiredFields = [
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
    "status",
    "skillIds",
    "pathIds",
  ] as const;

  it.each(requiredFields)(
    "rejects missing %s",
    (field) => {
      const input: Record<string, unknown> = {
        ...direction(),
      };

      delete input[field];

      expect(
        growthCareerDirectionSchema.safeParse(input).success,
      ).toBe(false);
    },
  );

  it.each(requiredFields)(
    "rejects undefined %s",
    (field) => {
      expect(
        growthCareerDirectionSchema.safeParse({
          ...direction(),
          [field]: undefined,
        }).success,
      ).toBe(false);
    },
  );

  it.each(requiredFields)(
    "rejects null %s",
    (field) => {
      expect(
        growthCareerDirectionSchema.safeParse({
          ...direction(),
          [field]: null,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Optional stored fields
========================================================= */

describe("Career direction optional fields", () => {
  const optionalFields = [
    "description",
    "motivation",
    "desiredOutcome",
    "notes",
    "organization",
    "targetDate",
    "archivedAt",
  ] as const;

  it.each(optionalFields)(
    "allows omitted %s",
    (field) => {
      const parsed =
        growthCareerDirectionSchema.parse(direction());

      expect(parsed).not.toHaveProperty(field);
    },
  );

  it.each(optionalFields)(
    "rejects null %s",
    (field) => {
      expect(
        growthCareerDirectionSchema.safeParse({
          ...direction(),
          [field]: null,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Entity identity
========================================================= */

describe("Career direction identity validation", () => {
  const invalidIdentifiers = [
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
    {},
    [],
  ];

  const cases = ["id", "userId"].flatMap(
    (field) =>
      invalidIdentifiers.map((value) => ({
        field,
        value,
      })),
  );

  it.each(cases)(
    "rejects invalid $field: $value",
    ({ field, value }) => {
      expect(
        growthCareerDirectionSchema.safeParse({
          ...direction(),
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );

  it("accepts maximum-length identifiers", () => {
    expect(
      growthCareerDirectionSchema.safeParse(
        direction({
          id: "a".repeat(limits.entityIdLength),
          userId: "b".repeat(limits.entityIdLength),
        }),
      ).success,
    ).toBe(true);
  });
});

/* =========================================================
   Schema and entity versions
========================================================= */

describe("Career direction version validation", () => {
  it.each([
    0,
    -1,
    1.5,
    "1",
    true,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    limits.maximumVersion + 1,
  ])("rejects invalid entity version %j", (version) => {
    expect(
      growthCareerDirectionSchema.safeParse({
        ...direction(),
        version,
      }).success,
    ).toBe(false);
  });

  it.each([
    1,
    2,
    100,
    limits.maximumVersion,
  ])("accepts entity version %s", (version) => {
    expect(
      growthCareerDirectionSchema.safeParse(
        direction({ version }),
      ).success,
    ).toBe(true);
  });

  it.each([
    0,
    -1,
    GROWTH_SCHEMA_VERSION + 1,
    String(GROWTH_SCHEMA_VERSION),
    true,
  ])("rejects unsupported schema version %j", (schemaVersion) => {
    expect(
      growthCareerDirectionSchema.safeParse({
        ...direction(),
        schemaVersion,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Title and normalized title integrity
========================================================= */

describe("Career direction title validation", () => {
  it.each([
    "Software Engineering",
    "CYBERSECURITY",
    "Développement Professionnel",
    "Zhvillim Profesional",
    "Cafe\u0301 Management",
    "Software & Design",
    "软件工程",
    "a".repeat(limits.titleLength),
  ])("accepts normalized title pair %s", (title) => {
    const input = direction({
      title,
      normalizedTitle: normalizeGrowthText(title),
    });

    expect(
      growthCareerDirectionSchema.parse(input),
    ).toEqual(input);
  });

  it("trims surrounding title whitespace", () => {
    const parsed =
      growthCareerDirectionSchema.parse(
        direction({
          title: "  Software Engineering  ",
        }),
      );

    expect(parsed.title).toBe("Software Engineering");

    expect(parsed.normalizedTitle).toBe(
      "software engineering",
    );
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
      growthCareerDirectionSchema.safeParse({
        ...direction(),
        title,
      }).success,
    ).toBe(false);
  });

  it.each([
    "",
    "unrelated title",
    "Software Engineering",
    " software engineering",
    "software engineering ",
    "software  engineering",
    "a".repeat(limits.titleLength * 4 + 1),
    123,
    true,
    {},
  ])("rejects inconsistent normalized title %j", (normalizedTitle) => {
    expect(
      growthCareerDirectionSchema.safeParse({
        ...direction(),
        normalizedTitle,
      }).success,
    ).toBe(false);
  });

  it("reports normalized title inconsistency at its field", () => {
    const result =
      growthCareerDirectionSchema.safeParse(
        direction({
          normalizedTitle: "different title",
        }),
      );

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(
        result.error.issues.some(
          (issue) =>
            issue.path.join(".") === "normalizedTitle",
        ),
      ).toBe(true);
    }
  });
});

/* =========================================================
   Optional text fields
========================================================= */

describe("Career direction optional text validation", () => {
  const textFields = [
    {
      field: "description",
      maximum: limits.descriptionLength,
    },
    {
      field: "desiredOutcome",
      maximum: limits.descriptionLength,
    },
    {
      field: "motivation",
      maximum: limits.notesLength,
    },
    {
      field: "notes",
      maximum: limits.notesLength,
    },
  ] as const;

  it.each(textFields)(
    "accepts maximum-length $field",
    ({ field, maximum }) => {
      const value = "a".repeat(maximum);

      const parsed =
        growthCareerDirectionSchema.parse({
          ...direction(),
          [field]: value,
        });

      expect(parsed[field]).toBe(value);
    },
  );

  it.each(textFields)(
    "rejects oversized $field",
    ({ field, maximum }) => {
      expect(
        growthCareerDirectionSchema.safeParse({
          ...direction(),
          [field]: "a".repeat(maximum + 1),
        }).success,
      ).toBe(false);
    },
  );

  it.each(textFields)(
    "trims $field",
    ({ field }) => {
      const parsed =
        growthCareerDirectionSchema.parse({
          ...direction(),
          [field]: "  Example text  ",
        });

      expect(parsed[field]).toBe("Example text");
    },
  );

  it.each(textFields)(
    "accepts empty $field",
    ({ field }) => {
      const parsed =
        growthCareerDirectionSchema.parse({
          ...direction(),
          [field]: "",
        });

      expect(parsed[field]).toBe("");
    },
  );

  const invalidCases = textFields.flatMap(
    ({ field }) =>
      [123, true, {}, [], null].map(
        (value) => ({ field, value }),
      ),
  );

  it.each(invalidCases)(
    "rejects invalid $field: $value",
    ({ field, value }) => {
      expect(
        growthCareerDirectionSchema.safeParse({
          ...direction(),
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Lifecycle validation
========================================================= */

describe("Career direction lifecycle validation", () => {
  it.each(GROWTH_CAREER_DIRECTION_STATUSES)(
    "accepts status %s",
    (status) => {
      expect(
        growthCareerDirectionStatusSchema.parse(status),
      ).toBe(status);
    },
  );

  it.each(GROWTH_CAREER_DIRECTION_STATUSES)(
    "accepts active direction with status %s",
    (status) => {
      expect(
        growthCareerDirectionSchema.safeParse(
          direction({ status }),
        ).success,
      ).toBe(true);
    },
  );

  it.each(GROWTH_CAREER_DIRECTION_STATUSES)(
    "accepts archived direction with status %s",
    (status) => {
      const parsed =
        growthCareerDirectionSchema.parse(
          direction({
            status,
            archivedAt: ARCHIVED_AT,
          }),
        );

      expect(parsed.status).toBe(status);
      expect(parsed.archivedAt).toBe(ARCHIVED_AT);
    },
  );

  it.each([
    "",
    "planned",
    "active",
    "paused",
    "completed",
    "abandoned",
    "archived",
    "recorded",
    "voided",
    "EXPLORING",
    " exploring",
    "exploring ",
    null,
    undefined,
    0,
    true,
    {},
  ])("rejects invalid direction status %j", (status) => {
    expect(
      growthCareerDirectionStatusSchema.safeParse(status)
        .success,
    ).toBe(false);

    expect(
      growthCareerDirectionSchema.safeParse({
        ...direction(),
        status,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Favorite validation
========================================================= */

describe("Career direction favorite validation", () => {
  it.each([true, false])(
    "preserves favorite value %s",
    (favorite) => {
      expect(
        growthCareerDirectionSchema.parse(
          direction({ favorite }),
        ).favorite,
      ).toBe(favorite);
    },
  );

  it.each([
    0,
    1,
    "true",
    "false",
    "",
    null,
    {},
    [],
  ])("rejects nonboolean favorite %j", (favorite) => {
    expect(
      growthCareerDirectionSchema.safeParse({
        ...direction(),
        favorite,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Association primitive validation
========================================================= */

describe("Career association primitives", () => {
  const schemas = [
    {
      name: "skill",
      schema: growthCareerSkillIdsSchema,
    },
    {
      name: "path",
      schema: growthCareerPathIdsSchema,
    },
  ];

  it.each(schemas)(
    "accepts empty $name associations",
    ({ schema }) => {
      expect(schema.parse([])).toEqual([]);
    },
  );

  it.each(schemas)(
    "accepts maximum $name associations",
    ({ schema, name }) => {
      const ids = identifiers(
        name,
        limits.associationCount,
      );

      expect(schema.parse(ids)).toEqual(ids);
    },
  );

  it.each(schemas)(
    "rejects excessive $name associations",
    ({ schema, name }) => {
      expect(
        schema.safeParse(
          identifiers(
            name,
            limits.associationCount + 1,
          ),
        ).success,
      ).toBe(false);
    },
  );

  it.each(schemas)(
    "rejects duplicate $name associations",
    ({ schema }) => {
      expect(
        schema.safeParse(["same-id", "same-id"]).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Document association validation
========================================================= */

describe("Career direction association validation", () => {
  const associationFields = [
    {
      field: "skillIds",
      maximum: limits.associationCount,
    },
    {
      field: "pathIds",
      maximum: limits.associationCount,
    },
    {
      field: "tagIds",
      maximum: limits.tagCount,
    },
  ] as const;

  it.each(associationFields)(
    "accepts maximum $field",
    ({ field, maximum }) => {
      const values = identifiers(field, maximum);

      const parsed =
        growthCareerDirectionSchema.parse({
          ...direction(),
          [field]: values,
        });

      expect(parsed[field]).toEqual(values);
    },
  );

  it.each(associationFields)(
    "rejects excessive $field",
    ({ field, maximum }) => {
      expect(
        growthCareerDirectionSchema.safeParse({
          ...direction(),
          [field]: identifiers(field, maximum + 1),
        }).success,
      ).toBe(false);
    },
  );

  const invalidValues = [
    null,
    undefined,
    {},
    "entity-1",
    123,
    [""],
    [" "],
    ["."],
    [".."],
    ["invalid/id"],
    [" leading"],
    ["trailing "],
    ["__reserved__"],
    ["control\u0000character"],
    ["duplicate", "duplicate"],
    ["valid", "duplicate", "duplicate"],
    ["a".repeat(limits.entityIdLength + 1)],
    [123],
    [null],
    [true],
    [{}],
    [["nested"]],
  ];

  const invalidCases = associationFields.flatMap(
    ({ field }) =>
      invalidValues.map(
        (value) => ({ field, value }),
      ),
  );

  it.each(invalidCases)(
    "rejects invalid $field: $value",
    ({ field, value }) => {
      expect(
        growthCareerDirectionSchema.safeParse({
          ...direction(),
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );

  it("accepts identical identifiers across collections", () => {
    const input = direction({
      id: "shared-id",
      skillIds: ["shared-id"],
      pathIds: ["shared-id"],
      tagIds: ["shared-id"],
      organization: {
        kind: "domain",
        id: "shared-id",
      },
    });

    expect(
      growthCareerDirectionSchema.parse(input),
    ).toEqual(input);
  });

  it("accepts structurally valid unresolved references", () => {
    const input = direction({
      skillIds: ["missing-skill"],
      pathIds: ["missing-path"],
      tagIds: ["missing-tag"],
      organization: {
        kind: "category",
        id: "missing-category",
      },
    });

    expect(
      growthCareerDirectionSchema.parse(input),
    ).toEqual(input);
  });

  it("enforces each association limit independently", () => {
    const input = direction({
      skillIds: identifiers(
        "skill",
        limits.associationCount,
      ),
      pathIds: identifiers(
        "path",
        limits.associationCount,
      ),
      tagIds: identifiers(
        "tag",
        limits.tagCount,
      ),
    });

    expect(
      growthCareerDirectionSchema.parse(input),
    ).toEqual(input);
  });
});

/* =========================================================
   Organization reference validation
========================================================= */

describe("Career direction organization validation", () => {
  it.each([
    "domain",
    "category",
    "subcategory",
  ] as const)(
    "accepts %s references",
    (kind) => {
      const organization = {
        kind,
        id: "organization-1",
      };

      expect(
        growthCareerDirectionSchema.parse(
          direction({ organization }),
        ).organization,
      ).toEqual(organization);
    },
  );

  it.each([
    null,
    "",
    123,
    [],
    {},
    { kind: "domain" },
    { id: "organization-1" },
    { kind: "tag", id: "tag-1" },
    { kind: "skill", id: "skill-1" },
    { kind: "domain", id: "" },
    { kind: "category", id: "invalid/id" },
    { kind: "subcategory", id: null },
    {
      kind: "domain",
      id: "domain-1",
      userId: "another-user",
    },
    {
      kind: "category",
      id: "category-1",
      title: "Professional",
    },
    {
      kind: "subcategory",
      id: "subcategory-1",
      archivedAt: ARCHIVED_AT,
    },
  ])("rejects malformed organization %j", (organization) => {
    expect(
      growthCareerDirectionSchema.safeParse({
        ...direction(),
        organization,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Target date validation
========================================================= */

describe("Career direction target date validation", () => {
  it.each([
    "0001-01-01",
    "2000-02-29",
    "2020-01-01",
    "2024-02-29",
    "2026-12-17",
    "2028-12-31",
    "9999-12-31",
  ])("accepts target date %s", (targetDate) => {
    expect(
      growthCareerDirectionSchema.parse(
        direction({ targetDate }),
      ).targetDate,
    ).toBe(targetDate);
  });

  it.each([
    "",
    "0000-01-01",
    "1900-02-29",
    "2023-02-29",
    "2024-02-30",
    "2026-04-31",
    "2026-00-01",
    "2026-13-01",
    "2026-01-00",
    "2026-01-32",
    "2026",
    "2026-12",
    "2026-1-01",
    "2026/12/17",
    "2026-12-17T00:00:00.000Z",
    " 2026-12-17",
    "2026-12-17 ",
    "2026-12-17\n",
    null,
    20261217,
    {
      precision: "day",
      value: "2026-12-17",
    },
  ])("rejects invalid target date %j", (targetDate) => {
    expect(
      growthCareerDirectionSchema.safeParse({
        ...direction(),
        targetDate,
      }).success,
    ).toBe(false);
  });

  it.each(GROWTH_CAREER_DIRECTION_STATUSES)(
    "permits past target dates with status %s",
    (status) => {
      expect(
        growthCareerDirectionSchema.safeParse(
          direction({
            status,
            targetDate: "2020-01-01",
          }),
        ).success,
      ).toBe(true);
    },
  );
});

/* =========================================================
   Timestamp validation
========================================================= */

describe("Career direction timestamp integrity", () => {
  it("accepts equal creation and update timestamps", () => {
    expect(
      growthCareerDirectionSchema.safeParse(
        direction({
          updatedAt: CREATED_AT,
        }),
      ).success,
    ).toBe(true);
  });

  it("rejects updates before creation", () => {
    expect(
      growthCareerDirectionSchema.safeParse(
        direction({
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
      growthCareerDirectionSchema.safeParse(
        direction({ archivedAt }),
      ).success,
    ).toBe(true);
  });

  it.each([
    "2026-12-17T07:59:59.999Z",
    "2026-12-17T10:00:00.001Z",
  ])("rejects archive timestamp outside entity lifetime: %s", (archivedAt) => {
    expect(
      growthCareerDirectionSchema.safeParse(
        direction({ archivedAt }),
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

  const invalidCases = [
    "createdAt",
    "updatedAt",
    "archivedAt",
  ].flatMap(
    (field) =>
      invalidTimestamps.map(
        (value) => ({ field, value }),
      ),
  );

  it.each(invalidCases)(
    "rejects invalid $field: $value",
    ({ field, value }) => {
      expect(
        growthCareerDirectionSchema.safeParse({
          ...direction(),
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Strict document boundaries
========================================================= */

describe("Career direction strict document boundaries", () => {
  const unexpectedFields = [
    ["unexpected", true],
    ["ownerId", "another-user"],
    ["entityId", "entity-1"],
    ["expectedVersion", 1],
    ["operationId", "operation-1"],
    ["operationType", "career.createDirection"],
    ["isArchived", false],
    ["archived", false],
    ["deletedAt", UPDATED_AT],
    ["currentRevisionId", "revision-1"],
    ["revisionNumber", 1],
    ["roleIds", []],
    ["directionIds", []],
    ["skillRequirements", []],
    ["skillGaps", []],
    ["progressBasisPoints", 5000],
    ["responsibilities", "Example"],
    ["qualifications", "Example"],
    ["organizationName", "Company"],
    ["experienceType", "employment"],
    ["startDate", { precision: "year", value: "2024" }],
    ["endDate", { precision: "year", value: "2026" }],
    ["isCurrent", true],
    ["salary", 50000],
    ["currency", "EUR"],
    ["companyId", "company-1"],
    ["targetCompletionDate", "2028-01-01"],
  ] as const;

  it.each(unexpectedFields)(
    "rejects unexpected field %s",
    (field, value) => {
      expect(
        growthCareerDirectionSchema.safeParse({
          ...direction(),
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    null,
    undefined,
    "",
    "career direction",
    123,
    true,
    [],
    {},
  ])("rejects malformed document %j", (value) => {
    expect(
      growthCareerDirectionSchema.safeParse(value).success,
    ).toBe(false);
  });

  it("does not silently repair missing creation defaults", () => {
    expect(
      growthCareerDirectionSchema.safeParse({
        id: "career-direction-1",
        userId: "user-1",
        title: "Software Engineering",
      }).success,
    ).toBe(false);
  });
});
