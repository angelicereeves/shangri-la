import {
  describe,
  expect,
  it,
} from "vitest";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GROWTH_CAREER_EXPERIENCE_TYPES,
} from "@/types/growth/career";

import {
  growthCreateCareerHistoryPayloadSchema,
  growthCareerHistoryChangesSchema,
  growthCorrectCareerHistoryPayloadSchema,
  growthCareerHistoryLifecyclePayloadSchema,
} from "./careerMutations";

const limits = GROWTH_VALIDATION_LIMITS;

const target = {
  entityId: "history-1",
  expectedVersion: 1,
};

const minimumCreation = {
  title: "Full-Stack Developer",
  experienceType: "employment",
};

const organization = {
  kind: "domain",
  id: "domain-1",
} as const;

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
   Career history creation
========================================================= */

describe("Career history creation payloads", () => {
  it("applies all creation defaults", () => {
    expect(
      growthCreateCareerHistoryPayloadSchema.parse(
        minimumCreation,
      ),
    ).toEqual({
      ...minimumCreation,
      isCurrent: false,
      directionIds: [],
      roleIds: [],
      skillIds: [],
      tagIds: [],
    });
  });

  it("accepts a complete historical creation payload", () => {
    const payload = {
      ...minimumCreation,
      organizationName: "Example Company",
      location: "Remote",
      startDate: {
        precision: "month",
        value: "2020-05",
      },
      endDate: {
        precision: "day",
        value: "2024-12-31",
      },
      isCurrent: false,
      description: "Developed web applications.",
      responsibilities: "Maintained production systems.",
      accomplishments: "Delivered several projects.",
      notes: "Professional experience.",
      organization,
      directionIds: ["direction-1"],
      roleIds: ["role-1"],
      skillIds: ["skill-1"],
      tagIds: ["tag-1"],
      reason: "Recording previous employment.",
    };

    expect(
      growthCreateCareerHistoryPayloadSchema.parse(
        payload,
      ),
    ).toEqual(payload);
  });

  it("accepts ongoing experience without an end date", () => {
    expect(
      growthCreateCareerHistoryPayloadSchema.safeParse({
        ...minimumCreation,
        isCurrent: true,
        startDate: {
          precision: "year",
          value: "2024",
        },
      }).success,
    ).toBe(true);
  });

  it("accepts unknown historical dates", () => {
    expect(
      growthCreateCareerHistoryPayloadSchema.safeParse(
        minimumCreation,
      ).success,
    ).toBe(true);
  });

  it("accepts an unknown start date", () => {
    expect(
      growthCreateCareerHistoryPayloadSchema.safeParse({
        ...minimumCreation,
        endDate: {
          precision: "year",
          value: "2020",
        },
      }).success,
    ).toBe(true);
  });

  it("accepts an unknown end date for completed experience", () => {
    expect(
      growthCreateCareerHistoryPayloadSchema.safeParse({
        ...minimumCreation,
        isCurrent: false,
        startDate: {
          precision: "year",
          value: "2020",
        },
      }).success,
    ).toBe(true);
  });

  it("does not inject server-controlled metadata", () => {
    const result =
      growthCreateCareerHistoryPayloadSchema.parse(
        minimumCreation,
      );

    expect(result).not.toHaveProperty("status");
    expect(result).not.toHaveProperty("version");
    expect(result).not.toHaveProperty("currentRevisionId");
    expect(result).not.toHaveProperty("revisionNumber");
    expect(result).not.toHaveProperty("userId");
  });

  it("does not mutate creation inputs", () => {
    const payload = Object.freeze({
      ...minimumCreation,
    });

    growthCreateCareerHistoryPayloadSchema.parse(
      payload,
    );

    expect(payload).toEqual(minimumCreation);
  });

  it.each([
    undefined,
    null,
    "",
    " ",
    "\t\n",
    123,
    true,
    {},
    [],
    "x".repeat(limits.titleLength + 1),
  ])("rejects invalid title %j", (title) => {
    expect(
      growthCreateCareerHistoryPayloadSchema.safeParse({
        ...minimumCreation,
        title,
      }).success,
    ).toBe(false);
  });

  it.each([
    "organizationName",
    "location",
    "startDate",
    "endDate",
    "description",
    "responsibilities",
    "accomplishments",
    "notes",
    "organization",
    "directionIds",
    "roleIds",
    "skillIds",
    "tagIds",
    "isCurrent",
    "reason",
  ])("rejects null creation field %s", (field) => {
    expect(
      growthCreateCareerHistoryPayloadSchema.safeParse({
        ...minimumCreation,
        [field]: null,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Historical correction changes
========================================================= */

describe("Career history correction changes", () => {
  it.each([
    { title: "Updated title" },
    { organizationName: "Updated company" },
    { experienceType: "contract" },
    { location: "Updated location" },
    {
      startDate: {
        precision: "year",
        value: "2020",
      },
    },
    {
      endDate: {
        precision: "month",
        value: "2024-12",
      },
    },
    { isCurrent: true },
    { isCurrent: false },
    { description: "Updated description" },
    { responsibilities: "Updated responsibilities" },
    { accomplishments: "Updated accomplishments" },
    { notes: "Updated notes" },
    { organization },
    { directionIds: ["direction-1"] },
    { roleIds: ["role-1"] },
    { skillIds: ["skill-1"] },
    { tagIds: ["tag-1"] },
  ])("accepts individual changes %j", (changes) => {
    expect(
      growthCareerHistoryChangesSchema.parse(
        changes,
      ),
    ).toEqual(changes);
  });

  it.each([
    "organizationName",
    "location",
    "startDate",
    "endDate",
    "description",
    "responsibilities",
    "accomplishments",
    "notes",
    "organization",
  ])("permits explicit clearing of %s", (field) => {
    const changes = {
      [field]: null,
    };

    expect(
      growthCareerHistoryChangesSchema.parse(
        changes,
      ),
    ).toEqual(changes);
  });

  it.each([
    "title",
    "experienceType",
    "isCurrent",
    "directionIds",
    "roleIds",
    "skillIds",
    "tagIds",
  ])("rejects clearing required field %s", (field) => {
    expect(
      growthCareerHistoryChangesSchema.safeParse({
        [field]: null,
      }).success,
    ).toBe(false);
  });

  it.each([
    "directionIds",
    "roleIds",
    "skillIds",
    "tagIds",
  ])("accepts empty replacement array %s", (field) => {
    const changes = {
      [field]: [],
    };

    expect(
      growthCareerHistoryChangesSchema.parse(
        changes,
      ),
    ).toEqual(changes);
  });

  it.each([
    {},
    { title: undefined },
    { isCurrent: undefined },
    { startDate: undefined },
    { endDate: undefined },
    { roleIds: undefined },
    {
      title: undefined,
      notes: undefined,
      isCurrent: undefined,
    },
  ])("rejects empty effective changes %j", (changes) => {
    expect(
      growthCareerHistoryChangesSchema.safeParse(
        changes,
      ).success,
    ).toBe(false);
  });

  it("does not inject creation defaults", () => {
    expect(
      growthCareerHistoryChangesSchema.parse({
        title: "Updated title",
      }),
    ).toEqual({
      title: "Updated title",
    });
  });

  it("accepts changing current state independently", () => {
    expect(
      growthCareerHistoryChangesSchema.safeParse({
        isCurrent: true,
      }).success,
    ).toBe(true);
  });

  it("accepts clearing an end date independently", () => {
    expect(
      growthCareerHistoryChangesSchema.safeParse({
        endDate: null,
      }).success,
    ).toBe(true);
  });

  it("accepts converting experience to ongoing", () => {
    expect(
      growthCareerHistoryChangesSchema.parse({
        isCurrent: true,
        endDate: null,
      }),
    ).toEqual({
      isCurrent: true,
      endDate: null,
    });
  });

  it("defers complete date consistency to merged snapshot validation", () => {
    expect(
      growthCareerHistoryChangesSchema.safeParse({
        startDate: {
          precision: "year",
          value: "2025",
        },
        endDate: {
          precision: "year",
          value: "2020",
        },
      }).success,
    ).toBe(true);
  });

  it("defers current-state consistency to merged snapshot validation", () => {
    expect(
      growthCareerHistoryChangesSchema.safeParse({
        isCurrent: true,
        endDate: {
          precision: "year",
          value: "2024",
        },
      }).success,
    ).toBe(true);
  });

  it("does not accept revision reason as an editable snapshot field", () => {
    expect(
      growthCareerHistoryChangesSchema.safeParse({
        title: "Updated title",
        reason: "Correction explanation",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Shared creation and correction validation
========================================================= */

const surfaces = [
  {
    name: "creation",
    parse: (fields: Record<string, unknown>) =>
      growthCreateCareerHistoryPayloadSchema.safeParse({
        ...minimumCreation,
        ...fields,
      }),
  },
  {
    name: "changes",
    parse: (fields: Record<string, unknown>) =>
      growthCareerHistoryChangesSchema.safeParse(
        fields,
      ),
  },
];

describe.each(surfaces)(
  "Career history $name field validation",
  ({ parse }) => {
    it.each(GROWTH_CAREER_EXPERIENCE_TYPES)(
      "accepts experience type %s",
      (experienceType) => {
        expect(
          parse({ experienceType }).success,
        ).toBe(true);
      },
    );

    it.each([
      null,
      "",
      " ",
      "job",
      "employee",
      "full-time",
      "part-time",
      "Employment",
      " employment ",
      true,
      1,
      {},
      [],
    ])("rejects invalid experience type %j", (experienceType) => {
      expect(
        parse({ experienceType }).success,
      ).toBe(false);
    });

    it.each([
      "id",
      "entityId",
      "userId",
      "schemaVersion",
      "version",
      "expectedVersion",
      "createdAt",
      "updatedAt",
      "archivedAt",
      "normalizedTitle",
      "status",
      "currentRevisionId",
      "revisionNumber",
      "previousRevisionId",
      "recordedAt",
      "action",
      "snapshot",
      "operationId",
      "operationType",
      "changed",
      "favorite",
      "skillRequirements",
      "pathIds",
      "unknownField",
    ])("rejects protected field %s", (field) => {
      expect(
        parse({
          title: "Developer",
          [field]: "injected",
        }).success,
      ).toBe(false);
    });

    describe.each([
      {
        field: "title",
        maximum: limits.titleLength,
      },
      {
        field: "organizationName",
        maximum: limits.titleLength,
      },
      {
        field: "location",
        maximum: limits.titleLength,
      },
      {
        field: "description",
        maximum: limits.descriptionLength,
      },
      {
        field: "responsibilities",
        maximum: limits.notesLength,
      },
      {
        field: "accomplishments",
        maximum: limits.notesLength,
      },
      {
        field: "notes",
        maximum: limits.notesLength,
      },
    ])("$field text boundaries", ({ field, maximum }) => {
      it.each([
        1,
        maximum - 1,
        maximum,
      ])("accepts length %i", (length) => {
        expect(
          parse({
            [field]: "x".repeat(length),
          }).success,
        ).toBe(true);
      });

      it.each([
        maximum + 1,
        maximum + 100,
      ])("rejects length %i", (length) => {
        expect(
          parse({
            [field]: "x".repeat(length),
          }).success,
        ).toBe(false);
      });

      it.each([
        123,
        true,
        {},
        [],
      ])("rejects non-string value %j", (value) => {
        expect(
          parse({
            [field]: value,
          }).success,
        ).toBe(false);
      });
    });

    describe.each([
      "title",
      "organizationName",
      "location",
    ])("%s nonblank text", (field) => {
      it.each([
        "",
        " ",
        "\t\n",
      ])("rejects blank value %j", (value) => {
        expect(
          parse({
            [field]: value,
          }).success,
        ).toBe(false);
      });
    });

    describe.each([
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
    ])("$field association validation", ({ field, maximum }) => {
      it.each([
        0,
        1,
        maximum - 1,
        maximum,
      ])("accepts %i unique identifiers", (count) => {
        expect(
          parse({
            [field]: identifiers("entity", count),
          }).success,
        ).toBe(true);
      });

      it.each([
        maximum + 1,
        maximum + 10,
      ])("rejects %i identifiers", (count) => {
        expect(
          parse({
            [field]: identifiers("entity", count),
          }).success,
        ).toBe(false);
      });

      it.each(
        Array.from(
          { length: maximum - 1 },
          (_, index) => index + 1,
        ),
      )("rejects duplicate at position %i", (position) => {
        const ids = identifiers("entity", maximum);

        ids[position] = ids[0];

        expect(
          parse({
            [field]: ids,
          }).success,
        ).toBe(false);
      });

      it.each([
        [""],
        [" "],
        [null],
        [123],
        [{}],
        ["x".repeat(limits.entityIdLength + 1)],
        "entity-1",
        123,
        {},
        true,
      ])("rejects malformed associations %j", (value) => {
        expect(
          parse({
            [field]: value,
          }).success,
        ).toBe(false);
      });
    });

    it("allows identical identifiers across collections", () => {
      expect(
        parse({
          directionIds: ["shared-id"],
          roleIds: ["shared-id"],
          skillIds: ["shared-id"],
          tagIds: ["shared-id"],
        }).success,
      ).toBe(true);
    });

    it.each([
      "domain",
      "category",
      "subcategory",
    ])("accepts organization kind %s", (kind) => {
      expect(
        parse({
          organization: {
            kind,
            id: "organization-1",
          },
        }).success,
      ).toBe(true);
    });

    it.each([
      {},
      { kind: "domain" },
      { id: "domain-1" },
      { kind: "tag", id: "tag-1" },
      { kind: "domain", id: "" },
      {
        kind: "domain",
        id: "domain-1",
        userId: "another-user",
      },
    ])("rejects malformed organization %j", (value) => {
      expect(
        parse({
          organization: value,
        }).success,
      ).toBe(false);
    });

    it.each([true, false])(
      "accepts current state %s",
      (isCurrent) => {
        expect(
          parse({ isCurrent }).success,
        ).toBe(true);
      },
    );

    it.each([
      null,
      "true",
      "false",
      0,
      1,
      {},
      [],
    ])("rejects invalid current state %j", (isCurrent) => {
      expect(
        parse({ isCurrent }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Partial-precision date validation
========================================================= */

const validDates = [
  { precision: "year", value: "0001" },
  { precision: "year", value: "2020" },
  { precision: "year", value: "9999" },
  { precision: "month", value: "0001-01" },
  { precision: "month", value: "2020-02" },
  { precision: "month", value: "9999-12" },
  { precision: "day", value: "0001-01-01" },
  { precision: "day", value: "1900-02-28" },
  { precision: "day", value: "2000-02-29" },
  { precision: "day", value: "9999-12-31" },
];

const invalidDates = [
  "",
  "2020",
  "2020-01-01",
  2020,
  true,
  {},
  [],
  { precision: "year" },
  { value: "2020" },
  { precision: "decade", value: "2020" },
  { precision: "year", value: "0000" },
  { precision: "year", value: "20" },
  { precision: "year", value: "10000" },
  { precision: "year", value: " 2020" },
  { precision: "year", value: 2020 },
  { precision: "month", value: "0000-01" },
  { precision: "month", value: "2020-00" },
  { precision: "month", value: "2020-13" },
  { precision: "month", value: "2020-1" },
  { precision: "day", value: "0000-01-01" },
  { precision: "day", value: "1900-02-29" },
  { precision: "day", value: "2026-02-29" },
  { precision: "day", value: "2020-04-31" },
  { precision: "day", value: "2020-01-00" },
  { precision: "day", value: "2020-1-01" },
  {
    precision: "day",
    value: "2020-01-01T00:00:00.000Z",
  },
  {
    precision: "year",
    value: "2020",
    unknownField: true,
  },
];

describe.each(surfaces)(
  "Career history $name date fields",
  ({ parse }) => {
    describe.each([
      "startDate",
      "endDate",
    ])("%s", (field) => {
      it.each(validDates)(
        "accepts valid date %j",
        (value) => {
          expect(
            parse({
              [field]: value,
            }).success,
          ).toBe(true);
        },
      );

      it.each(invalidDates)(
        "rejects malformed date without throwing %j",
        (value) => {
          expect(() =>
            parse({
              [field]: value,
            }),
          ).not.toThrow();

          expect(
            parse({
              [field]: value,
            }).success,
          ).toBe(false);
        },
      );
    });
  },
);

/* =========================================================
   Complete creation date consistency
========================================================= */

const earlierDates = [
  { precision: "year", value: "2020" },
  { precision: "month", value: "2020-06" },
  { precision: "day", value: "2020-06-15" },
];

const laterDates = [
  { precision: "year", value: "2024" },
  { precision: "month", value: "2024-06" },
  { precision: "day", value: "2024-06-15" },
];

const overlappingDates = [
  { precision: "year", value: "2024" },
  { precision: "month", value: "2024-06" },
  { precision: "day", value: "2024-06-15" },
];

describe("Career history creation date consistency", () => {
  const orderedPairs = earlierDates.flatMap(
    (startDate) =>
      laterDates.map(
        (endDate) => ({
          startDate,
          endDate,
        }),
      ),
  );

  it.each(orderedPairs)(
    "accepts chronological range %j",
    ({ startDate, endDate }) => {
      expect(
        growthCreateCareerHistoryPayloadSchema.safeParse({
          ...minimumCreation,
          startDate,
          endDate,
        }).success,
      ).toBe(true);
    },
  );

  it.each(orderedPairs)(
    "rejects reversed range %j",
    ({ startDate, endDate }) => {
      const result =
        growthCreateCareerHistoryPayloadSchema.safeParse({
          ...minimumCreation,
          startDate: endDate,
          endDate: startDate,
        });

      expect(result.success).toBe(false);

      if (!result.success) {
        expect(
          result.error.issues.some(
            (issue) =>
              issue.path.join(".") === "endDate",
          ),
        ).toBe(true);
      }
    },
  );

  const overlapPairs = overlappingDates.flatMap(
    (startDate) =>
      overlappingDates.map(
        (endDate) => ({
          startDate,
          endDate,
        }),
      ),
  );

  it.each(overlapPairs)(
    "accepts potentially overlapping range %j",
    ({ startDate, endDate }) => {
      expect(
        growthCreateCareerHistoryPayloadSchema.safeParse({
          ...minimumCreation,
          startDate,
          endDate,
        }).success,
      ).toBe(true);
    },
  );

  it.each(validDates)(
    "rejects current experience with end date %j",
    (endDate) => {
      const result =
        growthCreateCareerHistoryPayloadSchema.safeParse({
          ...minimumCreation,
          isCurrent: true,
          endDate,
        });

      expect(result.success).toBe(false);

      if (!result.success) {
        expect(
          result.error.issues.some(
            (issue) =>
              issue.path.join(".") === "endDate",
          ),
        ).toBe(true);
      }
    },
  );

  it.each(validDates)(
    "accepts noncurrent experience with end date %j",
    (endDate) => {
      expect(
        growthCreateCareerHistoryPayloadSchema.safeParse({
          ...minimumCreation,
          isCurrent: false,
          endDate,
        }).success,
      ).toBe(true);
    },
  );

  it("validates current state when reason is present", () => {
    expect(
      growthCreateCareerHistoryPayloadSchema.safeParse({
        ...minimumCreation,
        isCurrent: true,
        endDate: {
          precision: "year",
          value: "2024",
        },
        reason: "Initial record",
      }).success,
    ).toBe(false);
  });

  it("validates date chronology when reason is present", () => {
    expect(
      growthCreateCareerHistoryPayloadSchema.safeParse({
        ...minimumCreation,
        startDate: {
          precision: "year",
          value: "2025",
        },
        endDate: {
          precision: "year",
          value: "2020",
        },
        reason: "Initial record",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Versioned historical mutation payloads
========================================================= */

describe.each([
  {
    name: "correction",
    schema: growthCorrectCareerHistoryPayloadSchema,
    fields: {
      changes: {
        title: "Corrected title",
      },
    },
  },
  {
    name: "lifecycle",
    schema: growthCareerHistoryLifecyclePayloadSchema,
    fields: {},
  },
])("Career history $name concurrency", ({ schema, fields }) => {
  it.each([
    1,
    2,
    limits.maximumVersion - 1,
    limits.maximumVersion,
  ])("accepts expected version %i", (expectedVersion) => {
    expect(
      schema.safeParse({
        ...target,
        ...fields,
        expectedVersion,
      }).success,
    ).toBe(true);
  });

  it.each([
    undefined,
    null,
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    "1",
    true,
    limits.maximumVersion + 1,
  ])("rejects invalid expected version %j", (expectedVersion) => {
    expect(
      schema.safeParse({
        ...target,
        ...fields,
        expectedVersion,
      }).success,
    ).toBe(false);
  });

  it.each([
    undefined,
    null,
    "",
    " ",
    123,
    true,
    {},
    [],
    "x".repeat(limits.entityIdLength + 1),
  ])("rejects invalid target identifier %j", (entityId) => {
    expect(
      schema.safeParse({
        ...target,
        ...fields,
        entityId,
      }).success,
    ).toBe(false);
  });

  it.each([
    "userId",
    "version",
    "schemaVersion",
    "createdAt",
    "updatedAt",
    "status",
    "action",
    "snapshot",
    "currentRevisionId",
    "previousRevisionId",
    "revisionNumber",
    "recordedAt",
    "operationId",
    "operationType",
    "unknownField",
  ])("rejects protected envelope field %s", (field) => {
    expect(
      schema.safeParse({
        ...target,
        ...fields,
        [field]: "injected",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Revision reason validation
========================================================= */

describe.each([
  {
    name: "creation",
    parse: (reason: unknown) =>
      growthCreateCareerHistoryPayloadSchema.safeParse({
        ...minimumCreation,
        reason,
      }),
  },
  {
    name: "correction",
    parse: (reason: unknown) =>
      growthCorrectCareerHistoryPayloadSchema.safeParse({
        ...target,
        changes: {
          title: "Corrected title",
        },
        reason,
      }),
  },
  {
    name: "lifecycle",
    parse: (reason: unknown) =>
      growthCareerHistoryLifecyclePayloadSchema.safeParse({
        ...target,
        reason,
      }),
  },
])("Career history $name revision reason", ({ parse }) => {
  it("permits an omitted reason", () => {
    expect(
      parse(undefined).success,
    ).toBe(true);
  });

  it.each([
    1,
    limits.notesLength - 1,
    limits.notesLength,
  ])("accepts reason length %i", (length) => {
    expect(
      parse("x".repeat(length)).success,
    ).toBe(true);
  });

  it.each([
    null,
    123,
    true,
    {},
    [],
    "x".repeat(limits.notesLength + 1),
  ])("rejects invalid reason %j", (reason) => {
    expect(
      parse(reason).success,
    ).toBe(false);
  });

  it("normalizes surrounding reason whitespace", () => {
    const result = parse("  Correcting a mistake.  ");

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.reason).toBe(
        "Correcting a mistake.",
      );
    }
  });
});

/* =========================================================
   Correction payload boundaries
========================================================= */

describe("Career history correction payloads", () => {
  it.each([
    undefined,
    null,
    {},
    [],
    true,
    "changes",
    { title: undefined },
  ])("rejects invalid changes %j", (changes) => {
    expect(
      growthCorrectCareerHistoryPayloadSchema.safeParse({
        ...target,
        changes,
      }).success,
    ).toBe(false);
  });

  it("does not permit reason-only corrections", () => {
    expect(
      growthCorrectCareerHistoryPayloadSchema.safeParse({
        ...target,
        changes: {},
        reason: "Reason without actual changes.",
      }).success,
    ).toBe(false);
  });

  it("accepts reason separately from snapshot changes", () => {
    const payload = {
      ...target,
      changes: {
        title: "Corrected title",
      },
      reason: "Correcting a typo.",
    };

    expect(
      growthCorrectCareerHistoryPayloadSchema.parse(
        payload,
      ),
    ).toEqual(payload);
  });

  it("accepts clearing optional historical fields", () => {
    const payload = {
      ...target,
      changes: {
        organizationName: null,
        location: null,
        startDate: null,
        endDate: null,
        description: null,
        responsibilities: null,
        accomplishments: null,
        notes: null,
        organization: null,
        directionIds: [],
        roleIds: [],
        skillIds: [],
        tagIds: [],
        isCurrent: false,
      },
    };

    expect(
      growthCorrectCareerHistoryPayloadSchema.parse(
        payload,
      ),
    ).toEqual(payload);
  });

  it("preserves nested correction input immutability", () => {
    const startDate = Object.freeze({
      precision: "year",
      value: "2020",
    });

    const changes = Object.freeze({
      startDate,
    });

    const payload = Object.freeze({
      ...target,
      changes,
    });

    expect(
      growthCorrectCareerHistoryPayloadSchema.parse(
        payload,
      ),
    ).toEqual(payload);
  });
});

/* =========================================================
   Historical lifecycle payload boundaries
========================================================= */

describe("Career history lifecycle payloads", () => {
  it("accepts target and expected version", () => {
    expect(
      growthCareerHistoryLifecyclePayloadSchema.parse(
        target,
      ),
    ).toEqual(target);
  });

  it("accepts an optional revision reason", () => {
    const payload = {
      ...target,
      reason: "Duplicate historical record.",
    };

    expect(
      growthCareerHistoryLifecyclePayloadSchema.parse(
        payload,
      ),
    ).toEqual(payload);
  });

  it.each([
    "status",
    "changes",
    "action",
    "snapshot",
    "title",
    "experienceType",
    "startDate",
    "endDate",
    "isCurrent",
    "archivedAt",
    "organization",
    "directionIds",
    "roleIds",
    "skillIds",
    "tagIds",
    "revisionNumber",
    "currentRevisionId",
    "previousRevisionId",
  ])("rejects lifecycle field %s", (field) => {
    expect(
      growthCareerHistoryLifecyclePayloadSchema.safeParse({
        ...target,
        [field]: "injected",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Historical creation validation issue precision
========================================================= */

describe("Career history creation validation issue precision", () => {
  it.each([
    {
      field: "title",
      value: "x".repeat(limits.titleLength + 1),
    },
    {
      field: "organizationName",
      value: "x".repeat(limits.titleLength + 1),
    },
    {
      field: "location",
      value: "x".repeat(limits.titleLength + 1),
    },
    {
      field: "description",
      value: "x".repeat(limits.descriptionLength + 1),
    },
    {
      field: "responsibilities",
      value: "x".repeat(limits.notesLength + 1),
    },
    {
      field: "accomplishments",
      value: "x".repeat(limits.notesLength + 1),
    },
    {
      field: "notes",
      value: "x".repeat(limits.notesLength + 1),
    },
    {
      field: "directionIds",
      value: identifiers(
        "direction",
        limits.associationCount + 1,
      ),
    },
    {
      field: "roleIds",
      value: identifiers(
        "role",
        limits.associationCount + 1,
      ),
    },
    {
      field: "skillIds",
      value: identifiers(
        "skill",
        limits.associationCount + 1,
      ),
    },
    {
      field: "tagIds",
      value: identifiers(
        "tag",
        limits.tagCount + 1,
      ),
    },
  ])(
    "reports a single validation issue for invalid $field",
    ({ field, value }) => {
      const result =
        growthCreateCareerHistoryPayloadSchema.safeParse({
          ...minimumCreation,
          [field]: value,
        });

      expect(result.success).toBe(false);

      if (!result.success) {
        const issues = result.error.issues.filter(
          (issue) => issue.path[0] === field,
        );

        expect(issues).toHaveLength(1);
      }
    },
  );

  it("reports a single issue for reversed dates", () => {
    const result =
      growthCreateCareerHistoryPayloadSchema.safeParse({
        ...minimumCreation,
        startDate: {
          precision: "year",
          value: "2025",
        },
        endDate: {
          precision: "year",
          value: "2020",
        },
      });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues).toHaveLength(1);

      expect(
        result.error.issues[0]?.path,
      ).toEqual(["endDate"]);
    }
  });

  it("reports a single issue for current experience with an end date", () => {
    const result =
      growthCreateCareerHistoryPayloadSchema.safeParse({
        ...minimumCreation,
        isCurrent: true,
        endDate: {
          precision: "year",
          value: "2024",
        },
      });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues).toHaveLength(1);

      expect(
        result.error.issues[0]?.path,
      ).toEqual(["endDate"]);
    }
  });

  it("does not duplicate invalid date field issues", () => {
    const result =
      growthCreateCareerHistoryPayloadSchema.safeParse({
        ...minimumCreation,
        startDate: {
          precision: "year",
          value: "0000",
        },
        endDate: {
          precision: "year",
          value: "2024",
        },
      });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues).toHaveLength(1);

      expect(
        result.error.issues[0]?.path,
      ).toEqual(["startDate", "value"]);
    }
  });

  it("reports independent invalid fields without duplication", () => {
    const result =
      growthCreateCareerHistoryPayloadSchema.safeParse({
        ...minimumCreation,
        title: "x".repeat(limits.titleLength + 1),
        notes: "x".repeat(limits.notesLength + 1),
      });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues).toHaveLength(2);

      expect(
        result.error.issues.map(
          (issue) => issue.path.join("."),
        ).sort(),
      ).toEqual([
        "notes",
        "title",
      ]);
    }
  });
});
