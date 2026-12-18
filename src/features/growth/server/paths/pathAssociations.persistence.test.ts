import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  Firestore,
  Transaction,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthCollectionName,
} from "@/config/growthPersistence";

import {
  growthDocumentPathString,
} from "@/lib/firebase/growthPaths";

import {
  growthSkillSchema,
} from "@/lib/validation/growth/skills";

import {
  growthLearningItemSchema,
} from "@/lib/validation/growth/learning";

import {
  growthPracticeSessionSchema,
} from "@/lib/validation/growth/practice";

import {
  growthDomainSchema,
  growthCategorySchema,
  growthSubcategorySchema,
  growthTagSchema,
} from "@/lib/validation/growth/organizationDocuments";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

import {
  assertGrowthPathAssociations,
  assertGrowthPathStepAssociations,
} from "./pathAssociations";

import type {
  GrowthPathAssociationFields,
  GrowthPathStepAssociationFields,
} from "./pathAssociations";

/* =========================================================
   Canonical fixture constants
========================================================= */

const USER_ID = "user-001";
const FOREIGN_USER_ID = "user-002";

const CREATED_AT = "2026-12-16T08:00:00.000Z";
const ARCHIVED_AT = "2026-12-16T11:00:00.000Z";
const UPDATED_AT = "2026-12-16T12:00:00.000Z";

const DOMAIN_ID = "domain-001";
const CATEGORY_ID = "category-001";
const SUBCATEGORY_ID = "subcategory-001";
const TAG_ID = "tag-001";
const SKILL_ID = "skill-001";
const LEARNING_ID = "learning-001";
const PRACTICE_ID = "practice-001";

/* =========================================================
   Canonical document fixtures
========================================================= */

function metadata(id: string) {
  return {
    id,
    userId: USER_ID,
    schemaVersion: 1 as const,
    version: 1,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
  };
}

function domain(id = DOMAIN_ID) {
  return {
    ...metadata(id),
    kind: "domain" as const,
    name: "Professional development",
    normalizedName: "professional development",
    order: 0,
  };
}

function category(id = CATEGORY_ID) {
  return {
    ...metadata(id),
    kind: "category" as const,
    domainId: DOMAIN_ID,
    name: "Programming",
    normalizedName: "programming",
    order: 0,
  };
}

function subcategory(id = SUBCATEGORY_ID) {
  return {
    ...metadata(id),
    kind: "subcategory" as const,
    categoryId: CATEGORY_ID,
    name: "Web development",
    normalizedName: "web development",
    order: 0,
  };
}

function tag(id = TAG_ID) {
  return {
    ...metadata(id),
    name: "Frontend",
    normalizedName: "frontend",
  };
}

function skill(id = SKILL_ID) {
  return {
    ...metadata(id),
    title: "TypeScript",
    normalizedTitle: "typescript",
    favorite: false,
    tagIds: [],
    dependencyIds: [],
    currentProficiency: 0,
  };
}

function learningItem(id = LEARNING_ID) {
  return {
    ...metadata(id),
    title: "TypeScript course",
    normalizedTitle: "typescript course",
    type: "course" as const,
    favorite: false,
    tagIds: [],
    skillIds: [],
    status: "planned" as const,
    progressMode: "manual" as const,
    progressBasisPoints: 0,
    totalUnits: 0,
    completedUnits: 0,
    progressSequence: 1,
  };
}

function practiceSession(id = PRACTICE_ID) {
  return {
    ...metadata(id),
    title: "TypeScript practice",
    tagIds: [],
    skillIds: [],
    source: "manual" as const,
    startedAt: "2026-12-16T09:00:00.000Z",
    endedAt: "2026-12-16T09:30:00.000Z",
    durationMs: 1800000,
    status: "recorded" as const,
    currentRevisionId: `revision-${id}`,
    revisionNumber: 1,
  };
}

/* =========================================================
   Association candidate fixtures
========================================================= */

function pathAssociations(
  overrides: Partial<GrowthPathAssociationFields> = {},
): GrowthPathAssociationFields {
  return {
    tagIds: [],
    skillIds: [],
    ...overrides,
  };
}

function stepAssociations(
  overrides: Partial<GrowthPathStepAssociationFields> = {},
): GrowthPathStepAssociationFields {
  return {
    skillIds: [],
    learningItemIds: [],
    practiceSessionIds: [],
    ...overrides,
  };
}

/* =========================================================
   Firestore transaction harness
========================================================= */

interface TestReference {
  readonly id: string;
  readonly path: string;
}

interface TestDocument {
  readonly collection: GrowthCollectionName;
  readonly id: string;
  readonly data: unknown;
  readonly exists?: boolean;
  readonly userId?: string;
}

function createHarness(
  documents: readonly TestDocument[] = [],
  options: {
    readonly readError?: Error;
  } = {},
) {
  const stored = new Map<string, TestDocument>();
  const references = new Map<string, TestReference>();

  for (const document of documents) {
    const path = growthDocumentPathString(
      document.userId ?? USER_ID,
      document.collection,
      document.id,
    );

    if (stored.has(path)) {
      throw new Error(`Duplicate test document: ${path}`);
    }

    stored.set(path, document);
  }

  const doc = vi.fn((path: string) => {
    const existing = references.get(path);

    if (existing) {
      return existing;
    }

    const reference: TestReference = {
      id: path.split("/").at(-1)!,
      path,
    };

    references.set(path, reference);

    return reference;
  });

  const get = vi.fn(async (reference: TestReference) => {
    if (options.readError) {
      throw options.readError;
    }

    const document = stored.get(reference.path);

    return {
      id: reference.id,
      ref: reference,
      exists:
        document?.exists ??
        (document !== undefined),
      data: () => document?.data,
    };
  });

  const create = vi.fn();
  const set = vi.fn();
  const update = vi.fn();
  const remove = vi.fn();

  const database = {
    doc,
  } as unknown as Firestore;

  const transaction = {
    get,
    create,
    set,
    update,
    delete: remove,
  } as unknown as Transaction;

  const context: GrowthPersistenceContext = {
    database,
    transaction,
    userId: USER_ID,
    timestamp: UPDATED_AT,
  };

  function readPaths(): string[] {
    return get.mock.calls.map(
      ([reference]) => reference.path,
    );
  }

  function assertReadOnly(): void {
    expect(create).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  }

  return {
    context,
    doc,
    get,
    readPaths,
    assertReadOnly,
  };
}

/* =========================================================
   Independent canonical fixture verification
========================================================= */

const canonicalFixtures = [
  {
    name: "domain",
    schema: growthDomainSchema,
    fixture: domain,
  },
  {
    name: "category",
    schema: growthCategorySchema,
    fixture: category,
  },
  {
    name: "subcategory",
    schema: growthSubcategorySchema,
    fixture: subcategory,
  },
  {
    name: "tag",
    schema: growthTagSchema,
    fixture: tag,
  },
  {
    name: "skill",
    schema: growthSkillSchema,
    fixture: skill,
  },
  {
    name: "learning item",
    schema: growthLearningItemSchema,
    fixture: learningItem,
  },
  {
    name: "practice session",
    schema: growthPracticeSessionSchema,
    fixture: practiceSession,
  },
] as const;

describe("Canonical path association fixtures", () => {
  it.each(canonicalFixtures)(
    "$name is a canonical persisted document",
    ({ schema, fixture }) => {
      const document = fixture();

      expect(
        parseCanonicalGrowthDocument(
          document,
          schema,
        ),
      ).toStrictEqual(document);
    },
  );

  it("accepts canonical archived skills", () => {
    const document = {
      ...skill(),
      archivedAt: ARCHIVED_AT,
    };

    expect(
      parseCanonicalGrowthDocument(
        document,
        growthSkillSchema,
      ),
    ).toStrictEqual(document);
  });

  it("accepts canonical voided practice sessions", () => {
    const document = {
      ...practiceSession(),
      status: "voided",
      version: 2,
      revisionNumber: 2,
      currentRevisionId: "revision-voided-001",
    };

    expect(
      parseCanonicalGrowthDocument(
        document,
        growthPracticeSessionSchema,
      ),
    ).toStrictEqual(document);
  });

  it("accepts structurally valid foreign-owned documents", () => {
    const document = {
      ...skill(),
      userId: FOREIGN_USER_ID,
    };

    expect(
      parseCanonicalGrowthDocument(
        document,
        growthSkillSchema,
      ),
    ).toStrictEqual(document);
  });
});

/* =========================================================
   Initial authoritative association smoke tests
========================================================= */

describe("Authoritative path association validation", () => {
  it("accepts a canonical skill association", async () => {
    const harness = createHarness([
      {
        collection: COLLECTIONS.GROWTH_SKILLS,
        id: SKILL_ID,
        data: skill(),
      },
    ]);

    await expect(
      assertGrowthPathAssociations(
        harness.context,
        pathAssociations({
          skillIds: [SKILL_ID],
        }),
      ),
    ).resolves.toBeUndefined();

    expect(harness.readPaths()).toEqual([
      growthDocumentPathString(
        USER_ID,
        COLLECTIONS.GROWTH_SKILLS,
        SKILL_ID,
      ),
    ]);

    harness.assertReadOnly();
  });

  it("accepts canonical learning and practice associations", async () => {
    const harness = createHarness([
      {
        collection: COLLECTIONS.GROWTH_LEARNING_ITEMS,
        id: LEARNING_ID,
        data: learningItem(),
      },
      {
        collection: COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
        id: PRACTICE_ID,
        data: practiceSession(),
      },
    ]);

    await expect(
      assertGrowthPathStepAssociations(
        harness.context,
        stepAssociations({
          learningItemIds: [LEARNING_ID],
          practiceSessionIds: [PRACTICE_ID],
        }),
      ),
    ).resolves.toBeUndefined();

    expect(harness.readPaths()).toEqual([
      growthDocumentPathString(
        USER_ID,
        COLLECTIONS.GROWTH_LEARNING_ITEMS,
        LEARNING_ID,
      ),
      growthDocumentPathString(
        USER_ID,
        COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
        PRACTICE_ID,
      ),
    ]);

    harness.assertReadOnly();
  });

  it("accepts empty associations without persistence reads", async () => {
    const harness = createHarness();

    await assertGrowthPathAssociations(
      harness.context,
      pathAssociations(),
    );

    await assertGrowthPathStepAssociations(
      harness.context,
      stepAssociations(),
    );

    expect(harness.doc).not.toHaveBeenCalled();
    expect(harness.get).not.toHaveBeenCalled();

    harness.assertReadOnly();
  });
});

/* =========================================================
   Authoritative reference integrity matrix
========================================================= */

interface ReferenceIntegrityCase {
  readonly name: string;
  readonly collection: GrowthCollectionName;
  readonly id: string;
  readonly fixture: () => Record<string, unknown>;
  readonly validate: (
    context: GrowthPersistenceContext,
    id: string,
  ) => Promise<void>;
}

const referenceIntegrityCases: readonly ReferenceIntegrityCase[] = [
  {
    name: "path tag",
    collection: COLLECTIONS.GROWTH_TAGS,
    id: TAG_ID,
    fixture: tag,
    validate: (context, id) =>
      assertGrowthPathAssociations(
        context,
        pathAssociations({
          tagIds: [id],
        }),
      ),
  },
  {
    name: "path skill",
    collection: COLLECTIONS.GROWTH_SKILLS,
    id: SKILL_ID,
    fixture: skill,
    validate: (context, id) =>
      assertGrowthPathAssociations(
        context,
        pathAssociations({
          skillIds: [id],
        }),
      ),
  },
  {
    name: "step skill",
    collection: COLLECTIONS.GROWTH_SKILLS,
    id: SKILL_ID,
    fixture: skill,
    validate: (context, id) =>
      assertGrowthPathStepAssociations(
        context,
        stepAssociations({
          skillIds: [id],
        }),
      ),
  },
  {
    name: "step learning item",
    collection: COLLECTIONS.GROWTH_LEARNING_ITEMS,
    id: LEARNING_ID,
    fixture: learningItem,
    validate: (context, id) =>
      assertGrowthPathStepAssociations(
        context,
        stepAssociations({
          learningItemIds: [id],
        }),
      ),
  },
  {
    name: "step practice session",
    collection: COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
    id: PRACTICE_ID,
    fixture: practiceSession,
    validate: (context, id) =>
      assertGrowthPathStepAssociations(
        context,
        stepAssociations({
          practiceSessionIds: [id],
        }),
      ),
  },
];

describe.each(referenceIntegrityCases)(
  "Authoritative $name reference integrity",
  (referenceCase) => {
    const {
      collection,
      id,
      fixture,
      validate,
    } = referenceCase;

    function expectedPath(): string {
      return growthDocumentPathString(
        USER_ID,
        collection,
        id,
      );
    }

    function harnessWith(data: unknown) {
      return createHarness([
        {
          collection,
          id,
          data,
        },
      ]);
    }

    it("accepts a canonical owned reference", async () => {
      const harness = harnessWith(fixture());

      await expect(
        validate(harness.context, id),
      ).resolves.toBeUndefined();

      expect(harness.readPaths()).toEqual([
        expectedPath(),
      ]);

      harness.assertReadOnly();
    });

    it("rejects a missing reference", async () => {
      const harness = createHarness();

      await expect(
        validate(harness.context, id),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(harness.readPaths()).toEqual([
        expectedPath(),
      ]);

      harness.assertReadOnly();
    });

    it("rejects a nonexistent document snapshot", async () => {
      const harness = createHarness([
        {
          collection,
          id,
          data: fixture(),
          exists: false,
        },
      ]);

      await expect(
        validate(harness.context, id),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(harness.readPaths()).toEqual([
        expectedPath(),
      ]);

      harness.assertReadOnly();
    });

    it("does not resolve documents in another user's collection", async () => {
      const harness = createHarness([
        {
          collection,
          id,
          userId: FOREIGN_USER_ID,
          data: {
            ...fixture(),
            userId: FOREIGN_USER_ID,
          },
        },
      ]);

      await expect(
        validate(harness.context, id),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(harness.readPaths()).toEqual([
        expectedPath(),
      ]);

      harness.assertReadOnly();
    });

    it("rejects foreign ownership within the current user's collection", async () => {
      const harness = harnessWith({
        ...fixture(),
        userId: FOREIGN_USER_ID,
      });

      await expect(
        validate(harness.context, id),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toEqual([
        expectedPath(),
      ]);

      harness.assertReadOnly();
    });

    it("rejects mismatched stored entity identity", async () => {
      const harness = harnessWith({
        ...fixture(),
        id: "different-entity-001",
      });

      await expect(
        validate(harness.context, id),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toEqual([
        expectedPath(),
      ]);

      harness.assertReadOnly();
    });

    it("rejects missing required metadata", async () => {
      const document = fixture();

      delete document.userId;

      const harness = harnessWith(document);

      await expect(
        validate(harness.context, id),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    });

    it("rejects invalid entity versions", async () => {
      const harness = harnessWith({
        ...fixture(),
        version: 0,
      });

      await expect(
        validate(harness.context, id),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    });

    it("rejects unsupported schema versions", async () => {
      const harness = harnessWith({
        ...fixture(),
        schemaVersion: 999,
      });

      await expect(
        validate(harness.context, id),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    });

    it("rejects inconsistent entity timestamps", async () => {
      const harness = harnessWith({
        ...fixture(),
        updatedAt: "2026-12-15T08:00:00.000Z",
      });

      await expect(
        validate(harness.context, id),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    });

    it("rejects unexpected persisted fields", async () => {
      const harness = harnessWith({
        ...fixture(),
        unexpectedField: true,
      });

      await expect(
        validate(harness.context, id),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    });

    it.each([
      null,
      undefined,
      [],
      "invalid-document",
      42,
    ])(
      "rejects malformed document data: %j",
      async (data) => {
        const harness = harnessWith(data);

        await expect(
          validate(harness.context, id),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        harness.assertReadOnly();
      },
    );

    it("propagates transaction read failures", async () => {
      const error = new Error(
        "Firestore transaction read failed.",
      );

      const harness = createHarness(
        [],
        {
          readError: error,
        },
      );

      await expect(
        validate(harness.context, id),
      ).rejects.toBe(error);

      expect(harness.readPaths()).toEqual([
        expectedPath(),
      ]);

      harness.assertReadOnly();
    });
  },
);

/* =========================================================
   Archived reference eligibility
========================================================= */

describe.each(
  referenceIntegrityCases.filter(
    ({ collection }) =>
      collection !== COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
  ),
)(
  "Archived $name eligibility",
  ({ collection, id, fixture, validate }) => {
    it("rejects a newly introduced archived reference", async () => {
      const harness = createHarness([
        {
          collection,
          id,
          data: {
            ...fixture(),
            archivedAt: ARCHIVED_AT,
          },
        },
      ]);

      await expect(
        validate(harness.context, id),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      expect(harness.get).toHaveBeenCalledTimes(1);

      harness.assertReadOnly();
    });

    it("rejects malformed archival metadata as an integrity failure", async () => {
      const harness = createHarness([
        {
          collection,
          id,
          data: {
            ...fixture(),
            archivedAt: "2026-12-18T12:00:00.000Z",
          },
        },
      ]);

      await expect(
        validate(harness.context, id),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    });
  },
);

/* =========================================================
   Practice lifecycle integrity
========================================================= */

describe("Authoritative practice association eligibility", () => {
  it("rejects a canonical voided practice session", async () => {
    const harness = createHarness([
      {
        collection: COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
        id: PRACTICE_ID,
        data: {
          ...practiceSession(),
          status: "voided",
          version: 2,
          revisionNumber: 2,
          currentRevisionId: "revision-voided-001",
        },
      },
    ]);

    await expect(
      assertGrowthPathStepAssociations(
        harness.context,
        stepAssociations({
          practiceSessionIds: [PRACTICE_ID],
        }),
      ),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    expect(harness.get).toHaveBeenCalledTimes(1);

    harness.assertReadOnly();
  });

  it.each([
    { status: "completed" },
    { status: "archived" },
    { durationMs: 0 },
    { durationMs: -1 },
    { durationMs: 3600000 },
    { revisionNumber: 0 },
    { currentRevisionId: "" },
    { source: "timer" },
    { timerId: "unexpected-timer-001" },
    { archivedAt: ARCHIVED_AT },
  ])(
    "rejects malformed practice state %j",
    async (overrides) => {
      const harness = createHarness([
        {
          collection: COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
          id: PRACTICE_ID,
          data: {
            ...practiceSession(),
            ...overrides,
          },
        },
      ]);

      await expect(
        assertGrowthPathStepAssociations(
          harness.context,
          stepAssociations({
            practiceSessionIds: [PRACTICE_ID],
          }),
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    },
  );
});

/* =========================================================
   Organization hierarchy fixtures
========================================================= */

function organizationDocuments(
  overrides: {
    domain?: Record<string, unknown>;
    category?: Record<string, unknown>;
    subcategory?: Record<string, unknown>;
  } = {},
): TestDocument[] {
  return [
    {
      collection: COLLECTIONS.GROWTH_DOMAINS,
      id: DOMAIN_ID,
      data: {
        ...domain(),
        ...overrides.domain,
      },
    },
    {
      collection: COLLECTIONS.GROWTH_CATEGORIES,
      id: CATEGORY_ID,
      data: {
        ...category(),
        ...overrides.category,
      },
    },
    {
      collection: COLLECTIONS.GROWTH_CATEGORIES,
      id: SUBCATEGORY_ID,
      data: {
        ...subcategory(),
        ...overrides.subcategory,
      },
    },
  ];
}

const organizationReferenceCases = [
  {
    kind: "domain",
    id: DOMAIN_ID,
    depth: 1,
  },
  {
    kind: "category",
    id: CATEGORY_ID,
    depth: 2,
  },
  {
    kind: "subcategory",
    id: SUBCATEGORY_ID,
    depth: 3,
  },
] as const;

/* =========================================================
   Active organization hierarchy resolution
========================================================= */

describe.each(organizationReferenceCases)(
  "Authoritative $kind organization association",
  ({ kind, id, depth }) => {
    const candidate = pathAssociations({
      organization: {
        kind,
        id,
      },
    });

    it("accepts an active owned hierarchy", async () => {
      const harness = createHarness(
        organizationDocuments(),
      );

      await expect(
        assertGrowthPathAssociations(
          harness.context,
          candidate,
        ),
      ).resolves.toBeUndefined();

      expect(harness.get).toHaveBeenCalledTimes(depth);

      harness.assertReadOnly();
    });

    it("rejects a missing organization target", async () => {
      const harness = createHarness(
        organizationDocuments().filter(
          (document) => document.id !== id,
        ),
      );

      await expect(
        assertGrowthPathAssociations(
          harness.context,
          candidate,
        ),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      harness.assertReadOnly();
    });

    it("rejects foreign ownership of the organization target", async () => {
      const documents = organizationDocuments().map(
        (document) =>
          document.id === id
            ? {
                ...document,
                data: {
                  ...(document.data as Record<string, unknown>),
                  userId: FOREIGN_USER_ID,
                },
              }
            : document,
      );

      const harness = createHarness(documents);

      await expect(
        assertGrowthPathAssociations(
          harness.context,
          candidate,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    });

    it("rejects inconsistent organization identity", async () => {
      const documents = organizationDocuments().map(
        (document) =>
          document.id === id
            ? {
                ...document,
                data: {
                  ...(document.data as Record<string, unknown>),
                  id: "different-organization-001",
                },
              }
            : document,
      );

      const harness = createHarness(documents);

      await expect(
        assertGrowthPathAssociations(
          harness.context,
          candidate,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    });

    it("rejects malformed organization documents", async () => {
      const documents = organizationDocuments().map(
        (document) =>
          document.id === id
            ? {
                ...document,
                data: {
                  ...(document.data as Record<string, unknown>),
                  normalizedName: "incorrect-name",
                },
              }
            : document,
      );

      const harness = createHarness(documents);

      await expect(
        assertGrowthPathAssociations(
          harness.context,
          candidate,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    });

    it("rejects a directly archived organization", async () => {
      const harness = createHarness(
        organizationDocuments({
          [kind]: {
            archivedAt: ARCHIVED_AT,
          },
        }),
      );

      await expect(
        assertGrowthPathAssociations(
          harness.context,
          candidate,
        ),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      harness.assertReadOnly();
    });

    it("preserves an unchanged unavailable organization", async () => {
      const harness = createHarness();

      await expect(
        assertGrowthPathAssociations(
          harness.context,
          candidate,
          candidate,
        ),
      ).resolves.toBeUndefined();

      expect(harness.get).not.toHaveBeenCalled();

      harness.assertReadOnly();
    });

    it("allows removal of an unavailable organization", async () => {
      const harness = createHarness();

      await expect(
        assertGrowthPathAssociations(
          harness.context,
          pathAssociations(),
          candidate,
        ),
      ).resolves.toBeUndefined();

      expect(harness.get).not.toHaveBeenCalled();

      harness.assertReadOnly();
    });
  },
);

/* =========================================================
   Inherited organization archival restrictions
========================================================= */

describe("Inherited organization availability", () => {
  it.each([
    {
      name: "category under archived domain",
      kind: "category",
      id: CATEGORY_ID,
      ancestor: "domain",
    },
    {
      name: "subcategory under archived category",
      kind: "subcategory",
      id: SUBCATEGORY_ID,
      ancestor: "category",
    },
    {
      name: "subcategory under archived domain",
      kind: "subcategory",
      id: SUBCATEGORY_ID,
      ancestor: "domain",
    },
  ] as const)(
    "rejects $name",
    async ({ kind, id, ancestor }) => {
      const harness = createHarness(
        organizationDocuments({
          [ancestor]: {
            archivedAt: ARCHIVED_AT,
          },
        }),
      );

      await expect(
        assertGrowthPathAssociations(
          harness.context,
          pathAssociations({
            organization: {
              kind,
              id,
            },
          }),
        ),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      harness.assertReadOnly();
    },
  );

  it("rejects a hierarchy with every organization archived", async () => {
    const harness = createHarness(
      organizationDocuments({
        domain: {
          archivedAt: ARCHIVED_AT,
        },
        category: {
          archivedAt: ARCHIVED_AT,
        },
        subcategory: {
          archivedAt: ARCHIVED_AT,
        },
      }),
    );

    await expect(
      assertGrowthPathAssociations(
        harness.context,
        pathAssociations({
          organization: {
            kind: "subcategory",
            id: SUBCATEGORY_ID,
          },
        }),
      ),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    harness.assertReadOnly();
  });

  it("preserves a retained association under archived ancestors", async () => {
    const harness = createHarness(
      organizationDocuments({
        domain: {
          archivedAt: ARCHIVED_AT,
        },
        category: {
          archivedAt: ARCHIVED_AT,
        },
      }),
    );

    const associations = pathAssociations({
      organization: {
        kind: "subcategory",
        id: SUBCATEGORY_ID,
      },
    });

    await expect(
      assertGrowthPathAssociations(
        harness.context,
        associations,
        associations,
      ),
    ).resolves.toBeUndefined();

    expect(harness.get).not.toHaveBeenCalled();

    harness.assertReadOnly();
  });
});

/* =========================================================
   Ancestor ownership and integrity
========================================================= */

describe("Organization ancestor integrity", () => {
  const candidate = pathAssociations({
    organization: {
      kind: "subcategory",
      id: SUBCATEGORY_ID,
    },
  });

  it.each([
    DOMAIN_ID,
    CATEGORY_ID,
  ])(
    "rejects foreign ownership of ancestor %s",
    async (ancestorId) => {
      const documents = organizationDocuments().map(
        (document) =>
          document.id === ancestorId
            ? {
                ...document,
                data: {
                  ...(document.data as Record<string, unknown>),
                  userId: FOREIGN_USER_ID,
                },
              }
            : document,
      );

      const harness = createHarness(documents);

      await expect(
        assertGrowthPathAssociations(
          harness.context,
          candidate,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    },
  );

  it.each([
    DOMAIN_ID,
    CATEGORY_ID,
  ])(
    "rejects inconsistent identity of ancestor %s",
    async (ancestorId) => {
      const documents = organizationDocuments().map(
        (document) =>
          document.id === ancestorId
            ? {
                ...document,
                data: {
                  ...(document.data as Record<string, unknown>),
                  id: "incorrect-ancestor-001",
                },
              }
            : document,
      );

      const harness = createHarness(documents);

      await expect(
        assertGrowthPathAssociations(
          harness.context,
          candidate,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    },
  );

  it.each([
    DOMAIN_ID,
    CATEGORY_ID,
  ])(
    "rejects malformed ancestor %s",
    async (ancestorId) => {
      const documents = organizationDocuments().map(
        (document) =>
          document.id === ancestorId
            ? {
                ...document,
                data: {
                  ...(document.data as Record<string, unknown>),
                  version: 0,
                },
              }
            : document,
      );

      const harness = createHarness(documents);

      await expect(
        assertGrowthPathAssociations(
          harness.context,
          candidate,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    },
  );
});

/* =========================================================
   Organization association changes
========================================================= */

describe("Organization association transitions", () => {
  it("resolves the new hierarchy when organization changes", async () => {
    const harness = createHarness(
      organizationDocuments(),
    );

    await expect(
      assertGrowthPathAssociations(
        harness.context,
        pathAssociations({
          organization: {
            kind: "subcategory",
            id: SUBCATEGORY_ID,
          },
        }),
        pathAssociations({
          organization: {
            kind: "domain",
            id: DOMAIN_ID,
          },
        }),
      ),
    ).resolves.toBeUndefined();

    expect(harness.get).toHaveBeenCalledTimes(3);

    harness.assertReadOnly();
  });

  it("rejects switching to an unavailable hierarchy", async () => {
    const harness = createHarness(
      organizationDocuments({
        category: {
          archivedAt: ARCHIVED_AT,
        },
      }),
    );

    await expect(
      assertGrowthPathAssociations(
        harness.context,
        pathAssociations({
          organization: {
            kind: "subcategory",
            id: SUBCATEGORY_ID,
          },
        }),
        pathAssociations({
          organization: {
            kind: "domain",
            id: DOMAIN_ID,
          },
        }),
      ),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    harness.assertReadOnly();
  });

  it("rejects reintroducing a removed archived organization", async () => {
    const harness = createHarness(
      organizationDocuments({
        domain: {
          archivedAt: ARCHIVED_AT,
        },
      }),
    );

    await expect(
      assertGrowthPathAssociations(
        harness.context,
        pathAssociations({
          organization: {
            kind: "domain",
            id: DOMAIN_ID,
          },
        }),
        pathAssociations(),
      ),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    harness.assertReadOnly();
  });
});

/* =========================================================
   Authoritative association delta matrix
========================================================= */

interface AssociationDeltaCase {
  readonly name: string;
  readonly collection: GrowthCollectionName;
  readonly fixture: (id: string) => Record<string, unknown>;
  readonly validate: (
    context: GrowthPersistenceContext,
    candidate: string[],
    previous: string[],
  ) => Promise<void>;
}

const associationDeltaCases: readonly AssociationDeltaCase[] = [
  {
    name: "path tags",
    collection: COLLECTIONS.GROWTH_TAGS,
    fixture: tag,
    validate: (context, candidate, previous) =>
      assertGrowthPathAssociations(
        context,
        pathAssociations({ tagIds: candidate }),
        pathAssociations({ tagIds: previous }),
      ),
  },
  {
    name: "path skills",
    collection: COLLECTIONS.GROWTH_SKILLS,
    fixture: skill,
    validate: (context, candidate, previous) =>
      assertGrowthPathAssociations(
        context,
        pathAssociations({ skillIds: candidate }),
        pathAssociations({ skillIds: previous }),
      ),
  },
  {
    name: "step skills",
    collection: COLLECTIONS.GROWTH_SKILLS,
    fixture: skill,
    validate: (context, candidate, previous) =>
      assertGrowthPathStepAssociations(
        context,
        stepAssociations({ skillIds: candidate }),
        stepAssociations({ skillIds: previous }),
      ),
  },
  {
    name: "step learning items",
    collection: COLLECTIONS.GROWTH_LEARNING_ITEMS,
    fixture: learningItem,
    validate: (context, candidate, previous) =>
      assertGrowthPathStepAssociations(
        context,
        stepAssociations({ learningItemIds: candidate }),
        stepAssociations({ learningItemIds: previous }),
      ),
  },
  {
    name: "step practice sessions",
    collection: COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
    fixture: practiceSession,
    validate: (context, candidate, previous) =>
      assertGrowthPathStepAssociations(
        context,
        stepAssociations({ practiceSessionIds: candidate }),
        stepAssociations({ practiceSessionIds: previous }),
      ),
  },
];

describe.each(associationDeltaCases)(
  "Authoritative $name association deltas",
  ({ collection, fixture, validate }) => {
    const FIRST_ID = "association-001";
    const SECOND_ID = "association-002";
    const THIRD_ID = "association-003";

    function unavailableDocument(id: string) {
      return collection === COLLECTIONS.GROWTH_PRACTICE_SESSIONS
        ? {
            ...fixture(id),
            status: "voided",
            version: 2,
            revisionNumber: 2,
            currentRevisionId: `voided-revision-${id}`,
          }
        : {
            ...fixture(id),
            archivedAt: ARCHIVED_AT,
          };
    }

    const unavailableCode =
      collection === COLLECTIONS.GROWTH_PRACTICE_SESSIONS
        ? "INVALID_TRANSITION"
        : "REFERENCE_ARCHIVED";

    it("preserves retained missing references", async () => {
      const harness = createHarness();

      await expect(
        validate(
          harness.context,
          [FIRST_ID],
          [FIRST_ID],
        ),
      ).resolves.toBeUndefined();

      expect(harness.get).not.toHaveBeenCalled();
      expect(harness.doc).not.toHaveBeenCalled();

      harness.assertReadOnly();
    });

    it("preserves retained unavailable references", async () => {
      const harness = createHarness([
        {
          collection,
          id: FIRST_ID,
          data: unavailableDocument(FIRST_ID),
        },
      ]);

      await expect(
        validate(
          harness.context,
          [FIRST_ID],
          [FIRST_ID],
        ),
      ).resolves.toBeUndefined();

      expect(harness.get).not.toHaveBeenCalled();

      harness.assertReadOnly();
    });

    it("preserves retained malformed references without reading them", async () => {
      const harness = createHarness([
        {
          collection,
          id: FIRST_ID,
          data: null,
        },
      ]);

      await expect(
        validate(
          harness.context,
          [FIRST_ID],
          [FIRST_ID],
        ),
      ).resolves.toBeUndefined();

      expect(harness.get).not.toHaveBeenCalled();

      harness.assertReadOnly();
    });

    it("allows removing missing references", async () => {
      const harness = createHarness();

      await expect(
        validate(
          harness.context,
          [],
          [FIRST_ID],
        ),
      ).resolves.toBeUndefined();

      expect(harness.get).not.toHaveBeenCalled();

      harness.assertReadOnly();
    });

    it("allows removing unavailable references", async () => {
      const harness = createHarness([
        {
          collection,
          id: FIRST_ID,
          data: unavailableDocument(FIRST_ID),
        },
      ]);

      await expect(
        validate(
          harness.context,
          [],
          [FIRST_ID],
        ),
      ).resolves.toBeUndefined();

      expect(harness.get).not.toHaveBeenCalled();

      harness.assertReadOnly();
    });

    it("allows reordering retained references without reads", async () => {
      const harness = createHarness();

      await expect(
        validate(
          harness.context,
          [SECOND_ID, FIRST_ID],
          [FIRST_ID, SECOND_ID],
        ),
      ).resolves.toBeUndefined();

      expect(harness.get).not.toHaveBeenCalled();

      harness.assertReadOnly();
    });

    it("validates only newly introduced references", async () => {
      const harness = createHarness([
        {
          collection,
          id: THIRD_ID,
          data: fixture(THIRD_ID),
        },
      ]);

      await expect(
        validate(
          harness.context,
          [SECOND_ID, THIRD_ID],
          [FIRST_ID, SECOND_ID],
        ),
      ).resolves.toBeUndefined();

      expect(harness.readPaths()).toEqual([
        growthDocumentPathString(
          USER_ID,
          collection,
          THIRD_ID,
        ),
      ]);

      harness.assertReadOnly();
    });

    it("rejects a newly introduced missing reference", async () => {
      const harness = createHarness();

      await expect(
        validate(
          harness.context,
          [FIRST_ID, SECOND_ID],
          [FIRST_ID],
        ),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(harness.readPaths()).toEqual([
        growthDocumentPathString(
          USER_ID,
          collection,
          SECOND_ID,
        ),
      ]);

      harness.assertReadOnly();
    });

    it("rejects a newly introduced unavailable reference", async () => {
      const harness = createHarness([
        {
          collection,
          id: SECOND_ID,
          data: unavailableDocument(SECOND_ID),
        },
      ]);

      await expect(
        validate(
          harness.context,
          [FIRST_ID, SECOND_ID],
          [FIRST_ID],
        ),
      ).rejects.toMatchObject({
        code: unavailableCode,
      });

      expect(harness.get).toHaveBeenCalledTimes(1);

      harness.assertReadOnly();
    });

    it("rejects reintroducing a removed unavailable reference", async () => {
      const harness = createHarness([
        {
          collection,
          id: FIRST_ID,
          data: unavailableDocument(FIRST_ID),
        },
      ]);

      await expect(
        validate(
          harness.context,
          [FIRST_ID],
          [],
        ),
      ).rejects.toMatchObject({
        code: unavailableCode,
      });

      harness.assertReadOnly();
    });

    it("does not resolve later references after a failure", async () => {
      const harness = createHarness([
        {
          collection,
          id: FIRST_ID,
          data: fixture(FIRST_ID),
        },
        {
          collection,
          id: THIRD_ID,
          data: fixture(THIRD_ID),
        },
      ]);

      await expect(
        validate(
          harness.context,
          [FIRST_ID, SECOND_ID, THIRD_ID],
          [],
        ),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(harness.readPaths()).toEqual([
        growthDocumentPathString(
          USER_ID,
          collection,
          FIRST_ID,
        ),
        growthDocumentPathString(
          USER_ID,
          collection,
          SECOND_ID,
        ),
      ]);

      harness.assertReadOnly();
    });

    it("does not mutate candidate or previous association arrays", async () => {
      const harness = createHarness([
        {
          collection,
          id: SECOND_ID,
          data: fixture(SECOND_ID),
        },
      ]);

      const candidate = [FIRST_ID, SECOND_ID];
      const previous = [FIRST_ID];

      Object.freeze(candidate);
      Object.freeze(previous);

      await expect(
        validate(
          harness.context,
          candidate,
          previous,
        ),
      ).resolves.toBeUndefined();

      expect(candidate).toEqual([
        FIRST_ID,
        SECOND_ID,
      ]);

      expect(previous).toEqual([
        FIRST_ID,
      ]);

      harness.assertReadOnly();
    });
  },
);

/* =========================================================
   Missing organization ancestors
========================================================= */

describe("Missing organization ancestor boundaries", () => {
  it.each([
    {
      kind: "category",
      id: CATEGORY_ID,
      missingId: DOMAIN_ID,
    },
    {
      kind: "subcategory",
      id: SUBCATEGORY_ID,
      missingId: CATEGORY_ID,
    },
    {
      kind: "subcategory",
      id: SUBCATEGORY_ID,
      missingId: DOMAIN_ID,
    },
  ] as const)(
    "rejects $kind when ancestor $missingId is missing",
    async ({ kind, id, missingId }) => {
      const harness = createHarness(
        organizationDocuments().filter(
          (document) => document.id !== missingId,
        ),
      );

      await expect(
        assertGrowthPathAssociations(
          harness.context,
          pathAssociations({
            organization: {
              kind,
              id,
            },
          }),
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    },
  );
});

/* =========================================================
   Cross-collection association identity
========================================================= */

describe("Cross-collection association identity isolation", () => {
  const SHARED_ID = "shared-association-001";

  it("resolves identical IDs independently across path collections", async () => {
    const harness = createHarness([
      {
        collection: COLLECTIONS.GROWTH_TAGS,
        id: SHARED_ID,
        data: tag(SHARED_ID),
      },
      {
        collection: COLLECTIONS.GROWTH_SKILLS,
        id: SHARED_ID,
        data: skill(SHARED_ID),
      },
    ]);

    await expect(
      assertGrowthPathAssociations(
        harness.context,
        pathAssociations({
          tagIds: [SHARED_ID],
          skillIds: [SHARED_ID],
        }),
      ),
    ).resolves.toBeUndefined();

    expect(harness.readPaths()).toEqual([
      growthDocumentPathString(
        USER_ID,
        COLLECTIONS.GROWTH_TAGS,
        SHARED_ID,
      ),
      growthDocumentPathString(
        USER_ID,
        COLLECTIONS.GROWTH_SKILLS,
        SHARED_ID,
      ),
    ]);

    harness.assertReadOnly();
  });

  it("resolves identical IDs independently across step collections", async () => {
    const harness = createHarness([
      {
        collection: COLLECTIONS.GROWTH_SKILLS,
        id: SHARED_ID,
        data: skill(SHARED_ID),
      },
      {
        collection: COLLECTIONS.GROWTH_LEARNING_ITEMS,
        id: SHARED_ID,
        data: learningItem(SHARED_ID),
      },
      {
        collection: COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
        id: SHARED_ID,
        data: practiceSession(SHARED_ID),
      },
    ]);

    await expect(
      assertGrowthPathStepAssociations(
        harness.context,
        stepAssociations({
          skillIds: [SHARED_ID],
          learningItemIds: [SHARED_ID],
          practiceSessionIds: [SHARED_ID],
        }),
      ),
    ).resolves.toBeUndefined();

    expect(harness.readPaths()).toEqual([
      growthDocumentPathString(
        USER_ID,
        COLLECTIONS.GROWTH_SKILLS,
        SHARED_ID,
      ),
      growthDocumentPathString(
        USER_ID,
        COLLECTIONS.GROWTH_LEARNING_ITEMS,
        SHARED_ID,
      ),
      growthDocumentPathString(
        USER_ID,
        COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
        SHARED_ID,
      ),
    ]);

    harness.assertReadOnly();
  });

  it("does not substitute a skill for a missing learning item", async () => {
    const harness = createHarness([
      {
        collection: COLLECTIONS.GROWTH_SKILLS,
        id: SHARED_ID,
        data: skill(SHARED_ID),
      },
    ]);

    await expect(
      assertGrowthPathStepAssociations(
        harness.context,
        stepAssociations({
          skillIds: [SHARED_ID],
          learningItemIds: [SHARED_ID],
        }),
      ),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(harness.get).toHaveBeenCalledTimes(2);

    harness.assertReadOnly();
  });

  it("does not substitute a learning item for a missing practice session", async () => {
    const harness = createHarness([
      {
        collection: COLLECTIONS.GROWTH_LEARNING_ITEMS,
        id: SHARED_ID,
        data: learningItem(SHARED_ID),
      },
    ]);

    await expect(
      assertGrowthPathStepAssociations(
        harness.context,
        stepAssociations({
          learningItemIds: [SHARED_ID],
          practiceSessionIds: [SHARED_ID],
        }),
      ),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(harness.get).toHaveBeenCalledTimes(2);

    harness.assertReadOnly();
  });

  it("does not treat a retained learning ID as a retained practice ID", async () => {
    const harness = createHarness();

    await expect(
      assertGrowthPathStepAssociations(
        harness.context,
        stepAssociations({
          learningItemIds: [SHARED_ID],
          practiceSessionIds: [SHARED_ID],
        }),
        stepAssociations({
          learningItemIds: [SHARED_ID],
        }),
      ),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(harness.readPaths()).toEqual([
      growthDocumentPathString(
        USER_ID,
        COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
        SHARED_ID,
      ),
    ]);

    harness.assertReadOnly();
  });
});

/* =========================================================
   Cross-association failure boundaries
========================================================= */

describe("Authoritative association failure boundaries", () => {
  it("stops path validation after organization failure", async () => {
    const harness = createHarness();

    await expect(
      assertGrowthPathAssociations(
        harness.context,
        pathAssociations({
          organization: {
            kind: "domain",
            id: DOMAIN_ID,
          },
          tagIds: [TAG_ID],
          skillIds: [SKILL_ID],
        }),
      ),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(harness.readPaths()).toEqual([
      growthDocumentPathString(
        USER_ID,
        COLLECTIONS.GROWTH_DOMAINS,
        DOMAIN_ID,
      ),
    ]);

    harness.assertReadOnly();
  });

  it("stops path validation after tag failure", async () => {
    const harness = createHarness(
      organizationDocuments(),
    );

    await expect(
      assertGrowthPathAssociations(
        harness.context,
        pathAssociations({
          organization: {
            kind: "domain",
            id: DOMAIN_ID,
          },
          tagIds: [TAG_ID],
          skillIds: [SKILL_ID],
        }),
      ),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(harness.readPaths()).toEqual([
      growthDocumentPathString(
        USER_ID,
        COLLECTIONS.GROWTH_DOMAINS,
        DOMAIN_ID,
      ),
      growthDocumentPathString(
        USER_ID,
        COLLECTIONS.GROWTH_TAGS,
        TAG_ID,
      ),
    ]);

    harness.assertReadOnly();
  });

  it("stops step validation after skill failure", async () => {
    const harness = createHarness();

    await expect(
      assertGrowthPathStepAssociations(
        harness.context,
        stepAssociations({
          skillIds: [SKILL_ID],
          learningItemIds: [LEARNING_ID],
          practiceSessionIds: [PRACTICE_ID],
        }),
      ),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(harness.readPaths()).toEqual([
      growthDocumentPathString(
        USER_ID,
        COLLECTIONS.GROWTH_SKILLS,
        SKILL_ID,
      ),
    ]);

    harness.assertReadOnly();
  });

  it("stops step validation after learning item failure", async () => {
    const harness = createHarness([
      {
        collection: COLLECTIONS.GROWTH_SKILLS,
        id: SKILL_ID,
        data: skill(),
      },
    ]);

    await expect(
      assertGrowthPathStepAssociations(
        harness.context,
        stepAssociations({
          skillIds: [SKILL_ID],
          learningItemIds: [LEARNING_ID],
          practiceSessionIds: [PRACTICE_ID],
        }),
      ),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(harness.readPaths()).toEqual([
      growthDocumentPathString(
        USER_ID,
        COLLECTIONS.GROWTH_SKILLS,
        SKILL_ID,
      ),
      growthDocumentPathString(
        USER_ID,
        COLLECTIONS.GROWTH_LEARNING_ITEMS,
        LEARNING_ID,
      ),
    ]);

    harness.assertReadOnly();
  });
});
