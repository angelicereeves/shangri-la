import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GROWTH_INTEREST_OPERATION_TYPES,
  GROWTH_DEVELOPMENT_AREA_OPERATION_TYPES,
  GROWTH_PERSONAL_OPERATION_TYPES,
  type GrowthPersonalOperationType,
} from "@/types/growth/personalOperations";

import {
  GROWTH_PERSONAL_REQUEST_SCHEMAS,
  isGrowthPersonalOperation,

  growthCreateInterestPayloadSchema,
  growthCreateDevelopmentAreaPayloadSchema,

  growthInterestChangesSchema,
  growthDevelopmentAreaChangesSchema,

  growthUpdateInterestPayloadSchema,
  growthUpdateDevelopmentAreaPayloadSchema,

  growthInterestLifecyclePayloadSchema,
  growthDevelopmentAreaLifecyclePayloadSchema,

  type GrowthPersonalOperation,
  type GrowthPersonalRequest,
  type GrowthPersonalRequestFor,
} from "./personalMutations";

/* =========================================================
   Shared fixtures
========================================================= */

const TIMESTAMP = "2026-12-17T10:00:00.000Z";

const CREATE = {
  title: "Learn Guitar",
};

const VERSIONED = {
  entityId: "entity-1",
  expectedVersion: 1,
};

const limits = GROWTH_VALIDATION_LIMITS;

const EXPECTED_OPERATIONS = [
  "personal.createInterest",
  "personal.updateInterest",
  "personal.archiveInterest",
  "personal.restoreInterest",
  "personal.createDevelopmentArea",
  "personal.updateDevelopmentArea",
  "personal.archiveDevelopmentArea",
  "personal.restoreDevelopmentArea",
] as const;

/* =========================================================
   Operation classifications
========================================================= */

describe("Growth personal operation classifications", () => {
  it("defines exactly eight supported operations", () => {
    expect(GROWTH_PERSONAL_OPERATION_TYPES)
      .toStrictEqual(EXPECTED_OPERATIONS);

    expect(Object.keys(GROWTH_PERSONAL_REQUEST_SCHEMAS))
      .toStrictEqual(EXPECTED_OPERATIONS);
  });

  it("classifies interest operations", () => {
    expect(GROWTH_INTEREST_OPERATION_TYPES)
      .toStrictEqual(EXPECTED_OPERATIONS.slice(0, 4));
  });

  it("classifies development area operations", () => {
    expect(GROWTH_DEVELOPMENT_AREA_OPERATION_TYPES)
      .toStrictEqual(EXPECTED_OPERATIONS.slice(4));
  });

  it("freezes all operation registries", () => {
    expect(Object.isFrozen(
      GROWTH_INTEREST_OPERATION_TYPES,
    )).toBe(true);

    expect(Object.isFrozen(
      GROWTH_DEVELOPMENT_AREA_OPERATION_TYPES,
    )).toBe(true);

    expect(Object.isFrozen(
      GROWTH_PERSONAL_OPERATION_TYPES,
    )).toBe(true);

    expect(Object.isFrozen(
      GROWTH_PERSONAL_REQUEST_SCHEMAS,
    )).toBe(true);
  });

  it("maintains operation type compatibility", () => {
    expectTypeOf<GrowthPersonalOperation>()
      .toEqualTypeOf<GrowthPersonalOperationType>();

    expectTypeOf<
      GrowthPersonalRequest["operationType"]
    >().toEqualTypeOf<GrowthPersonalOperationType>();
  });

  it.each(EXPECTED_OPERATIONS)(
    "recognizes %s",
    (operation) => {
      expect(isGrowthPersonalOperation(operation))
        .toBe(true);
    },
  );

  it.each([
    null,
    undefined,
    123,
    true,
    {},
    [],
    "",
    "constructor",
    "__proto__",
    "toString",
    "hasOwnProperty",
    "personal",
    "personal.create",
    "personal.deleteInterest",
    "personal.deleteDevelopmentArea",
    "personal.CreateInterest",
    "personal.createInterest.extra",
    "skill.createSkill",
    "path.createPath",
    "organization.createDomain",
  ])("rejects unsupported operation %j", (value) => {
    expect(isGrowthPersonalOperation(value))
      .toBe(false);
  });
});

/* =========================================================
   Shared creation payload validation
========================================================= */

const creationCases = [
  {
    name: "interest",
    schema: growthCreateInterestPayloadSchema,
  },
  {
    name: "development area",
    schema: growthCreateDevelopmentAreaPayloadSchema,
  },
] as const;

describe.each(creationCases)(
  "Growth $name creation payload",
  ({ schema }) => {
    it("applies creation defaults", () => {
      expect(schema.parse(CREATE)).toStrictEqual({
        title: CREATE.title,
        favorite: false,
        tagIds: [],
      });
    });

    it("accepts fully populated shared fields", () => {
      const payload = {
        ...CREATE,
        description: "Develop guitar skills.",
        motivation: "Enjoy playing music.",
        notes: "Practice regularly.",
        favorite: true,
        organization: {
          kind: "category",
          id: "category-1",
        },
        tagIds: ["tag-1", "tag-2"],
      };

      expect(schema.parse(payload))
        .toStrictEqual(payload);
    });

    it("requires a title", () => {
      expect(schema.safeParse({}).success)
        .toBe(false);
    });

    it("trims surrounding title whitespace", () => {
      expect(schema.parse({
        title: "  Learn Guitar  ",
      }).title).toBe("Learn Guitar");
    });

    it.each([
      "",
      " ",
      null,
      123,
      true,
      {},
      [],
      "a".repeat(limits.titleLength + 1),
    ])("rejects invalid title %j", (title) => {
      expect(schema.safeParse({
        ...CREATE,
        title,
      }).success).toBe(false);
    });

    it.each([
      { id: "entity-1" },
      { entityId: "entity-1" },
      { userId: "another-user" },
      { schemaVersion: 1 },
      { version: 1 },
      { expectedVersion: 1 },
      { createdAt: TIMESTAMP },
      { updatedAt: TIMESTAMP },
      { archivedAt: TIMESTAMP },
      { normalizedTitle: "learn guitar" },
      { operationId: "operation-1" },
      { status: "active" },
      { progress: 50 },
      { unexpected: true },
    ])("rejects controlled fields %j", (extra) => {
      expect(schema.safeParse({
        ...CREATE,
        ...extra,
      }).success).toBe(false);
    });

    it.each([
      { description: null },
      { motivation: null },
      { notes: null },
      { organization: null },
      { favorite: null },
      { favorite: "true" },
      { tagIds: null },
      { tagIds: ["tag-1", "tag-1"] },
      { tagIds: ["invalid/id"] },
      {
        organization: {
          kind: "folder",
          id: "folder-1",
        },
      },
      {
        organization: {
          kind: "domain",
          id: "domain-1",
          userId: "another-user",
        },
      },
    ])("rejects invalid creation fields %j", (extra) => {
      expect(schema.safeParse({
        ...CREATE,
        ...extra,
      }).success).toBe(false);
    });

    it.each([
      "domain",
      "category",
      "subcategory",
    ] as const)(
      "accepts organization kind %s",
      (kind) => {
        expect(schema.safeParse({
          ...CREATE,
          organization: {
            kind,
            id: "organization-1",
          },
        }).success).toBe(true);
      },
    );

    const textFields = [
      ["description", limits.descriptionLength],
      ["motivation", limits.notesLength],
      ["notes", limits.notesLength],
    ] as const;

    describe.each(textFields)(
      "%s boundaries",
      (field, maximumLength) => {
        it("accepts the maximum supported length", () => {
          expect(schema.safeParse({
            ...CREATE,
            [field]: "a".repeat(maximumLength),
          }).success).toBe(true);
        });

        it("rejects excessive length", () => {
          expect(schema.safeParse({
            ...CREATE,
            [field]: "a".repeat(maximumLength + 1),
          }).success).toBe(false);
        });

        it.each([123, true, {}, []])(
          "rejects invalid text value %j",
          (value) => {
            expect(schema.safeParse({
              ...CREATE,
              [field]: value,
            }).success).toBe(false);
          },
        );
      },
    );

    it("accepts maximum tag capacity", () => {
      const tagIds = Array.from(
        { length: limits.tagCount },
        (_, index) => "tag-" + index,
      );

      expect(schema.safeParse({
        ...CREATE,
        tagIds,
      }).success).toBe(true);
    });

    it("rejects excessive tag capacity", () => {
      const tagIds = Array.from(
        { length: limits.tagCount + 1 },
        (_, index) => "tag-" + index,
      );

      expect(schema.safeParse({
        ...CREATE,
        tagIds,
      }).success).toBe(false);
    });

    it("does not mutate the supplied payload", () => {
      const payload = Object.freeze({
        title: "  Learn Guitar  ",
      });

      expect(schema.parse(payload).title)
        .toBe("Learn Guitar");

      expect(payload.title)
        .toBe("  Learn Guitar  ");
    });
  },
);

/* =========================================================
   Shared update payload validation
========================================================= */

const updateCases = [
  {
    name: "interest",
    schema: growthUpdateInterestPayloadSchema,
    changesSchema: growthInterestChangesSchema,
  },
  {
    name: "development area",
    schema: growthUpdateDevelopmentAreaPayloadSchema,
    changesSchema: growthDevelopmentAreaChangesSchema,
  },
] as const;

describe.each(updateCases)(
  "Growth $name update payload",
  ({ schema, changesSchema }) => {
    it.each([
      { title: "Updated title" },
      { description: "Updated description" },
      { motivation: "Updated motivation" },
      { notes: "Updated notes" },
      { favorite: true },
      { favorite: false },
      { tagIds: ["tag-1"] },
      { tagIds: [] },
      {
        organization: {
          kind: "domain",
          id: "domain-1",
        },
      },
    ])("accepts valid changes %j", (changes) => {
      expect(schema.parse({
        ...VERSIONED,
        changes,
      })).toStrictEqual({
        ...VERSIONED,
        changes,
      });
    });

    it.each([
      "description",
      "motivation",
      "notes",
      "organization",
    ])("supports clearing %s", (field) => {
      const changes = {
        [field]: null,
      };

      expect(schema.parse({
        ...VERSIONED,
        changes,
      })).toStrictEqual({
        ...VERSIONED,
        changes,
      });
    });

    it("supports clearing all optional shared fields", () => {
      const changes = {
        description: null,
        motivation: null,
        notes: null,
        organization: null,
        tagIds: [],
      };

      expect(schema.parse({
        ...VERSIONED,
        changes,
      })).toStrictEqual({
        ...VERSIONED,
        changes,
      });
    });

    it("does not introduce creation defaults", () => {
      expect(changesSchema.parse({
        title: "Updated title",
      })).toStrictEqual({
        title: "Updated title",
      });
    });

    it.each([
      {},
      { title: undefined },
      { notes: undefined },
      {
        title: undefined,
        favorite: undefined,
        tagIds: undefined,
      },
    ])("rejects ineffective empty changes %j", (changes) => {
      expect(changesSchema.safeParse(changes).success)
        .toBe(false);
    });

    it.each([
      { title: null },
      { title: "" },
      { title: " " },
      { favorite: null },
      { favorite: "false" },
      { tagIds: null },
      { tagIds: ["tag-1", "tag-1"] },
      { tagIds: ["invalid/id"] },
      { organization: {} },
      { description: 123 },
      { motivation: true },
      { notes: [] },
    ])("rejects invalid changes %j", (changes) => {
      expect(changesSchema.safeParse(changes).success)
        .toBe(false);
    });

    it.each([
      { id: "another-entity" },
      { entityId: "another-entity" },
      { userId: "another-user" },
      { schemaVersion: 1 },
      { version: 2 },
      { expectedVersion: 2 },
      { createdAt: TIMESTAMP },
      { updatedAt: TIMESTAMP },
      { archivedAt: TIMESTAMP },
      { normalizedTitle: "updated title" },
      { status: "active" },
      { progress: 50 },
      { unexpected: true },
    ])("rejects controlled changes %j", (extra) => {
      expect(changesSchema.safeParse({
        title: "Updated title",
        ...extra,
      }).success).toBe(false);
    });

    it.each([
      { entityId: undefined },
      { entityId: "" },
      { entityId: "invalid/id" },
      { expectedVersion: undefined },
      { expectedVersion: 0 },
      { expectedVersion: -1 },
      { expectedVersion: 1.5 },
      { expectedVersion: "1" },
      { expectedVersion: limits.maximumVersion + 1 },
      { userId: "another-user" },
      { version: 1 },
      { unexpected: true },
    ])("rejects invalid update metadata %j", (extra) => {
      expect(schema.safeParse({
        ...VERSIONED,
        changes: { favorite: true },
        ...extra,
      }).success).toBe(false);
    });

    it("requires changes", () => {
      expect(schema.safeParse(VERSIONED).success)
        .toBe(false);
    });

    it("rejects null changes", () => {
      expect(schema.safeParse({
        ...VERSIONED,
        changes: null,
      }).success).toBe(false);
    });

    const textFields = [
      ["title", limits.titleLength],
      ["description", limits.descriptionLength],
      ["motivation", limits.notesLength],
      ["notes", limits.notesLength],
    ] as const;

    describe.each(textFields)(
      "%s update boundaries",
      (field, maximumLength) => {
        it("accepts maximum supported length", () => {
          expect(changesSchema.safeParse({
            [field]: "a".repeat(maximumLength),
          }).success).toBe(true);
        });

        it("rejects excessive length", () => {
          expect(changesSchema.safeParse({
            [field]: "a".repeat(maximumLength + 1),
          }).success).toBe(false);
        });
      },
    );

    it("accepts maximum tag capacity", () => {
      const tagIds = Array.from(
        { length: limits.tagCount },
        (_, index) => "tag-" + index,
      );

      expect(changesSchema.safeParse({
        tagIds,
      }).success).toBe(true);
    });

    it("rejects excessive tag capacity", () => {
      const tagIds = Array.from(
        { length: limits.tagCount + 1 },
        (_, index) => "tag-" + index,
      );

      expect(changesSchema.safeParse({
        tagIds,
      }).success).toBe(false);
    });
  },
);

/* =========================================================
   Entity-specific payload restrictions
========================================================= */

describe("Growth interest-specific mutation restrictions", () => {
  it.each([
    "Become more confident",
    "",
    null,
  ])("rejects desired outcome on creation %j", (desiredOutcome) => {
    expect(growthCreateInterestPayloadSchema.safeParse({
      ...CREATE,
      desiredOutcome,
    }).success).toBe(false);
  });

  it.each([
    "Become more confident",
    "",
    null,
  ])("rejects desired outcome on update %j", (desiredOutcome) => {
    expect(growthInterestChangesSchema.safeParse({
      desiredOutcome,
    }).success).toBe(false);
  });
});

describe("Growth development area-specific mutations", () => {
  it("accepts a desired outcome on creation", () => {
    expect(growthCreateDevelopmentAreaPayloadSchema.parse({
      ...CREATE,
      desiredOutcome: "Develop confidence.",
    }).desiredOutcome).toBe("Develop confidence.");
  });

  it("accepts a desired outcome on update", () => {
    expect(growthDevelopmentAreaChangesSchema.parse({
      desiredOutcome: "Communicate confidently.",
    })).toStrictEqual({
      desiredOutcome: "Communicate confidently.",
    });
  });

  it("supports clearing a desired outcome", () => {
    expect(growthDevelopmentAreaChangesSchema.parse({
      desiredOutcome: null,
    })).toStrictEqual({
      desiredOutcome: null,
    });
  });

  it("rejects null desired outcome on creation", () => {
    expect(growthCreateDevelopmentAreaPayloadSchema.safeParse({
      ...CREATE,
      desiredOutcome: null,
    }).success).toBe(false);
  });

  it.each([
    123,
    true,
    [],
    {},
    "a".repeat(limits.descriptionLength + 1),
  ])("rejects invalid desired outcome %j", (desiredOutcome) => {
    expect(growthCreateDevelopmentAreaPayloadSchema.safeParse({
      ...CREATE,
      desiredOutcome,
    }).success).toBe(false);

    expect(growthDevelopmentAreaChangesSchema.safeParse({
      desiredOutcome,
    }).success).toBe(false);
  });

  it("accepts maximum desired outcome length", () => {
    const desiredOutcome =
      "a".repeat(limits.descriptionLength);

    expect(growthCreateDevelopmentAreaPayloadSchema.safeParse({
      ...CREATE,
      desiredOutcome,
    }).success).toBe(true);

    expect(growthDevelopmentAreaChangesSchema.safeParse({
      desiredOutcome,
    }).success).toBe(true);
  });
});

/* =========================================================
   Lifecycle payload validation
========================================================= */

const lifecycleCases = [
  {
    name: "interest",
    schema: growthInterestLifecyclePayloadSchema,
  },
  {
    name: "development area",
    schema: growthDevelopmentAreaLifecyclePayloadSchema,
  },
] as const;

describe.each(lifecycleCases)(
  "Growth $name lifecycle payload",
  ({ schema }) => {
    it("accepts valid versioned lifecycle payloads", () => {
      expect(schema.parse(VERSIONED))
        .toStrictEqual(VERSIONED);
    });

    it.each([
      { entityId: undefined },
      { entityId: "" },
      { entityId: "invalid/id" },
      { expectedVersion: undefined },
      { expectedVersion: 0 },
      { expectedVersion: -1 },
      { expectedVersion: 1.5 },
      { expectedVersion: "1" },
      { expectedVersion: limits.maximumVersion + 1 },
      { userId: "another-user" },
      { archivedAt: TIMESTAMP },
      { updatedAt: TIMESTAMP },
      { version: 1 },
      { changes: { favorite: true } },
      { reason: "Archive reason" },
      { unexpected: true },
    ])("rejects invalid lifecycle fields %j", (extra) => {
      expect(schema.safeParse({
        ...VERSIONED,
        ...extra,
      }).success).toBe(false);
    });
  },
);

/* =========================================================
   Complete operation request envelopes
========================================================= */

const requestCases = [
  ["personal.createInterest", CREATE],
  [
    "personal.updateInterest",
    {
      ...VERSIONED,
      changes: { favorite: true },
    },
  ],
  ["personal.archiveInterest", VERSIONED],
  ["personal.restoreInterest", VERSIONED],
  [
    "personal.createDevelopmentArea",
    {
      ...CREATE,
      desiredOutcome: "Improve confidence.",
    },
  ],
  [
    "personal.updateDevelopmentArea",
    {
      ...VERSIONED,
      changes: { desiredOutcome: null },
    },
  ],
  ["personal.archiveDevelopmentArea", VERSIONED],
  ["personal.restoreDevelopmentArea", VERSIONED],
] as const;

describe.each(requestCases)(
  "Growth %s request envelope",
  (operationType, payload) => {
    const schema =
      GROWTH_PERSONAL_REQUEST_SCHEMAS[operationType];

    const request = {
      operationId: "operation-1",
      operationType,
      payload,
    };

    it("accepts its operation-specific request", () => {
      expect(schema.safeParse(request).success)
        .toBe(true);
    });

    it.each([
      "",
      " ",
      "invalid/id",
      undefined,
      null,
      123,
    ])("rejects invalid operation ID %j", (operationId) => {
      expect(schema.safeParse({
        ...request,
        operationId,
      }).success).toBe(false);
    });

    it.each([
      { userId: "another-user" },
      { schemaVersion: 1 },
      { unexpected: true },
      { payload: null },
      { payload: undefined },
      { operationType: undefined },
    ])("rejects invalid request envelope %j", (extra) => {
      expect(schema.safeParse({
        ...request,
        ...extra,
      }).success).toBe(false);
    });

    it.each(
      EXPECTED_OPERATIONS.filter(
        (operation) => operation !== operationType,
      ),
    )("rejects mismatched operation %s", (otherOperation) => {
      expect(schema.safeParse({
        ...request,
        operationType: otherOperation,
      }).success).toBe(false);
    });

    it("rejects unknown payload fields", () => {
      expect(schema.safeParse({
        ...request,
        payload: {
          ...payload,
          unexpected: true,
        },
      }).success).toBe(false);
    });
  },
);

/* =========================================================
   Operation-specific parsed request types
========================================================= */

describe("Growth personal parsed request types", () => {
  it("preserves interest creation discrimination", () => {
    type Request =
      GrowthPersonalRequestFor<"personal.createInterest">;

    expectTypeOf<Request["operationType"]>()
      .toEqualTypeOf<"personal.createInterest">();

    expectTypeOf<Request["payload"]["favorite"]>()
      .toEqualTypeOf<boolean>();

    expectTypeOf<Request["payload"]["tagIds"]>()
      .toEqualTypeOf<string[]>();
  });

  it("preserves development area update discrimination", () => {
    type Request =
      GrowthPersonalRequestFor<
        "personal.updateDevelopmentArea"
      >;

    expectTypeOf<Request["operationType"]>()
      .toEqualTypeOf<"personal.updateDevelopmentArea">();

    expectTypeOf<
      Request["payload"]["changes"]["desiredOutcome"]
    >().toEqualTypeOf<string | null | undefined>();
  });

  it("preserves lifecycle concurrency contracts", () => {
    type Request =
      GrowthPersonalRequestFor<"personal.archiveInterest">;

    expectTypeOf<Request["payload"]["entityId"]>()
      .toEqualTypeOf<string>();

    expectTypeOf<Request["payload"]["expectedVersion"]>()
      .toEqualTypeOf<number>();
  });
});
