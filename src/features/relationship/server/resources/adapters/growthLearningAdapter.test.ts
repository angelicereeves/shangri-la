import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  GrowthLearningItem,
  GrowthLearningUnit,
} from "@/types/growth/learning";

import type {
  RelationshipResourceReference,
} from "@/types/relationship/resources";

import {
  COLLECTIONS,
} from "@/config/database";

import {
  growthLearningItemSchema,
  growthLearningUnitSchema,
  calculateGrowthUnitProgress,
} from "@/lib/validation/growth/learning";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  collection: vi.fn(),
  document: vi.fn(),
  transactionGet: vi.fn(),
  where: vi.fn(),
  limit: vi.fn(),
  get: vi.fn(),
  orderBy: vi.fn(),
  startAfter: vi.fn(),
}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore: () => ({}),
}));

vi.mock("@/lib/firebase/growthAdminReferences", () => ({
  growthAdminCollection: mocks.collection,
  growthAdminDocument: mocks.document,
}));

import {
  growthLearningAdapter,
} from "./growthLearningAdapter";

import {
  readGrowthSharedLearningUnits,
  GROWTH_LEARNING_CHILD_SCAN_LIMIT,
} from "./growthLearningRetrieval";

import {
  GROWTH_SHARED_CHILD_LIMIT,
} from "./growthProjections";

import {
  projectGrowthLearningUnit,
} from "./growthLearningProjections";

const timestamp = "2026-12-28T12:00:00.000Z";

const ownerUserId = "owner-one";
const resourceId = "learning-one";

const reference: RelationshipResourceReference = {
  module: "growth",
  resourceType: "learning-item",
  ownerUserId,
  resourceId,
};

const transaction = {
  get: mocks.transactionGet,
} as unknown as Transaction;

function makeItem(
  overrides: Partial<GrowthLearningItem> = {},
): GrowthLearningItem {
  return growthLearningItemSchema.parse({
    id: resourceId,
    userId: ownerUserId,
    schemaVersion: 1,
    version: 4,
    createdAt: timestamp,
    updatedAt: timestamp,

    title: "Learn TypeScript",
    normalizedTitle:
      normalizeGrowthText("Learn TypeScript"),

    description: "Study the fundamentals",

    type: "course",

    provider: "private-provider",
    url: "https://example.com/?token=private-token",
    notes: "private-notes",

    favorite: true,

    organization: {
      kind: "domain",
      id: "private-domain",
    },

    tagIds: ["private-tag"],
    skillIds: ["private-skill"],

    status: "in-progress",
    startedAt: timestamp,

    progressMode: "manual",
    progressBasisPoints: 2500,

    totalUnits: 0,
    completedUnits: 0,
    progressSequence: 3,

    targetCompletionDate: "2027-01-31",

    ...overrides,
  });
}

function makeUnit(
  overrides: Partial<GrowthLearningUnit> = {},
): GrowthLearningUnit {
  return growthLearningUnitSchema.parse({
    id: "unit-one",
    userId: ownerUserId,
    learningItemId: resourceId,

    schemaVersion: 1,
    version: 2,
    createdAt: timestamp,
    updatedAt: timestamp,

    title: "Introduction",
    description: "Basic concepts",
    notes: "private-unit-notes",

    status: "completed",
    completedAt: timestamp,

    estimatedDurationMs: 3600000,
    order: 0,

    ...overrides,
  });
}

function incompleteUnit(
  overrides: Partial<GrowthLearningUnit> = {},
): GrowthLearningUnit {
  const unit = makeUnit({
    id: "unit-two",
    status: "not-started",
    completedAt: undefined,
    order: 1,
    ...overrides,
  });

  if (unit.completedAt === undefined) {
    delete unit.completedAt;
  }

  return unit;
}

function documentSnapshot(
  data: unknown,
  id: string,
) {
  return {
    id,
    exists: true,
    data: () => data,
  };
}

function unitSnapshot(unit: GrowthLearningUnit) {
  return documentSnapshot(unit, unit.id);
}

function querySnapshot(
  docs: ReturnType<typeof documentSnapshot>[],
) {
  return {
    docs,
    size: docs.length,
  };
}

function arrangeRead(
  item: GrowthLearningItem,
  units: GrowthLearningUnit[] = [],
) {
  mocks.transactionGet
    .mockResolvedValueOnce(
      documentSnapshot(item, item.id),
    )
    .mockResolvedValueOnce(
      querySnapshot(units.map(unitSnapshot)),
    );
}

function arrangeUnitRead(
  units: GrowthLearningUnit[],
) {
  mocks.transactionGet.mockResolvedValue(
    querySnapshot(units.map(unitSnapshot)),
  );
}

beforeEach(() => {
  vi.resetAllMocks();

  const query = {
    where: mocks.where,
    limit: mocks.limit,
    get: mocks.get,
    orderBy: mocks.orderBy,
    startAfter: mocks.startAfter,
  };

  mocks.collection.mockReturnValue(query);
  mocks.where.mockReturnValue(query);
  mocks.limit.mockReturnValue(query);
  mocks.orderBy.mockReturnValue(query);
  mocks.startAfter.mockReturnValue(query);

  mocks.document.mockReturnValue({
    path: "mock-learning-document",
  });

  mocks.get.mockResolvedValue(
    querySnapshot([]),
  );
});

describe("Growth Learning adapter binding", () => {
  it("binds the Learning item resource definition", () => {
    expect(growthLearningAdapter.definition)
      .toMatchObject({
        module: "growth",
        resourceType: "learning-item",
      });
  });

  it("reads the owner-scoped Learning item collection", async () => {
    arrangeRead(makeItem());

    await growthLearningAdapter.readSharedContent(
      transaction,
      reference,
    );

    expect(mocks.document).toHaveBeenCalledWith(
      expect.anything(),
      ownerUserId,
      COLLECTIONS.GROWTH_LEARNING_ITEMS,
      resourceId,
    );
  });

  it("retrieves children within the same transaction", async () => {
    arrangeRead(makeItem());

    await growthLearningAdapter.readSharedContent(
      transaction,
      reference,
    );

    expect(mocks.transactionGet)
      .toHaveBeenCalledTimes(2);

    expect(mocks.get)
      .not.toHaveBeenCalled();
  });

  it("scopes children to the owner and parent", async () => {
    arrangeRead(makeItem());

    await growthLearningAdapter.readSharedContent(
      transaction,
      reference,
    );

    expect(mocks.collection)
      .toHaveBeenCalledWith(
        expect.anything(),
        ownerUserId,
        COLLECTIONS.GROWTH_LEARNING_UNITS,
      );

    expect(mocks.where)
      .toHaveBeenCalledWith(
        "learningItemId",
        "==",
        resourceId,
      );

    expect(mocks.limit)
      .toHaveBeenCalledWith(
        GROWTH_LEARNING_CHILD_SCAN_LIMIT + 1,
      );
  });

  it("does not retrieve children for owner summaries", async () => {
    mocks.transactionGet.mockResolvedValue(
      documentSnapshot(makeItem(), resourceId),
    );

    const result =
      await growthLearningAdapter.readOwnedSummary(
        transaction,
        reference,
      );

    expect(result).toMatchObject({
      reference,
      title: "Learn TypeScript",
      archived: false,
    });

    expect(mocks.transactionGet)
      .toHaveBeenCalledTimes(1);

    expect(mocks.collection)
      .not.toHaveBeenCalled();
  });

  it("discovers Learning items without reading units", async () => {
    mocks.get.mockResolvedValue(
      querySnapshot([
        documentSnapshot(makeItem(), resourceId),
      ]),
    );

    const result =
      await growthLearningAdapter.discoverOwnedResources({
        ownerUserId,
        limit: 10,
      });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].reference)
      .toEqual(reference);

    expect(mocks.where)
      .not.toHaveBeenCalled();

    expect(mocks.transactionGet)
      .not.toHaveBeenCalled();
  });
});

describe("Growth Learning shared content", () => {
  it("returns exactly the permitted content", async () => {
    arrangeRead(
      makeItem({
        totalUnits: 1,
        completedUnits: 1,
      }),
      [makeUnit()],
    );

    const result =
      await growthLearningAdapter.readSharedContent(
        transaction,
        reference,
      );

    expect(result?.content).toEqual({
      title: "Learn TypeScript",
      description: "Study the fundamentals",
      version: 4,
      type: "course",
      status: "in-progress",
      targetCompletionDate: "2027-01-31",
      startedAt: timestamp,
      completedAt: null,

      progress: {
        progressMode: "manual",
        progressBasisPoints: 2500,
        totalUnits: 1,
        completedUnits: 1,
      },

      units: {
        items: [
          projectGrowthLearningUnit(makeUnit()),
        ],
        hasMore: false,
        limit: GROWTH_SHARED_CHILD_LIMIT,
      },
    });

    expect(JSON.stringify(result))
      .not.toContain("private-");
  });

  it.each([0, 1, 2500, 5000, 9999])(
    "preserves manual progress of %i basis points",
    async (progressBasisPoints) => {
      arrangeRead(
        makeItem({
          progressBasisPoints,
          totalUnits: 1,
          completedUnits: 1,
        }),
        [makeUnit()],
      );

      const result =
        await growthLearningAdapter.readSharedContent(
          transaction,
          reference,
        );

      expect(result?.content.progress)
        .toMatchObject({
          progressMode: "manual",
          progressBasisPoints,
        });
    },
  );

  it("preserves authoritative unit-based progress", async () => {
    arrangeRead(
      makeItem({
        progressMode: "units",
        progressBasisPoints: 5000,
        totalUnits: 2,
        completedUnits: 1,
      }),
      [makeUnit(), incompleteUnit()],
    );

    const result =
      await growthLearningAdapter.readSharedContent(
        transaction,
        reference,
      );

    expect(result?.content.progress).toEqual({
      progressMode: "units",
      progressBasisPoints: 5000,
      totalUnits: 2,
      completedUnits: 1,
    });
  });

  it("preserves completed Learning items", async () => {
    arrangeRead(
      makeItem({
        status: "completed",
        completedAt: timestamp,
        progressMode: "units",
        progressBasisPoints: 10000,
        totalUnits: 1,
        completedUnits: 1,
      }),
      [makeUnit()],
    );

    const result =
      await growthLearningAdapter.readSharedContent(
        transaction,
        reference,
      );

    expect(result?.content).toMatchObject({
      status: "completed",
      completedAt: timestamp,
      progress: {
        progressBasisPoints: 10000,
      },
    });
  });

  it("supports empty unit-based Learning items", async () => {
    arrangeRead(
      makeItem({
        progressMode: "units",
        progressBasisPoints: 0,
      }),
    );

    const result =
      await growthLearningAdapter.readSharedContent(
        transaction,
        reference,
      );

    expect(result?.content.progress)
      .toMatchObject({
        totalUnits: 0,
        completedUnits: 0,
        progressBasisPoints: 0,
      });

    expect(result?.content.units)
      .toMatchObject({
        items: [],
        hasMore: false,
      });
  });

  it("excludes archived units from presentation and counts", async () => {
    arrangeRead(
      makeItem({
        totalUnits: 1,
        completedUnits: 1,
      }),
      [
        makeUnit(),
        makeUnit({
          id: "archived-unit",
          archivedAt: timestamp,
        }),
      ],
    );

    const result =
      await growthLearningAdapter.readSharedContent(
        transaction,
        reference,
      );

    expect(result?.content.units).toEqual({
      items: [
        projectGrowthLearningUnit(makeUnit()),
      ],
      hasMore: false,
      limit: GROWTH_SHARED_CHILD_LIMIT,
    });
  });

  it("sorts units deterministically", async () => {
    const first = makeUnit({
      id: "a-unit",
      order: 0,
    });

    const second = makeUnit({
      id: "b-unit",
      order: 0,
    });

    arrangeRead(
      makeItem({
        totalUnits: 2,
        completedUnits: 2,
      }),
      [second, first],
    );

    const result =
      await growthLearningAdapter.readSharedContent(
        transaction,
        reference,
      );

    expect(result?.content.units)
      .toMatchObject({
        items: [
          projectGrowthLearningUnit(first),
          projectGrowthLearningUnit(second),
        ],
      });
  });

  it("validates full progress before truncating presentation", async () => {
    const count = GROWTH_SHARED_CHILD_LIMIT + 1;

    const units = Array.from(
      { length: count },
      (_, index) =>
        index === count - 1
          ? makeUnit({
              id: `unit-${index}`,
              order: index,
            })
          : incompleteUnit({
              id: `unit-${index}`,
              order: index,
            }),
    );

    const progressBasisPoints =
      calculateGrowthUnitProgress(1, count);

    arrangeRead(
      makeItem({
        progressMode: "units",
        progressBasisPoints,
        totalUnits: count,
        completedUnits: 1,
      }),
      units,
    );

    const result =
      await growthLearningAdapter.readSharedContent(
        transaction,
        reference,
      );

    expect(result?.content.progress).toEqual({
      progressMode: "units",
      progressBasisPoints,
      totalUnits: count,
      completedUnits: 1,
    });

    expect(result?.content.units)
      .toMatchObject({
        hasMore: true,
        limit: GROWTH_SHARED_CHILD_LIMIT,
      });

    expect(
      (result?.content.units as {
        items: unknown[];
      }).items,
    ).toHaveLength(GROWTH_SHARED_CHILD_LIMIT);
  });

  it("never retrieves private progress history", async () => {
    arrangeRead(makeItem());

    await growthLearningAdapter.readSharedContent(
      transaction,
      reference,
    );

    expect(mocks.collection)
      .toHaveBeenCalledTimes(1);

    expect(mocks.collection)
      .not.toHaveBeenCalledWith(
        expect.anything(),
        ownerUserId,
        COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS,
      );
  });
});

describe("Growth Learning parent integrity", () => {
  it("returns null for missing parents", async () => {
    mocks.transactionGet.mockResolvedValue({
      id: resourceId,
      exists: false,
      data: vi.fn(),
    });

    expect(
      await growthLearningAdapter.readSharedContent(
        transaction,
        reference,
      ),
    ).toBeNull();

    expect(mocks.transactionGet)
      .toHaveBeenCalledTimes(1);

    expect(mocks.collection)
      .not.toHaveBeenCalled();
  });

  it("returns null for archived parents", async () => {
    arrangeRead(
      makeItem({ archivedAt: timestamp }),
    );

    expect(
      await growthLearningAdapter.readSharedContent(
        transaction,
        reference,
      ),
    ).toBeNull();

    expect(mocks.transactionGet)
      .toHaveBeenCalledTimes(1);

    expect(mocks.collection)
      .not.toHaveBeenCalled();
  });

  it("rejects malformed parent documents", async () => {
    mocks.transactionGet.mockResolvedValue(
      documentSnapshot(
        {
          id: resourceId,
          userId: ownerUserId,
        },
        resourceId,
      ),
    );

    await expect(
      growthLearningAdapter.readSharedContent(
        transaction,
        reference,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(mocks.collection)
      .not.toHaveBeenCalled();
  });

  it("rejects cross-owner parents", async () => {
    arrangeRead(
      makeItem({ userId: "another-owner" }),
    );

    await expect(
      growthLearningAdapter.readSharedContent(
        transaction,
        reference,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(mocks.collection)
      .not.toHaveBeenCalled();
  });

  it("rejects mismatched resource types", async () => {
    await expect(
      growthLearningAdapter.readSharedContent(
        transaction,
        {
          ...reference,
          resourceType: "learning-unit",
        },
      ),
    ).rejects.toThrow();

    expect(mocks.transactionGet)
      .not.toHaveBeenCalled();
  });
});

describe("Growth Learning child retrieval integrity", () => {
  it("returns complete canonical unit collections", async () => {
    const unit = makeUnit();

    arrangeUnitRead([unit]);

    expect(
      await readGrowthSharedLearningUnits(
        transaction,
        makeItem({
          totalUnits: 1,
          completedUnits: 1,
        }),
      ),
    ).toEqual([unit]);
  });

  it("rejects cross-owner children", async () => {
    arrangeUnitRead([
      makeUnit({ userId: "another-owner" }),
    ]);

    await expect(
      readGrowthSharedLearningUnits(
        transaction,
        makeItem({
          totalUnits: 1,
          completedUnits: 1,
        }),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects children belonging to another parent", async () => {
    arrangeUnitRead([
      makeUnit({
        learningItemId: "another-item",
      }),
    ]);

    await expect(
      readGrowthSharedLearningUnits(
        transaction,
        makeItem({
          totalUnits: 1,
          completedUnits: 1,
        }),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects mismatched archived children", async () => {
    arrangeUnitRead([
      makeUnit({
        userId: "another-owner",
        archivedAt: timestamp,
      }),
    ]);

    await expect(
      readGrowthSharedLearningUnits(
        transaction,
        makeItem(),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects duplicate child identifiers", async () => {
    arrangeUnitRead([
      makeUnit(),
      makeUnit(),
    ]);

    await expect(
      readGrowthSharedLearningUnits(
        transaction,
        makeItem({
          totalUnits: 2,
          completedUnits: 2,
        }),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects mismatched child document IDs", async () => {
    mocks.transactionGet.mockResolvedValue(
      querySnapshot([
        documentSnapshot(
          makeUnit(),
          "different-document",
        ),
      ]),
    );

    await expect(
      readGrowthSharedLearningUnits(
        transaction,
        makeItem({
          totalUnits: 1,
          completedUnits: 1,
        }),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects malformed child documents", async () => {
    mocks.transactionGet.mockResolvedValue(
      querySnapshot([
        documentSnapshot(
          {
            id: "unit-one",
            userId: ownerUserId,
          },
          "unit-one",
        ),
      ]),
    );

    await expect(
      readGrowthSharedLearningUnits(
        transaction,
        makeItem(),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects unexpected stored child fields", async () => {
    mocks.transactionGet.mockResolvedValue(
      querySnapshot([
        documentSnapshot(
          {
            ...makeUnit(),
            unexpectedField: "invalid",
          },
          "unit-one",
        ),
      ]),
    );

    await expect(
      readGrowthSharedLearningUnits(
        transaction,
        makeItem({
          totalUnits: 1,
          completedUnits: 1,
        }),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects missing units implied by stored totals", async () => {
    arrangeUnitRead([]);

    await expect(
      readGrowthSharedLearningUnits(
        transaction,
        makeItem({
          totalUnits: 1,
        }),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects extra units absent from stored totals", async () => {
    arrangeUnitRead([makeUnit()]);

    await expect(
      readGrowthSharedLearningUnits(
        transaction,
        makeItem(),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects inconsistent completed unit counts", async () => {
    arrangeUnitRead([incompleteUnit()]);

    await expect(
      readGrowthSharedLearningUnits(
        transaction,
        makeItem({
          totalUnits: 1,
          completedUnits: 1,
        }),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects inconsistent unit-derived progress", async () => {
    arrangeUnitRead([
      makeUnit(),
      makeUnit({
        id: "second-completed-unit",
        order: 1,
      }),
    ]);

    await expect(
      readGrowthSharedLearningUnits(
        transaction,
        makeItem({
          progressMode: "units",
          progressBasisPoints: 5000,
          totalUnits: 2,
          completedUnits: 1,
        }),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("accepts collections at the defensive scan limit", async () => {
    const units = Array.from(
      { length: GROWTH_LEARNING_CHILD_SCAN_LIMIT },
      (_, index) =>
        makeUnit({
          id: `unit-${index}`,
          order: index,
        }),
    );

    arrangeUnitRead(units);

    expect(
      await readGrowthSharedLearningUnits(
        transaction,
        makeItem({
          totalUnits: units.length,
          completedUnits: units.length,
        }),
      ),
    ).toHaveLength(GROWTH_LEARNING_CHILD_SCAN_LIMIT);
  });

  it("rejects collections exceeding the scan limit", async () => {
    const units = Array.from(
      { length: GROWTH_LEARNING_CHILD_SCAN_LIMIT + 1 },
      (_, index) =>
        makeUnit({
          id: `unit-${index}`,
          order: index,
        }),
    );

    arrangeUnitRead(units);

    await expect(
      readGrowthSharedLearningUnits(
        transaction,
        makeItem({
          totalUnits: units.length,
          completedUnits: units.length,
        }),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("counts archived documents toward the scan ceiling", async () => {
    const units = Array.from(
      { length: GROWTH_LEARNING_CHILD_SCAN_LIMIT + 1 },
      (_, index) =>
        makeUnit({
          id: `unit-${index}`,
          order: index,
          archivedAt: timestamp,
        }),
    );

    arrangeUnitRead(units);

    await expect(
      readGrowthSharedLearningUnits(
        transaction,
        makeItem(),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects archived parents before querying", async () => {
    await expect(
      readGrowthSharedLearningUnits(
        transaction,
        makeItem({
          archivedAt: timestamp,
        }),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(mocks.transactionGet)
      .not.toHaveBeenCalled();
  });

  it("propagates database failures without returning partial data", async () => {
    mocks.transactionGet.mockRejectedValue(
      new Error("Database unavailable"),
    );

    await expect(
      readGrowthSharedLearningUnits(
        transaction,
        makeItem(),
      ),
    ).rejects.toThrow("Database unavailable");
  });
});
