import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import {
  RequestCancelledError,
} from "@/lib/utils/requestCancellation";

const mocks = vi.hoisted(() => ({
  growthCollection: vi.fn(),
  growthDocument: vi.fn(),
  getDocsFromServer: vi.fn(),
  getDocFromServer: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
}));

vi.mock("@/lib/firebase/growthReferences", () => ({
  growthCollection: mocks.growthCollection,
  growthDocument: mocks.growthDocument,
}));

vi.mock("firebase/firestore", () => ({
  getDocsFromServer: mocks.getDocsFromServer,
  getDocFromServer: mocks.getDocFromServer,
  query: mocks.query,
  where: mocks.where,
}));

import {
  GROWTH_LEARNING_DETAIL_MAX_ATTEMPTS,
  readGrowthLearningItems,
  readGrowthLearningUnits,
  readGrowthLearningProgressEvents,
  readGrowthLearningDetail,
} from "./learningReadService";

/* =========================================================
   Fixtures
========================================================= */

const USER = "user-001";
const ITEM = "learning-001";

const TIME = "2026-12-16T12:00:00.000Z";
const LATER = "2026-12-16T13:00:00.000Z";

function metadata(id: string) {
  return {
    id,
    userId: USER,
    schemaVersion: 1,
    version: 1,
    createdAt: TIME,
    updatedAt: TIME,
  };
}

function itemData(
  changes: Record<string, unknown> = {},
) {
  return {
    ...metadata(ITEM),
    title: "TypeScript",
    normalizedTitle: "typescript",
    type: "course",
    favorite: false,
    tagIds: [],
    skillIds: [],
    status: "planned",
    progressMode: "manual",
    progressBasisPoints: 0,
    totalUnits: 0,
    completedUnits: 0,
    progressSequence: 1,
    ...changes,
  };
}

function document(
  id: string,
  data: Record<string, unknown>,
) {
  return {
    id,
    data: () => structuredClone(data),
  };
}

function itemDocument(
  id = ITEM,
  changes: Record<string, unknown> = {},
) {
  return document(
    id,
    itemData({
      id,
      ...changes,
    }),
  );
}

function itemSnapshot(
  changes: Record<string, unknown> = {},
) {
  return {
    ...itemDocument(ITEM, changes),
    exists: () => true,
  };
}

function missingItemSnapshot() {
  return {
    id: ITEM,
    exists: () => false,
    data: () => undefined,
  };
}

function unit(
  id = "unit-001",
  changes: Record<string, unknown> = {},
) {
  return document(id, {
    ...metadata(id),
    learningItemId: ITEM,
    title: "Introduction",
    status: "not-started",
    order: 0,
    ...changes,
  });
}

const INITIAL = {
  status: "planned",
  progressMode: "manual",
  progressBasisPoints: 0,
  totalUnits: 0,
  completedUnits: 0,
};

const PROGRESSED = {
  ...INITIAL,
  status: "in-progress",
  progressBasisPoints: 2500,
};

function event(
  id = "event-001",
  changes: Record<string, unknown> = {},
) {
  return document(id, {
    id,
    userId: USER,
    schemaVersion: 1,
    entityId: ITEM,
    operationId: `operation-${id}`,
    sequence: 1,
    type: "item-created",
    occurredAt: TIME,
    recordedAt: TIME,
    resulting: { ...INITIAL },
    ...changes,
  });
}

function secondEvent(
  changes: Record<string, unknown> = {},
) {
  return event("event-002", {
    sequence: 2,
    type: "progress-updated",
    occurredAt: LATER,
    recordedAt: LATER,
    previous: { ...INITIAL },
    resulting: { ...PROGRESSED },
    ...changes,
  });
}

function progressedItem(
  changes: Record<string, unknown> = {},
) {
  return itemSnapshot({
    ...PROGRESSED,
    version: 2,
    progressSequence: 2,
    startedAt: LATER,
    updatedAt: LATER,
    ...changes,
  });
}

function mockRelatedReads(
  units: ReturnType<typeof unit>[] = [],
  events: ReturnType<typeof event>[] = [event()],
) {
  mocks.getDocsFromServer.mockImplementation(
    async (reference) => {
      const collectionName =
        reference.reference?.collectionName ??
        reference.collectionName;

      switch (collectionName) {
        case COLLECTIONS.GROWTH_LEARNING_UNITS:
          return { docs: units };

        case COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS:
          return { docs: events };

        default:
          throw new Error(
            `Unexpected collection: ${collectionName}`,
          );
      }
    },
  );
}

/* =========================================================
   Mock initialization
========================================================= */

beforeEach(() => {
  vi.resetAllMocks();

  mocks.growthCollection.mockImplementation(
    (userId, collectionName) => ({
      userId,
      collectionName,
    }),
  );

  mocks.growthDocument.mockImplementation(
    (userId, collectionName, documentId) => ({
      userId,
      collectionName,
      documentId,
    }),
  );

  mocks.where.mockImplementation(
    (field, operator, value) => ({
      field,
      operator,
      value,
    }),
  );

  mocks.query.mockImplementation(
    (reference, ...constraints) => ({
      reference,
      constraints,
    }),
  );

  mocks.getDocsFromServer.mockResolvedValue({
    docs: [],
  });

  mocks.getDocFromServer.mockResolvedValue(
    itemSnapshot(),
  );
});

/* =========================================================
   Learning item retrieval
========================================================= */

describe("Growth learning item retrieval", () => {
  it("retrieves only the owner's learning collection", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [itemDocument()],
    });

    const result = await readGrowthLearningItems(USER);

    expect(result).toEqual([itemData()]);

    expect(mocks.growthCollection)
      .toHaveBeenCalledExactlyOnceWith(
        USER,
        COLLECTIONS.GROWTH_LEARNING_ITEMS,
      );

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(1);

    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.getDocFromServer).not.toHaveBeenCalled();
  });

  it("returns an empty collection", async () => {
    expect(
      await readGrowthLearningItems(USER),
    ).toEqual([]);
  });

  it("includes archived items by default", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [
        itemDocument("active"),
        itemDocument("archived", {
          archivedAt: TIME,
        }),
      ],
    });

    expect(
      await readGrowthLearningItems(USER),
    ).toHaveLength(2);
  });

  it.each([
    ["active", ["active"]],
    ["archived", ["archived"]],
    ["all", ["active", "archived"]],
  ] as const)(
    "applies %s filtering after retrieval",
    async (archive, expected) => {
      mocks.getDocsFromServer.mockResolvedValueOnce({
        docs: [
          itemDocument("archived", {
            archivedAt: TIME,
          }),
          itemDocument("active"),
        ],
      });

      const result = await readGrowthLearningItems(
        USER,
        { archive },
      );

      expect(result.map((entry) => entry.id))
        .toEqual(expected);

      expect(mocks.where).not.toHaveBeenCalled();
    },
  );

  it("preserves deterministic snapshot ordering", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [
        itemDocument("item-c"),
        itemDocument("item-b", {
          favorite: true,
        }),
        itemDocument("item-a"),
      ],
    });

    const result = await readGrowthLearningItems(USER);

    expect(result.map((entry) => entry.id))
      .toEqual(["item-b", "item-a", "item-c"]);
  });

  it("rejects foreign ownership", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [
        itemDocument(ITEM, {
          userId: "another-user",
        }),
      ],
    });

    await expect(
      readGrowthLearningItems(USER),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });
});

/* =========================================================
   Learning unit retrieval
========================================================= */

describe("Growth learning unit retrieval", () => {
  it("scopes retrieval to the selected learning item", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [unit()],
    });

    const result = await readGrowthLearningUnits(
      USER,
      ITEM,
    );

    expect(result).toHaveLength(1);
    expect(result[0].learningItemId).toBe(ITEM);

    expect(mocks.growthCollection)
      .toHaveBeenCalledExactlyOnceWith(
        USER,
        COLLECTIONS.GROWTH_LEARNING_UNITS,
      );

    expect(mocks.where)
      .toHaveBeenCalledExactlyOnceWith(
        "learningItemId",
        "==",
        ITEM,
      );

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledExactlyOnceWith({
        reference: {
          userId: USER,
          collectionName:
            COLLECTIONS.GROWTH_LEARNING_UNITS,
        },
        constraints: [{
          field: "learningItemId",
          operator: "==",
          value: ITEM,
        }],
      });
  });

  it.each([
    ["active", ["active"]],
    ["archived", ["archived"]],
    ["all", ["active", "archived"]],
  ] as const)(
    "supports %s unit filtering",
    async (archive, expected) => {
      mocks.getDocsFromServer.mockResolvedValueOnce({
        docs: [
          unit("archived", {
            archivedAt: TIME,
          }),
          unit("active"),
        ],
      });

      const result = await readGrowthLearningUnits(
        USER,
        ITEM,
        { archive },
      );

      expect(result.map((entry) => entry.id))
        .toEqual(expected);

      expect(mocks.where).toHaveBeenCalledTimes(1);
    },
  );

  it("rejects unrelated units", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [
        unit("unit-001", {
          learningItemId: "another-item",
        }),
      ],
    });

    await expect(
      readGrowthLearningUnits(USER, ITEM),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("validates archived units before filtering", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [
        unit("active"),
        unit("archived", {
          archivedAt: TIME,
          userId: "another-user",
        }),
      ],
    });

    await expect(
      readGrowthLearningUnits(
        USER,
        ITEM,
        { archive: "active" },
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });
});

/* =========================================================
   Progress history retrieval
========================================================= */

describe("Growth learning progress retrieval", () => {
  it("scopes progress history by entity identifier", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [event()],
    });

    const result =
      await readGrowthLearningProgressEvents(
        USER,
        ITEM,
      );

    expect(result).toHaveLength(1);

    expect(mocks.growthCollection)
      .toHaveBeenCalledExactlyOnceWith(
        USER,
        COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS,
      );

    expect(mocks.where)
      .toHaveBeenCalledExactlyOnceWith(
        "entityId",
        "==",
        ITEM,
      );
  });

  it("returns history newest first", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [
        event(),
        secondEvent(),
      ],
    });

    const result =
      await readGrowthLearningProgressEvents(
        USER,
        ITEM,
      );

    expect(result.map((entry) => entry.sequence))
      .toEqual([2, 1]);
  });

  it("returns empty standalone history", async () => {
    expect(
      await readGrowthLearningProgressEvents(
        USER,
        ITEM,
      ),
    ).toEqual([]);
  });

  it("rejects incomplete history", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [secondEvent()],
    });

    await expect(
      readGrowthLearningProgressEvents(USER, ITEM),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects unrelated historical events", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [
        event("event-001", {
          entityId: "another-item",
        }),
      ],
    });

    await expect(
      readGrowthLearningProgressEvents(USER, ITEM),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });
});

/* =========================================================
   Shared collection reader boundaries
========================================================= */

const collectionReaders = [
  {
    name: "items",
    read: (userId: string, signal?: AbortSignal) =>
      readGrowthLearningItems(userId, { signal }),
  },
  {
    name: "units",
    read: (userId: string, signal?: AbortSignal) =>
      readGrowthLearningUnits(
        userId,
        ITEM,
        { signal },
      ),
  },
  {
    name: "progress events",
    read: (userId: string, signal?: AbortSignal) =>
      readGrowthLearningProgressEvents(
        userId,
        ITEM,
        { signal },
      ),
  },
];

describe.each(collectionReaders)(
  "Growth learning $name boundaries",
  ({ read }) => {
    it.each([
      "",
      " ",
      "invalid/user",
    ])("rejects invalid user %j", async (userId) => {
      await expect(
        read(userId),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(mocks.growthCollection)
        .not.toHaveBeenCalled();

      expect(mocks.getDocsFromServer)
        .not.toHaveBeenCalled();
    });

    it("rejects cancellation before retrieval", async () => {
      const controller = new AbortController();
      controller.abort();

      await expect(
        read(USER, controller.signal),
      ).rejects.toBeInstanceOf(
        RequestCancelledError,
      );

      expect(mocks.getDocsFromServer)
        .not.toHaveBeenCalled();
    });

    it("rejects cancellation during retrieval", async () => {
      const controller = new AbortController();

      let completeRead!: (
        value: { docs: [] },
      ) => void;

      mocks.getDocsFromServer.mockImplementationOnce(
        () => new Promise<{ docs: [] }>(
          (resolve) => {
            completeRead = resolve;
          },
        ),
      );

      const pending = read(
        USER,
        controller.signal,
      );

      const assertion = expect(pending)
        .rejects.toBeInstanceOf(
          RequestCancelledError,
        );

      controller.abort();
      completeRead({ docs: [] });

      await assertion;
    });

    it("propagates Firestore errors", async () => {
      const failure = new Error(
        "Firestore unavailable",
      );

      mocks.getDocsFromServer
        .mockRejectedValueOnce(failure);

      await expect(
        read(USER),
      ).rejects.toBe(failure);
    });

    it("rejects malformed stored documents", async () => {
      mocks.getDocsFromServer.mockResolvedValueOnce({
        docs: [
          document("invalid", {
            id: "invalid",
            userId: USER,
          }),
        ],
      });

      await expect(
        read(USER),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    });
  },
);

/* =========================================================
   Query input validation
========================================================= */

describe("Growth learning query validation", () => {
  it.each([
    "",
    " ",
    "invalid/item",
  ])("rejects invalid item identifier %j", async (id) => {
    await expect(
      readGrowthLearningUnits(USER, id),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    await expect(
      readGrowthLearningProgressEvents(USER, id),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    await expect(
      readGrowthLearningDetail(USER, id),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();

    expect(mocks.getDocFromServer)
      .not.toHaveBeenCalled();
  });

  it.each([
    "",
    "invalid",
    "ACTIVE",
    null,
  ])("rejects invalid archive filter %j", async (archive) => {
    const invalid = archive as GrowthArchiveFilter;

    await expect(
      readGrowthLearningItems(
        USER,
        { archive: invalid },
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    await expect(
      readGrowthLearningUnits(
        USER,
        ITEM,
        { archive: invalid },
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    await expect(
      readGrowthLearningDetail(
        USER,
        ITEM,
        { unitArchive: invalid },
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();

    expect(mocks.getDocFromServer)
      .not.toHaveBeenCalled();
  });
});

/* =========================================================
   Learning detail retrieval
========================================================= */

describe("Growth learning detail retrieval", () => {
  it("returns a stable complete detail snapshot", async () => {
    mockRelatedReads();

    const result = await readGrowthLearningDetail(
      USER,
      ITEM,
    );

    expect(result).toEqual({
      item: itemData(),
      units: [],
      progressEvents: [event().data()],
    });

    expect(mocks.growthDocument.mock.calls).toEqual([
      [
        USER,
        COLLECTIONS.GROWTH_LEARNING_ITEMS,
        ITEM,
      ],
      [
        USER,
        COLLECTIONS.GROWTH_LEARNING_ITEMS,
        ITEM,
      ],
    ]);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(2);

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(2);
  });

  it("brackets related reads with parent reads", async () => {
    mockRelatedReads();

    await readGrowthLearningDetail(USER, ITEM);

    const parentCalls =
      mocks.getDocFromServer.mock.invocationCallOrder;

    const relatedCalls =
      mocks.getDocsFromServer.mock.invocationCallOrder;

    expect(parentCalls[0])
      .toBeLessThan(relatedCalls[0]);

    expect(parentCalls[0])
      .toBeLessThan(relatedCalls[1]);

    expect(parentCalls[1])
      .toBeGreaterThan(relatedCalls[0]);

    expect(parentCalls[1])
      .toBeGreaterThan(relatedCalls[1]);
  });

  it("returns null for a missing learning item", async () => {
    mocks.getDocFromServer.mockResolvedValueOnce(
      missingItemSnapshot(),
    );

    expect(
      await readGrowthLearningDetail(USER, ITEM),
    ).toBeNull();

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(1);

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();
  });

  it("retrieves archived learning items", async () => {
    mocks.getDocFromServer.mockResolvedValue(
      itemSnapshot({
        archivedAt: TIME,
      }),
    );

    mockRelatedReads();

    const result = await readGrowthLearningDetail(
      USER,
      ITEM,
    );

    expect(result?.item.archivedAt).toBe(TIME);
  });

  it("rejects a parent with foreign ownership", async () => {
    mocks.getDocFromServer.mockResolvedValueOnce(
      itemSnapshot({
        userId: "another-user",
      }),
    );

    await expect(
      readGrowthLearningDetail(USER, ITEM),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();
  });

  it("rejects a mismatched parent document identifier", async () => {
    mocks.getDocFromServer.mockResolvedValueOnce({
      ...itemSnapshot(),
      id: "another-item",
    });

    await expect(
      readGrowthLearningDetail(USER, ITEM),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();
  });

  it("rejects a malformed parent", async () => {
    mocks.getDocFromServer.mockResolvedValueOnce(
      itemSnapshot({
        progressSequence: 0,
      }),
    );

    await expect(
      readGrowthLearningDetail(USER, ITEM),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();
  });

  it("rejects a parent disappearing during retrieval", async () => {
    mocks.getDocFromServer
      .mockResolvedValueOnce(itemSnapshot())
      .mockResolvedValueOnce(missingItemSnapshot());

    mockRelatedReads();

    await expect(
      readGrowthLearningDetail(USER, ITEM),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(2);
  });
});

/* =========================================================
   Detail projection integrity
========================================================= */

describe("Growth learning detail integrity", () => {
  it.each([
    ["all", ["active", "archived"]],
    ["active", ["active"]],
    ["archived", ["archived"]],
  ] as const)(
    "validates complete units before %s filtering",
    async (unitArchive, expected) => {
      const current = {
        ...INITIAL,
        totalUnits: 1,
      };

      mocks.getDocFromServer.mockResolvedValue(
        itemSnapshot(current),
      );

      mockRelatedReads(
        [
          unit("active"),
          unit("archived", {
            archivedAt: TIME,
          }),
        ],
        [
          event("event-001", {
            resulting: current,
          }),
        ],
      );

      const result = await readGrowthLearningDetail(
        USER,
        ITEM,
        { unitArchive },
      );

      expect(result?.units.map((entry) => entry.id))
        .toEqual(expected);

      expect(result?.item.totalUnits).toBe(1);

      expect(mocks.where.mock.calls).toEqual([
        ["learningItemId", "==", ITEM],
        ["entityId", "==", ITEM],
      ]);
    },
  );

  it("rejects inconsistent unit counts without retrying", async () => {
    mockRelatedReads([unit()]);

    await expect(
      readGrowthLearningDetail(USER, ITEM),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(2);

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(2);
  });

  it("rejects missing progress history without retrying", async () => {
    mockRelatedReads([], []);

    await expect(
      readGrowthLearningDetail(USER, ITEM),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(2);
  });

  it("rejects history inconsistent with the current item", async () => {
    mocks.getDocFromServer.mockResolvedValue(
      progressedItem(),
    );

    mockRelatedReads();

    await expect(
      readGrowthLearningDetail(USER, ITEM),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(2);
  });

  it("rejects corrupted related documents without retrying", async () => {
    mockRelatedReads([
      unit("unit-001", {
        userId: "another-user",
      }),
    ]);

    await expect(
      readGrowthLearningDetail(USER, ITEM),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(1);

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(2);
  });

  it("does not conceal malformed archived units", async () => {
    mockRelatedReads([
      unit("archived", {
        archivedAt: TIME,
        learningItemId: "another-item",
      }),
    ]);

    await expect(
      readGrowthLearningDetail(
        USER,
        ITEM,
        { unitArchive: "active" },
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });
});

/* =========================================================
   Concurrent mutation handling
========================================================= */

describe("Growth learning detail concurrency", () => {
  it("retries when the parent version changes", async () => {
    const changed = itemSnapshot({
      version: 2,
      updatedAt: LATER,
    });

    mocks.getDocFromServer
      .mockResolvedValueOnce(itemSnapshot())
      .mockResolvedValueOnce(changed)
      .mockResolvedValueOnce(changed)
      .mockResolvedValueOnce(changed);

    mockRelatedReads();

    const result = await readGrowthLearningDetail(
      USER,
      ITEM,
    );

    expect(result?.item.version).toBe(2);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(4);

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(4);
  });

  it("retries after a concurrent progress mutation", async () => {
    mocks.getDocFromServer
      .mockResolvedValueOnce(itemSnapshot())
      .mockResolvedValueOnce(progressedItem())
      .mockResolvedValueOnce(progressedItem())
      .mockResolvedValueOnce(progressedItem());

    mocks.getDocsFromServer
      .mockResolvedValueOnce({ docs: [] })
      .mockResolvedValueOnce({ docs: [event()] })
      .mockResolvedValueOnce({ docs: [] })
      .mockResolvedValueOnce({
        docs: [event(), secondEvent()],
      });

    const result = await readGrowthLearningDetail(
      USER,
      ITEM,
    );

    expect(result?.item.progressBasisPoints)
      .toBe(2500);

    expect(result?.progressEvents.map(
      (entry) => entry.sequence,
    )).toEqual([2, 1]);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(4);
  });

  it.each([
    {
      version: 2,
    },
    {
      updatedAt: LATER,
    },
    {
      progressSequence: 2,
    },
  ])("detects changed parent metadata %j", async (changes) => {
    mocks.getDocFromServer
      .mockResolvedValueOnce(itemSnapshot())
      .mockResolvedValueOnce(itemSnapshot(changes))
      .mockResolvedValueOnce(itemSnapshot())
      .mockResolvedValueOnce(itemSnapshot());

    mockRelatedReads();

    const result = await readGrowthLearningDetail(
      USER,
      ITEM,
    );

    expect(result?.item.version).toBe(1);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(4);
  });

  it("can succeed on the final permitted attempt", async () => {
    const changed = itemSnapshot({
      version: 3,
      updatedAt: LATER,
    });

    mocks.getDocFromServer
      .mockResolvedValueOnce(itemSnapshot())
      .mockResolvedValueOnce(
        itemSnapshot({ version: 2 }),
      )
      .mockResolvedValueOnce(
        itemSnapshot({ version: 2 }),
      )
      .mockResolvedValueOnce(changed)
      .mockResolvedValueOnce(changed)
      .mockResolvedValueOnce(changed);

    mockRelatedReads();

    const result = await readGrowthLearningDetail(
      USER,
      ITEM,
    );

    expect(result?.item.version).toBe(3);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(
        GROWTH_LEARNING_DETAIL_MAX_ATTEMPTS * 2,
      );
  });

  it("bounds retries during continuous mutations", async () => {
    let version = 0;

    mocks.getDocFromServer.mockImplementation(
      async () => itemSnapshot({
        version: ++version,
      }),
    );

    mockRelatedReads();

    await expect(
      readGrowthLearningDetail(USER, ITEM),
    ).rejects.toMatchObject({
      code: "TEMPORARILY_UNAVAILABLE",
    });

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(
        GROWTH_LEARNING_DETAIL_MAX_ATTEMPTS * 2,
      );

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(
        GROWTH_LEARNING_DETAIL_MAX_ATTEMPTS * 2,
      );
  });

  it("validates integrity after a successful retry", async () => {
    const changed = itemSnapshot({
      version: 2,
    });

    mocks.getDocFromServer
      .mockResolvedValueOnce(itemSnapshot())
      .mockResolvedValueOnce(changed)
      .mockResolvedValueOnce(changed)
      .mockResolvedValueOnce(changed);

    mockRelatedReads([unit()]);

    await expect(
      readGrowthLearningDetail(USER, ITEM),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(4);
  });
});

/* =========================================================
   Detail cancellation and failure boundaries
========================================================= */

describe("Growth learning detail boundaries", () => {
  it("rejects invalid user identifiers before reading", async () => {
    await expect(
      readGrowthLearningDetail("", ITEM),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(mocks.getDocFromServer)
      .not.toHaveBeenCalled();
  });

  it("rejects cancellation before retrieval", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      readGrowthLearningDetail(
        USER,
        ITEM,
        { signal: controller.signal },
      ),
    ).rejects.toBeInstanceOf(
      RequestCancelledError,
    );

    expect(mocks.getDocFromServer)
      .not.toHaveBeenCalled();
  });

  it("stops after cancellation during the first parent read", async () => {
    const controller = new AbortController();

    mocks.getDocFromServer.mockImplementationOnce(
      async () => {
        controller.abort();
        return itemSnapshot();
      },
    );

    await expect(
      readGrowthLearningDetail(
        USER,
        ITEM,
        { signal: controller.signal },
      ),
    ).rejects.toBeInstanceOf(
      RequestCancelledError,
    );

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();
  });

  it("stops after cancellation during related retrieval", async () => {
    const controller = new AbortController();

    mockRelatedReads();

    mocks.getDocsFromServer.mockImplementationOnce(
      async () => {
        controller.abort();
        return { docs: [] };
      },
    );

    await expect(
      readGrowthLearningDetail(
        USER,
        ITEM,
        { signal: controller.signal },
      ),
    ).rejects.toBeInstanceOf(
      RequestCancelledError,
    );

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(1);
  });

  it("does not return a result cancelled during the final parent read", async () => {
    const controller = new AbortController();

    mockRelatedReads();

    mocks.getDocFromServer
      .mockResolvedValueOnce(itemSnapshot())
      .mockImplementationOnce(async () => {
        controller.abort();
        return itemSnapshot();
      });

    await expect(
      readGrowthLearningDetail(
        USER,
        ITEM,
        { signal: controller.signal },
      ),
    ).rejects.toBeInstanceOf(
      RequestCancelledError,
    );

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(2);
  });

  it("does not retry after cancellation during a changed parent read", async () => {
    const controller = new AbortController();

    mockRelatedReads();

    mocks.getDocFromServer
      .mockResolvedValueOnce(itemSnapshot())
      .mockImplementationOnce(async () => {
        controller.abort();
        return itemSnapshot({
          version: 2,
        });
      });

    await expect(
      readGrowthLearningDetail(
        USER,
        ITEM,
        { signal: controller.signal },
      ),
    ).rejects.toBeInstanceOf(
      RequestCancelledError,
    );

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(2);
  });

  it("propagates initial parent read failures", async () => {
    const failure = new Error("Parent read failed");

    mocks.getDocFromServer.mockRejectedValueOnce(
      failure,
    );

    await expect(
      readGrowthLearningDetail(USER, ITEM),
    ).rejects.toBe(failure);

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();
  });

  it("propagates related read failures without retrying", async () => {
    const failure = new Error("Related read failed");

    mockRelatedReads();

    mocks.getDocsFromServer.mockRejectedValueOnce(
      failure,
    );

    await expect(
      readGrowthLearningDetail(USER, ITEM),
    ).rejects.toBe(failure);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(1);
  });

  it("propagates final parent read failures without retrying", async () => {
    const failure = new Error("Final parent read failed");

    mockRelatedReads();

    mocks.getDocFromServer
      .mockResolvedValueOnce(itemSnapshot())
      .mockRejectedValueOnce(failure);

    await expect(
      readGrowthLearningDetail(USER, ITEM),
    ).rejects.toBe(failure);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(2);
  });
});
