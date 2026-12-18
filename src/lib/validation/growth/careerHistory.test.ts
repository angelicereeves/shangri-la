import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import type {
  GrowthCareerDate,
  GrowthCareerHistory,
  GrowthCareerHistorySnapshot,
  GrowthCareerHistoryRevision,
} from "@/types/growth/career";

import {
  GROWTH_CAREER_EXPERIENCE_TYPES,
} from "@/types/growth/career";

import {
  GROWTH_RECORD_STATUSES,
} from "@/types/growth/lifecycle";

import {
  GROWTH_REVISION_ACTIONS,
} from "@/types/growth/history";

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  growthCareerExperienceTypeSchema,
  growthCareerHistoryStatusSchema,
  growthCareerRoleIdsSchema,
  growthCareerHistorySnapshotSchema,
  growthCareerHistorySchema,
  growthCareerHistoryRevisionSchema,
} from "./career";

/* =========================================================
   Fixtures
========================================================= */

const CREATED_AT = "2026-12-17T08:00:00.000Z";
const UPDATED_AT = "2026-12-17T10:00:00.000Z";

const limits = GROWTH_VALIDATION_LIMITS;

function snapshot(
  overrides: Partial<GrowthCareerHistorySnapshot> = {},
): GrowthCareerHistorySnapshot {
  return {
    title: "Full-Stack Developer",
    experienceType: "employment",
    isCurrent: false,
    directionIds: [],
    roleIds: [],
    skillIds: [],
    tagIds: [],
    status: "recorded",
    ...overrides,
  };
}

function history(
  overrides: Partial<GrowthCareerHistory> = {},
): GrowthCareerHistory {
  return {
    ...snapshot(),
    id: "history-1",
    userId: "user-1",
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 1,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    currentRevisionId: "revision-1",
    revisionNumber: 1,
    ...overrides,
  };
}

function revision(
  overrides: Record<string, unknown> = {},
) {
  return {
    id: "revision-1",
    userId: "user-1",
    schemaVersion: GROWTH_SCHEMA_VERSION,
    entityType: "career-history",
    entityId: "history-1",
    operationId: "operation-1",
    recordedAt: CREATED_AT,
    action: "created",
    revisionNumber: 1,
    snapshot: snapshot(),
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

function year(value: string): GrowthCareerDate {
  return { precision: "year", value };
}

function month(value: string): GrowthCareerDate {
  return { precision: "month", value };
}

function day(value: string): GrowthCareerDate {
  return { precision: "day", value };
}

/* =========================================================
   Shared schema surfaces
========================================================= */

const surfaces = [
  {
    name: "snapshot",
    parse: (fields: Record<string, unknown>) =>
      growthCareerHistorySnapshotSchema.safeParse({
        ...snapshot(),
        ...fields,
      }),
  },
  {
    name: "current record",
    parse: (fields: Record<string, unknown>) =>
      growthCareerHistorySchema.safeParse({
        ...history(),
        ...fields,
      }),
  },
  {
    name: "revision snapshot",
    parse: (fields: Record<string, unknown>) =>
      growthCareerHistoryRevisionSchema.safeParse(
        revision({
          snapshot: {
            ...snapshot(),
            ...fields,
          },
        }),
      ),
  },
];

/* =========================================================
   Type compatibility
========================================================= */

describe("Career history type compatibility", () => {
  it("matches the snapshot contract", () => {
    expectTypeOf<
      ReturnType<typeof growthCareerHistorySnapshotSchema.parse>
    >().toExtend<GrowthCareerHistorySnapshot>();
  });

  it("accepts the declared snapshot type", () => {
    expectTypeOf<GrowthCareerHistorySnapshot>()
      .toExtend<
        ReturnType<typeof growthCareerHistorySnapshotSchema.parse>
      >();
  });

  it("matches the current record contract", () => {
    expectTypeOf<
      ReturnType<typeof growthCareerHistorySchema.parse>
    >().toExtend<GrowthCareerHistory>();
  });

  it("accepts the current-version history contract", () => {
    type CurrentHistory = GrowthCareerHistory & {
      schemaVersion: typeof GROWTH_SCHEMA_VERSION;
    };

    expectTypeOf<CurrentHistory>()
      .toExtend<
        ReturnType<typeof growthCareerHistorySchema.parse>
      >();
  });

  it("matches the immutable revision contract", () => {
    expectTypeOf<
      ReturnType<typeof growthCareerHistoryRevisionSchema.parse>
    >().toExtend<GrowthCareerHistoryRevision>();
  });

  it("accepts the current-version revision contract", () => {
    type CurrentRevision = GrowthCareerHistoryRevision & {
      schemaVersion: typeof GROWTH_SCHEMA_VERSION;
    };

    expectTypeOf<CurrentRevision>()
      .toExtend<
        ReturnType<typeof growthCareerHistoryRevisionSchema.parse>
      >();
  });

  it("preserves literal current-record schema version", () => {
    expectTypeOf<
      ReturnType<typeof growthCareerHistorySchema.parse>["schemaVersion"]
    >().toEqualTypeOf<typeof GROWTH_SCHEMA_VERSION>();
  });

  it("preserves literal revision schema version", () => {
    expectTypeOf<
      ReturnType<typeof growthCareerHistoryRevisionSchema.parse>["schemaVersion"]
    >().toEqualTypeOf<typeof GROWTH_SCHEMA_VERSION>();
  });
});

/* =========================================================
   Valid documents
========================================================= */

describe("Valid career history documents", () => {
  it("accepts a minimal snapshot", () => {
    const input = snapshot();

    expect(
      growthCareerHistorySnapshotSchema.parse(input),
    ).toEqual(input);
  });

  it("accepts a minimal current record", () => {
    const input = history();

    expect(
      growthCareerHistorySchema.parse(input),
    ).toEqual(input);
  });

  it("accepts an initial revision", () => {
    const input = revision();

    expect(
      growthCareerHistoryRevisionSchema.parse(input),
    ).toEqual(input);
  });

  const completeSnapshot = snapshot({
    title: "Software Engineer",
    organizationName: "Example Studio",
    experienceType: "self-employment",
    location: "Remote",
    startDate: month("2024-05"),
    endDate: day("2026-12-01"),
    isCurrent: false,
    description: "Professional software development.",
    responsibilities: "Build and maintain applications.",
    accomplishments: "Delivered production systems.",
    notes: "Retrospective professional record.",
    directionIds: ["direction-1", "direction-2"],
    roleIds: ["role-1", "role-2"],
    skillIds: ["skill-1", "skill-2"],
    tagIds: ["tag-1", "tag-2"],
    organization: {
      kind: "category",
      id: "category-1",
    },
  });

  it("accepts a complete snapshot", () => {
    expect(
      growthCareerHistorySnapshotSchema.parse(
        completeSnapshot,
      ),
    ).toEqual(completeSnapshot);
  });

  it("accepts a complete current record", () => {
    const input = history(completeSnapshot);

    expect(
      growthCareerHistorySchema.parse(input),
    ).toEqual(input);
  });

  it("accepts a complete historical revision", () => {
    const input = revision({
      snapshot: completeSnapshot,
      reason: "Initial professional history entry.",
    });

    expect(
      growthCareerHistoryRevisionSchema.parse(input),
    ).toEqual(input);
  });

  it("preserves date precision", () => {
    const input = snapshot({
      startDate: year("2024"),
      endDate: month("2026-12"),
    });

    expect(
      growthCareerHistorySnapshotSchema.parse(input),
    ).toEqual(input);
  });

  it("does not mutate nested snapshot data", () => {
    const input = structuredClone(completeSnapshot);
    const original = structuredClone(input);

    Object.freeze(input.startDate);
    Object.freeze(input.endDate);
    Object.freeze(input.organization);
    Object.freeze(input.directionIds);
    Object.freeze(input.roleIds);
    Object.freeze(input.skillIds);
    Object.freeze(input.tagIds);
    Object.freeze(input);

    expect(
      growthCareerHistorySnapshotSchema.parse(input),
    ).toEqual(original);

    expect(input).toEqual(original);
  });
});

/* =========================================================
   Experience classifications
========================================================= */

describe("Career experience classifications", () => {
  it.each(GROWTH_CAREER_EXPERIENCE_TYPES)(
    "accepts experience type %s",
    (experienceType) => {
      expect(
        growthCareerExperienceTypeSchema.parse(
          experienceType,
        ),
      ).toBe(experienceType);
    },
  );

  const invalidTypes = [
    "",
    "employee",
    "full-time",
    "part-time",
    "unemployed",
    "student",
    "retired",
    "self_employment",
    "EMPLOYMENT",
    " employment",
    "employment ",
    null,
    undefined,
    123,
    true,
    {},
    [],
  ];

  it.each(invalidTypes)(
    "rejects invalid experience type %j",
    (value) => {
      expect(
        growthCareerExperienceTypeSchema.safeParse(value)
          .success,
      ).toBe(false);
    },
  );

  describe.each(surfaces)("$name", ({ parse }) => {
    it.each(GROWTH_CAREER_EXPERIENCE_TYPES)(
      "accepts experience type %s",
      (experienceType) => {
        expect(
          parse({ experienceType }).success,
        ).toBe(true);
      },
    );

    it.each(invalidTypes)(
      "rejects invalid experience type %j",
      (experienceType) => {
        expect(
          parse({ experienceType }).success,
        ).toBe(false);
      },
    );
  });
});

/* =========================================================
   Record lifecycle
========================================================= */

describe("Career history record status", () => {
  it.each(GROWTH_RECORD_STATUSES)(
    "accepts status %s",
    (status) => {
      expect(
        growthCareerHistoryStatusSchema.parse(status),
      ).toBe(status);

      expect(
        growthCareerHistorySnapshotSchema.safeParse(
          snapshot({ status }),
        ).success,
      ).toBe(true);

      expect(
        growthCareerHistorySchema.safeParse(
          history({ status }),
        ).success,
      ).toBe(true);
    },
  );

  it.each([
    "",
    "active",
    "archived",
    "deleted",
    "completed",
    "exploring",
    "pursuing",
    "restored",
    "RECORDED",
    " recorded",
    "voided ",
    null,
    undefined,
    123,
    true,
    {},
  ])("rejects invalid record status %j", (status) => {
    expect(
      growthCareerHistoryStatusSchema.safeParse(status)
        .success,
    ).toBe(false);

    for (const surface of surfaces) {
      expect(
        surface.parse({ status }).success,
      ).toBe(false);
    }
  });
});

/* =========================================================
   Required and optional fields
========================================================= */

describe("Career history required snapshot fields", () => {
  const fields = [
    "title",
    "experienceType",
    "isCurrent",
    "directionIds",
    "roleIds",
    "skillIds",
    "tagIds",
    "status",
  ] as const;

  it.each(fields)(
    "rejects missing snapshot field %s",
    (field) => {
      const input: Record<string, unknown> = {
        ...snapshot(),
      };

      delete input[field];

      expect(
        growthCareerHistorySnapshotSchema.safeParse(input)
          .success,
      ).toBe(false);

      expect(
        growthCareerHistoryRevisionSchema.safeParse(
          revision({ snapshot: input }),
        ).success,
      ).toBe(false);
    },
  );

  describe.each(surfaces)("$name", ({ parse }) => {
    it.each(fields)(
      "rejects undefined %s",
      (field) => {
        expect(
          parse({ [field]: undefined }).success,
        ).toBe(false);
      },
    );

    it.each(fields)(
      "rejects null %s",
      (field) => {
        expect(
          parse({ [field]: null }).success,
        ).toBe(false);
      },
    );
  });
});

describe("Career history optional snapshot fields", () => {
  const fields = [
    "organizationName",
    "location",
    "startDate",
    "endDate",
    "description",
    "responsibilities",
    "accomplishments",
    "notes",
    "organization",
  ] as const;

  it.each(fields)(
    "does not invent omitted %s",
    (field) => {
      expect(
        growthCareerHistorySnapshotSchema.parse(
          snapshot(),
        ),
      ).not.toHaveProperty(field);

      expect(
        growthCareerHistorySchema.parse(history()),
      ).not.toHaveProperty(field);

      expect(
        growthCareerHistoryRevisionSchema.parse(
          revision(),
        ).snapshot,
      ).not.toHaveProperty(field);
    },
  );

  describe.each(surfaces)("$name", ({ parse }) => {
    it.each(fields)(
      "rejects null %s",
      (field) => {
        expect(
          parse({ [field]: null }).success,
        ).toBe(false);
      },
    );
  });
});

/* =========================================================
   Text validation
========================================================= */

describe("Career history text fields", () => {
  const fields = [
    {
      field: "title",
      maximum: limits.titleLength,
      allowEmpty: false,
    },
    {
      field: "organizationName",
      maximum: limits.titleLength,
      allowEmpty: false,
    },
    {
      field: "location",
      maximum: limits.titleLength,
      allowEmpty: false,
    },
    {
      field: "description",
      maximum: limits.descriptionLength,
      allowEmpty: true,
    },
    {
      field: "responsibilities",
      maximum: limits.notesLength,
      allowEmpty: true,
    },
    {
      field: "accomplishments",
      maximum: limits.notesLength,
      allowEmpty: true,
    },
    {
      field: "notes",
      maximum: limits.notesLength,
      allowEmpty: true,
    },
  ] as const;

  describe.each(surfaces)("$name", ({ parse }) => {
    it.each(fields)(
      "accepts maximum-length $field",
      ({ field, maximum }) => {
        expect(
          parse({
            [field]: "a".repeat(maximum),
          }).success,
        ).toBe(true);
      },
    );

    it.each(fields)(
      "rejects oversized $field",
      ({ field, maximum }) => {
        expect(
          parse({
            [field]: "a".repeat(maximum + 1),
          }).success,
        ).toBe(false);
      },
    );

    it.each(fields)(
      "enforces empty-text policy for $field",
      ({ field, allowEmpty }) => {
        expect(
          parse({ [field]: "" }).success,
        ).toBe(allowEmpty);

        expect(
          parse({ [field]: " \n\t " }).success,
        ).toBe(allowEmpty);
      },
    );

    const invalidCases = fields.flatMap(
      ({ field }) =>
        [123, true, null, {}, []].map(
          (value) => ({ field, value }),
        ),
    );

    it.each(invalidCases)(
      "rejects invalid $field: $value",
      ({ field, value }) => {
        expect(
          parse({ [field]: value }).success,
        ).toBe(false);
      },
    );
  });

  it.each(fields)(
    "trims surrounding whitespace from $field",
    ({ field }) => {
      const parsed =
        growthCareerHistorySnapshotSchema.parse({
          ...snapshot(),
          [field]: "  Example text  ",
        });

      expect(parsed[field]).toBe("Example text");
    },
  );
});

/* =========================================================
   Precision-aware chronological validation
========================================================= */

describe("Career history chronological validation", () => {
  const validRanges = [
    [year("2024"), year("2025")],
    [year("2024"), year("2024")],
    [year("2024"), month("2024-01")],
    [year("2024"), day("2024-01-01")],
    [month("2024-12"), year("2024")],
    [month("2024-06"), month("2024-06")],
    [month("2024-06"), day("2024-06-01")],
    [day("2024-12-31"), year("2024")],
    [day("2024-06-30"), month("2024-06")],
    [day("2024-06-15"), day("2024-06-15")],
    [day("2024-02-29"), month("2024-02")],
    [day("2000-02-29"), year("2000")],
    [year("0001"), year("9999")],
    [undefined, year("2024")],
    [year("2024"), undefined],
    [undefined, undefined],
  ] as const;

  const invalidRanges = [
    [year("2025"), year("2024")],
    [year("2025"), month("2024-12")],
    [year("2025"), day("2024-12-31")],
    [month("2025-01"), year("2024")],
    [month("2024-07"), month("2024-06")],
    [month("2024-07"), day("2024-06-30")],
    [day("2025-01-01"), year("2024")],
    [day("2024-07-01"), month("2024-06")],
    [day("2024-06-15"), day("2024-06-14")],
    [day("2024-03-01"), month("2024-02")],
    [year("9999"), year("0001")],
  ] as const;

  describe.each(surfaces)("$name", ({ parse }) => {
    it.each(validRanges)(
      "accepts compatible dates %j / %j",
      (startDate, endDate) => {
        expect(
          parse({
            startDate,
            endDate,
          }).success,
        ).toBe(true);
      },
    );

    it.each(invalidRanges)(
      "rejects incompatible dates %j / %j",
      (startDate, endDate) => {
        expect(
          parse({
            startDate,
            endDate,
          }).success,
        ).toBe(false);
      },
    );
  });

  it("reports chronological errors at endDate", () => {
    const result =
      growthCareerHistorySnapshotSchema.safeParse(
        snapshot({
          startDate: year("2025"),
          endDate: year("2024"),
        }),
      );

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(
        result.error.issues.map(
          (issue) => issue.path,
        ),
      ).toContainEqual(["endDate"]);
    }
  });

  it("reports revision chronology errors inside snapshot", () => {
    const result =
      growthCareerHistoryRevisionSchema.safeParse(
        revision({
          snapshot: snapshot({
            startDate: year("2025"),
            endDate: year("2024"),
          }),
        }),
      );

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(
        result.error.issues.map(
          (issue) => issue.path,
        ),
      ).toContainEqual([
        "snapshot",
        "endDate",
      ]);
    }
  });
});

/* =========================================================
   Malformed date safety
========================================================= */

describe("Career history malformed date safety", () => {
  const invalidDates = [
    null,
    "",
    "2024",
    "2024-01-01",
    2024,
    true,
    [],
    {},
    { precision: "year" },
    { value: "2024" },
    { precision: "week", value: "2024-W01" },
    { precision: "year", value: "0000" },
    { precision: "year", value: "2024\n" },
    { precision: "year", value: "10000" },
    { precision: "year", value: 2024 },
    { precision: "month", value: "2024-00" },
    { precision: "month", value: "2024-13" },
    { precision: "month", value: "2024-1" },
    { precision: "month", value: "0000-01" },
    { precision: "day", value: "2023-02-29" },
    { precision: "day", value: "1900-02-29" },
    { precision: "day", value: "2024-02-30" },
    { precision: "day", value: "2024-04-31" },
    { precision: "day", value: "2024-01-01\n" },
    { precision: "day", value: "2024-01-01T00:00:00Z" },
    {
      precision: "year",
      value: "2024",
      earliest: "2024-01-01",
    },
  ];

  const cases = [
    "startDate",
    "endDate",
  ].flatMap(
    (field) =>
      invalidDates.flatMap(
        (value) =>
          [false, true].map(
            (otherBoundaryPresent) => ({
              field,
              value,
              otherBoundaryPresent,
            }),
          ),
      ),
  );

  describe.each(surfaces)("$name", ({ parse }) => {
    it.each(cases)(
      "rejects malformed $field without throwing: $value (other boundary: $otherBoundaryPresent)",
      ({
        field,
        value,
        otherBoundaryPresent,
      }) => {
        const otherField =
          field === "startDate"
            ? "endDate"
            : "startDate";

        const input = {
          [field]: value,
          [otherField]: otherBoundaryPresent
            ? year("2024")
            : undefined,
        };

        expect(
          () => parse(input),
        ).not.toThrow();

        expect(
          parse(input).success,
        ).toBe(false);
      },
    );
  });

  it("does not add misleading chronology errors for malformed dates", () => {
    const result =
      growthCareerHistorySnapshotSchema.safeParse({
        ...snapshot(),
        startDate: {
          precision: "month",
          value: "2024-13",
        },
        endDate: year("2023"),
      });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(
        result.error.issues.some(
          (issue) =>
            issue.message ===
            "Career experience cannot end before it starts.",
        ),
      ).toBe(false);
    }
  });
});

/* =========================================================
   Current experience integrity
========================================================= */

describe("Current career experience integrity", () => {
  const dates = [
    undefined,
    year("2024"),
    month("2024-06"),
    day("2024-06-15"),
  ];

  const combinations = dates.flatMap(
    (startDate) =>
      dates.flatMap(
        (endDate) =>
          [true, false].map(
            (isCurrent) => ({
              startDate,
              endDate,
              isCurrent,
            }),
          ),
      ),
  );

  describe.each(surfaces)("$name", ({ parse }) => {
    it.each(combinations)(
      "validates current state $isCurrent with start $startDate and end $endDate",
      ({ startDate, endDate, isCurrent }) => {
        const expected =
          !isCurrent ||
          endDate === undefined;

        expect(
          parse({
            startDate,
            endDate,
            isCurrent,
          }).success,
        ).toBe(expected);
      },
    );

    it.each([
      0,
      1,
      "true",
      "false",
      "",
      null,
      undefined,
      {},
      [],
    ])("rejects nonboolean current state %j", (isCurrent) => {
      expect(
        parse({ isCurrent }).success,
      ).toBe(false);
    });
  });

  it("reports a current experience end date at endDate", () => {
    const result =
      growthCareerHistorySnapshotSchema.safeParse(
        snapshot({
          isCurrent: true,
          endDate: year("2024"),
        }),
      );

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(
        result.error.issues.map(
          (issue) => issue.path,
        ),
      ).toContainEqual(["endDate"]);
    }
  });

  it("preserves current state when a record is voided", () => {
    const input = snapshot({
      isCurrent: true,
      status: "voided",
    });

    expect(
      growthCareerHistorySnapshotSchema.parse(input),
    ).toEqual(input);
  });
});

/* =========================================================
   Association validation
========================================================= */

describe("Career history role association primitive", () => {
  it("accepts an empty role association array", () => {
    expect(
      growthCareerRoleIdsSchema.parse([]),
    ).toEqual([]);
  });

  it("accepts maximum role associations", () => {
    const input = identifiers(
      "role",
      limits.associationCount,
    );

    expect(
      growthCareerRoleIdsSchema.parse(input),
    ).toEqual(input);
  });

  it("rejects duplicate role associations", () => {
    expect(
      growthCareerRoleIdsSchema.safeParse([
        "role-1",
        "role-1",
      ]).success,
    ).toBe(false);
  });

  it("rejects excessive role associations", () => {
    expect(
      growthCareerRoleIdsSchema.safeParse(
        identifiers(
          "role",
          limits.associationCount + 1,
        ),
      ).success,
    ).toBe(false);
  });
});

describe("Career history association integrity", () => {
  const fields = [
    {
      field: "directionIds",
      maximum: limits.associationCount,
    },
    {
      field: "roleIds",
      maximum: limits.associationCount,
    },
    {
      field: "skillIds",
      maximum: limits.associationCount,
    },
    {
      field: "tagIds",
      maximum: limits.tagCount,
    },
  ] as const;

  const invalidValues = [
    null,
    undefined,
    "",
    "entity-1",
    123,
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
    ["duplicate", "duplicate"],
    ["valid", "duplicate", "duplicate"],
  ];

  const invalidCases = fields.flatMap(
    ({ field }) =>
      invalidValues.map(
        (value) => ({ field, value }),
      ),
  );

  describe.each(surfaces)("$name", ({ parse }) => {
    it.each(fields)(
      "accepts maximum $field",
      ({ field, maximum }) => {
        expect(
          parse({
            [field]: identifiers(field, maximum),
          }).success,
        ).toBe(true);
      },
    );

    it.each(fields)(
      "rejects excessive $field",
      ({ field, maximum }) => {
        expect(
          parse({
            [field]: identifiers(
              field,
              maximum + 1,
            ),
          }).success,
        ).toBe(false);
      },
    );

    it.each(invalidCases)(
      "rejects invalid $field: $value",
      ({ field, value }) => {
        expect(
          parse({ [field]: value }).success,
        ).toBe(false);
      },
    );

    it("accepts independent maximum association capacities", () => {
      const input = Object.fromEntries(
        fields.map(
          ({ field, maximum }) => [
            field,
            identifiers(field, maximum),
          ],
        ),
      );

      expect(parse(input).success).toBe(true);
    });

    it("permits equal identifiers across collections", () => {
      expect(
        parse({
          directionIds: ["shared-id"],
          roleIds: ["shared-id"],
          skillIds: ["shared-id"],
          tagIds: ["shared-id"],
          organization: {
            kind: "domain",
            id: "shared-id",
          },
        }).success,
      ).toBe(true);
    });

    it("accepts unresolved structurally valid references", () => {
      expect(
        parse({
          directionIds: ["missing-direction"],
          roleIds: ["missing-role"],
          skillIds: ["missing-skill"],
          tagIds: ["missing-tag"],
          organization: {
            kind: "category",
            id: "missing-category",
          },
        }).success,
      ).toBe(true);
    });
  });

  it("preserves association ordering", () => {
    const input = snapshot({
      directionIds: ["direction-z", "direction-a"],
      roleIds: ["role-z", "role-a"],
      skillIds: ["skill-z", "skill-a"],
      tagIds: ["tag-z", "tag-a"],
    });

    expect(
      growthCareerHistorySnapshotSchema.parse(input),
    ).toEqual(input);
  });
});

/* =========================================================
   Organization reference validation
========================================================= */

describe("Career history organization references", () => {
  describe.each(surfaces)("$name", ({ parse }) => {
    it.each([
      "domain",
      "category",
      "subcategory",
    ] as const)(
      "accepts organization kind %s",
      (kind) => {
        expect(
          parse({
            organization: {
              kind,
              id: "organization-1",
            },
          }).success,
        ).toBe(true);
      },
    );

    it.each([
      null,
      "",
      123,
      [],
      {},
      { kind: "domain" },
      { id: "domain-1" },
      { kind: "tag", id: "tag-1" },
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
    ])("rejects malformed organization %j", (organization) => {
      expect(
        parse({ organization }).success,
      ).toBe(false);
    });
  });
});

/* =========================================================
   Current record metadata
========================================================= */

describe("Career history current record metadata", () => {
  const requiredFields = [
    "id",
    "userId",
    "schemaVersion",
    "version",
    "createdAt",
    "updatedAt",
    "currentRevisionId",
    "revisionNumber",
  ] as const;

  it.each(requiredFields)(
    "rejects missing metadata field %s",
    (field) => {
      const input: Record<string, unknown> = {
        ...history(),
      };

      delete input[field];

      expect(
        growthCareerHistorySchema.safeParse(input)
          .success,
      ).toBe(false);
    },
  );

  it.each(requiredFields)(
    "rejects null metadata field %s",
    (field) => {
      expect(
        growthCareerHistorySchema.safeParse({
          ...history(),
          [field]: null,
        }).success,
      ).toBe(false);
    },
  );

  const identifierCases = [
    "id",
    "userId",
    "currentRevisionId",
  ].flatMap(
    (field) =>
      [
        "",
        " ",
        ".",
        "..",
        "invalid/id",
        " leading",
        "trailing ",
        "__reserved__",
        "control\u0000character",
        "a".repeat(limits.entityIdLength + 1),
        123,
        true,
        {},
        [],
      ].map(
        (value) => ({ field, value }),
      ),
  );

  it.each(identifierCases)(
    "rejects invalid $field: $value",
    ({ field, value }) => {
      expect(
        growthCareerHistorySchema.safeParse({
          ...history(),
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );

  const versionCases = [
    "version",
    "revisionNumber",
  ].flatMap(
    (field) =>
      [
        0,
        -1,
        1.5,
        "1",
        true,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        limits.maximumVersion + 1,
      ].map(
        (value) => ({ field, value }),
      ),
  );

  it.each(versionCases)(
    "rejects invalid $field: $value",
    ({ field, value }) => {
      expect(
        growthCareerHistorySchema.safeParse({
          ...history(),
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    0,
    -1,
    GROWTH_SCHEMA_VERSION + 1,
    String(GROWTH_SCHEMA_VERSION),
    true,
  ])("rejects unsupported schema version %j", (schemaVersion) => {
    expect(
      growthCareerHistorySchema.safeParse({
        ...history(),
        schemaVersion,
      }).success,
    ).toBe(false);
  });

  it("accepts maximum version and revision number", () => {
    expect(
      growthCareerHistorySchema.safeParse(
        history({
          version: limits.maximumVersion,
          revisionNumber: limits.maximumVersion,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts equal creation and update timestamps", () => {
    expect(
      growthCareerHistorySchema.safeParse(
        history({
          updatedAt: CREATED_AT,
        }),
      ).success,
    ).toBe(true);
  });

  it("rejects updates before creation", () => {
    expect(
      growthCareerHistorySchema.safeParse(
        history({
          updatedAt: "2026-12-17T07:59:59.999Z",
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Canonical timestamp validation
========================================================= */

describe("Career history canonical timestamps", () => {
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
  ].flatMap(
    (field) =>
      invalidTimestamps.map(
        (value) => ({ field, value }),
      ),
  );

  it.each(cases)(
    "rejects invalid current-record $field: $value",
    ({ field, value }) => {
      expect(
        growthCareerHistorySchema.safeParse({
          ...history(),
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );

  it.each(invalidTimestamps)(
    "rejects invalid revision recordedAt %j",
    (recordedAt) => {
      expect(
        growthCareerHistoryRevisionSchema.safeParse(
          revision({ recordedAt }),
        ).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Revision action and snapshot status
========================================================= */

describe("Career history revision lifecycle", () => {
  const combinations =
    GROWTH_REVISION_ACTIONS.flatMap(
      (action) =>
        GROWTH_RECORD_STATUSES.map(
          (status) => ({ action, status }),
        ),
    );

  it.each(combinations)(
    "validates action $action with snapshot status $status",
    ({ action, status }) => {
      const chain =
        action === "created"
          ? {
              action,
              revisionNumber: 1,
            }
          : {
              action,
              revisionNumber: 2,
              previousRevisionId: "revision-1",
            };

      const input = revision({
        ...chain,
        id: "revision-2",
        snapshot: snapshot({ status }),
      });

      const expected =
        action === "voided"
          ? status === "voided"
          : status === "recorded";

      expect(
        growthCareerHistoryRevisionSchema.safeParse(input)
          .success,
      ).toBe(expected);
    },
  );

  it("reports action/status disagreement at snapshot.status", () => {
    const result =
      growthCareerHistoryRevisionSchema.safeParse(
        revision({
          snapshot: snapshot({
            status: "voided",
          }),
        }),
      );

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(
        result.error.issues.map(
          (issue) => issue.path,
        ),
      ).toContainEqual([
        "snapshot",
        "status",
      ]);
    }
  });
});

/* =========================================================
   Revision chain integrity
========================================================= */

describe("Career history revision chain integrity", () => {
  it.each([
    0,
    -1,
    2,
    100,
    1.5,
    "1",
    null,
    undefined,
  ])("rejects created revision number %j", (revisionNumber) => {
    expect(
      growthCareerHistoryRevisionSchema.safeParse(
        revision({ revisionNumber }),
      ).success,
    ).toBe(false);
  });

  it.each([
    "revision-0",
    "",
    null,
    undefined,
  ])("rejects predecessor field on initial revision %j", (previousRevisionId) => {
    expect(
      growthCareerHistoryRevisionSchema.safeParse(
        revision({ previousRevisionId }),
      ).success,
    ).toBe(false);
  });

  const successorActions = [
    "corrected",
    "voided",
    "restored",
  ] as const;

  describe.each(successorActions)(
    "%s revision",
    (action) => {
      function successor(
        overrides: Record<string, unknown> = {},
      ) {
        return revision({
          id: "revision-2",
          action,
          revisionNumber: 2,
          previousRevisionId: "revision-1",
          snapshot: snapshot({
            status:
              action === "voided"
                ? "voided"
                : "recorded",
          }),
          ...overrides,
        });
      }

      it.each([
        2,
        3,
        100,
        limits.maximumVersion,
      ])("accepts successor revision number %s", (revisionNumber) => {
        expect(
          growthCareerHistoryRevisionSchema.safeParse(
            successor({ revisionNumber }),
          ).success,
        ).toBe(true);
      });

      it.each([
        0,
        1,
        -1,
        1.5,
        "2",
        null,
        undefined,
        limits.maximumVersion + 1,
      ])("rejects successor revision number %j", (revisionNumber) => {
        expect(
          growthCareerHistoryRevisionSchema.safeParse(
            successor({ revisionNumber }),
          ).success,
        ).toBe(false);
      });

      it("rejects a missing predecessor", () => {
        const input = successor();

        Reflect.deleteProperty(
          input,
          "previousRevisionId",
        );

        expect(
          growthCareerHistoryRevisionSchema.safeParse(input)
            .success,
        ).toBe(false);
      });

      it.each([
        "",
        " ",
        ".",
        "..",
        "invalid/id",
        null,
        undefined,
        123,
        true,
        {},
        [],
      ])("rejects malformed predecessor %j", (previousRevisionId) => {
        expect(
          growthCareerHistoryRevisionSchema.safeParse(
            successor({ previousRevisionId }),
          ).success,
        ).toBe(false);
      });

      it("rejects self-referencing revisions", () => {
        const result =
          growthCareerHistoryRevisionSchema.safeParse(
            successor({
              previousRevisionId: "revision-2",
            }),
          );

        expect(result.success).toBe(false);

        if (!result.success) {
          expect(
            result.error.issues.map(
              (issue) => issue.path,
            ),
          ).toContainEqual([
            "previousRevisionId",
          ]);
        }
      });
    },
  );

  it.each([
    "",
    "updated",
    "archived",
    "deleted",
    "restore",
    "CREATED",
    null,
    undefined,
    123,
    {},
  ])("rejects invalid revision action %j", (action) => {
    expect(
      growthCareerHistoryRevisionSchema.safeParse(
        revision({ action }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Revision metadata
========================================================= */

describe("Career history revision metadata", () => {
  const requiredFields = [
    "id",
    "userId",
    "schemaVersion",
    "entityType",
    "entityId",
    "operationId",
    "recordedAt",
    "action",
    "revisionNumber",
    "snapshot",
  ] as const;

  it.each(requiredFields)(
    "rejects missing revision field %s",
    (field) => {
      const input = revision();

      Reflect.deleteProperty(input, field);

      expect(
        growthCareerHistoryRevisionSchema.safeParse(input)
          .success,
      ).toBe(false);
    },
  );

  it.each(requiredFields)(
    "rejects null revision field %s",
    (field) => {
      expect(
        growthCareerHistoryRevisionSchema.safeParse(
          revision({ [field]: null }),
        ).success,
      ).toBe(false);
    },
  );

  const identifierCases = [
    "id",
    "userId",
    "entityId",
    "operationId",
  ].flatMap(
    (field) =>
      [
        "",
        " ",
        ".",
        "..",
        "invalid/id",
        " leading",
        "trailing ",
        "__reserved__",
        "control\u0000character",
        "a".repeat(limits.entityIdLength + 1),
        123,
        true,
        {},
        [],
      ].map(
        (value) => ({ field, value }),
      ),
  );

  it.each(identifierCases)(
    "rejects invalid revision $field: $value",
    ({ field, value }) => {
      expect(
        growthCareerHistoryRevisionSchema.safeParse(
          revision({ [field]: value }),
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    "skill-assessment",
    "practice-session",
    "career-direction",
    "career-role",
    "",
    null,
    undefined,
  ])("rejects incompatible revision entity type %j", (entityType) => {
    expect(
      growthCareerHistoryRevisionSchema.safeParse(
        revision({ entityType }),
      ).success,
    ).toBe(false);
  });

  it.each([
    0,
    -1,
    GROWTH_SCHEMA_VERSION + 1,
    String(GROWTH_SCHEMA_VERSION),
    true,
  ])("rejects unsupported revision schema version %j", (schemaVersion) => {
    expect(
      growthCareerHistoryRevisionSchema.safeParse(
        revision({ schemaVersion }),
      ).success,
    ).toBe(false);
  });

  it("permits omitted revision reason", () => {
    expect(
      growthCareerHistoryRevisionSchema.parse(
        revision(),
      ),
    ).not.toHaveProperty("reason");
  });

  it("trims revision reason", () => {
    expect(
      growthCareerHistoryRevisionSchema.parse(
        revision({
          reason: "  Corrected employment dates.  ",
        }),
      ).reason,
    ).toBe("Corrected employment dates.");
  });

  it("accepts maximum-length revision reason", () => {
    const reason = "a".repeat(limits.notesLength);

    expect(
      growthCareerHistoryRevisionSchema.parse(
        revision({ reason }),
      ).reason,
    ).toBe(reason);
  });

  it.each([
    "a".repeat(limits.notesLength + 1),
    null,
    123,
    true,
    {},
    [],
  ])("rejects invalid revision reason %j", (reason) => {
    expect(
      growthCareerHistoryRevisionSchema.safeParse(
        revision({ reason }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Strict snapshot boundaries
========================================================= */

describe("Career history strict snapshot boundaries", () => {
  const unexpectedFields = [
    ["id", "history-1"],
    ["userId", "user-1"],
    ["schemaVersion", GROWTH_SCHEMA_VERSION],
    ["version", 1],
    ["createdAt", CREATED_AT],
    ["updatedAt", UPDATED_AT],
    ["currentRevisionId", "revision-1"],
    ["revisionNumber", 1],
    ["previousRevisionId", "revision-0"],
    ["entityType", "career-history"],
    ["entityId", "history-1"],
    ["operationId", "operation-1"],
    ["recordedAt", CREATED_AT],
    ["action", "created"],
    ["reason", "Example"],
    ["archivedAt", UPDATED_AT],
    ["favorite", false],
    ["normalizedTitle", "developer"],
    ["salary", 50000],
    ["currency", "EUR"],
    ["companyId", "company-1"],
    ["applicationId", "application-1"],
    ["skillRequirements", []],
    ["pathIds", []],
    ["earliestStartDate", "2024-01-01"],
    ["latestEndDate", "2026-12-31"],
    ["durationDays", 365],
    ["unexpected", true],
  ] as const;

  it.each(unexpectedFields)(
    "rejects unexpected snapshot field %s",
    (field, value) => {
      const input = {
        ...snapshot(),
        [field]: value,
      };

      expect(
        growthCareerHistorySnapshotSchema.safeParse(input)
          .success,
      ).toBe(false);

      expect(
        growthCareerHistoryRevisionSchema.safeParse(
          revision({ snapshot: input }),
        ).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Strict current record boundaries
========================================================= */

describe("Career history strict current record boundaries", () => {
  const unexpectedFields = [
    ["entityType", "career-history"],
    ["entityId", "history-1"],
    ["operationId", "operation-1"],
    ["operationType", "career.createHistory"],
    ["expectedVersion", 1],
    ["previousRevisionId", "revision-0"],
    ["recordedAt", CREATED_AT],
    ["action", "created"],
    ["reason", "Example"],
    ["snapshot", snapshot()],
    ["archivedAt", UPDATED_AT],
    ["favorite", false],
    ["normalizedTitle", "developer"],
    ["deletedAt", UPDATED_AT],
    ["isArchived", false],
    ["salary", 50000],
    ["currency", "EUR"],
    ["skillRequirements", []],
    ["durationDays", 365],
    ["unexpected", true],
  ] as const;

  it.each(unexpectedFields)(
    "rejects unexpected current-record field %s",
    (field, value) => {
      expect(
        growthCareerHistorySchema.safeParse({
          ...history(),
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Strict revision envelope boundaries
========================================================= */

describe("Career history strict revision envelope boundaries", () => {
  const unexpectedFields = [
    ["version", 1],
    ["createdAt", CREATED_AT],
    ["updatedAt", UPDATED_AT],
    ["currentRevisionId", "revision-1"],
    ["expectedVersion", 1],
    ["operationType", "career.createHistory"],
    ["archivedAt", UPDATED_AT],
    ["favorite", false],
    ["title", "Developer"],
    ["experienceType", "employment"],
    ["status", "recorded"],
    ["startDate", year("2024")],
    ["endDate", year("2026")],
    ["isCurrent", false],
    ["directionIds", []],
    ["roleIds", []],
    ["skillIds", []],
    ["tagIds", []],
    ["unexpected", true],
  ] as const;

  it.each(unexpectedFields)(
    "rejects unexpected revision field %s",
    (field, value) => {
      expect(
        growthCareerHistoryRevisionSchema.safeParse(
          revision({ [field]: value }),
        ).success,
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
  ])("rejects malformed documents %j", (value) => {
    expect(
      growthCareerHistorySnapshotSchema.safeParse(value)
        .success,
    ).toBe(false);

    expect(
      growthCareerHistorySchema.safeParse(value)
        .success,
    ).toBe(false);

    expect(
      growthCareerHistoryRevisionSchema.safeParse(value)
        .success,
    ).toBe(false);
  });
});
