import {
  describe,
  expect,
  it,
} from "vitest";

import {
  GROWTH_VALIDATION_LIMITS,
  GROWTH_ASSESSED_PROFICIENCY_LEVELS,
} from "@/config/growth";

import {
  growthCreateCareerRolePayloadSchema,
  growthCareerRoleChangesSchema,
  growthUpdateCareerRolePayloadSchema,
  growthCareerRoleLifecyclePayloadSchema,
} from "./careerMutations";

const limits = GROWTH_VALIDATION_LIMITS;

const target = {
  entityId: "role-1",
  expectedVersion: 1,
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

function requirements(count: number) {
  return Array.from(
    { length: count },
    (_, index) => ({
      skillId: `skill-${index + 1}`,
      requiredProficiency: 3,
    }),
  );
}

/* =========================================================
   Career role creation
========================================================= */

describe("Career role creation payloads", () => {
  it("applies all creation defaults", () => {
    expect(
      growthCreateCareerRolePayloadSchema.parse({
        title: "Full-Stack Developer",
      }),
    ).toEqual({
      title: "Full-Stack Developer",
      favorite: false,
      tagIds: [],
      directionIds: [],
      skillRequirements: [],
    });
  });

  it("accepts a complete creation payload", () => {
    const payload = {
      title: "Full-Stack Developer",
      description: "Develop reliable applications.",
      responsibilities: "Build and maintain software.",
      qualifications: "Experience with TypeScript.",
      notes: "Potential future role.",
      organization,
      tagIds: ["tag-1"],
      directionIds: ["direction-1", "direction-2"],
      favorite: true,
      skillRequirements: [
        {
          skillId: "typescript",
          requiredProficiency: 4,
          notes: "Strong practical experience.",
        },
        {
          skillId: "react",
          requiredProficiency: 3,
        },
      ],
    };

    expect(
      growthCreateCareerRolePayloadSchema.parse(
        payload,
      ),
    ).toEqual(payload);
  });

  it("trims surrounding title whitespace", () => {
    expect(
      growthCreateCareerRolePayloadSchema.parse({
        title: "  Software Engineer  ",
      }).title,
    ).toBe("Software Engineer");
  });

  it("does not mutate creation inputs", () => {
    const payload = Object.freeze({
      title: "Software Engineer",
    });

    growthCreateCareerRolePayloadSchema.parse(payload);

    expect(payload).toEqual({
      title: "Software Engineer",
    });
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
      growthCreateCareerRolePayloadSchema.safeParse({
        title,
      }).success,
    ).toBe(false);
  });

  it("accepts maximum title length", () => {
    expect(
      growthCreateCareerRolePayloadSchema.safeParse({
        title: "x".repeat(limits.titleLength),
      }).success,
    ).toBe(true);
  });

  it.each([
    "description",
    "responsibilities",
    "qualifications",
    "notes",
    "organization",
    "tagIds",
    "directionIds",
    "skillRequirements",
    "favorite",
  ])("rejects null creation field %s", (field) => {
    expect(
      growthCreateCareerRolePayloadSchema.safeParse({
        title: "Engineer",
        [field]: null,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Editable role fields
========================================================= */

describe("Career role changes", () => {
  it.each([
    { title: "Updated role" },
    { description: "Updated description" },
    { responsibilities: "Updated responsibilities" },
    { qualifications: "Updated qualifications" },
    { notes: "Updated notes" },
    { organization },
    { tagIds: ["tag-1"] },
    { directionIds: ["direction-1"] },
    { skillRequirements: requirements(2) },
    { favorite: true },
    { favorite: false },
  ])("accepts individual changes %j", (changes) => {
    expect(
      growthCareerRoleChangesSchema.parse(changes),
    ).toEqual(changes);
  });

  it.each([
    "description",
    "responsibilities",
    "qualifications",
    "notes",
    "organization",
  ])("permits explicit clearing of %s", (field) => {
    const changes = {
      [field]: null,
    };

    expect(
      growthCareerRoleChangesSchema.parse(changes),
    ).toEqual(changes);
  });

  it.each([
    "title",
    "favorite",
    "tagIds",
    "directionIds",
    "skillRequirements",
  ])("rejects null required field %s", (field) => {
    expect(
      growthCareerRoleChangesSchema.safeParse({
        [field]: null,
      }).success,
    ).toBe(false);
  });

  it.each([
    "tagIds",
    "directionIds",
    "skillRequirements",
  ])("accepts empty replacement array %s", (field) => {
    const changes = {
      [field]: [],
    };

    expect(
      growthCareerRoleChangesSchema.parse(changes),
    ).toEqual(changes);
  });

  it.each([
    {},
    { title: undefined },
    { favorite: undefined },
    { skillRequirements: undefined },
    {
      title: undefined,
      notes: undefined,
      directionIds: undefined,
    },
  ])("rejects empty effective changes %j", (changes) => {
    expect(
      growthCareerRoleChangesSchema.safeParse(
        changes,
      ).success,
    ).toBe(false);
  });

  it("does not inject creation defaults", () => {
    expect(
      growthCareerRoleChangesSchema.parse({
        title: "Engineer",
      }),
    ).toEqual({
      title: "Engineer",
    });
  });
});

/* =========================================================
   Shared creation and update validation
========================================================= */

const surfaces = [
  {
    name: "creation",
    parse: (fields: Record<string, unknown>) =>
      growthCreateCareerRolePayloadSchema.safeParse({
        title: "Engineer",
        ...fields,
      }),
  },
  {
    name: "changes",
    parse: (fields: Record<string, unknown>) =>
      growthCareerRoleChangesSchema.safeParse(fields),
  },
];

describe.each(surfaces)(
  "Career role $name validation",
  ({ parse }) => {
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
      "operationId",
      "operationType",
      "changed",
      "skillIds",
      "pathIds",
      "targetDate",
      "motivation",
      "desiredOutcome",
      "skillGaps",
      "readiness",
      "readinessScore",
      "currentProficiency",
      "missingSkillIds",
      "unknownField",
    ])("rejects unsupported field %s", (field) => {
      expect(
        parse({
          title: "Engineer",
          [field]: "injected",
        }).success,
      ).toBe(false);
    });

    describe.each([
      {
        field: "description",
        maximum: limits.descriptionLength,
      },
      {
        field: "responsibilities",
        maximum: limits.notesLength,
      },
      {
        field: "qualifications",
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
      {
        field: "tagIds",
        maximum: limits.tagCount,
      },
      {
        field: "directionIds",
        maximum: limits.associationCount,
      },
    ])("$field associations", ({ field, maximum }) => {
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
      "accepts favorite %s",
      (favorite) => {
        expect(
          parse({ favorite }).success,
        ).toBe(true);
      },
    );

    it.each([
      "true",
      "false",
      0,
      1,
      {},
      [],
    ])("rejects invalid favorite %j", (favorite) => {
      expect(
        parse({ favorite }).success,
      ).toBe(false);
    });

    it("allows identical IDs across collections", () => {
      expect(
        parse({
          tagIds: ["shared-id"],
          directionIds: ["shared-id"],
          skillRequirements: [
            {
              skillId: "shared-id",
              requiredProficiency: 3,
            },
          ],
        }).success,
      ).toBe(true);
    });
  },
);

/* =========================================================
   Skill requirement mutation validation
========================================================= */

describe.each(surfaces)(
  "Career role $name skill requirements",
  ({ parse }) => {
    it.each(GROWTH_ASSESSED_PROFICIENCY_LEVELS)(
      "accepts proficiency level %i",
      (requiredProficiency) => {
        expect(
          parse({
            skillRequirements: [
              {
                skillId: "skill-1",
                requiredProficiency,
              },
            ],
          }).success,
        ).toBe(true);
      },
    );

    it.each([
      undefined,
      null,
      0,
      -1,
      6,
      1.5,
      NaN,
      Infinity,
      -Infinity,
      "3",
      true,
      {},
      [],
    ])("rejects invalid proficiency %j", (value) => {
      expect(
        parse({
          skillRequirements: [
            {
              skillId: "skill-1",
              requiredProficiency: value,
            },
          ],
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
    ])("rejects invalid skill identifier %j", (skillId) => {
      expect(
        parse({
          skillRequirements: [
            {
              skillId,
              requiredProficiency: 3,
            },
          ],
        }).success,
      ).toBe(false);
    });

    it.each([
      0,
      1,
      limits.associationCount - 1,
      limits.associationCount,
    ])("accepts %i unique requirements", (count) => {
      expect(
        parse({
          skillRequirements: requirements(count),
        }).success,
      ).toBe(true);
    });

    it.each([
      limits.associationCount + 1,
      limits.associationCount + 10,
    ])("rejects %i requirements", (count) => {
      expect(
        parse({
          skillRequirements: requirements(count),
        }).success,
      ).toBe(false);
    });

    it.each(
      Array.from(
        { length: limits.associationCount - 1 },
        (_, index) => index + 1,
      ),
    )("rejects duplicate skill at position %i", (position) => {
      const entries = requirements(
        limits.associationCount,
      );

      entries[position] = {
        skillId: entries[0].skillId,
        requiredProficiency: 5,
      };

      expect(
        parse({
          skillRequirements: entries,
        }).success,
      ).toBe(false);
    });

    const proficiencyPairs =
      GROWTH_ASSESSED_PROFICIENCY_LEVELS.flatMap(
        (first) =>
          GROWTH_ASSESSED_PROFICIENCY_LEVELS.map(
            (second) => [first, second] as const,
          ),
      );

    it.each(proficiencyPairs)(
      "rejects duplicate skill with levels %i and %i",
      (first, second) => {
        expect(
          parse({
            skillRequirements: [
              {
                skillId: "skill-1",
                requiredProficiency: first,
              },
              {
                skillId: "skill-1",
                requiredProficiency: second,
              },
            ],
          }).success,
        ).toBe(false);
      },
    );

    it.each([
      1,
      limits.notesLength - 1,
      limits.notesLength,
    ])("accepts requirement notes length %i", (length) => {
      expect(
        parse({
          skillRequirements: [
            {
              skillId: "skill-1",
              requiredProficiency: 3,
              notes: "x".repeat(length),
            },
          ],
        }).success,
      ).toBe(true);
    });

    it.each([
      null,
      123,
      true,
      {},
      [],
      "x".repeat(limits.notesLength + 1),
    ])("rejects invalid requirement notes %j", (notes) => {
      expect(
        parse({
          skillRequirements: [
            {
              skillId: "skill-1",
              requiredProficiency: 3,
              notes,
            },
          ],
        }).success,
      ).toBe(false);
    });

    it.each([
      "id",
      "userId",
      "version",
      "currentProficiency",
      "targetProficiency",
      "gap",
      "skillGap",
      "missing",
      "met",
      "skillTitle",
      "archivedAt",
      "unknownField",
    ])("rejects unsupported requirement field %s", (field) => {
      expect(
        parse({
          skillRequirements: [
            {
              skillId: "skill-1",
              requiredProficiency: 3,
              [field]: "injected",
            },
          ],
        }).success,
      ).toBe(false);
    });

    it.each([
      null,
      true,
      123,
      "skill-1",
      {},
      [null],
      [123],
      ["skill-1"],
      [[]],
      [{}],
      [{ skillId: "skill-1" }],
      [{ requiredProficiency: 3 }],
    ])("rejects malformed requirement array %j", (value) => {
      expect(
        parse({
          skillRequirements: value,
        }).success,
      ).toBe(false);
    });

    it("preserves requirement ordering", () => {
      const skillRequirements = [
        {
          skillId: "skill-z",
          requiredProficiency: 5,
        },
        {
          skillId: "skill-a",
          requiredProficiency: 1,
        },
        {
          skillId: "skill-m",
          requiredProficiency: 3,
        },
      ];

      const result = parse({
        skillRequirements,
      });

      expect(result.success).toBe(true);

      if (result.success) {
        expect(result.data.skillRequirements).toEqual(
          skillRequirements,
        );
      }
    });

    it("does not mutate nested requirement inputs", () => {
      const entry = Object.freeze({
        skillId: "skill-1",
        requiredProficiency: 3,
      });

      const skillRequirements = Object.freeze([
        entry,
      ]);

      expect(
        parse({ skillRequirements }).success,
      ).toBe(true);

      expect(skillRequirements).toEqual([
        {
          skillId: "skill-1",
          requiredProficiency: 3,
        },
      ]);
    });
  },
);

/* =========================================================
   Versioned role mutations
========================================================= */

describe.each([
  {
    name: "update",
    schema: growthUpdateCareerRolePayloadSchema,
    fields: {
      changes: {
        title: "Updated role",
      },
    },
  },
  {
    name: "lifecycle",
    schema: growthCareerRoleLifecyclePayloadSchema,
    fields: {},
  },
])("Career role $name concurrency", ({ schema, fields }) => {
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
  ])("rejects invalid entity identifier %j", (entityId) => {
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
    "archivedAt",
    "normalizedTitle",
    "operationId",
    "operationType",
    "unknownField",
  ])("rejects unexpected envelope field %s", (field) => {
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
   Role update and lifecycle boundaries
========================================================= */

describe("Career role update payloads", () => {
  it.each([
    undefined,
    null,
    {},
    [],
    true,
    "changes",
  ])("rejects invalid changes %j", (changes) => {
    expect(
      growthUpdateCareerRolePayloadSchema.safeParse({
        ...target,
        changes,
      }).success,
    ).toBe(false);
  });

  it("accepts complete requirement replacement", () => {
    const payload = {
      ...target,
      changes: {
        skillRequirements: requirements(3),
        directionIds: ["direction-2"],
      },
    };

    expect(
      growthUpdateCareerRolePayloadSchema.parse(
        payload,
      ),
    ).toEqual(payload);
  });

  it("accepts clearing optional fields and arrays", () => {
    const payload = {
      ...target,
      changes: {
        description: null,
        responsibilities: null,
        qualifications: null,
        notes: null,
        organization: null,
        directionIds: [],
        skillRequirements: [],
        tagIds: [],
        favorite: false,
      },
    };

    expect(
      growthUpdateCareerRolePayloadSchema.parse(
        payload,
      ),
    ).toEqual(payload);
  });
});

describe("Career role lifecycle payloads", () => {
  it("accepts only target and expected version", () => {
    expect(
      growthCareerRoleLifecyclePayloadSchema.parse(
        target,
      ),
    ).toEqual(target);
  });

  it.each([
    "status",
    "changes",
    "reason",
    "archivedAt",
    "title",
    "favorite",
    "skillRequirements",
    "directionIds",
    "tagIds",
    "organization",
    "skillGaps",
  ])("rejects lifecycle field %s", (field) => {
    expect(
      growthCareerRoleLifecyclePayloadSchema.safeParse({
        ...target,
        [field]: "injected",
      }).success,
    ).toBe(false);
  });
});
