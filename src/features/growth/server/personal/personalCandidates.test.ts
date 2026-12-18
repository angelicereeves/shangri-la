import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_INITIAL_ENTITY_VERSION,
} from "@/config/growth";

import {
  growthInterestSchema,
  growthDevelopmentAreaSchema,
} from "@/lib/validation/growth/personal";

import {
  parseGrowthPersonalRequest,
} from "@/lib/validation/growth/personalDispatch";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  createGrowthInterestCandidate,
  createGrowthDevelopmentAreaCandidate,
  createGrowthInterestUpdateCandidate,
  createGrowthDevelopmentAreaUpdateCandidate,
} from "./personalCandidates";

import type {
  GrowthPersonalCandidateContext,
} from "./personalCandidates";

/* =========================================================
   Test fixtures
========================================================= */

const USER_ID = "user-001";

const TIMESTAMP =
  "2026-12-17T12:00:00.000Z";

const ARCHIVE_TIMESTAMP =
  "2026-12-17T13:00:00.000Z";

const context = Object.freeze({
  userId: USER_ID,
  timestamp: TIMESTAMP,
});

const commonFields = {
  title: "Learn Guitar",
  description: "Develop musical ability",
  motivation: "Enjoy playing music",
  notes: "Practice every morning",
  favorite: true,
  tagIds: ["tag-001", "tag-002"],
  organization: {
    kind: "domain" as const,
    id: "domain-001",
  },
};

function interestPayload(
  overrides: Record<string, unknown> = {},
) {
  const request = parseGrowthPersonalRequest({
    operationId: "operation-001",
    operationType: "personal.createInterest",
    payload: {
      title: "Learn Guitar",
      ...overrides,
    },
  });

  if (
    request.operationType !== "personal.createInterest"
  ) {
    throw new Error("Unexpected operation.");
  }

  return request.payload;
}

function developmentAreaPayload(
  overrides: Record<string, unknown> = {},
) {
  const request = parseGrowthPersonalRequest({
    operationId: "operation-002",
    operationType: "personal.createDevelopmentArea",
    payload: {
      title: "Communication",
      ...overrides,
    },
  });

  if (
    request.operationType !==
    "personal.createDevelopmentArea"
  ) {
    throw new Error("Unexpected operation.");
  }

  return request.payload;
}

function createInterest(
  overrides: Record<string, unknown> = {},
) {
  return createGrowthInterestCandidate(context, {
    entityId: "interest-001",
    payload: interestPayload(overrides),
  });
}

function createDevelopmentArea(
  overrides: Record<string, unknown> = {},
) {
  return createGrowthDevelopmentAreaCandidate(context, {
    entityId: "development-area-001",
    payload: developmentAreaPayload(overrides),
  });
}

/* =========================================================
   Shared candidate test adapters
========================================================= */

const entityCases = [
  {
    name: "interest",
    entityId: "interest-001",
    schema: growthInterestSchema,
    create: createInterest,
    update: createGrowthInterestUpdateCandidate,
  },
  {
    name: "development area",
    entityId: "development-area-001",
    schema: growthDevelopmentAreaSchema,
    create: createDevelopmentArea,
    update: createGrowthDevelopmentAreaUpdateCandidate,
  },
] as const;

/* =========================================================
   Shared creation behavior
========================================================= */

describe.each(entityCases)(
  "$name creation candidates",
  ({ entityId, schema, create }) => {
    it("uses authoritative entity identity", () => {
      expect(create()).toMatchObject({
        id: entityId,
        userId: USER_ID,
      });
    });

    it("initializes authoritative metadata", () => {
      expect(create()).toMatchObject({
        schemaVersion: GROWTH_SCHEMA_VERSION,
        version: GROWTH_INITIAL_ENTITY_VERSION,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
      });
    });

    it("initializes an active entity", () => {
      expect(create()).not.toHaveProperty("archivedAt");
    });

    it("defaults favorite to false", () => {
      expect(create().favorite).toBe(false);
    });

    it("defaults tag associations to an empty array", () => {
      expect(create().tagIds).toEqual([]);
    });

    it.each([
      "description",
      "motivation",
      "notes",
      "organization",
      "desiredOutcome",
    ])("omits absent optional field %s", (field) => {
      expect(create()).not.toHaveProperty(field);
    });

    it.each([
      "operationId",
      "operationType",
      "expectedVersion",
      "entityId",
      "status",
      "progress",
      "deletedAt",
    ])("does not introduce request field %s", (field) => {
      expect(create()).not.toHaveProperty(field);
    });

    it("preserves all shared editable fields", () => {
      expect(create(commonFields)).toMatchObject(
        commonFields,
      );
    });

    it("preserves explicit empty optional text", () => {
      expect(
        create({
          description: "",
          motivation: "",
          notes: "",
        }),
      ).toMatchObject({
        description: "",
        motivation: "",
        notes: "",
      });
    });

    it("produces a canonical minimal document", () => {
      const candidate = create();

      expect(
        parseCanonicalGrowthDocument(candidate, schema),
      ).toStrictEqual(candidate);
    });

    it("produces a canonical populated document", () => {
      const candidate = create(commonFields);

      expect(
        parseCanonicalGrowthDocument(candidate, schema),
      ).toStrictEqual(candidate);
    });

    it("constructs deterministic values", () => {
      expect(create(commonFields)).toStrictEqual(
        create(commonFields),
      );
    });

    it("constructs independent objects", () => {
      const first = create(commonFields);
      const second = create(commonFields);

      expect(first).not.toBe(second);
      expect(first.tagIds).not.toBe(second.tagIds);

      expect(first.organization).not.toBe(
        second.organization,
      );
    });

    it.each([
      ["Learn Guitar", "learn guitar"],
      ["UPPERCASE", "uppercase"],
      ["  Learn Guitar  ", "learn guitar"],
      ["CAFÉ", "café"],
      ["CAFE\u0301", "café"],
      ["SHQIP Ë Ç", "shqip ë ç"],
      ["日本語", "日本語"],
      ["🎸 Guitar", "🎸 guitar"],
    ])(
      "normalizes searchable title %s",
      (title, normalizedTitle) => {
        expect(create({ title }).normalizedTitle)
          .toBe(normalizedTitle);
      },
    );

    it("preserves the validated display title", () => {
      const candidate = create({
        title: "  Learn Guitar  ",
      });

      expect(candidate.title).toBe("Learn Guitar");
    });

    it.each([
      "domain",
      "category",
      "subcategory",
    ] as const)(
      "preserves %s organization references",
      (kind) => {
        const organization = {
          kind,
          id: "organization-001",
        };

        expect(
          create({ organization }).organization,
        ).toStrictEqual(organization);
      },
    );
  },
);

/* =========================================================
   Shared update behavior
========================================================= */

describe.each(entityCases)(
  "$name update candidates",
  ({ schema, create, update }) => {
    it("updates every shared editable field", () => {
      const stored = create();

      const changes = {
        title: "Updated Title",
        description: "Updated description",
        motivation: "Updated motivation",
        notes: "Updated notes",
        favorite: true,
        tagIds: ["tag-003"],
        organization: {
          kind: "category" as const,
          id: "category-001",
        },
      };

      expect(update(stored, changes)).toMatchObject({
        ...changes,
        normalizedTitle: "updated title",
      });
    });

    it("preserves omitted fields", () => {
      const stored = create(commonFields);

      expect(
        update(stored, {
          title: "Different Title",
        }),
      ).toStrictEqual({
        ...stored,
        title: "Different Title",
        normalizedTitle: "different title",
      });
    });

    it("preserves all authoritative metadata", () => {
      const stored = {
        ...create(commonFields),
        version: 17,
        updatedAt: ARCHIVE_TIMESTAMP,
      };

      const candidate = update(stored, {
        title: "Updated",
      });

      expect(candidate).toMatchObject({
        id: stored.id,
        userId: stored.userId,
        schemaVersion: stored.schemaVersion,
        version: stored.version,
        createdAt: stored.createdAt,
        updatedAt: stored.updatedAt,
      });
    });

    it("does not archive an active entity", () => {
      const candidate = update(create(), {
        notes: "Updated",
      });

      expect(candidate).not.toHaveProperty(
        "archivedAt",
      );
    });

    it("preserves existing archival metadata", () => {
      const stored = {
        ...create(),
        archivedAt: ARCHIVE_TIMESTAMP,
        updatedAt: ARCHIVE_TIMESTAMP,
        version: 2,
      };

      const candidate = update(stored, {
        notes: "Updated",
      });

      expect(candidate.archivedAt)
        .toBe(ARCHIVE_TIMESTAMP);
    });

    it.each([
      "description",
      "motivation",
      "notes",
      "organization",
    ] as const)(
      "removes optional field %s with null",
      (field) => {
        const stored = create(commonFields);

        const candidate = update(stored, {
          [field]: null,
        });

        expect(candidate).not.toHaveProperty(field);
        expect(stored).toHaveProperty(field);
      },
    );

    it.each([
      "description",
      "motivation",
      "notes",
      "organization",
    ] as const)(
      "does not introduce absent field %s when cleared",
      (field) => {
        const candidate = update(create(), {
          [field]: null,
        });

        expect(candidate).not.toHaveProperty(field);
      },
    );

    it.each([
      "description",
      "motivation",
      "notes",
    ] as const)(
      "preserves an explicitly empty %s",
      (field) => {
        const candidate = update(
          create(commonFields),
          {
            [field]: "",
          },
        );

        expect(candidate[field]).toBe("");
      },
    );

    it("removes all optional shared fields together", () => {
      const candidate = update(
        create(commonFields),
        {
          description: null,
          motivation: null,
          notes: null,
          organization: null,
        },
      );

      for (const field of [
        "description",
        "motivation",
        "notes",
        "organization",
      ]) {
        expect(candidate).not.toHaveProperty(field);
      }

      expect(
        parseCanonicalGrowthDocument(candidate, schema),
      ).toStrictEqual(candidate);
    });

    it("clears tag associations", () => {
      const candidate = update(
        create(commonFields),
        {
          tagIds: [],
        },
      );

      expect(candidate.tagIds).toEqual([]);
    });

    it("supports disabling favorite", () => {
      const candidate = update(
        create(commonFields),
        {
          favorite: false,
        },
      );

      expect(candidate.favorite).toBe(false);
    });

    it("supports enabling favorite", () => {
      expect(
        update(create(), {
          favorite: true,
        }).favorite,
      ).toBe(true);
    });

    it("preserves canonical Unicode normalization", () => {
      const candidate = update(create(), {
        title: "CAFE\u0301",
      });

      expect(candidate.title).toBe("CAFE\u0301");
      expect(candidate.normalizedTitle).toBe("café");
    });

    it("produces an equivalent no-op candidate", () => {
      const stored = create(commonFields);

      const candidate = update(stored, {
        title: stored.title,
        favorite: stored.favorite,
        tagIds: [...stored.tagIds],
      });

      expect(candidate).toStrictEqual(stored);
      expect(candidate).not.toBe(stored);
    });

    it("preserves a no-op when clearing absent fields", () => {
      const stored = create();

      expect(
        update(stored, {
          description: null,
          motivation: null,
          notes: null,
          organization: null,
        }),
      ).toStrictEqual(stored);
    });

    it("clones unchanged mutable fields", () => {
      const stored = create(commonFields);

      const candidate = update(stored, {
        title: "Updated",
      });

      expect(candidate.tagIds)
        .not.toBe(stored.tagIds);

      expect(candidate.organization)
        .not.toBe(stored.organization);
    });

    it("clones newly supplied mutable fields", () => {
      const changes = {
        tagIds: ["tag-003"],
        organization: {
          kind: "subcategory" as const,
          id: "subcategory-001",
        },
      };

      const candidate = update(create(), changes);

      expect(candidate.tagIds)
        .not.toBe(changes.tagIds);

      expect(candidate.organization)
        .not.toBe(changes.organization);

      changes.tagIds.push("tag-004");
      changes.organization.id = "different-id";

      expect(candidate.tagIds).toEqual(["tag-003"]);

      expect(candidate.organization).toEqual({
        kind: "subcategory",
        id: "subcategory-001",
      });
    });

    it("does not mutate the stored entity", () => {
      const stored = create(commonFields);
      const original = structuredClone(stored);

      Object.freeze(stored.tagIds);
      Object.freeze(stored.organization);
      Object.freeze(stored);

      update(stored, {
        title: "Updated",
        description: null,
        favorite: false,
        tagIds: [],
        organization: null,
      });

      expect(stored).toStrictEqual(original);
    });

    it("does not mutate the supplied changes", () => {
      const changes = {
        title: "Updated",
        description: null,
        tagIds: ["tag-003"],
        organization: {
          kind: "category" as const,
          id: "category-001",
        },
      };

      const original = structuredClone(changes);

      Object.freeze(changes.tagIds);
      Object.freeze(changes.organization);
      Object.freeze(changes);

      update(create(), changes);

      expect(changes).toStrictEqual(original);
    });

    it("returns independent results across repeated calls", () => {
      const stored = create(commonFields);
      const changes = { notes: "Updated" };

      const first = update(stored, changes);
      const second = update(stored, changes);

      expect(first).toStrictEqual(second);
      expect(first).not.toBe(second);
      expect(first.tagIds).not.toBe(second.tagIds);

      expect(first.organization)
        .not.toBe(second.organization);
    });

    it("produces a canonical updated document", () => {
      const candidate = update(
        create(commonFields),
        {
          title: "Updated Title",
          description: null,
          motivation: "New motivation",
          notes: "",
          favorite: false,
          tagIds: [],
          organization: null,
        },
      );

      expect(
        parseCanonicalGrowthDocument(candidate, schema),
      ).toStrictEqual(candidate);
    });

    it("does not introduce undefined optional properties", () => {
      const candidate = update(create(), {
        title: "Updated",
        description: undefined,
        motivation: undefined,
        notes: undefined,
        organization: undefined,
      });

      expect(candidate).not.toHaveProperty(
        "description",
      );

      expect(candidate).not.toHaveProperty(
        "motivation",
      );

      expect(candidate).not.toHaveProperty("notes");

      expect(candidate).not.toHaveProperty(
        "organization",
      );

      expect(
        parseCanonicalGrowthDocument(candidate, schema),
      ).toStrictEqual(candidate);
    });
  },
);

/* =========================================================
   Creation input isolation
========================================================= */

describe("Personal Growth creation input isolation", () => {
  it("does not retain mutable interest payload references", () => {
    const payload = interestPayload(commonFields);
    const original = structuredClone(payload);

    Object.freeze(payload.tagIds);
    Object.freeze(payload.organization);
    Object.freeze(payload);

    const candidate = createGrowthInterestCandidate(
      context,
      {
        entityId: "interest-001",
        payload,
      },
    );

    expect(payload).toStrictEqual(original);

    expect(candidate.tagIds).not.toBe(payload.tagIds);

    expect(candidate.organization)
      .not.toBe(payload.organization);
  });

  it("does not retain mutable development area payload references", () => {
    const payload = developmentAreaPayload({
      ...commonFields,
      desiredOutcome: "Improve confidence",
    });

    const original = structuredClone(payload);

    Object.freeze(payload.tagIds);
    Object.freeze(payload.organization);
    Object.freeze(payload);

    const candidate =
      createGrowthDevelopmentAreaCandidate(
        context,
        {
          entityId: "development-area-001",
          payload,
        },
      );

    expect(payload).toStrictEqual(original);

    expect(candidate.tagIds).not.toBe(payload.tagIds);

    expect(candidate.organization)
      .not.toBe(payload.organization);
  });
});

/* =========================================================
   Authoritative creation context
========================================================= */

const invalidContexts = [
  {
    userId: "",
    timestamp: TIMESTAMP,
  },
  {
    userId: "invalid/user",
    timestamp: TIMESTAMP,
  },
  {
    userId: USER_ID,
    timestamp: "invalid",
  },
  {
    userId: USER_ID,
    timestamp: "2026-12-17T12:00:00Z",
  },
  {
    userId: USER_ID,
    timestamp: "2026-12-17T13:00:00.000+01:00",
  },
  {
    userId: USER_ID,
    timestamp: "2026-02-30T12:00:00.000Z",
  },
] satisfies GrowthPersonalCandidateContext[];

describe("Personal Growth trusted creation metadata", () => {
  it.each(invalidContexts)(
    "rejects invalid interest context %#",
    (invalidContext) => {
      expect(() =>
        createGrowthInterestCandidate(
          invalidContext,
          {
            entityId: "interest-001",
            payload: interestPayload(),
          },
        ),
      ).toThrow();
    },
  );

  it.each(invalidContexts)(
    "rejects invalid development area context %#",
    (invalidContext) => {
      expect(() =>
        createGrowthDevelopmentAreaCandidate(
          invalidContext,
          {
            entityId: "development-area-001",
            payload: developmentAreaPayload(),
          },
        ),
      ).toThrow();
    },
  );

  it.each([
    "",
    "invalid/id",
    ".",
    "..",
    " surrounding-space ",
  ])("rejects invalid interest identity %s", (entityId) => {
    expect(() =>
      createGrowthInterestCandidate(context, {
        entityId,
        payload: interestPayload(),
      }),
    ).toThrow();
  });

  it.each([
    "",
    "invalid/id",
    ".",
    "..",
    " surrounding-space ",
  ])(
    "rejects invalid development area identity %s",
    (entityId) => {
      expect(() =>
        createGrowthDevelopmentAreaCandidate(
          context,
          {
            entityId,
            payload: developmentAreaPayload(),
          },
        ),
      ).toThrow();
    },
  );
});

/* =========================================================
   Interest-specific field isolation
========================================================= */

describe("Interest candidate field isolation", () => {
  it("does not introduce a desired outcome", () => {
    expect(createInterest(commonFields))
      .not.toHaveProperty("desiredOutcome");
  });

  it("does not copy unexpected creation fields", () => {
    const payload = {
      ...interestPayload(),
      desiredOutcome: "Unsupported",
      userId: "another-user",
      id: "caller-controlled",
      version: 999,
      archivedAt: TIMESTAMP,
      normalizedTitle: "incorrect",
    };

    const candidate = createGrowthInterestCandidate(
      context,
      {
        entityId: "interest-001",
        payload,
      },
    );

    expect(candidate).toStrictEqual(createInterest());
  });

  it("does not apply unexpected update fields", () => {
    const stored = createInterest(commonFields);

    const changes = {
      title: "Updated",
      desiredOutcome: "Unsupported",
      userId: "another-user",
      id: "caller-controlled",
      version: 999,
      archivedAt: TIMESTAMP,
      normalizedTitle: "incorrect",
    };

    const candidate =
      createGrowthInterestUpdateCandidate(
        stored,
        changes,
      );

    expect(candidate).toStrictEqual({
      ...stored,
      title: "Updated",
      normalizedTitle: "updated",
    });
  });
});

/* =========================================================
   Development area desired outcome
========================================================= */

describe("Development area desired outcome candidates", () => {
  it("preserves a supplied desired outcome", () => {
    expect(
      createDevelopmentArea({
        desiredOutcome: "Communicate confidently",
      }).desiredOutcome,
    ).toBe("Communicate confidently");
  });

  it("preserves an explicitly empty desired outcome", () => {
    expect(
      createDevelopmentArea({
        desiredOutcome: "",
      }).desiredOutcome,
    ).toBe("");
  });

  it("omits an unspecified desired outcome", () => {
    expect(createDevelopmentArea())
      .not.toHaveProperty("desiredOutcome");
  });

  it("updates the desired outcome", () => {
    const stored = createDevelopmentArea({
      desiredOutcome: "Original outcome",
    });

    const candidate =
      createGrowthDevelopmentAreaUpdateCandidate(
        stored,
        {
          desiredOutcome: "Updated outcome",
        },
      );

    expect(candidate.desiredOutcome)
      .toBe("Updated outcome");

    expect(stored.desiredOutcome)
      .toBe("Original outcome");
  });

  it("adds a previously absent desired outcome", () => {
    const candidate =
      createGrowthDevelopmentAreaUpdateCandidate(
        createDevelopmentArea(),
        {
          desiredOutcome: "New outcome",
        },
      );

    expect(candidate.desiredOutcome)
      .toBe("New outcome");
  });

  it("removes a desired outcome with null", () => {
    const candidate =
      createGrowthDevelopmentAreaUpdateCandidate(
        createDevelopmentArea({
          desiredOutcome: "Original outcome",
        }),
        {
          desiredOutcome: null,
        },
      );

    expect(candidate)
      .not.toHaveProperty("desiredOutcome");
  });

  it("does not introduce a cleared absent desired outcome", () => {
    const stored = createDevelopmentArea();

    const candidate =
      createGrowthDevelopmentAreaUpdateCandidate(
        stored,
        {
          desiredOutcome: null,
        },
      );

    expect(candidate).toStrictEqual(stored);
  });

  it("preserves an omitted desired outcome", () => {
    const candidate =
      createGrowthDevelopmentAreaUpdateCandidate(
        createDevelopmentArea({
          desiredOutcome: "Original outcome",
        }),
        {
          title: "Updated Title",
        },
      );

    expect(candidate.desiredOutcome)
      .toBe("Original outcome");
  });

  it("preserves an undefined desired outcome change", () => {
    const stored = createDevelopmentArea({
      desiredOutcome: "Original outcome",
    });

    expect(
      createGrowthDevelopmentAreaUpdateCandidate(
        stored,
        {
          desiredOutcome: undefined,
        },
      ),
    ).toStrictEqual(stored);
  });

  it("supports an explicitly empty updated desired outcome", () => {
    const candidate =
      createGrowthDevelopmentAreaUpdateCandidate(
        createDevelopmentArea({
          desiredOutcome: "Original outcome",
        }),
        {
          desiredOutcome: "",
        },
      );

    expect(candidate.desiredOutcome).toBe("");
  });

  it("recognizes equivalent desired outcome candidates", () => {
    const stored = createDevelopmentArea({
      desiredOutcome: "Original outcome",
    });

    expect(
      createGrowthDevelopmentAreaUpdateCandidate(
        stored,
        {
          desiredOutcome: "Original outcome",
        },
      ),
    ).toStrictEqual(stored);
  });

  it("supports simultaneous shared and specific updates", () => {
    const stored = createDevelopmentArea({
      ...commonFields,
      desiredOutcome: "Original outcome",
    });

    const candidate =
      createGrowthDevelopmentAreaUpdateCandidate(
        stored,
        {
          title: "New Development Area",
          motivation: null,
          desiredOutcome: "New outcome",
          favorite: false,
          tagIds: [],
        },
      );

    expect(candidate).toMatchObject({
      title: "New Development Area",
      normalizedTitle: "new development area",
      desiredOutcome: "New outcome",
      favorite: false,
      tagIds: [],
    });

    expect(candidate).not.toHaveProperty("motivation");

    expect(
      parseCanonicalGrowthDocument(
        candidate,
        growthDevelopmentAreaSchema,
      ),
    ).toStrictEqual(candidate);
  });

  it("does not copy unexpected creation metadata", () => {
    const payload = {
      ...developmentAreaPayload({
        desiredOutcome: "Improve confidence",
      }),
      id: "caller-controlled",
      userId: "another-user",
      version: 999,
      archivedAt: TIMESTAMP,
      normalizedTitle: "incorrect",
    };

    const candidate =
      createGrowthDevelopmentAreaCandidate(
        context,
        {
          entityId: "development-area-001",
          payload,
        },
      );

    expect(candidate).toStrictEqual(
      createDevelopmentArea({
        desiredOutcome: "Improve confidence",
      }),
    );
  });

  it("does not apply unexpected update metadata", () => {
    const stored = createDevelopmentArea(commonFields);

    const changes = {
      desiredOutcome: "Updated outcome",
      id: "caller-controlled",
      userId: "another-user",
      version: 999,
      archivedAt: TIMESTAMP,
      normalizedTitle: "incorrect",
    };

    const candidate =
      createGrowthDevelopmentAreaUpdateCandidate(
        stored,
        changes,
      );

    expect(candidate).toStrictEqual({
      ...stored,
      desiredOutcome: "Updated outcome",
    });
  });

  it("produces a canonical fully populated document", () => {
    const candidate = createDevelopmentArea({
      ...commonFields,
      desiredOutcome: "Improve confidence",
    });

    expect(
      parseCanonicalGrowthDocument(
        candidate,
        growthDevelopmentAreaSchema,
      ),
    ).toStrictEqual(candidate);
  });
});
