import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  growthCreatePathPayloadSchema,
  growthCreatePathStepPayloadSchema,
} from "@/lib/validation/growth/pathMutations";

import {
  growthPathSchema,
  growthPathStepSchema,
} from "@/lib/validation/growth/paths";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  createGrowthPathCandidate,
  createGrowthPathStepCandidate,
} from "./pathCandidates";

/* =========================================================
   Test fixtures
========================================================= */

const USER_ID = "user-001";
const PATH_ID = "path-001";
const STEP_ID = "step-001";

const TIMESTAMP =
  "2026-12-17T12:00:00.000Z";

const context = Object.freeze({
  userId: USER_ID,
  timestamp: TIMESTAMP,
});

function createPath(
  overrides: Record<string, unknown> = {},
) {
  return createGrowthPathCandidate(
    context,
    {
      entityId: PATH_ID,

      payload: growthCreatePathPayloadSchema.parse({
        title: "Learn TypeScript",
        ...overrides,
      }),
    },
  );
}

function createStep(
  overrides: Record<string, unknown> = {},
) {
  return createGrowthPathStepCandidate(
    context,
    {
      entityId: STEP_ID,
      pathId: PATH_ID,
      order: 0,

      payload: growthCreatePathStepPayloadSchema.parse({
        pathId: PATH_ID,
        expectedPathVersion: 1,
        title: "Study TypeScript fundamentals",
        ...overrides,
      }),
    },
  );
}

/* =========================================================
   Path creation defaults
========================================================= */

describe("Development path creation candidates", () => {
  it("uses trusted creation identity", () => {
    const candidate = createPath();

    expect(candidate.id).toBe(PATH_ID);
    expect(candidate.userId).toBe(USER_ID);
  });

  it("initializes trusted creation metadata", () => {
    expect(createPath()).toMatchObject({
      schemaVersion: 1,
      version: 1,
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
    });
  });

  it("preserves the display title", () => {
    expect(createPath().title).toBe(
      "Learn TypeScript",
    );
  });

  it("normalizes the searchable title", () => {
    expect(createPath().normalizedTitle).toBe(
      "learn typescript",
    );
  });

  it("initializes empty progress", () => {
    expect(createPath()).toMatchObject({
      totalSteps: 0,
      completedSteps: 0,
      progressBasisPoints: 0,
    });
  });

  it("initializes historical sequencing", () => {
    expect(createPath().eventSequence).toBe(1);
  });

  it("initializes empty associations", () => {
    expect(createPath()).toMatchObject({
      tagIds: [],
      skillIds: [],
    });
  });

  it("defaults favorite to false", () => {
    expect(createPath().favorite).toBe(false);
  });

  it("does not initialize archival metadata", () => {
    expect(createPath()).not.toHaveProperty(
      "archivedAt",
    );
  });

  it("does not initialize completion metadata", () => {
    expect(createPath()).not.toHaveProperty(
      "completedAt",
    );
  });

  it.each([
    "description",
    "notes",
    "organization",
    "targetCompletionDate",
  ])("omits absent optional field %s", (field) => {
    expect(createPath()).not.toHaveProperty(field);
  });

  it("preserves supplied optional fields", () => {
    const candidate = createPath({
      description: "Professional development",
      notes: "Study every morning",
      organization: {
        kind: "domain",
        id: "domain-001",
      },
      targetCompletionDate: "2027-03-01",
      favorite: true,
      tagIds: ["tag-001"],
      skillIds: ["skill-001"],
    });

    expect(candidate).toMatchObject({
      description: "Professional development",
      notes: "Study every morning",
      organization: {
        kind: "domain",
        id: "domain-001",
      },
      targetCompletionDate: "2027-03-01",
      favorite: true,
      tagIds: ["tag-001"],
      skillIds: ["skill-001"],
    });
  });

  it("produces a canonical minimal document", () => {
    const candidate = createPath();

    expect(
      parseCanonicalGrowthDocument(
        candidate,
        growthPathSchema,
      ),
    ).toStrictEqual(candidate);
  });

  it("produces a canonical populated document", () => {
    const candidate = createPath({
      description: "Professional development",
      notes: "Study every morning",
      organization: {
        kind: "domain",
        id: "domain-001",
      },
      targetCompletionDate: "2027-03-01",
      favorite: true,
      tagIds: ["tag-001"],
      skillIds: ["skill-001"],
    });

    expect(
      parseCanonicalGrowthDocument(
        candidate,
        growthPathSchema,
      ),
    ).toStrictEqual(candidate);
  });

  it("constructs deterministic values", () => {
    expect(createPath()).toStrictEqual(
      createPath(),
    );
  });

  it("returns independent candidate objects", () => {
    const first = createPath();
    const second = createPath();

    expect(first).not.toBe(second);
    expect(first.tagIds).not.toBe(second.tagIds);
    expect(first.skillIds).not.toBe(second.skillIds);
  });
});

/* =========================================================
   Step creation defaults
========================================================= */

describe("Development path step creation candidates", () => {
  it("uses trusted creation identity", () => {
    expect(createStep()).toMatchObject({
      id: STEP_ID,
      userId: USER_ID,
      pathId: PATH_ID,
    });
  });

  it("initializes trusted creation metadata", () => {
    expect(createStep()).toMatchObject({
      schemaVersion: 1,
      version: 1,
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
    });
  });

  it("preserves the display title", () => {
    expect(createStep().title).toBe(
      "Study TypeScript fundamentals",
    );
  });

  it("does not introduce a normalized title", () => {
    expect(createStep()).not.toHaveProperty(
      "normalizedTitle",
    );
  });

  it("initializes the not-started lifecycle", () => {
    expect(createStep().status).toBe(
      "not-started",
    );
  });

  it("uses the resolved initial order", () => {
    expect(createStep().order).toBe(0);
  });

  it("initializes empty association arrays", () => {
    expect(createStep()).toMatchObject({
      dependencyIds: [],
      skillIds: [],
      learningItemIds: [],
      practiceSessionIds: [],
    });
  });

  it.each([
    "description",
    "notes",
    "targetCompletionDate",
    "archivedAt",
    "completedAt",
    "expectedPathVersion",
    "eventSequence",
  ])("does not introduce absent field %s", (field) => {
    expect(createStep()).not.toHaveProperty(field);
  });

  it("preserves supplied editable fields", () => {
    expect(
      createStep({
        description: "Complete the fundamentals",
        notes: "Take detailed notes",
        targetCompletionDate: "2027-02-01",
        dependencyIds: ["step-002"],
        skillIds: ["skill-001"],
        learningItemIds: ["learning-001"],
        practiceSessionIds: ["practice-001"],
      }),
    ).toMatchObject({
      description: "Complete the fundamentals",
      notes: "Take detailed notes",
      targetCompletionDate: "2027-02-01",
      dependencyIds: ["step-002"],
      skillIds: ["skill-001"],
      learningItemIds: ["learning-001"],
      practiceSessionIds: ["practice-001"],
    });
  });

  it("produces a canonical minimal document", () => {
    const candidate = createStep();

    expect(
      parseCanonicalGrowthDocument(
        candidate,
        growthPathStepSchema,
      ),
    ).toStrictEqual(candidate);
  });

  it("produces a canonical populated document", () => {
    const candidate = createStep({
      description: "Complete the fundamentals",
      notes: "Take detailed notes",
      targetCompletionDate: "2027-02-01",
      dependencyIds: ["step-002"],
      skillIds: ["skill-001"],
      learningItemIds: ["learning-001"],
      practiceSessionIds: ["practice-001"],
    });

    expect(
      parseCanonicalGrowthDocument(
        candidate,
        growthPathStepSchema,
      ),
    ).toStrictEqual(candidate);
  });

  it("constructs deterministic values", () => {
    expect(createStep()).toStrictEqual(
      createStep(),
    );
  });

  it("returns independent candidate objects", () => {
    const first = createStep();
    const second = createStep();

    expect(first).not.toBe(second);

    expect(first.dependencyIds).not.toBe(
      second.dependencyIds,
    );

    expect(first.skillIds).not.toBe(
      second.skillIds,
    );

    expect(first.learningItemIds).not.toBe(
      second.learningItemIds,
    );

    expect(first.practiceSessionIds).not.toBe(
      second.practiceSessionIds,
    );
  });
});

/* =========================================================
   Initial path lifecycle invariants
========================================================= */

describe("Development path initial lifecycle", () => {
  it("initializes the planned lifecycle", () => {
    expect(createPath().status).toBe("planned");
  });

  it.each([
    "startedAt",
    "completedAt",
    "archivedAt",
  ])("omits initial lifecycle timestamp %s", (field) => {
    expect(createPath()).not.toHaveProperty(field);
  });

  it("initializes planned paths without completed progress", () => {
    expect(createPath()).toMatchObject({
      status: "planned",
      totalSteps: 0,
      completedSteps: 0,
      progressBasisPoints: 0,
      eventSequence: 1,
    });
  });
});

/* =========================================================
   Trusted path creation boundaries
========================================================= */

describe("Development path trusted creation boundaries", () => {
  it.each([
    ["id", "forged-path"],
    ["userId", "another-user"],
    ["schemaVersion", 999],
    ["version", 999],
    ["createdAt", "2020-01-01T00:00:00.000Z"],
    ["updatedAt", "2020-01-01T00:00:00.000Z"],
    ["normalizedTitle", "forged-title"],
    ["status", "completed"],
    ["totalSteps", 100],
    ["completedSteps", 100],
    ["progressBasisPoints", 10000],
    ["eventSequence", 999],
    ["startedAt", TIMESTAMP],
    ["completedAt", TIMESTAMP],
    ["archivedAt", TIMESTAMP],
    ["unexpectedField", "unexpected-value"],
  ] as const)(
    "does not accept request-controlled %s",
    (field, value) => {
      const payload =
        growthCreatePathPayloadSchema.parse({
          title: "Learn TypeScript",
        });

      const contaminated = {
        ...payload,
        [field]: value,
      };

      const candidate = createGrowthPathCandidate(
        context,
        {
          entityId: PATH_ID,
          payload: contaminated,
        },
      );

      expect(candidate).toStrictEqual(createPath());
    },
  );

  it("uses the supplied trusted document identity", () => {
    const candidate = createGrowthPathCandidate(
      context,
      {
        entityId: "another-path",

        payload: growthCreatePathPayloadSchema.parse({
          title: "Learn TypeScript",
        }),
      },
    );

    expect(candidate.id).toBe("another-path");
  });

  it("uses the supplied trusted owner", () => {
    const candidate = createGrowthPathCandidate(
      {
        ...context,
        userId: "another-user",
      },
      {
        entityId: PATH_ID,

        payload: growthCreatePathPayloadSchema.parse({
          title: "Learn TypeScript",
        }),
      },
    );

    expect(candidate.userId).toBe("another-user");
  });

  it("uses the supplied trusted timestamp", () => {
    const timestamp =
      "2026-12-18T09:00:00.000Z";

    const candidate = createGrowthPathCandidate(
      {
        ...context,
        timestamp,
      },
      {
        entityId: PATH_ID,

        payload: growthCreatePathPayloadSchema.parse({
          title: "Learn TypeScript",
        }),
      },
    );

    expect(candidate.createdAt).toBe(timestamp);
    expect(candidate.updatedAt).toBe(timestamp);
  });

  it("does not mutate the supplied payload", () => {
    const payload =
      growthCreatePathPayloadSchema.parse({
        title: "Learn TypeScript",
        tagIds: ["tag-001"],
        skillIds: ["skill-001"],
        organization: {
          kind: "domain",
          id: "domain-001",
        },
      });

    const original = structuredClone(payload);

    createGrowthPathCandidate(context, {
      entityId: PATH_ID,
      payload,
    });

    expect(payload).toStrictEqual(original);
  });

  it("isolates mutable payload references", () => {
    const payload =
      growthCreatePathPayloadSchema.parse({
        title: "Learn TypeScript",
        tagIds: ["tag-001"],
        skillIds: ["skill-001"],
        organization: {
          kind: "domain",
          id: "domain-001",
        },
      });

    const candidate = createGrowthPathCandidate(
      context,
      {
        entityId: PATH_ID,
        payload,
      },
    );

    expect(candidate.tagIds).not.toBe(payload.tagIds);
    expect(candidate.skillIds).not.toBe(payload.skillIds);

    expect(candidate.organization).not.toBe(
      payload.organization,
    );

    payload.tagIds.push("tag-002");
    payload.skillIds.push("skill-002");

    expect(candidate.tagIds).toStrictEqual([
      "tag-001",
    ]);

    expect(candidate.skillIds).toStrictEqual([
      "skill-001",
    ]);
  });
});

/* =========================================================
   Trusted step creation boundaries
========================================================= */

describe("Development path step trusted creation boundaries", () => {
  it.each([
    ["id", "forged-step"],
    ["userId", "another-user"],
    ["pathId", "forged-parent"],
    ["schemaVersion", 999],
    ["version", 999],
    ["createdAt", "2020-01-01T00:00:00.000Z"],
    ["updatedAt", "2020-01-01T00:00:00.000Z"],
    ["normalizedTitle", "forged-title"],
    ["order", 999],
    ["status", "completed"],
    ["completedAt", TIMESTAMP],
    ["archivedAt", TIMESTAMP],
    ["startedAt", TIMESTAMP],
    ["eventSequence", 999],
    ["expectedPathVersion", 999],
    ["unexpectedField", "unexpected-value"],
  ] as const)(
    "does not persist request-controlled %s",
    (field, value) => {
      const payload =
        growthCreatePathStepPayloadSchema.parse({
          pathId: PATH_ID,
          expectedPathVersion: 1,
          title: "Study TypeScript fundamentals",
        });

      const contaminated = {
        ...payload,
        [field]: value,
      };

      const candidate = createGrowthPathStepCandidate(
        context,
        {
          entityId: STEP_ID,
          pathId: PATH_ID,
          order: 0,
          payload: contaminated,
        },
      );

      expect(candidate).toStrictEqual(createStep());
    },
  );

  it("uses the authoritative parent identity", () => {
    const candidate = createGrowthPathStepCandidate(
      context,
      {
        entityId: STEP_ID,
        pathId: "authoritative-parent",
        order: 0,

        payload: growthCreatePathStepPayloadSchema.parse({
          pathId: "request-parent",
          expectedPathVersion: 1,
          title: "Study TypeScript fundamentals",
        }),
      },
    );

    expect(candidate.pathId).toBe(
      "authoritative-parent",
    );
  });

  it.each([0, 1, 5, 25, 199])(
    "preserves resolved order %i",
    (order) => {
      const candidate = createGrowthPathStepCandidate(
        context,
        {
          entityId: STEP_ID,
          pathId: PATH_ID,
          order,

          payload: growthCreatePathStepPayloadSchema.parse({
            pathId: PATH_ID,
            expectedPathVersion: 1,
            title: "Study TypeScript fundamentals",
          }),
        },
      );

      expect(candidate.order).toBe(order);
    },
  );

  it("does not mutate the supplied payload", () => {
    const payload =
      growthCreatePathStepPayloadSchema.parse({
        pathId: PATH_ID,
        expectedPathVersion: 1,
        title: "Study TypeScript fundamentals",
        dependencyIds: ["step-002"],
        skillIds: ["skill-001"],
        learningItemIds: ["learning-001"],
        practiceSessionIds: ["practice-001"],
      });

    const original = structuredClone(payload);

    createGrowthPathStepCandidate(context, {
      entityId: STEP_ID,
      pathId: PATH_ID,
      order: 0,
      payload,
    });

    expect(payload).toStrictEqual(original);
  });

  it.each([
    ["dependencyIds", "step-002"],
    ["skillIds", "skill-001"],
    ["learningItemIds", "learning-001"],
    ["practiceSessionIds", "practice-001"],
  ] as const)(
    "isolates mutable %s references",
    (field, identifier) => {
      const payload =
        growthCreatePathStepPayloadSchema.parse({
          pathId: PATH_ID,
          expectedPathVersion: 1,
          title: "Study TypeScript fundamentals",
          [field]: [identifier],
        });

      const candidate = createGrowthPathStepCandidate(
        context,
        {
          entityId: STEP_ID,
          pathId: PATH_ID,
          order: 0,
          payload,
        },
      );

      expect(candidate[field]).not.toBe(payload[field]);

      payload[field].push("another-identifier");

      expect(candidate[field]).toStrictEqual([
        identifier,
      ]);
    },
  );
});

/* =========================================================
   Path update dependencies
========================================================= */

import {
  growthPathChangesSchema,
} from "@/lib/validation/growth/pathMutations";

import {
  createGrowthPathUpdateCandidate,
} from "./pathCandidates";

/* =========================================================
   Populated path update fixture
========================================================= */

function createPopulatedPath() {
  return createPath({
    description: "Original description",
    notes: "Original notes",
    organization: {
      kind: "domain",
      id: "domain-001",
    },
    targetCompletionDate: "2027-03-01",
    favorite: true,
    tagIds: ["tag-001"],
    skillIds: ["skill-001"],
  });
}

/* =========================================================
   Editable path fields
========================================================= */

describe("Development path editable field updates", () => {
  it("updates the display and normalized titles", () => {
    const candidate = createGrowthPathUpdateCandidate(
      createPath(),
      growthPathChangesSchema.parse({
        title: "Advanced TypeScript",
      }),
    );

    expect(candidate.title).toBe(
      "Advanced TypeScript",
    );

    expect(candidate.normalizedTitle).toBe(
      "advanced typescript",
    );
  });

  it.each([
    ["description", "Updated description"],
    ["notes", "Updated notes"],
    ["targetCompletionDate", "2027-06-01"],
    ["favorite", false],
    ["tagIds", ["tag-002"]],
    ["skillIds", ["skill-002"]],
    [
      "organization",
      {
        kind: "domain",
        id: "domain-002",
      },
    ],
  ] as const)(
    "replaces editable field %s",
    (field, value) => {
      const candidate = createGrowthPathUpdateCandidate(
        createPopulatedPath(),
        growthPathChangesSchema.parse({
          [field]: value,
        }),
      );

      expect(candidate[field]).toStrictEqual(value);
    },
  );

  it("applies multiple editable changes together", () => {
    const candidate = createGrowthPathUpdateCandidate(
      createPopulatedPath(),
      growthPathChangesSchema.parse({
        title: "Advanced TypeScript",
        description: "Updated description",
        notes: "Updated notes",
        organization: {
          kind: "domain",
          id: "domain-002",
        },
        targetCompletionDate: "2027-06-01",
        favorite: false,
        tagIds: ["tag-002"],
        skillIds: ["skill-002"],
      }),
    );

    expect(candidate).toMatchObject({
      title: "Advanced TypeScript",
      normalizedTitle: "advanced typescript",
      description: "Updated description",
      notes: "Updated notes",
      organization: {
        kind: "domain",
        id: "domain-002",
      },
      targetCompletionDate: "2027-06-01",
      favorite: false,
      tagIds: ["tag-002"],
      skillIds: ["skill-002"],
    });
  });

  it.each([
    "description",
    "notes",
    "organization",
    "targetCompletionDate",
  ] as const)(
    "adds previously absent field %s",
    (field) => {
      const populated = createPopulatedPath();

      const candidate = createGrowthPathUpdateCandidate(
        createPath(),
        growthPathChangesSchema.parse({
          [field]: populated[field],
        }),
      );

      expect(candidate[field]).toStrictEqual(
        populated[field],
      );
    },
  );
});

/* =========================================================
   Optional field removal
========================================================= */

describe("Development path optional field removal", () => {
  it.each([
    "description",
    "notes",
    "organization",
    "targetCompletionDate",
  ] as const)(
    "removes %s when explicitly null",
    (field) => {
      const stored = createPopulatedPath();

      const candidate = createGrowthPathUpdateCandidate(
        stored,
        growthPathChangesSchema.parse({
          [field]: null,
        }),
      );

      expect(candidate).not.toHaveProperty(field);
      expect(stored).toHaveProperty(field);
    },
  );

  it.each([
    "description",
    "notes",
    "organization",
    "targetCompletionDate",
  ] as const)(
    "does not introduce %s when removing an absent field",
    (field) => {
      const stored = createPath();

      const candidate = createGrowthPathUpdateCandidate(
        stored,
        growthPathChangesSchema.parse({
          [field]: null,
        }),
      );

      expect(candidate).toStrictEqual(stored);
      expect(candidate).not.toHaveProperty(field);
    },
  );

  it("removes all nullable fields together", () => {
    const candidate = createGrowthPathUpdateCandidate(
      createPopulatedPath(),
      growthPathChangesSchema.parse({
        description: null,
        notes: null,
        organization: null,
        targetCompletionDate: null,
      }),
    );

    expect(candidate).not.toHaveProperty("description");
    expect(candidate).not.toHaveProperty("notes");
    expect(candidate).not.toHaveProperty("organization");

    expect(candidate).not.toHaveProperty(
      "targetCompletionDate",
    );
  });

  it.each([
    "tagIds",
    "skillIds",
  ] as const)(
    "clears %s with an empty array",
    (field) => {
      const candidate = createGrowthPathUpdateCandidate(
        createPopulatedPath(),
        growthPathChangesSchema.parse({
          [field]: [],
        }),
      );

      expect(candidate[field]).toStrictEqual([]);
    },
  );
});

/* =========================================================
   Omitted fields and unchanged candidates
========================================================= */

describe("Development path omitted and unchanged fields", () => {
  it.each([
    "title",
    "description",
    "notes",
    "organization",
    "targetCompletionDate",
    "tagIds",
    "skillIds",
  ] as const)(
    "preserves omitted field %s",
    (field) => {
      const stored = createPopulatedPath();

      const candidate = createGrowthPathUpdateCandidate(
        stored,
        growthPathChangesSchema.parse({
          favorite: false,
        }),
      );

      expect(candidate[field]).toStrictEqual(
        stored[field],
      );
    },
  );

  it("preserves an omitted favorite", () => {
    const candidate = createGrowthPathUpdateCandidate(
      createPopulatedPath(),
      growthPathChangesSchema.parse({
        title: "Updated title",
      }),
    );

    expect(candidate.favorite).toBe(true);
  });

  it.each([
    "title",
    "description",
    "notes",
    "organization",
    "targetCompletionDate",
    "tagIds",
    "skillIds",
  ] as const)(
    "preserves explicitly undefined field %s",
    (field) => {
      const stored = createPopulatedPath();

      const candidate = createGrowthPathUpdateCandidate(
        stored,
        growthPathChangesSchema.parse({
          favorite: false,
          [field]: undefined,
        }),
      );

      expect(candidate[field]).toStrictEqual(
        stored[field],
      );
    },
  );

  it("preserves an explicitly undefined favorite", () => {
    const candidate = createGrowthPathUpdateCandidate(
      createPopulatedPath(),
      growthPathChangesSchema.parse({
        title: "Updated title",
        favorite: undefined,
      }),
    );

    expect(candidate.favorite).toBe(true);
  });

  it("produces equivalent values for unchanged edits", () => {
    const stored = createPopulatedPath();

    const candidate = createGrowthPathUpdateCandidate(
      stored,
      growthPathChangesSchema.parse({
        title: stored.title,
        description: stored.description,
        notes: stored.notes,
        organization: stored.organization,
        targetCompletionDate:
          stored.targetCompletionDate,
        favorite: stored.favorite,
        tagIds: stored.tagIds,
        skillIds: stored.skillIds,
      }),
    );

    expect(candidate).toStrictEqual(stored);
    expect(candidate).not.toBe(stored);
  });
});

/* =========================================================
   Protected path fields
========================================================= */

describe("Development path protected update fields", () => {
  it.each([
    ["id", "forged-path"],
    ["userId", "another-user"],
    ["schemaVersion", 999],
    ["version", 999],
    ["createdAt", "2020-01-01T00:00:00.000Z"],
    ["updatedAt", "2020-01-01T00:00:00.000Z"],
    ["normalizedTitle", "forged-title"],
    ["status", "completed"],
    ["totalSteps", 100],
    ["completedSteps", 100],
    ["progressBasisPoints", 10000],
    ["eventSequence", 999],
    ["startedAt", TIMESTAMP],
    ["completedAt", TIMESTAMP],
    ["archivedAt", TIMESTAMP],
    ["unexpectedField", "unexpected-value"],
  ] as const)(
    "ignores request-controlled %s",
    (field, value) => {
      const stored = createPopulatedPath();

      const changes = {
        ...growthPathChangesSchema.parse({
          favorite: false,
        }),
        [field]: value,
      };

      const candidate = createGrowthPathUpdateCandidate(
        stored,
        changes,
      );

      expect(candidate).toStrictEqual({
        ...stored,
        favorite: false,
      });
    },
  );

  it("preserves advanced entity metadata", () => {
    const stored = {
      ...createPopulatedPath(),
      version: 12,
      eventSequence: 7,
      updatedAt: "2026-12-18T12:00:00.000Z",
    };

    const candidate = createGrowthPathUpdateCandidate(
      stored,
      growthPathChangesSchema.parse({
        title: "Updated title",
      }),
    );

    expect(candidate).toMatchObject({
      version: 12,
      eventSequence: 7,
      createdAt: TIMESTAMP,
      updatedAt: "2026-12-18T12:00:00.000Z",
    });
  });
});

/* =========================================================
   Lifecycle and progress preservation
========================================================= */

describe("Development path lifecycle preservation", () => {
  it.each([
    "active",
    "paused",
    "completed",
    "abandoned",
  ] as const)(
    "preserves %s lifecycle during ordinary edits",
    (status) => {
      const stored = {
        ...createPopulatedPath(),
        status,
        startedAt: TIMESTAMP,
        totalSteps: 4,
        completedSteps:
          status === "completed" ? 4 : 2,
        progressBasisPoints:
          status === "completed" ? 10000 : 5000,
        eventSequence: 9,
        version: 12,
        ...(status === "completed"
          ? { completedAt: TIMESTAMP }
          : {}),
      };

      const candidate = createGrowthPathUpdateCandidate(
        stored,
        growthPathChangesSchema.parse({
          favorite: false,
        }),
      );

      expect(candidate).toStrictEqual({
        ...stored,
        favorite: false,
      });

      expect(
        parseCanonicalGrowthDocument(
          candidate,
          growthPathSchema,
        ),
      ).toStrictEqual(candidate);
    },
  );

  it("preserves existing archival metadata", () => {
    const stored = {
      ...createPopulatedPath(),
      archivedAt: TIMESTAMP,
    };

    const candidate = createGrowthPathUpdateCandidate(
      stored,
      growthPathChangesSchema.parse({
        favorite: false,
      }),
    );

    expect(candidate.archivedAt).toBe(TIMESTAMP);
  });
});

/* =========================================================
   Canonical path update compatibility
========================================================= */

describe("Development path canonical update candidates", () => {
  it("produces a canonical updated document", () => {
    const candidate = createGrowthPathUpdateCandidate(
      createPopulatedPath(),
      growthPathChangesSchema.parse({
        title: "Advanced TypeScript",
        favorite: false,
        description: "Updated description",
        tagIds: ["tag-002"],
        skillIds: ["skill-002"],
      }),
    );

    expect(
      parseCanonicalGrowthDocument(
        candidate,
        growthPathSchema,
      ),
    ).toStrictEqual(candidate);
  });

  it("produces a canonical document after removals", () => {
    const candidate = createGrowthPathUpdateCandidate(
      createPopulatedPath(),
      growthPathChangesSchema.parse({
        description: null,
        notes: null,
        organization: null,
        targetCompletionDate: null,
        tagIds: [],
        skillIds: [],
      }),
    );

    expect(
      parseCanonicalGrowthDocument(
        candidate,
        growthPathSchema,
      ),
    ).toStrictEqual(candidate);
  });
});

/* =========================================================
   Step update dependencies
========================================================= */

import {
  growthPathStepChangesSchema,
} from "@/lib/validation/growth/pathMutations";

import {
  createGrowthPathStepUpdateCandidate,
} from "./pathCandidates";

/* =========================================================
   Populated step update fixture
========================================================= */

function createPopulatedStep() {
  return createStep({
    description: "Original description",
    notes: "Original notes",
    targetCompletionDate: "2027-03-01",
    dependencyIds: ["step-002"],
    skillIds: ["skill-001"],
    learningItemIds: ["learning-001"],
    practiceSessionIds: ["practice-001"],
  });
}

/* =========================================================
   Editable step fields
========================================================= */

describe("Development path step editable fields", () => {
  it("updates the display title", () => {
    const candidate =
      createGrowthPathStepUpdateCandidate(
        createStep(),
        growthPathStepChangesSchema.parse({
          title: "Advanced TypeScript",
        }),
      );

    expect(candidate.title).toBe(
      "Advanced TypeScript",
    );

    expect(candidate).not.toHaveProperty(
      "normalizedTitle",
    );
  });

  it.each([
    ["description", "Updated description"],
    ["notes", "Updated notes"],
    ["targetCompletionDate", "2027-06-01"],
    ["skillIds", ["skill-002"]],
    ["learningItemIds", ["learning-002"]],
    ["practiceSessionIds", ["practice-002"]],
  ] as const)(
    "replaces editable field %s",
    (field, value) => {
      const candidate =
        createGrowthPathStepUpdateCandidate(
          createPopulatedStep(),
          growthPathStepChangesSchema.parse({
            [field]: value,
          }),
        );

      expect(candidate[field]).toStrictEqual(value);
    },
  );

  it("applies multiple editable changes together", () => {
    const changes =
      growthPathStepChangesSchema.parse({
        title: "Advanced TypeScript",
        description: "Updated description",
        notes: "Updated notes",
        targetCompletionDate: "2027-06-01",
        skillIds: ["skill-002"],
        learningItemIds: ["learning-002"],
        practiceSessionIds: ["practice-002"],
      });

    const candidate =
      createGrowthPathStepUpdateCandidate(
        createPopulatedStep(),
        changes,
      );

    expect(candidate).toMatchObject(changes);
  });

  it.each([
    "description",
    "notes",
    "targetCompletionDate",
  ] as const)(
    "adds previously absent field %s",
    (field) => {
      const populated = createPopulatedStep();

      const candidate =
        createGrowthPathStepUpdateCandidate(
          createStep(),
          growthPathStepChangesSchema.parse({
            [field]: populated[field],
          }),
        );

      expect(candidate[field]).toStrictEqual(
        populated[field],
      );
    },
  );
});

/* =========================================================
   Optional step field removal
========================================================= */

describe("Development path step optional field removal", () => {
  it.each([
    "description",
    "notes",
    "targetCompletionDate",
  ] as const)(
    "removes %s when explicitly null",
    (field) => {
      const stored = createPopulatedStep();

      const candidate =
        createGrowthPathStepUpdateCandidate(
          stored,
          growthPathStepChangesSchema.parse({
            [field]: null,
          }),
        );

      expect(candidate).not.toHaveProperty(field);
      expect(stored).toHaveProperty(field);
    },
  );

  it.each([
    "description",
    "notes",
    "targetCompletionDate",
  ] as const)(
    "does not introduce absent field %s",
    (field) => {
      const stored = createStep();

      const candidate =
        createGrowthPathStepUpdateCandidate(
          stored,
          growthPathStepChangesSchema.parse({
            [field]: null,
          }),
        );

      expect(candidate).toStrictEqual(stored);
      expect(candidate).not.toHaveProperty(field);
    },
  );

  it("removes all nullable fields together", () => {
    const candidate =
      createGrowthPathStepUpdateCandidate(
        createPopulatedStep(),
        growthPathStepChangesSchema.parse({
          description: null,
          notes: null,
          targetCompletionDate: null,
        }),
      );

    expect(candidate).not.toHaveProperty(
      "description",
    );

    expect(candidate).not.toHaveProperty("notes");

    expect(candidate).not.toHaveProperty(
      "targetCompletionDate",
    );
  });

  it.each([
    "skillIds",
    "learningItemIds",
    "practiceSessionIds",
  ] as const)(
    "clears %s with an empty array",
    (field) => {
      const candidate =
        createGrowthPathStepUpdateCandidate(
          createPopulatedStep(),
          growthPathStepChangesSchema.parse({
            [field]: [],
          }),
        );

      expect(candidate[field]).toStrictEqual([]);
    },
  );
});

/* =========================================================
   Omitted and unchanged step fields
========================================================= */

describe("Development path step omitted fields", () => {
  it.each([
    "description",
    "notes",
    "targetCompletionDate",
    "skillIds",
    "learningItemIds",
    "practiceSessionIds",
  ] as const)(
    "preserves omitted field %s",
    (field) => {
      const stored = createPopulatedStep();

      const candidate =
        createGrowthPathStepUpdateCandidate(
          stored,
          growthPathStepChangesSchema.parse({
            title: "Updated title",
          }),
        );

      expect(candidate[field]).toStrictEqual(
        stored[field],
      );
    },
  );

  it("preserves an omitted title", () => {
    const stored = createPopulatedStep();

    const candidate =
      createGrowthPathStepUpdateCandidate(
        stored,
        growthPathStepChangesSchema.parse({
          notes: "Updated notes",
        }),
      );

    expect(candidate.title).toBe(stored.title);
  });

  it.each([
    "description",
    "notes",
    "targetCompletionDate",
    "skillIds",
    "learningItemIds",
    "practiceSessionIds",
  ] as const)(
    "preserves explicitly undefined field %s",
    (field) => {
      const stored = createPopulatedStep();

      const candidate =
        createGrowthPathStepUpdateCandidate(
          stored,
          growthPathStepChangesSchema.parse({
            title: "Updated title",
            [field]: undefined,
          }),
        );

      expect(candidate[field]).toStrictEqual(
        stored[field],
      );
    },
  );

  it("preserves an explicitly undefined title", () => {
    const stored = createPopulatedStep();

    const candidate =
      createGrowthPathStepUpdateCandidate(
        stored,
        growthPathStepChangesSchema.parse({
          notes: "Updated notes",
          title: undefined,
        }),
      );

    expect(candidate.title).toBe(stored.title);
  });

  it("produces equivalent values for unchanged edits", () => {
    const stored = createPopulatedStep();

    const candidate =
      createGrowthPathStepUpdateCandidate(
        stored,
        growthPathStepChangesSchema.parse({
          title: stored.title,
          description: stored.description,
          notes: stored.notes,
          targetCompletionDate:
            stored.targetCompletionDate,
          skillIds: stored.skillIds,
          learningItemIds: stored.learningItemIds,
          practiceSessionIds:
            stored.practiceSessionIds,
        }),
      );

    expect(candidate).toStrictEqual(stored);
    expect(candidate).not.toBe(stored);
  });
});

/* =========================================================
   Protected step fields
========================================================= */

describe("Development path step protected fields", () => {
  it.each([
    ["id", "forged-step"],
    ["userId", "another-user"],
    ["pathId", "another-path"],
    ["schemaVersion", 999],
    ["version", 999],
    ["createdAt", "2020-01-01T00:00:00.000Z"],
    ["updatedAt", "2020-01-01T00:00:00.000Z"],
    ["normalizedTitle", "forged-title"],
    ["order", 999],
    ["dependencyIds", ["forged-dependency"]],
    ["status", "completed"],
    ["completedAt", TIMESTAMP],
    ["archivedAt", TIMESTAMP],
    ["startedAt", TIMESTAMP],
    ["eventSequence", 999],
    ["expectedVersion", 999],
    ["expectedPathVersion", 999],
    ["unexpectedField", "unexpected-value"],
  ] as const)(
    "ignores request-controlled %s",
    (field, value) => {
      const stored = createPopulatedStep();

      const changes = {
        ...growthPathStepChangesSchema.parse({
          notes: "Updated notes",
        }),
        [field]: value,
      };

      const candidate =
        createGrowthPathStepUpdateCandidate(
          stored,
          changes,
        );

      expect(candidate).toStrictEqual({
        ...stored,
        notes: "Updated notes",
      });
    },
  );

  it("preserves advanced entity metadata", () => {
    const stored = {
      ...createPopulatedStep(),
      version: 12,
      updatedAt: "2026-12-18T12:00:00.000Z",
    };

    const candidate =
      createGrowthPathStepUpdateCandidate(
        stored,
        growthPathStepChangesSchema.parse({
          notes: "Updated notes",
        }),
      );

    expect(candidate).toMatchObject({
      version: 12,
      createdAt: TIMESTAMP,
      updatedAt: "2026-12-18T12:00:00.000Z",
    });
  });
});

/* =========================================================
   Aggregate relationship preservation
========================================================= */

describe("Development path step aggregate preservation", () => {
  it("preserves authoritative parent identity", () => {
    const stored = createPopulatedStep();

    const candidate =
      createGrowthPathStepUpdateCandidate(
        stored,
        growthPathStepChangesSchema.parse({
          title: "Updated title",
        }),
      );

    expect(candidate.pathId).toBe(stored.pathId);
  });

  it.each([0, 1, 5, 25, 199])(
    "preserves existing order %i",
    (order) => {
      const stored = {
        ...createPopulatedStep(),
        order,
      };

      const candidate =
        createGrowthPathStepUpdateCandidate(
          stored,
          growthPathStepChangesSchema.parse({
            title: "Updated title",
          }),
        );

      expect(candidate.order).toBe(order);
    },
  );

  it("preserves existing dependencies", () => {
    const stored = {
      ...createPopulatedStep(),
      dependencyIds: [
        "step-002",
        "step-003",
        "step-004",
      ],
    };

    const candidate =
      createGrowthPathStepUpdateCandidate(
        stored,
        growthPathStepChangesSchema.parse({
          skillIds: ["skill-002"],
          learningItemIds: ["learning-002"],
          practiceSessionIds: ["practice-002"],
        }),
      );

    expect(candidate.dependencyIds).toStrictEqual(
      stored.dependencyIds,
    );
  });

  it("preserves dependency ordering", () => {
    const stored = {
      ...createPopulatedStep(),
      dependencyIds: [
        "step-004",
        "step-002",
        "step-003",
      ],
    };

    const candidate =
      createGrowthPathStepUpdateCandidate(
        stored,
        growthPathStepChangesSchema.parse({
          title: "Updated title",
        }),
      );

    expect(candidate.dependencyIds).toStrictEqual([
      "step-004",
      "step-002",
      "step-003",
    ]);
  });
});

/* =========================================================
   Step lifecycle preservation
========================================================= */

describe("Development path step lifecycle preservation", () => {
  it.each([
    "not-started",
    "in-progress",
    "completed",
  ] as const)(
    "preserves %s lifecycle during ordinary edits",
    (status) => {
      const stored = {
        ...createPopulatedStep(),
        status,
        version: 7,
        ...(status === "completed"
          ? { completedAt: TIMESTAMP }
          : {}),
      };

      const candidate =
        createGrowthPathStepUpdateCandidate(
          stored,
          growthPathStepChangesSchema.parse({
            notes: "Updated notes",
          }),
        );

      expect(candidate).toStrictEqual({
        ...stored,
        notes: "Updated notes",
      });

      expect(
        parseCanonicalGrowthDocument(
          candidate,
          growthPathStepSchema,
        ),
      ).toStrictEqual(candidate);
    },
  );

  it.each([
    "not-started",
    "in-progress",
    "completed",
  ] as const)(
    "preserves archival metadata for %s steps",
    (status) => {
      const stored = {
        ...createPopulatedStep(),
        status,
        archivedAt: TIMESTAMP,
        ...(status === "completed"
          ? { completedAt: TIMESTAMP }
          : {}),
      };

      const candidate =
        createGrowthPathStepUpdateCandidate(
          stored,
          growthPathStepChangesSchema.parse({
            notes: "Updated notes",
          }),
        );

      expect(candidate).toStrictEqual({
        ...stored,
        notes: "Updated notes",
      });

      expect(
        parseCanonicalGrowthDocument(
          candidate,
          growthPathStepSchema,
        ),
      ).toStrictEqual(candidate);
    },
  );
});

/* =========================================================
   Canonical step update compatibility
========================================================= */

describe("Development path step canonical updates", () => {
  it("produces a canonical updated document", () => {
    const candidate =
      createGrowthPathStepUpdateCandidate(
        createPopulatedStep(),
        growthPathStepChangesSchema.parse({
          title: "Advanced TypeScript",
          description: "Updated description",
          notes: "Updated notes",
          skillIds: ["skill-002"],
          learningItemIds: ["learning-002"],
          practiceSessionIds: ["practice-002"],
        }),
      );

    expect(
      parseCanonicalGrowthDocument(
        candidate,
        growthPathStepSchema,
      ),
    ).toStrictEqual(candidate);
  });

  it("produces a canonical document after removals", () => {
    const candidate =
      createGrowthPathStepUpdateCandidate(
        createPopulatedStep(),
        growthPathStepChangesSchema.parse({
          description: null,
          notes: null,
          targetCompletionDate: null,
          skillIds: [],
          learningItemIds: [],
          practiceSessionIds: [],
        }),
      );

    expect(
      parseCanonicalGrowthDocument(
        candidate,
        growthPathStepSchema,
      ),
    ).toStrictEqual(candidate);
  });
});

/* =========================================================
   Development path update immutability
========================================================= */

describe("Development path update immutability", () => {
  it("does not mutate the authoritative stored entity", () => {
    const stored = createPopulatedPath();
    const original = structuredClone(stored);

    createGrowthPathUpdateCandidate(
      stored,
      growthPathChangesSchema.parse({
        title: "Updated title",
        description: null,
        notes: null,
        organization: null,
        favorite: false,
        tagIds: [],
        skillIds: [],
        targetCompletionDate: null,
      }),
    );

    expect(stored).toStrictEqual(original);
  });

  it("does not mutate supplied changes", () => {
    const changes = growthPathChangesSchema.parse({
      title: "Updated title",
      organization: {
        kind: "domain",
        id: "domain-002",
      },
      tagIds: ["tag-002"],
      skillIds: ["skill-002"],
    });

    const original = structuredClone(changes);

    createGrowthPathUpdateCandidate(
      createPopulatedPath(),
      changes,
    );

    expect(changes).toStrictEqual(original);
  });

  it.each([
    "tagIds",
    "skillIds",
  ] as const)(
    "isolates retained %s from stored state",
    (field) => {
      const stored = createPopulatedPath();
      const original = [...stored[field]];

      const candidate =
        createGrowthPathUpdateCandidate(
          stored,
          growthPathChangesSchema.parse({
            title: "Updated title",
          }),
        );

      expect(candidate[field]).not.toBe(
        stored[field],
      );

      candidate[field].push("another-id");

      expect(stored[field]).toStrictEqual(original);

      stored[field].push("stored-only-id");

      expect(candidate[field]).not.toContain(
        "stored-only-id",
      );
    },
  );

  it.each([
    "tagIds",
    "skillIds",
  ] as const)(
    "isolates replacement %s from supplied changes",
    (field) => {
      const changes = growthPathChangesSchema.parse({
        [field]: ["replacement-id"],
      });

      const candidate =
        createGrowthPathUpdateCandidate(
          createPopulatedPath(),
          changes,
        );

      expect(candidate[field]).not.toBe(
        changes[field],
      );

      candidate[field].push("candidate-only-id");

      expect(changes[field]).toStrictEqual([
        "replacement-id",
      ]);

      changes[field]!.push("request-only-id");

      expect(candidate[field]).not.toContain(
        "request-only-id",
      );
    },
  );

  it("isolates retained organization references", () => {
    const stored = createPopulatedPath();

    const candidate =
      createGrowthPathUpdateCandidate(
        stored,
        growthPathChangesSchema.parse({
          title: "Updated title",
        }),
      );

    expect(candidate.organization).toStrictEqual(
      stored.organization,
    );

    expect(candidate.organization).not.toBe(
      stored.organization,
    );
  });

  it("isolates replacement organization references", () => {
    const changes = growthPathChangesSchema.parse({
      organization: {
        kind: "domain",
        id: "domain-002",
      },
    });

    const candidate =
      createGrowthPathUpdateCandidate(
        createPopulatedPath(),
        changes,
      );

    expect(candidate.organization).toStrictEqual(
      changes.organization,
    );

    expect(candidate.organization).not.toBe(
      changes.organization,
    );
  });

  it("accepts frozen stored state and frozen changes", () => {
    const stored = createPopulatedPath();

    Object.freeze(stored.tagIds);
    Object.freeze(stored.skillIds);
    Object.freeze(stored.organization);
    Object.freeze(stored);

    const changes = growthPathChangesSchema.parse({
      title: "Updated title",
      tagIds: ["tag-002"],
    });

    Object.freeze(changes.tagIds);
    Object.freeze(changes);

    const candidate =
      createGrowthPathUpdateCandidate(
        stored,
        changes,
      );

    expect(candidate.title).toBe("Updated title");

    expect(candidate.tagIds).toStrictEqual([
      "tag-002",
    ]);
  });

  it("constructs deterministic independent updates", () => {
    const stored = createPopulatedPath();

    const changes = growthPathChangesSchema.parse({
      title: "Updated title",
      tagIds: ["tag-002"],
    });

    const first = createGrowthPathUpdateCandidate(
      stored,
      changes,
    );

    const second = createGrowthPathUpdateCandidate(
      stored,
      changes,
    );

    expect(first).toStrictEqual(second);
    expect(first).not.toBe(second);
    expect(first.tagIds).not.toBe(second.tagIds);
    expect(first.skillIds).not.toBe(second.skillIds);

    expect(first.organization).not.toBe(
      second.organization,
    );
  });
});

/* =========================================================
   Development path step update immutability
========================================================= */

describe("Development path step update immutability", () => {
  it("does not mutate the authoritative stored step", () => {
    const stored = createPopulatedStep();
    const original = structuredClone(stored);

    createGrowthPathStepUpdateCandidate(
      stored,
      growthPathStepChangesSchema.parse({
        title: "Updated title",
        description: null,
        notes: null,
        targetCompletionDate: null,
        skillIds: [],
        learningItemIds: [],
        practiceSessionIds: [],
      }),
    );

    expect(stored).toStrictEqual(original);
  });

  it("does not mutate supplied step changes", () => {
    const changes = growthPathStepChangesSchema.parse({
      title: "Updated title",
      skillIds: ["skill-002"],
      learningItemIds: ["learning-002"],
      practiceSessionIds: ["practice-002"],
    });

    const original = structuredClone(changes);

    createGrowthPathStepUpdateCandidate(
      createPopulatedStep(),
      changes,
    );

    expect(changes).toStrictEqual(original);
  });

  it.each([
    "dependencyIds",
    "skillIds",
    "learningItemIds",
    "practiceSessionIds",
  ] as const)(
    "isolates retained %s from stored state",
    (field) => {
      const stored = createPopulatedStep();
      const original = [...stored[field]];

      const candidate =
        createGrowthPathStepUpdateCandidate(
          stored,
          growthPathStepChangesSchema.parse({
            title: "Updated title",
          }),
        );

      expect(candidate[field]).not.toBe(
        stored[field],
      );

      candidate[field].push("candidate-only-id");

      expect(stored[field]).toStrictEqual(original);

      stored[field].push("stored-only-id");

      expect(candidate[field]).not.toContain(
        "stored-only-id",
      );
    },
  );

  it.each([
    "skillIds",
    "learningItemIds",
    "practiceSessionIds",
  ] as const)(
    "isolates replacement %s from supplied changes",
    (field) => {
      const changes =
        growthPathStepChangesSchema.parse({
          [field]: ["replacement-id"],
        });

      const candidate =
        createGrowthPathStepUpdateCandidate(
          createPopulatedStep(),
          changes,
        );

      expect(candidate[field]).not.toBe(
        changes[field],
      );

      candidate[field].push("candidate-only-id");

      expect(changes[field]).toStrictEqual([
        "replacement-id",
      ]);

      changes[field]!.push("request-only-id");

      expect(candidate[field]).not.toContain(
        "request-only-id",
      );
    },
  );

  it("accepts frozen stored state and frozen changes", () => {
    const stored = createPopulatedStep();

    Object.freeze(stored.dependencyIds);
    Object.freeze(stored.skillIds);
    Object.freeze(stored.learningItemIds);
    Object.freeze(stored.practiceSessionIds);
    Object.freeze(stored);

    const changes =
      growthPathStepChangesSchema.parse({
        title: "Updated title",
        skillIds: ["skill-002"],
      });

    Object.freeze(changes.skillIds);
    Object.freeze(changes);

    const candidate =
      createGrowthPathStepUpdateCandidate(
        stored,
        changes,
      );

    expect(candidate.title).toBe("Updated title");

    expect(candidate.skillIds).toStrictEqual([
      "skill-002",
    ]);
  });

  it("constructs deterministic independent updates", () => {
    const stored = createPopulatedStep();

    const changes =
      growthPathStepChangesSchema.parse({
        title: "Updated title",
        skillIds: ["skill-002"],
      });

    const first =
      createGrowthPathStepUpdateCandidate(
        stored,
        changes,
      );

    const second =
      createGrowthPathStepUpdateCandidate(
        stored,
        changes,
      );

    expect(first).toStrictEqual(second);
    expect(first).not.toBe(second);

    expect(first.dependencyIds).not.toBe(
      second.dependencyIds,
    );

    expect(first.skillIds).not.toBe(
      second.skillIds,
    );

    expect(first.learningItemIds).not.toBe(
      second.learningItemIds,
    );

    expect(first.practiceSessionIds).not.toBe(
      second.practiceSessionIds,
    );
  });
});

/* =========================================================
   Unicode title normalization
========================================================= */

const titleNormalizationCases = [
  ["TypeScript", "typescript"],
  ["ADVANCED JAVASCRIPT", "advanced javascript"],
  ["Café", "café"],
  ["Cafe\u0301", "café"],
  ["ÉTUDE", "étude"],
  ["SHQIPËRI", "shqipëri"],
  ["Überblick", "überblick"],
  ["İstanbul", "i\u0307stanbul"],
  ["日本語", "日本語"],
  ["Learn React 🚀", "learn react 🚀"],
  ["Learn   React", "learn   react"],
] as const;

describe("Development path title normalization", () => {
  it.each(titleNormalizationCases)(
    "normalizes creation title %s",
    (title, expected) => {
      const payload =
        growthCreatePathPayloadSchema.parse({
          title,
        });

      const candidate = createGrowthPathCandidate(
        context,
        {
          entityId: PATH_ID,
          payload,
        },
      );

      expect(candidate.title).toBe(payload.title);

      expect(candidate.normalizedTitle).toBe(
        expected,
      );

      expect(
        parseCanonicalGrowthDocument(
          candidate,
          growthPathSchema,
        ),
      ).toStrictEqual(candidate);
    },
  );

  it.each(titleNormalizationCases)(
    "normalizes updated title %s",
    (title, expected) => {
      const changes = growthPathChangesSchema.parse({
        title,
      });

      const candidate =
        createGrowthPathUpdateCandidate(
          createPopulatedPath(),
          changes,
        );

      expect(candidate.title).toBe(changes.title);

      expect(candidate.normalizedTitle).toBe(
        expected,
      );

      expect(
        parseCanonicalGrowthDocument(
          candidate,
          growthPathSchema,
        ),
      ).toStrictEqual(candidate);
    },
  );

  it("normalizes canonically equivalent Unicode titles equally", () => {
    const first = createPath({
      title: "Café",
    });

    const second = createPath({
      title: "Cafe\u0301",
    });

    expect(first.normalizedTitle).toBe(
      second.normalizedTitle,
    );
  });

  it("preserves normalized title when editing other fields", () => {
    const stored = createPath({
      title: "ÉTUDE",
    });

    const candidate =
      createGrowthPathUpdateCandidate(
        stored,
        growthPathChangesSchema.parse({
          notes: "Updated notes",
        }),
      );

    expect(candidate.title).toBe(stored.title);

    expect(candidate.normalizedTitle).toBe(
      stored.normalizedTitle,
    );
  });
});

/* =========================================================
   Step display title preservation
========================================================= */

describe("Development path step display titles", () => {
  it.each(titleNormalizationCases)(
    "preserves parsed creation title %s",
    (title) => {
      const payload =
        growthCreatePathStepPayloadSchema.parse({
          pathId: PATH_ID,
          expectedPathVersion: 1,
          title,
        });

      const candidate = createGrowthPathStepCandidate(
        context,
        {
          entityId: STEP_ID,
          pathId: PATH_ID,
          order: 0,
          payload,
        },
      );

      expect(candidate.title).toBe(payload.title);

      expect(candidate).not.toHaveProperty(
        "normalizedTitle",
      );

      expect(
        parseCanonicalGrowthDocument(
          candidate,
          growthPathStepSchema,
        ),
      ).toStrictEqual(candidate);
    },
  );

  it.each(titleNormalizationCases)(
    "preserves parsed updated title %s",
    (title) => {
      const changes =
        growthPathStepChangesSchema.parse({
          title,
        });

      const candidate =
        createGrowthPathStepUpdateCandidate(
          createPopulatedStep(),
          changes,
        );

      expect(candidate.title).toBe(changes.title);

      expect(candidate).not.toHaveProperty(
        "normalizedTitle",
      );

      expect(
        parseCanonicalGrowthDocument(
          candidate,
          growthPathStepSchema,
        ),
      ).toStrictEqual(candidate);
    },
  );
});
