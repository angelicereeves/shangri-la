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

import {
  GROWTH_INITIAL_PATH_PROGRESS,
} from "@/config/growthPaths";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import {
  growthDocumentPathString,
  growthCollectionPathString,
} from "@/lib/firebase/growthPaths";

import type {
  GrowthPersistenceContext,
  GrowthEntityLoadPolicy,
} from "../entityPersistence";

import {
  loadGrowthPath,
  loadGrowthPathStep,
  loadGrowthPathSteps,
} from "./pathPersistence";

/* =========================================================
   Canonical document fixtures
========================================================= */

const USER_ID = "user-1";
const PATH_ID = "path-1";
const STEP_ID = "step-1";

const CREATED_AT = "2026-12-16T08:00:00.000Z";
const ARCHIVED_AT = "2026-12-16T11:00:00.000Z";
const UPDATED_AT = "2026-12-16T12:00:00.000Z";

function createPath(
  overrides: Partial<GrowthPath> = {},
): GrowthPath {
  return {
    id: PATH_ID,
    userId: USER_ID,
    schemaVersion: 1,
    version: 1,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    title: "Learn TypeScript",
    normalizedTitle: "learn typescript",
    favorite: false,
    tagIds: [],
    skillIds: [],
    status: "planned",
    ...GROWTH_INITIAL_PATH_PROGRESS,
    eventSequence: 1,
    ...overrides,
  };
}

function createStep(
  overrides: Partial<GrowthPathStep> = {},
): GrowthPathStep {
  return {
    id: STEP_ID,
    userId: USER_ID,
    schemaVersion: 1,
    version: 1,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    pathId: PATH_ID,
    title: "Study TypeScript fundamentals",
    order: 0,
    status: "not-started",
    dependencyIds: [],
    skillIds: [],
    learningItemIds: [],
    practiceSessionIds: [],
    ...overrides,
  };
}

/* =========================================================
   Firestore transaction harness
========================================================= */

interface TestDocument {
  readonly id: string;
  readonly data: unknown;
}

interface HarnessOptions {
  readonly document?: unknown;
  readonly exists?: boolean;
  readonly documents?: readonly TestDocument[];
  readonly readError?: Error;
  readonly userId?: string;
}

function createHarness(
  options: HarnessOptions = {},
) {
  const references = new Map<
    string,
    { id: string; path: string }
  >();

  const doc = vi.fn((path: string) => {
    const existing = references.get(path);

    if (existing) {
      return existing;
    }

    const reference = {
      id: path.split("/").at(-1)!,
      path,
    };

    references.set(path, reference);

    return reference;
  });

  const query = {
    kind: "query",
  };

  const where = vi.fn(
    (
      _field: string,
      _operator: string,
      _value: unknown,
    ) => query,
  );

  const collection = vi.fn(
    (path: string) => ({
      path,
      where,
    }),
  );

  const get = vi.fn(async (reference: unknown) => {
    if (options.readError) {
      throw options.readError;
    }

    if (reference === query) {
      return {
        docs: (options.documents ?? []).map(
          (document) => ({
            id: document.id,

            ref: doc(
              growthDocumentPathString(
                options.userId ?? USER_ID,
                COLLECTIONS.GROWTH_PATH_STEPS,
                document.id,
              ),
            ),

            data: () => document.data,
          }),
        ),
      };
    }

    return {
      exists:
        options.exists ??
        (options.document !== undefined),

      data: () => options.document,
    };
  });

  const create = vi.fn();
  const set = vi.fn();
  const update = vi.fn();
  const remove = vi.fn();

  const database = {
    doc,
    collection,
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
    userId: options.userId ?? USER_ID,
    timestamp: UPDATED_AT,
  };

  function assertReadOnly(): void {
    expect(create).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  }

  return {
    context,
    doc,
    collection,
    where,
    query,
    get,
    references,
    assertReadOnly,
  };
}

/* =========================================================
   Individual document retrieval
========================================================= */

const individualLoaders = [
  {
    name: "path",
    id: PATH_ID,
    collection: COLLECTIONS.GROWTH_PATHS,
    fixture: createPath,
    load: loadGrowthPath,
  },
  {
    name: "step",
    id: STEP_ID,
    collection: COLLECTIONS.GROWTH_PATH_STEPS,
    fixture: createStep,
    load: loadGrowthPathStep,
  },
] as const;

describe.each(individualLoaders)(
  "Growth $name document retrieval",
  (loader) => {
    it("loads a canonical document", async () => {
      const document = loader.fixture();

      const harness = createHarness({
        document,
      });

      const result = await loader.load(
        harness.context,
        loader.id,
      );

      expect(result.entity).toEqual(document);

      expect(result.entity).not.toBe(document);

      harness.assertReadOnly();
    });

    it("uses the correct user-scoped document reference", async () => {
      const harness = createHarness({
        document: loader.fixture(),
      });

      const result = await loader.load(
        harness.context,
        loader.id,
      );

      const expectedPath =
        growthDocumentPathString(
          USER_ID,
          loader.collection,
          loader.id,
        );

      expect(harness.doc)
        .toHaveBeenCalledExactlyOnceWith(
          expectedPath,
        );

      expect(result.reference).toBe(
        harness.references.get(expectedPath),
      );

      expect(harness.get)
        .toHaveBeenCalledExactlyOnceWith(
          result.reference,
        );

      expect(harness.collection)
        .not.toHaveBeenCalled();

      harness.assertReadOnly();
    });

    it("returns NOT_FOUND for a missing target", async () => {
      const harness = createHarness({
        exists: false,
      });

      await expect(
        loader.load(
          harness.context,
          loader.id,
        ),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      harness.assertReadOnly();
    });

    it("returns REFERENCE_NOT_FOUND for a missing reference", async () => {
      const harness = createHarness({
        exists: false,
      });

      await expect(
        loader.load(
          harness.context,
          loader.id,
          { purpose: "reference" },
        ),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      harness.assertReadOnly();
    });

    it("rejects an existing snapshot without document data", async () => {
      const harness = createHarness({
        exists: true,
      });

      await expect(
        loader.load(
          harness.context,
          loader.id,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    });

    it("propagates transaction read failures", async () => {
      const error = new Error(
        "Injected Firestore read failure.",
      );

      const harness = createHarness({
        readError: error,
      });

      await expect(
        loader.load(
          harness.context,
          loader.id,
        ),
      ).rejects.toBe(error);

      harness.assertReadOnly();
    });

    it("accepts a matching expected version", async () => {
      const document = {
        ...loader.fixture(),
        version: 7,
      };

      const harness = createHarness({
        document,
      });

      const result = await loader.load(
        harness.context,
        loader.id,
        { expectedVersion: 7 },
      );

      expect(result.entity.version).toBe(7);

      harness.assertReadOnly();
    });

    it("uses the supplied owner instead of a fixed owner", async () => {
      const owner = "user-2";

      const document = {
        ...loader.fixture(),
        userId: owner,
      };

      const harness = createHarness({
        document,
        userId: owner,
      });

      const result = await loader.load(
        harness.context,
        loader.id,
      );

      expect(result.entity.userId).toBe(owner);

      expect(harness.doc)
        .toHaveBeenCalledExactlyOnceWith(
          growthDocumentPathString(
            owner,
            loader.collection,
            loader.id,
          ),
        );

      harness.assertReadOnly();
    });

    const policies: GrowthEntityLoadPolicy[] = [
      {},
      { archive: "any" },
      { archive: "active" },
      { purpose: "target" },
      { purpose: "reference" },
      {
        archive: "active",
        purpose: "reference",
        expectedVersion: 1,
      },
    ];

    it.each(policies)(
      "accepts an active document with policy %j",
      async (policy) => {
        const document = loader.fixture();

        const harness = createHarness({
          document,
        });

        const result = await loader.load(
          harness.context,
          loader.id,
          policy,
        );

        expect(result.entity).toEqual(document);

        harness.assertReadOnly();
      },
    );

    it.each([
      {},
      { archive: "any" },
      { archive: "archived" },
    ] satisfies GrowthEntityLoadPolicy[])(
      "accepts an archived document with policy %j",
      async (policy) => {
        const document = {
          ...loader.fixture(),
          archivedAt: ARCHIVED_AT,
        };

        const harness = createHarness({
          document,
        });

        const result = await loader.load(
          harness.context,
          loader.id,
          policy,
        );

        expect(result.entity).toEqual(document);

        harness.assertReadOnly();
      },
    );
  },
);

/* =========================================================
   Parent-scoped collection baseline
========================================================= */

describe("Growth path step collection baseline", () => {
  it("returns an empty collection", async () => {
    const harness = createHarness();

    await expect(
      loadGrowthPathSteps(
        harness.context,
        PATH_ID,
      ),
    ).resolves.toEqual([]);

    expect(harness.collection)
      .toHaveBeenCalledExactlyOnceWith(
        growthCollectionPathString(
          USER_ID,
          COLLECTIONS.GROWTH_PATH_STEPS,
        ),
      );

    expect(harness.where)
      .toHaveBeenCalledExactlyOnceWith(
        "pathId",
        "==",
        PATH_ID,
      );

    expect(harness.get)
      .toHaveBeenCalledExactlyOnceWith(
        harness.query,
      );

    harness.assertReadOnly();
  });

  it("returns a canonical step and its document reference", async () => {
    const document = createStep();

    const harness = createHarness({
      documents: [
        {
          id: document.id,
          data: document,
        },
      ],
    });

    const result = await loadGrowthPathSteps(
      harness.context,
      PATH_ID,
    );

    expect(result).toHaveLength(1);

    expect(result[0].entity).toEqual(document);

    expect(result[0].entity).not.toBe(document);

    expect(result[0].reference).toBe(
      harness.references.get(
        growthDocumentPathString(
          USER_ID,
          COLLECTIONS.GROWTH_PATH_STEPS,
          STEP_ID,
        ),
      ),
    );

    harness.assertReadOnly();
  });
});

/* =========================================================
   Individual document integrity and concurrency
========================================================= */

describe.each(individualLoaders)(
  "Growth $name document integrity",
  (loader) => {
    it.each([
      1,
      2,
      4,
      6,
      8,
      10,
      Number.MAX_SAFE_INTEGER,
    ])(
      "rejects mismatched expected version %s",
      async (expectedVersion) => {
        const harness = createHarness({
          document: {
            ...loader.fixture(),
            version: 7,
          },
        });

        await expect(
          loader.load(
            harness.context,
            loader.id,
            { expectedVersion },
          ),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });

        harness.assertReadOnly();
      },
    );

    it.each([
      "user-2",
      "another-owner",
      "different-user",
    ])(
      "rejects unexpected stored owner %s",
      async (userId) => {
        const harness = createHarness({
          document: {
            ...loader.fixture(),
            userId,
          },
        });

        await expect(
          loader.load(
            harness.context,
            loader.id,
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        harness.assertReadOnly();
      },
    );

    it.each([
      "another-entity",
      "different-id",
      "unexpected-document",
    ])(
      "rejects mismatched stored identity %s",
      async (id) => {
        const harness = createHarness({
          document: {
            ...loader.fixture(),
            id,
          },
        });

        await expect(
          loader.load(
            harness.context,
            loader.id,
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        harness.assertReadOnly();
      },
    );

    it.each([
      {
        policy: {
          archive: "active",
        },
        code: "INVALID_TRANSITION",
      },
      {
        policy: {
          archive: "active",
          purpose: "target",
        },
        code: "INVALID_TRANSITION",
      },
      {
        policy: {
          archive: "active",
          purpose: "reference",
        },
        code: "REFERENCE_ARCHIVED",
      },
    ] satisfies {
      policy: GrowthEntityLoadPolicy;
      code: string;
    }[])(
      "rejects archived documents with policy $policy",
      async ({ policy, code }) => {
        const harness = createHarness({
          document: {
            ...loader.fixture(),
            archivedAt: ARCHIVED_AT,
          },
        });

        await expect(
          loader.load(
            harness.context,
            loader.id,
            policy,
          ),
        ).rejects.toMatchObject({
          code,
        });

        harness.assertReadOnly();
      },
    );

    it.each([
      { archive: "archived" },
      {
        archive: "archived",
        purpose: "target",
      },
      {
        archive: "archived",
        purpose: "reference",
      },
    ] satisfies GrowthEntityLoadPolicy[])(
      "rejects active documents with policy %j",
      async (policy) => {
        const harness = createHarness({
          document: loader.fixture(),
        });

        await expect(
          loader.load(
            harness.context,
            loader.id,
            policy,
          ),
        ).rejects.toMatchObject({
          code: "INVALID_TRANSITION",
        });

        harness.assertReadOnly();
      },
    );

    it("checks version before archive restrictions", async () => {
      const harness = createHarness({
        document: {
          ...loader.fixture(),
          archivedAt: ARCHIVED_AT,
          version: 5,
        },
      });

      await expect(
        loader.load(
          harness.context,
          loader.id,
          {
            expectedVersion: 4,
            archive: "active",
          },
        ),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      harness.assertReadOnly();
    });

    it.each([
      { userId: "another-user" },
      { id: "another-entity" },
      { schemaVersion: 0 },
      { title: "" },
    ])(
      "checks integrity before concurrency and archive restrictions: %j",
      async (corruption) => {
        const harness = createHarness({
          document: {
            ...loader.fixture(),
            archivedAt: ARCHIVED_AT,
            version: 5,
            ...corruption,
          },
        });

        await expect(
          loader.load(
            harness.context,
            loader.id,
            {
              expectedVersion: 4,
              archive: "active",
            },
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        harness.assertReadOnly();
      },
    );

    const corruptions: [
      string,
      Record<string, unknown>,
    ][] = [
      ["empty ID", { id: "" }],
      ["numeric ID", { id: 123 }],
      ["null ID", { id: null }],
      ["empty owner", { userId: "" }],
      ["numeric owner", { userId: 123 }],
      ["null owner", { userId: null }],
      ["zero schema version", { schemaVersion: 0 }],
      ["negative schema version", { schemaVersion: -1 }],
      ["string schema version", { schemaVersion: "1" }],
      ["zero version", { version: 0 }],
      ["negative version", { version: -1 }],
      ["fractional version", { version: 1.5 }],
      ["string version", { version: "1" }],
      ["null version", { version: null }],
      [
        "unsafe version",
        { version: Number.MAX_SAFE_INTEGER + 1 },
      ],
      ["invalid creation time", { createdAt: "invalid" }],
      ["invalid update time", { updatedAt: "invalid" }],
      [
        "update before creation",
        { updatedAt: "2026-12-16T07:00:00.000Z" },
      ],
      [
        "archive before creation",
        { archivedAt: "2026-12-16T07:00:00.000Z" },
      ],
      [
        "archive after update",
        { archivedAt: "2026-12-16T13:00:00.000Z" },
      ],
      ["invalid archive time", { archivedAt: "invalid" }],
      ["null archive time", { archivedAt: null }],
      ["empty title", { title: "" }],
      ["whitespace title", { title: "   " }],
      ["numeric title", { title: 123 }],
      ["null title", { title: null }],
      ["noncanonical title", { title: "  Learn TypeScript  " }],
      ["invalid status", { status: "unknown-status" }],
      ["null status", { status: null }],
      ["numeric status", { status: 1 }],
      ["unknown property", { unexpectedField: true }],
      ["undefined property", { notes: undefined }],
      ["null associations", { skillIds: null }],
      ["invalid association", { skillIds: [""] }],
      ["duplicate associations", { skillIds: ["skill-1", "skill-1"] }],
      ["non-array associations", { skillIds: "skill-1" }],
    ];

    it.each(corruptions)(
      "rejects persisted corruption: %s",
      async (_name, corruption) => {
        const document = {
          ...loader.fixture(),
          ...corruption,
        };

        const before = structuredClone(document);

        const harness = createHarness({
          document,
        });

        await expect(
          loader.load(
            harness.context,
            loader.id,
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(document).toStrictEqual(before);

        harness.assertReadOnly();
      },
    );

    it.each([
      "id",
      "userId",
      "schemaVersion",
      "version",
      "createdAt",
      "updatedAt",
      "title",
      "status",
      "skillIds",
    ])(
      "rejects missing required field %s",
      async (field) => {
        const document: Record<string, unknown> = {
          ...loader.fixture(),
        };

        delete document[field];

        const harness = createHarness({
          document,
        });

        await expect(
          loader.load(
            harness.context,
            loader.id,
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        harness.assertReadOnly();
      },
    );

    it.each([
      null,
      undefined,
      [],
      ["invalid"],
      {},
      "invalid",
      123,
      true,
    ])(
      "rejects malformed persisted document %j",
      async (document) => {
        const harness = createHarness({
          document,
          exists: true,
        });

        await expect(
          loader.load(
            harness.context,
            loader.id,
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        harness.assertReadOnly();
      },
    );

    it("isolates returned association arrays from stored data", async () => {
      const document = {
        ...loader.fixture(),
        skillIds: ["skill-1"],
      };

      const before = structuredClone(document);

      const harness = createHarness({
        document,
      });

      const result = await loader.load(
        harness.context,
        loader.id,
      );

      expect(result.entity.skillIds)
        .not.toBe(document.skillIds);

      result.entity.skillIds.push("skill-2");

      expect(document).toStrictEqual(before);

      harness.assertReadOnly();
    });

    it("returns independent results on repeated reads", async () => {
      const document = loader.fixture();

      const harness = createHarness({
        document,
      });

      const first = await loader.load(
        harness.context,
        loader.id,
      );

      const second = await loader.load(
        harness.context,
        loader.id,
      );

      expect(first.entity).toEqual(second.entity);

      expect(first.entity).not.toBe(second.entity);

      expect(first.entity.skillIds)
        .not.toBe(second.entity.skillIds);

      harness.assertReadOnly();
    });
  },
);

/* =========================================================
   Development path-specific document integrity
========================================================= */

describe("Development path-specific integrity", () => {
  const corruptions: [
    string,
    Record<string, unknown>,
  ][] = [
    [
      "inconsistent normalized title",
      { normalizedTitle: "incorrect title" },
    ],
    ["empty normalized title", { normalizedTitle: "" }],
    ["invalid favorite", { favorite: "true" }],
    ["null favorite", { favorite: null }],
    ["invalid tag array", { tagIds: "tag-1" }],
    ["duplicate tags", { tagIds: ["tag-1", "tag-1"] }],
    ["empty tag identifier", { tagIds: [""] }],
    ["null tags", { tagIds: null }],
    ["negative total steps", { totalSteps: -1 }],
    ["fractional total steps", { totalSteps: 1.5 }],
    ["excessive total steps", { totalSteps: 201 }],
    ["negative completed steps", { completedSteps: -1 }],
    ["fractional completed steps", { completedSteps: 0.5 }],
    ["completed steps exceed total", { completedSteps: 1 }],
    ["negative progress", { progressBasisPoints: -1 }],
    ["excessive progress", { progressBasisPoints: 10001 }],
    ["fractional progress", { progressBasisPoints: 0.5 }],
    ["inconsistent progress", { progressBasisPoints: 5000 }],
    [
      "planned path with start timestamp",
      { startedAt: CREATED_AT },
    ],
    [
      "active path without start timestamp",
      { status: "active" },
    ],
    [
      "paused path without start timestamp",
      { status: "paused" },
    ],
    [
      "completed path without progress",
      {
        status: "completed",
        startedAt: CREATED_AT,
        completedAt: UPDATED_AT,
      },
    ],
    [
      "planned path with completion timestamp",
      { completedAt: UPDATED_AT },
    ],
    [
      "start before creation",
      {
        status: "active",
        startedAt: "2026-12-16T07:00:00.000Z",
      },
    ],
    [
      "start after update",
      {
        status: "active",
        startedAt: "2026-12-16T13:00:00.000Z",
      },
    ],
    [
      "archive before start",
      {
        status: "active",
        startedAt: UPDATED_AT,
        archivedAt: ARCHIVED_AT,
      },
    ],
    ["zero event sequence", { eventSequence: 0 }],
    ["negative event sequence", { eventSequence: -1 }],
    ["fractional event sequence", { eventSequence: 1.5 }],
    ["string event sequence", { eventSequence: "1" }],
    ["invalid target date", { targetCompletionDate: "invalid" }],
    ["impossible target date", { targetCompletionDate: "2027-02-30" }],
    ["null target date", { targetCompletionDate: null }],
    [
      "invalid organization kind",
      {
        organization: {
          kind: "unknown",
          id: "category-1",
        },
      },
    ],
    [
      "invalid organization identifier",
      {
        organization: {
          kind: "category",
          id: "",
        },
      },
    ],
    [
      "unexpected organization metadata",
      {
        organization: {
          kind: "category",
          id: "category-1",
          unexpected: true,
        },
      },
    ],
    ["null organization", { organization: null }],
    ["step-only field", { pathId: PATH_ID }],
    ["step ordering field", { order: 0 }],
    ["step dependency field", { dependencyIds: [] }],
  ];

  it.each(corruptions)(
    "rejects path corruption: %s",
    async (_name, corruption) => {
      const document = {
        ...createPath(),
        ...corruption,
      };

      const before = structuredClone(document);

      const harness = createHarness({
        document,
      });

      await expect(
        loadGrowthPath(
          harness.context,
          PATH_ID,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(document).toStrictEqual(before);

      harness.assertReadOnly();
    },
  );

  it.each([
    "normalizedTitle",
    "favorite",
    "tagIds",
    "totalSteps",
    "completedSteps",
    "progressBasisPoints",
    "eventSequence",
  ])(
    "rejects missing path field %s",
    async (field) => {
      const document: Record<string, unknown> = {
        ...createPath(),
      };

      delete document[field];

      const harness = createHarness({
        document,
      });

      await expect(
        loadGrowthPath(
          harness.context,
          PATH_ID,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    },
  );

  const validPaths = [
    {
      name: "planned path with steps",
      document: createPath({
        totalSteps: 5,
      }),
    },
    {
      name: "active path with partial progress",
      document: createPath({
        status: "active",
        startedAt: CREATED_AT,
        totalSteps: 3,
        completedSteps: 1,
        progressBasisPoints: 3333,
      }),
    },
    {
      name: "paused path",
      document: createPath({
        status: "paused",
        startedAt: CREATED_AT,
      }),
    },
    {
      name: "abandoned path",
      document: createPath({
        status: "abandoned",
      }),
    },
    {
      name: "active path at complete progress",
      document: createPath({
        status: "active",
        startedAt: CREATED_AT,
        totalSteps: 3,
        completedSteps: 3,
        progressBasisPoints: 10000,
      }),
    },
    {
      name: "explicitly completed path",
      document: createPath({
        status: "completed",
        startedAt: CREATED_AT,
        completedAt: UPDATED_AT,
        totalSteps: 3,
        completedSteps: 3,
        progressBasisPoints: 10000,
      }),
    },
    {
      name: "maximum step count",
      document: createPath({
        totalSteps: 200,
      }),
    },
    {
      name: "fully populated path",
      document: createPath({
        description: "Develop practical skills.",
        notes: "Complete each prerequisite.",
        favorite: true,
        organization: {
          kind: "category",
          id: "category-1",
        },
        tagIds: ["tag-1", "tag-2"],
        skillIds: ["skill-1", "skill-2"],
        targetCompletionDate: "2027-01-31",
        version: 12,
        eventSequence: 10,
      }),
    },
  ];

  it.each(validPaths)(
    "preserves canonical $name",
    async ({ document }) => {
      const harness = createHarness({
        document,
      });

      const result = await loadGrowthPath(
        harness.context,
        PATH_ID,
      );

      expect(result.entity).toStrictEqual(document);

      harness.assertReadOnly();
    },
  );
});

/* =========================================================
   Development path step-specific document integrity
========================================================= */

describe("Development path step-specific integrity", () => {
  const corruptions: [
    string,
    Record<string, unknown>,
  ][] = [
    ["empty parent ID", { pathId: "" }],
    ["numeric parent ID", { pathId: 123 }],
    ["null parent ID", { pathId: null }],
    ["invalid parent ID", { pathId: "path/1" }],
    ["noncanonical parent ID", { pathId: " path-1 " }],
    ["negative order", { order: -1 }],
    ["fractional order", { order: 1.5 }],
    ["string order", { order: "1" }],
    ["null order", { order: null }],
    [
      "unsafe order",
      { order: Number.MAX_SAFE_INTEGER + 1 },
    ],
    ["self dependency", { dependencyIds: [STEP_ID] }],
    [
      "duplicate dependencies",
      { dependencyIds: ["step-2", "step-2"] },
    ],
    ["empty dependency ID", { dependencyIds: [""] }],
    ["null dependencies", { dependencyIds: null }],
    ["non-array dependencies", { dependencyIds: "step-2" }],
    ["invalid learning association", { learningItemIds: [""] }],
    [
      "duplicate learning associations",
      { learningItemIds: ["item-1", "item-1"] },
    ],
    ["null learning associations", { learningItemIds: null }],
    [
      "non-array learning associations",
      { learningItemIds: "item-1" },
    ],
    [
      "invalid practice association",
      { practiceSessionIds: [""] },
    ],
    [
      "duplicate practice associations",
      { practiceSessionIds: ["session-1", "session-1"] },
    ],
    ["null practice associations", { practiceSessionIds: null }],
    [
      "non-array practice associations",
      { practiceSessionIds: "session-1" },
    ],
    [
      "completed step without completion timestamp",
      { status: "completed" },
    ],
    [
      "incomplete step with completion timestamp",
      { completedAt: UPDATED_AT },
    ],
    [
      "completion before creation",
      {
        status: "completed",
        completedAt: "2026-12-16T07:00:00.000Z",
      },
    ],
    [
      "completion after update",
      {
        status: "completed",
        completedAt: "2026-12-16T13:00:00.000Z",
      },
    ],
    [
      "archive before completion",
      {
        status: "completed",
        completedAt: UPDATED_AT,
        archivedAt: ARCHIVED_AT,
      },
    ],
    ["invalid target date", { targetCompletionDate: "invalid" }],
    ["impossible target date", { targetCompletionDate: "2027-02-30" }],
    ["null target date", { targetCompletionDate: null }],
    ["path-only favorite field", { favorite: true }],
    ["path-only progress field", { progressBasisPoints: 0 }],
    ["path-only event sequence", { eventSequence: 1 }],
    ["path-only tag field", { tagIds: [] }],
    ["path-only normalized title", { normalizedTitle: "study" }],
  ];

  it.each(corruptions)(
    "rejects step corruption: %s",
    async (_name, corruption) => {
      const document = {
        ...createStep(),
        ...corruption,
      };

      const before = structuredClone(document);

      const harness = createHarness({
        document,
      });

      await expect(
        loadGrowthPathStep(
          harness.context,
          STEP_ID,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(document).toStrictEqual(before);

      harness.assertReadOnly();
    },
  );

  it.each([
    "pathId",
    "order",
    "dependencyIds",
    "learningItemIds",
    "practiceSessionIds",
  ])(
    "rejects missing step field %s",
    async (field) => {
      const document: Record<string, unknown> = {
        ...createStep(),
      };

      delete document[field];

      const harness = createHarness({
        document,
      });

      await expect(
        loadGrowthPathStep(
          harness.context,
          STEP_ID,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    },
  );

  const validSteps = [
    {
      name: "step with dependencies",
      document: createStep({
        dependencyIds: ["step-2", "step-3"],
      }),
    },
    {
      name: "step with associations",
      document: createStep({
        skillIds: ["skill-1"],
        learningItemIds: ["item-1"],
        practiceSessionIds: ["session-1"],
      }),
    },
    {
      name: "completed step",
      document: createStep({
        status: "completed",
        completedAt: CREATED_AT,
      }),
    },
    {
      name: "archived completed step",
      document: createStep({
        status: "completed",
        completedAt: CREATED_AT,
        archivedAt: ARCHIVED_AT,
      }),
    },
    {
      name: "maximum safe order",
      document: createStep({
        order: Number.MAX_SAFE_INTEGER,
      }),
    },
    {
      name: "fully populated step",
      document: createStep({
        description: "Study fundamental concepts.",
        notes: "Practice with examples.",
        order: 15,
        dependencyIds: ["step-2"],
        skillIds: ["skill-1"],
        learningItemIds: ["item-1"],
        practiceSessionIds: ["session-1"],
        targetCompletionDate: "2027-01-31",
        version: 8,
      }),
    },
  ];

  it.each(validSteps)(
    "preserves canonical $name",
    async ({ document }) => {
      const harness = createHarness({
        document,
      });

      const result = await loadGrowthPathStep(
        harness.context,
        STEP_ID,
      );

      expect(result.entity).toStrictEqual(document);

      harness.assertReadOnly();
    },
  );
});

/* =========================================================
   Parent-scoped collection integrity
========================================================= */

describe("Growth path step collection integrity", () => {
  function asDocuments(
    steps: readonly GrowthPathStep[],
  ): TestDocument[] {
    return steps.map((step) => ({
      id: step.id,
      data: step,
    }));
  }

  it("uses the supplied owner and parent identifiers", async () => {
    const owner = "user-2";
    const parent = "path-2";

    const document = createStep({
      userId: owner,
      pathId: parent,
    });

    const harness = createHarness({
      userId: owner,
      documents: asDocuments([document]),
    });

    const result = await loadGrowthPathSteps(
      harness.context,
      parent,
    );

    expect(result).toHaveLength(1);
    expect(result[0].entity).toEqual(document);

    expect(harness.collection)
      .toHaveBeenCalledExactlyOnceWith(
        growthCollectionPathString(
          owner,
          COLLECTIONS.GROWTH_PATH_STEPS,
        ),
      );

    expect(harness.where)
      .toHaveBeenCalledExactlyOnceWith(
        "pathId",
        "==",
        parent,
      );

    expect(harness.get)
      .toHaveBeenCalledExactlyOnceWith(
        harness.query,
      );

    harness.assertReadOnly();
  });

  it.each([
    "",
    " ",
    " path-1",
    "path-1 ",
    "path/1",
    ".",
    "..",
    "__reserved__",
    "path\n1",
    "path\t1",
    "a".repeat(151),
    null,
    undefined,
    123,
    {},
    [],
  ])(
    "rejects invalid parent identifier %j before reading",
    async (pathId) => {
      const harness = createHarness();

      await expect(
        loadGrowthPathSteps(
          harness.context,
          pathId as string,
        ),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(harness.collection)
        .not.toHaveBeenCalled();

      expect(harness.where)
        .not.toHaveBeenCalled();

      expect(harness.get)
        .not.toHaveBeenCalled();

      expect(harness.doc)
        .not.toHaveBeenCalled();

      harness.assertReadOnly();
    },
  );

  it.each([
    "a",
    "a".repeat(150),
    "path-123",
    "development-path",
  ])(
    "accepts valid parent identifier %s",
    async (pathId) => {
      const harness = createHarness();

      await expect(
        loadGrowthPathSteps(
          harness.context,
          pathId,
        ),
      ).resolves.toEqual([]);

      expect(harness.where)
        .toHaveBeenCalledExactlyOnceWith(
          "pathId",
          "==",
          pathId,
        );

      harness.assertReadOnly();
    },
  );

  it.each([
    "path-2",
    "another-path",
    "unrelated-parent",
  ])(
    "rejects a returned step belonging to %s",
    async (pathId) => {
      const harness = createHarness({
        documents: asDocuments([
          createStep({ pathId }),
        ]),
      });

      await expect(
        loadGrowthPathSteps(
          harness.context,
          PATH_ID,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    },
  );

  it.each([
    "user-2",
    "another-user",
    "unexpected-owner",
  ])(
    "rejects a returned step owned by %s",
    async (userId) => {
      const harness = createHarness({
        documents: asDocuments([
          createStep({ userId }),
        ]),
      });

      await expect(
        loadGrowthPathSteps(
          harness.context,
          PATH_ID,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    },
  );

  it.each([
    "different-step",
    "unexpected-id",
    "another-document",
  ])(
    "rejects stored identity mismatching document %s",
    async (documentId) => {
      const harness = createHarness({
        documents: [
          {
            id: documentId,
            data: createStep(),
          },
        ],
      });

      await expect(
        loadGrowthPathSteps(
          harness.context,
          PATH_ID,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    },
  );

  const corruptions: [
    string,
    Record<string, unknown>,
  ][] = [
    ["invalid version", { version: 0 }],
    ["invalid schema version", { schemaVersion: 0 }],
    ["invalid title", { title: "" }],
    ["noncanonical title", { title: "  Study TypeScript  " }],
    ["invalid status", { status: "unknown" }],
    ["negative order", { order: -1 }],
    ["fractional order", { order: 0.5 }],
    ["self dependency", { dependencyIds: [STEP_ID] }],
    [
      "duplicate dependencies",
      { dependencyIds: ["step-2", "step-2"] },
    ],
    ["invalid parent", { pathId: "" }],
    ["invalid creation time", { createdAt: "invalid" }],
    ["invalid update time", { updatedAt: "invalid" }],
    ["invalid archive time", { archivedAt: "invalid" }],
    ["invalid skill associations", { skillIds: null }],
    ["invalid learning associations", { learningItemIds: null }],
    ["invalid practice associations", { practiceSessionIds: null }],
    [
      "missing completion timestamp",
      { status: "completed" },
    ],
    ["unexpected property", { unexpected: true }],
    ["undefined property", { notes: undefined }],
  ];

  it.each(corruptions)(
    "rejects collection document corruption: %s",
    async (_name, corruption) => {
      const document = {
        ...createStep(),
        ...corruption,
      };

      const before = structuredClone(document);

      const harness = createHarness({
        documents: [
          {
            id: STEP_ID,
            data: document,
          },
        ],
      });

      await expect(
        loadGrowthPathSteps(
          harness.context,
          PATH_ID,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(document).toStrictEqual(before);

      harness.assertReadOnly();
    },
  );

  it.each([
    null,
    undefined,
    [],
    {},
    "invalid",
    123,
    true,
  ])(
    "rejects malformed collection document %j",
    async (data) => {
      const harness = createHarness({
        documents: [
          {
            id: STEP_ID,
            data,
          },
        ],
      });

      await expect(
        loadGrowthPathSteps(
          harness.context,
          PATH_ID,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    },
  );

  it.each([0, 1, 2, 3, 4])(
    "rejects the entire collection when document %s is corrupted",
    async (index) => {
      const documents = Array.from(
        { length: 5 },
        (_, position) => ({
          id: `step-${position}`,
          data: createStep({
            id: `step-${position}`,
            order: position,
          }),
        }),
      );

      documents[index].data.version = 0;

      const harness = createHarness({
        documents,
      });

      await expect(
        loadGrowthPathSteps(
          harness.context,
          PATH_ID,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.assertReadOnly();
    },
  );

  it("propagates collection transaction read failures", async () => {
    const error = new Error(
      "Injected collection read failure.",
    );

    const harness = createHarness({
      readError: error,
    });

    await expect(
      loadGrowthPathSteps(
        harness.context,
        PATH_ID,
      ),
    ).rejects.toBe(error);

    harness.assertReadOnly();
  });
});

/* =========================================================
   Collection ordering and archived step inclusion
========================================================= */

describe("Growth path step collection ordering", () => {
  function asDocuments(
    steps: readonly GrowthPathStep[],
  ): TestDocument[] {
    return steps.map((step) => ({
      id: step.id,
      data: step,
    }));
  }

  it("sorts steps by ascending order", async () => {
    const steps = [
      createStep({ id: "step-3", order: 30 }),
      createStep({ id: "step-1", order: 10 }),
      createStep({ id: "step-2", order: 20 }),
    ];

    const harness = createHarness({
      documents: asDocuments(steps),
    });

    const result = await loadGrowthPathSteps(
      harness.context,
      PATH_ID,
    );

    expect(result.map(({ entity }) => entity.id))
      .toEqual(["step-1", "step-2", "step-3"]);

    harness.assertReadOnly();
  });

  it("breaks equal-order ties by identifier", async () => {
    const steps = [
      createStep({ id: "step-c", order: 10 }),
      createStep({ id: "step-a", order: 10 }),
      createStep({ id: "step-b", order: 10 }),
    ];

    const harness = createHarness({
      documents: asDocuments(steps),
    });

    const result = await loadGrowthPathSteps(
      harness.context,
      PATH_ID,
    );

    expect(result.map(({ entity }) => entity.id))
      .toEqual(["step-a", "step-b", "step-c"]);

    harness.assertReadOnly();
  });

  it("uses deterministic lexical rather than numeric ID ordering", async () => {
    const steps = [
      createStep({ id: "step-2", order: 0 }),
      createStep({ id: "step-10", order: 0 }),
      createStep({ id: "step-1", order: 0 }),
    ];

    const harness = createHarness({
      documents: asDocuments(steps),
    });

    const result = await loadGrowthPathSteps(
      harness.context,
      PATH_ID,
    );

    expect(result.map(({ entity }) => entity.id))
      .toEqual(["step-1", "step-10", "step-2"]);

    harness.assertReadOnly();
  });

  it("preserves primary order over identifier ordering", async () => {
    const steps = [
      createStep({ id: "step-a", order: 20 }),
      createStep({ id: "step-z", order: 10 }),
      createStep({ id: "step-b", order: 20 }),
    ];

    const harness = createHarness({
      documents: asDocuments(steps),
    });

    const result = await loadGrowthPathSteps(
      harness.context,
      PATH_ID,
    );

    expect(result.map(({ entity }) => entity.id))
      .toEqual(["step-z", "step-a", "step-b"]);

    harness.assertReadOnly();
  });

  it("supports the full safe integer ordering range", async () => {
    const steps = [
      createStep({
        id: "step-max",
        order: Number.MAX_SAFE_INTEGER,
      }),
      createStep({
        id: "step-zero",
        order: 0,
      }),
      createStep({
        id: "step-near-max",
        order: Number.MAX_SAFE_INTEGER - 1,
      }),
    ];

    const harness = createHarness({
      documents: asDocuments(steps),
    });

    const result = await loadGrowthPathSteps(
      harness.context,
      PATH_ID,
    );

    expect(result.map(({ entity }) => entity.id))
      .toEqual([
        "step-zero",
        "step-near-max",
        "step-max",
      ]);

    harness.assertReadOnly();
  });

  it.each([
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ].map((permutation) => ({ permutation })))(
    "produces identical ordering for permutation $permutation",
    async ({ permutation }) => {
      const steps = [
        createStep({ id: "step-c", order: 1 }),
        createStep({ id: "step-b", order: 0 }),
        createStep({ id: "step-a", order: 0 }),
      ];

      const harness = createHarness({
        documents: asDocuments(
          permutation.map((index) => steps[index]),
        ),
      });

      const result = await loadGrowthPathSteps(
        harness.context,
        PATH_ID,
      );

      expect(result.map(({ entity }) => entity.id))
        .toEqual(["step-a", "step-b", "step-c"]);

      harness.assertReadOnly();
    },
  );

  it("includes both active and archived steps", async () => {
    const steps = [
      createStep({
        id: "step-archived",
        order: 0,
        archivedAt: ARCHIVED_AT,
      }),
      createStep({
        id: "step-active",
        order: 1,
      }),
    ];

    const harness = createHarness({
      documents: asDocuments(steps),
    });

    const result = await loadGrowthPathSteps(
      harness.context,
      PATH_ID,
    );

    expect(result.map(({ entity }) => entity))
      .toEqual(steps);

    expect(result[0].entity.archivedAt)
      .toBe(ARCHIVED_AT);

    expect(result[1].entity.archivedAt)
      .toBeUndefined();

    harness.assertReadOnly();
  });

  it("returns collections containing only archived steps", async () => {
    const steps = [
      createStep({
        id: "step-1",
        archivedAt: ARCHIVED_AT,
      }),
      createStep({
        id: "step-2",
        archivedAt: ARCHIVED_AT,
      }),
    ];

    const harness = createHarness({
      documents: asDocuments(steps),
    });

    const result = await loadGrowthPathSteps(
      harness.context,
      PATH_ID,
    );

    expect(result.map(({ entity }) => entity))
      .toEqual(steps);

    harness.assertReadOnly();
  });

  it("preserves all valid step lifecycle statuses", async () => {
    const steps = [
      createStep({
        id: "step-1",
        order: 0,
        status: "not-started",
      }),
      createStep({
        id: "step-2",
        order: 1,
        status: "in-progress",
      }),
      createStep({
        id: "step-3",
        order: 2,
        status: "completed",
        completedAt: CREATED_AT,
      }),
    ];

    const harness = createHarness({
      documents: asDocuments(steps),
    });

    const result = await loadGrowthPathSteps(
      harness.context,
      PATH_ID,
    );

    expect(result.map(({ entity }) => entity))
      .toEqual(steps);

    harness.assertReadOnly();
  });

  it.each([1, 2, 10, 50, 100, 199, 200])(
    "returns every document in a collection of %s steps",
    async (count) => {
      const steps = Array.from(
        { length: count },
        (_, index) =>
          createStep({
            id: `step-${index}`,
            order: index,
          }),
      );

      const harness = createHarness({
        documents: asDocuments(
          [...steps].reverse(),
        ),
      });

      const result = await loadGrowthPathSteps(
        harness.context,
        PATH_ID,
      );

      expect(result).toHaveLength(count);

      expect(result.map(({ entity }) => entity))
        .toEqual(steps);

      expect(harness.get).toHaveBeenCalledTimes(1);

      harness.assertReadOnly();
    },
  );

  it("retains the correct reference for every sorted entity", async () => {
    const steps = [
      createStep({ id: "step-3", order: 3 }),
      createStep({ id: "step-1", order: 1 }),
      createStep({ id: "step-2", order: 2 }),
    ];

    const harness = createHarness({
      documents: asDocuments(steps),
    });

    const result = await loadGrowthPathSteps(
      harness.context,
      PATH_ID,
    );

    for (const loaded of result) {
      const expectedPath = growthDocumentPathString(
        USER_ID,
        COLLECTIONS.GROWTH_PATH_STEPS,
        loaded.entity.id,
      );

      expect(loaded.reference).toBe(
        harness.references.get(expectedPath),
      );

      expect(loaded.reference.id)
        .toBe(loaded.entity.id);
    }

    harness.assertReadOnly();
  });
});

/* =========================================================
   Collection input and output isolation
========================================================= */

describe("Growth path step collection isolation", () => {
  it("does not reorder or modify the supplied documents", async () => {
    const documents = [
      {
        id: "step-2",
        data: createStep({
          id: "step-2",
          order: 2,
        }),
      },
      {
        id: "step-1",
        data: createStep({
          id: "step-1",
          order: 1,
        }),
      },
    ];

    const before = structuredClone(documents);

    const harness = createHarness({
      documents,
    });

    await loadGrowthPathSteps(
      harness.context,
      PATH_ID,
    );

    expect(documents).toStrictEqual(before);

    harness.assertReadOnly();
  });

  it.each([
    "dependencyIds",
    "skillIds",
    "learningItemIds",
    "practiceSessionIds",
  ] as const)(
    "isolates returned %s from persisted data",
    async (field) => {
      const document = createStep({
        dependencyIds: ["step-2"],
        skillIds: ["skill-1"],
        learningItemIds: ["item-1"],
        practiceSessionIds: ["session-1"],
      });

      const before = structuredClone(document);

      const harness = createHarness({
        documents: [
          {
            id: STEP_ID,
            data: document,
          },
        ],
      });

      const result = await loadGrowthPathSteps(
        harness.context,
        PATH_ID,
      );

      expect(result[0].entity[field])
        .not.toBe(document[field]);

      result[0].entity[field].push("another-id");

      expect(document).toStrictEqual(before);

      harness.assertReadOnly();
    },
  );

  it("returns independent arrays and entities on repeated reads", async () => {
    const harness = createHarness({
      documents: [
        {
          id: STEP_ID,
          data: createStep(),
        },
      ],
    });

    const first = await loadGrowthPathSteps(
      harness.context,
      PATH_ID,
    );

    const second = await loadGrowthPathSteps(
      harness.context,
      PATH_ID,
    );

    expect(first).not.toBe(second);

    expect(first).toEqual(second);

    expect(first[0].entity)
      .not.toBe(second[0].entity);

    expect(first[0].entity.dependencyIds)
      .not.toBe(second[0].entity.dependencyIds);

    first[0].entity.dependencyIds.push("step-2");

    expect(second[0].entity.dependencyIds)
      .toEqual([]);

    harness.assertReadOnly();
  });
});
