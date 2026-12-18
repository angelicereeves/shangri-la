import {
  describe,
  expect,
  it,
} from "vitest";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GROWTH_CAREER_DIRECTION_STATUSES,
} from "@/types/growth/lifecycle";

import {
  growthCreateCareerDirectionPayloadSchema,
  growthCareerDirectionChangesSchema,
  growthUpdateCareerDirectionPayloadSchema,
  growthChangeCareerDirectionStatusPayloadSchema,
  growthCareerDirectionLifecyclePayloadSchema,
} from "./careerMutations";

const limits = GROWTH_VALIDATION_LIMITS;

const target = {
  entityId: "direction-1",
  expectedVersion: 1,
};

function identifiers(
  prefix: string,
  count: number,
): string[] {
  return Array.from(
    { length: count },
    (_, index) => `${prefix}-${index + 1}`,
  );
}

const organization = {
  kind: "domain",
  id: "domain-1",
} as const;

/* =========================================================
   Career direction creation
========================================================= */

describe("Career direction creation payloads", () => {
  it("applies all creation defaults", () => {
    expect(
      growthCreateCareerDirectionPayloadSchema.parse({
        title: "Software Engineering",
      }),
    ).toEqual({
      title: "Software Engineering",
      favorite: false,
      tagIds: [],
      skillIds: [],
      pathIds: [],
    });
  });

  it("accepts a complete creation payload", () => {
    const payload = {
      title: "Software Engineering",
      description: "Build reliable applications.",
      motivation: "Develop technical expertise.",
      desiredOutcome: "Become a senior engineer.",
      notes: "Long-term direction.",
      organization,
      tagIds: ["tag-1"],
      skillIds: ["skill-1"],
      pathIds: ["path-1"],
      favorite: true,
      targetDate: "2030-12-31",
    };

    expect(
      growthCreateCareerDirectionPayloadSchema.parse(
        payload,
      ),
    ).toEqual(payload);
  });

  it("normalizes surrounding title whitespace", () => {
    expect(
      growthCreateCareerDirectionPayloadSchema.parse({
        title: "  Software Engineering  ",
      }).title,
    ).toBe("Software Engineering");
  });

  it("does not mutate the supplied payload", () => {
    const payload = Object.freeze({
      title: "Software Engineering",
    });

    growthCreateCareerDirectionPayloadSchema.parse(
      payload,
    );

    expect(payload).toEqual({
      title: "Software Engineering",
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
  ])("rejects invalid creation title %j", (title) => {
    expect(
      growthCreateCareerDirectionPayloadSchema.safeParse({
        title,
      }).success,
    ).toBe(false);
  });

  it("accepts the maximum title length", () => {
    expect(
      growthCreateCareerDirectionPayloadSchema.safeParse({
        title: "x".repeat(limits.titleLength),
      }).success,
    ).toBe(true);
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
    "operationId",
    "operationType",
    "changed",
    "unknownField",
  ])("rejects protected creation field %s", (field) => {
    expect(
      growthCreateCareerDirectionPayloadSchema.safeParse({
        title: "Engineering",
        [field]: "injected",
      }).success,
    ).toBe(false);
  });

  it.each(GROWTH_CAREER_DIRECTION_STATUSES)(
    "rejects client-controlled initial status %s",
    (status) => {
      expect(
        growthCreateCareerDirectionPayloadSchema.safeParse({
          title: "Engineering",
          status,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "description",
    "motivation",
    "desiredOutcome",
    "notes",
    "organization",
    "targetDate",
    "tagIds",
    "skillIds",
    "pathIds",
    "favorite",
  ])("rejects null creation field %s", (field) => {
    expect(
      growthCreateCareerDirectionPayloadSchema.safeParse({
        title: "Engineering",
        [field]: null,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Editable direction fields
========================================================= */

describe("Career direction changes", () => {
  const validChanges = [
    { title: "New direction" },
    { description: "New description" },
    { motivation: "New motivation" },
    { desiredOutcome: "New outcome" },
    { notes: "New notes" },
    { organization },
    { tagIds: ["tag-1"] },
    { skillIds: ["skill-1"] },
    { pathIds: ["path-1"] },
    { favorite: true },
    { favorite: false },
    { targetDate: "2030-01-01" },
  ];

  it.each(validChanges)(
    "accepts individual editable fields %j",
    (changes) => {
      expect(
        growthCareerDirectionChangesSchema.parse(
          changes,
        ),
      ).toEqual(changes);
    },
  );

  it.each([
    "description",
    "motivation",
    "desiredOutcome",
    "notes",
    "organization",
    "targetDate",
  ])("permits explicit clearing of %s", (field) => {
    const changes = {
      [field]: null,
    };

    expect(
      growthCareerDirectionChangesSchema.parse(
        changes,
      ),
    ).toEqual(changes);
  });

  it.each([
    "title",
    "favorite",
    "tagIds",
    "skillIds",
    "pathIds",
  ])("rejects clearing required field %s", (field) => {
    expect(
      growthCareerDirectionChangesSchema.safeParse({
        [field]: null,
      }).success,
    ).toBe(false);
  });

  it.each([
    "tagIds",
    "skillIds",
    "pathIds",
  ])("permits empty replacement array %s", (field) => {
    const changes = {
      [field]: [],
    };

    expect(
      growthCareerDirectionChangesSchema.parse(
        changes,
      ),
    ).toEqual(changes);
  });

  it.each([
    {},
    { title: undefined },
    { favorite: undefined },
    { description: undefined },
    {
      title: undefined,
      favorite: undefined,
      notes: undefined,
    },
  ])("rejects empty effective changes %j", (changes) => {
    expect(
      growthCareerDirectionChangesSchema.safeParse(
        changes,
      ).success,
    ).toBe(false);
  });

  it("does not inject creation defaults into changes", () => {
    expect(
      growthCareerDirectionChangesSchema.parse({
        title: "Engineering",
      }),
    ).toEqual({
      title: "Engineering",
    });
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
    "operationId",
    "operationType",
    "changed",
    "unknownField",
  ])("rejects protected change field %s", (field) => {
    expect(
      growthCareerDirectionChangesSchema.safeParse({
        title: "Engineering",
        [field]: "injected",
      }).success,
    ).toBe(false);
  });

  it.each(GROWTH_CAREER_DIRECTION_STATUSES)(
    "rejects status %s in ordinary updates",
    (status) => {
      expect(
        growthCareerDirectionChangesSchema.safeParse({
          status,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Shared creation and update validation
========================================================= */

const surfaces = [
  {
    name: "creation",
    parse: (fields: Record<string, unknown>) =>
      growthCreateCareerDirectionPayloadSchema.safeParse({
        title: "Engineering",
        ...fields,
      }),
  },
  {
    name: "changes",
    parse: (fields: Record<string, unknown>) =>
      growthCareerDirectionChangesSchema.safeParse(
        fields,
      ),
  },
];

describe.each(surfaces)(
  "Career direction $name field validation",
  ({ parse }) => {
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
    ];

    describe.each(textFields)(
      "$field text boundaries",
      ({ field, maximum }) => {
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
      },
    );

    const associationFields = [
      {
        field: "tagIds",
        maximum: limits.tagCount,
      },
      {
        field: "skillIds",
        maximum: limits.associationCount,
      },
      {
        field: "pathIds",
        maximum: limits.associationCount,
      },
    ];

    describe.each(associationFields)(
      "$field association validation",
      ({ field, maximum }) => {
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
        )(
          "rejects duplicate at position %i",
          (position) => {
            const ids = identifiers(
              "entity",
              maximum,
            );

            ids[position] = ids[0];

            expect(
              parse({
                [field]: ids,
              }).success,
            ).toBe(false);
          },
        );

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
      },
    );

    it("allows identical identifiers across collections", () => {
      expect(
        parse({
          tagIds: ["shared-id"],
          skillIds: ["shared-id"],
          pathIds: ["shared-id"],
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

    it.each([
      true,
      false,
    ])("accepts favorite %s", (favorite) => {
      expect(
        parse({ favorite }).success,
      ).toBe(true);
    });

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

    it.each([
      "0001-01-01",
      "1900-02-28",
      "2000-02-29",
      "2020-01-01",
      "2030-12-31",
      "9999-12-31",
    ])("accepts valid target date %s", (targetDate) => {
      expect(
        parse({ targetDate }).success,
      ).toBe(true);
    });

    it.each([
      "",
      "0000-01-01",
      "1900-02-29",
      "2026-02-29",
      "2026-04-31",
      "2026-13-01",
      "2026-00-01",
      "2026-01-00",
      "2026-1-01",
      "2026-01-1",
      "2026",
      "2026-01",
      "2026-01-01T00:00:00.000Z",
      " 2026-01-01",
      20260101,
      {},
    ])("rejects invalid target date %j", (targetDate) => {
      expect(
        parse({ targetDate }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Versioned mutation payloads
========================================================= */

describe("Career direction versioned payloads", () => {
  const versionedSurfaces = [
    {
      name: "update",
      schema: growthUpdateCareerDirectionPayloadSchema,
      fields: {
        changes: {
          title: "Updated direction",
        },
      },
    },
    {
      name: "status",
      schema:
        growthChangeCareerDirectionStatusPayloadSchema,
      fields: {
        status: "pursuing",
      },
    },
    {
      name: "lifecycle",
      schema:
        growthCareerDirectionLifecyclePayloadSchema,
      fields: {},
    },
  ];

  describe.each(versionedSurfaces)(
    "$name concurrency metadata",
    ({ schema, fields }) => {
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
    },
  );

  it.each([
    undefined,
    null,
    {},
    [],
    true,
    "changes",
  ])("rejects invalid update changes %j", (changes) => {
    expect(
      growthUpdateCareerDirectionPayloadSchema.safeParse({
        ...target,
        changes,
      }).success,
    ).toBe(false);
  });

  it("accepts explicit clearing in versioned updates", () => {
    const payload = {
      ...target,
      changes: {
        description: null,
        organization: null,
        targetDate: null,
        skillIds: [],
        pathIds: [],
        favorite: false,
      },
    };

    expect(
      growthUpdateCareerDirectionPayloadSchema.parse(
        payload,
      ),
    ).toEqual(payload);
  });
});

/* =========================================================
   Direction status mutations
========================================================= */

describe("Career direction status payloads", () => {
  it.each(GROWTH_CAREER_DIRECTION_STATUSES)(
    "accepts supported status %s",
    (status) => {
      expect(
        growthChangeCareerDirectionStatusPayloadSchema.parse({
          ...target,
          status,
        }),
      ).toEqual({
        ...target,
        status,
      });
    },
  );

  it.each([
    undefined,
    null,
    "",
    "active",
    "archived",
    "paused",
    "completed",
    "voided",
    "Exploring",
    " pursuing ",
    true,
    1,
    {},
    [],
  ])("rejects unsupported status %j", (status) => {
    expect(
      growthChangeCareerDirectionStatusPayloadSchema.safeParse({
        ...target,
        status,
      }).success,
    ).toBe(false);
  });

  it("rejects ordinary changes in status mutations", () => {
    expect(
      growthChangeCareerDirectionStatusPayloadSchema.safeParse({
        ...target,
        status: "pursuing",
        changes: {
          title: "Injected title",
        },
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Direction lifecycle mutations
========================================================= */

describe("Career direction lifecycle payloads", () => {
  it("accepts only target and expected version", () => {
    expect(
      growthCareerDirectionLifecyclePayloadSchema.parse(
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
    "skillIds",
    "pathIds",
    "tagIds",
    "organization",
  ])("rejects lifecycle field %s", (field) => {
    expect(
      growthCareerDirectionLifecyclePayloadSchema.safeParse({
        ...target,
        [field]: "injected",
      }).success,
    ).toBe(false);
  });
});
