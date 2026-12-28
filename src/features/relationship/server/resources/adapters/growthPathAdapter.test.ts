import {
  describe,
  expect,
  it,
  vi,
  beforeEach,
} from "vitest";

import type { Transaction } from "firebase-admin/firestore";

import type {
  RelationshipResourceReference,
} from "@/types/relationship/resources";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  collection: vi.fn(),
  doc: vi.fn(),
  get: vi.fn(),
  discoveryGet: vi.fn(),
  orderBy: vi.fn(),
  discoveryLimit: vi.fn(),
  startAfter: vi.fn(),
}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore: () => ({
    collection: mocks.collection,
    doc: mocks.doc,
  }),
}));

import { COLLECTIONS } from "@/config/database";

import {
  growthCollectionPathString,
  growthDocumentPathString,
} from "@/lib/firebase/growthPaths";

import {
  growthPathSchema,
} from "@/lib/validation/growth/paths";

import {
  GROWTH_PATH_LIMITS,
} from "@/config/growthPaths";

import {
  createGrowthPathCandidate,
  createGrowthPathStepCandidate,
} from "@/features/growth/server/paths/pathCandidates";

import {
  prepareGrowthPathEvent,
} from "@/features/growth/server/paths/pathHistory";

import type {
  GrowthPathEvent,
} from "@/types/growth/paths";

import {
  readGrowthSharedPathSteps,
  GROWTH_PATH_STEP_SCAN_LIMIT,
  GROWTH_PATH_HISTORY_SCAN_LIMIT,
} from "./growthPathRetrieval";

import {
  projectGrowthPath,
} from "./growthPathProjections";

import {
  growthPathAdapter,
} from "./growthPathAdapter";

const userId = "user-1";
const pathId = "path-1";
const timestamp = "2026-12-28T12:00:00.000Z";

const context = { userId, timestamp };

const reference: RelationshipResourceReference = {
  module: "growth",
  resourceType: growthPathAdapter.definition.resourceType,
  ownerUserId: userId,
  resourceId: pathId,
};

const transaction = {
  get: mocks.get,
} as unknown as Transaction;

function fixture(count = 2) {
  let path = createGrowthPathCandidate(context, {
    entityId: pathId,
    payload: {
      title: "Development path",
      tagIds: [],
      skillIds: [],
      favorite: false,
    },
  });

  const events: GrowthPathEvent[] = [
    prepareGrowthPathEvent(context, {
      type: "path-created",
      eventId: "event-1",
      operationId: "operation-1",
      resulting: path,
    }).event,
  ];

  const steps = Array.from(
    { length: count },
    (_, index) =>
      createGrowthPathStepCandidate(context, {
        entityId: `step-${index + 1}`,
        pathId,
        order: index,
        payload: {
          pathId,
          expectedPathVersion: 1,
          title: `Step ${index + 1}`,
          dependencyIds: [],
          skillIds: [],
          learningItemIds: [],
          practiceSessionIds: [],
        },
      }),
  );

  for (const step of steps) {
    const previous = path;

    path = {
      ...previous,
      version: previous.version + 1,
      eventSequence: previous.eventSequence + 1,
      totalSteps: previous.totalSteps + 1,
    };

    events.push(
      prepareGrowthPathEvent(context, {
        type: "step-created",
        eventId: `event-${path.eventSequence}`,
        operationId: `operation-${path.eventSequence}`,
        previous,
        resulting: path,
        resultingStep: step,
      }).event,
    );
  }

  return {
    path: growthPathSchema.parse(path),
    steps,
    events,
  };
}

function snapshot(
  collection:
    | typeof COLLECTIONS.GROWTH_PATHS
    | typeof COLLECTIONS.GROWTH_PATH_STEPS
    | typeof COLLECTIONS.GROWTH_PATH_EVENTS,
  entity: { id: string },
  documentId = entity.id,
) {
  return {
    id: documentId,
    exists: true,
    ref: {
      id: documentId,
      path: growthDocumentPathString(
        userId,
        collection,
        documentId,
      ),
    },
    data: () => structuredClone(entity),
  };
}

function queueReads(
  data: ReturnType<typeof fixture>,
) {
  mocks.get
    .mockResolvedValueOnce({
      size: data.steps.length,
      docs: data.steps.map((step) =>
        snapshot(
          COLLECTIONS.GROWTH_PATH_STEPS,
          step,
        ),
      ),
    })
    .mockResolvedValueOnce({
      size: data.events.length,
      docs: data.events.map((event) =>
        snapshot(
          COLLECTIONS.GROWTH_PATH_EVENTS,
          event,
        ),
      ),
    });
}

async function read(
  data: ReturnType<typeof fixture>,
) {
  queueReads(data);

  return readGrowthSharedPathSteps(
    transaction,
    data.path,
  );
}

beforeEach(() => {
  vi.resetAllMocks();

  const discoveryQuery = {
    orderBy: mocks.orderBy,
    limit: mocks.discoveryLimit,
    startAfter: mocks.startAfter,
    get: mocks.discoveryGet,
  };

  mocks.orderBy.mockReturnValue(discoveryQuery);
  mocks.discoveryLimit.mockReturnValue(discoveryQuery);
  mocks.startAfter.mockReturnValue(discoveryQuery);

  mocks.doc.mockImplementation(
    (path: string) => ({
      id: path.split("/").at(-1),
      path,
    }),
  );

  mocks.collection.mockImplementation(
    (path: string) => ({
      orderBy: mocks.orderBy,
      where: (
        field: string,
        operator: string,
        value: string,
      ) => ({
        limit: (limit: number) => ({
          path,
          field,
          operator,
          value,
          limit,
        }),
      }),
    }),
  );
});

describe("Development Path shared retrieval", () => {
  it("binds the Development Path adapter", () => {
    expect(growthPathAdapter).toBeDefined();
  });

  it("retrieves a valid canonical aggregate", async () => {
    const data = fixture();

    expect(await read(data)).toEqual(data.steps);
    expect(mocks.get).toHaveBeenCalledTimes(2);
  });

  it("supports empty paths with creation history", async () => {
    expect(await read(fixture(0))).toEqual([]);
  });

  it("uses owner-scoped bounded transactional queries", async () => {
    await read(fixture());

    expect(mocks.get).toHaveBeenNthCalledWith(
      1,
      {
        path: growthCollectionPathString(
          userId,
          COLLECTIONS.GROWTH_PATH_STEPS,
        ),
        field: "pathId",
        operator: "==",
        value: pathId,
        limit: GROWTH_PATH_STEP_SCAN_LIMIT + 1,
      },
    );

    expect(mocks.get).toHaveBeenNthCalledWith(
      2,
      {
        path: growthCollectionPathString(
          userId,
          COLLECTIONS.GROWTH_PATH_EVENTS,
        ),
        field: "entityId",
        operator: "==",
        value: pathId,
        limit: GROWTH_PATH_HISTORY_SCAN_LIMIT + 1,
      },
    );
  });

  it("accepts unordered historical query results", async () => {
    const data = fixture();

    data.events.reverse();

    expect(await read(data)).toEqual(data.steps);
  });

  it("rejects archived parents before querying", async () => {
    const data = fixture();

    await expect(
      readGrowthSharedPathSteps(transaction, {
        ...data.path,
        archivedAt: timestamp,
      }),
    ).rejects.toThrow();

    expect(mocks.get).not.toHaveBeenCalled();
  });

  it("rejects foreign step ownership", async () => {
    const data = fixture();

    data.steps[0] = {
      ...data.steps[0],
      userId: "foreign-user",
    };

    await expect(read(data)).rejects.toThrow();
  });

  it("rejects foreign step membership", async () => {
    const data = fixture();

    data.steps[0] = {
      ...data.steps[0],
      pathId: "foreign-path",
    };

    await expect(read(data)).rejects.toThrow();
  });

  it("rejects duplicate step identities", async () => {
    const data = fixture();

    data.steps[1] = data.steps[0];

    await expect(read(data)).rejects.toThrow();
  });

  it("rejects duplicate active ordering", async () => {
    const data = fixture();

    data.steps[1].order = data.steps[0].order;

    await expect(read(data)).rejects.toThrow();
  });

  it("rejects missing dependencies", async () => {
    const data = fixture();

    data.steps[0].dependencyIds = ["missing-step"];

    await expect(read(data)).rejects.toThrow();
  });

  it("rejects circular dependencies", async () => {
    const data = fixture();

    data.steps[0].dependencyIds = ["step-2"];
    data.steps[1].dependencyIds = ["step-1"];

    await expect(read(data)).rejects.toThrow();
  });

  it("rejects inconsistent aggregate progress", async () => {
    const data = fixture();

    data.path.totalSteps += 1;

    await expect(read(data)).rejects.toThrow();
  });

  it("rejects malformed step documents", async () => {
    const data = fixture();

    Reflect.deleteProperty(data.steps[0], "title");

    await expect(read(data)).rejects.toThrow();
  });

  it("rejects mismatched step document identifiers", async () => {
    const data = fixture();

    mocks.get.mockResolvedValueOnce({
      size: 1,
      docs: [
        snapshot(
          COLLECTIONS.GROWTH_PATH_STEPS,
          data.steps[0],
          "wrong-id",
        ),
      ],
    });

    await expect(
      readGrowthSharedPathSteps(
        transaction,
        data.path,
      ),
    ).rejects.toThrow();
  });

  it("rejects canonical active capacity overflow", async () => {
    const data = fixture();

    data.steps = Array.from(
      { length: GROWTH_PATH_LIMITS.maximumSteps + 1 },
      (_, index) => ({
        ...data.steps[0],
        id: `step-${index + 1}`,
        order: index,
      }),
    );

    await expect(read(data)).rejects.toThrow();
  });
});

describe("Development Path historical integrity", () => {
  it("rejects missing creation history", async () => {
    const data = fixture(0);

    data.events = [];

    await expect(read(data)).rejects.toThrow();
  });

  it("rejects missing intermediate events", async () => {
    const data = fixture();

    data.events.splice(1, 1);

    await expect(read(data)).rejects.toThrow();
  });

  it("rejects discontinuous event sequences", async () => {
    const data = fixture();

    const event = data.events[1];

    if (event.type === "path-created") {
      throw new Error("Expected a subsequent historical event.");
    }

    data.events[1] = {
      ...event,
      sequence: 10,
    };

    await expect(read(data)).rejects.toThrow();
  });

  it("rejects duplicate operation identifiers", async () => {
    const data = fixture();

    data.events[1] = {
      ...data.events[1],
      operationId: data.events[0].operationId,
    };

    await expect(read(data)).rejects.toThrow();
  });

  it("rejects foreign event ownership", async () => {
    const data = fixture();

    data.events[0] = {
      ...data.events[0],
      userId: "foreign-user",
    };

    await expect(read(data)).rejects.toThrow();
  });

  it("rejects foreign event membership", async () => {
    const data = fixture();

    data.events[0] = {
      ...data.events[0],
      entityId: "foreign-path",
    };

    await expect(read(data)).rejects.toThrow();
  });

  it("rejects malformed historical documents", async () => {
    const data = fixture();

    Reflect.deleteProperty(
      data.events[0],
      "operationId",
    );

    await expect(read(data)).rejects.toThrow();
  });

  it("rejects aggregate-valid but historically divergent steps", async () => {
    const data = fixture();

    data.steps[0].order = 20;

    await expect(read(data)).rejects.toThrow();
  });

  it("rejects aggregate-valid but historically divergent dependencies", async () => {
    const data = fixture();

    data.steps[1].dependencyIds = ["step-1"];

    await expect(read(data)).rejects.toThrow();
  });

  it("preserves archived steps internally but excludes them publicly", async () => {
    const data = fixture();

    const previous = data.path;
    const previousStep = data.steps[1];

    const archived = {
      ...previousStep,
      archivedAt: timestamp,
      version: previousStep.version + 1,
    };

    data.path = {
      ...previous,
      totalSteps: 1,
      version: previous.version + 1,
      eventSequence: previous.eventSequence + 1,
    };

    data.events.push(
      prepareGrowthPathEvent(context, {
        type: "step-archived",
        eventId: `event-${data.path.eventSequence}`,
        operationId: `operation-${data.path.eventSequence}`,
        previous,
        resulting: data.path,
        previousStep,
        resultingStep: archived,
      }).event,
    );

    data.steps[1] = archived;

    const steps = await read(data);

    expect(steps).toHaveLength(2);

    const projection = projectGrowthPath(
      data.path,
      steps,
    );

    expect(projection).toMatchObject({
      steps: {
        items: [
          {
            id: "step-1",
          },
        ],
      },
    });
  });

  it("does not expose private fields or historical events", async () => {
    const data = fixture();

    data.path.notes = "private-path-writing";
    data.steps[0].notes = "private-step-writing";

    const projection = projectGrowthPath(
      data.path,
      await read(data),
    );

    const serialized = JSON.stringify(projection);

    for (const value of [
      "private-path-writing",
      "private-step-writing",
      "dependencyIds",
      "skillIds",
      "learningItemIds",
      "practiceSessionIds",
      "eventSequence",
      "operationId",
      "userId",
      "archivedAt",
    ]) {
      expect(serialized).not.toContain(value);
    }
  });
});

describe("Development Path retrieval boundaries", () => {
  it("rejects excessive step retrieval", async () => {
    const data = fixture();

    mocks.get.mockResolvedValueOnce({
      size: GROWTH_PATH_STEP_SCAN_LIMIT + 1,
      docs: [],
    });

    await expect(
      readGrowthSharedPathSteps(
        transaction,
        data.path,
      ),
    ).rejects.toThrow();

    expect(mocks.get).toHaveBeenCalledTimes(1);
  });

  it("rejects excessive history retrieval", async () => {
    const data = fixture(0);

    mocks.get
      .mockResolvedValueOnce({
        size: 0,
        docs: [],
      })
      .mockResolvedValueOnce({
        size: GROWTH_PATH_HISTORY_SCAN_LIMIT + 1,
        docs: [],
      });

    await expect(
      readGrowthSharedPathSteps(
        transaction,
        data.path,
      ),
    ).rejects.toThrow();
  });

  it("rejects inconsistent query snapshot counts", async () => {
    const data = fixture();

    mocks.get.mockResolvedValueOnce({
      size: 2,
      docs: [],
    });

    await expect(
      readGrowthSharedPathSteps(
        transaction,
        data.path,
      ),
    ).rejects.toThrow();
  });

  it("propagates unexpected step persistence failures", async () => {
    const error = new Error("Database unavailable");

    mocks.get.mockRejectedValueOnce(error);

    await expect(
      readGrowthSharedPathSteps(
        transaction,
        fixture().path,
      ),
    ).rejects.toBe(error);
  });

  it("propagates unexpected history persistence failures", async () => {
    const error = new Error("History unavailable");

    mocks.get
      .mockResolvedValueOnce({
        size: 0,
        docs: [],
      })
      .mockRejectedValueOnce(error);

    await expect(
      readGrowthSharedPathSteps(
        transaction,
        fixture(0).path,
      ),
    ).rejects.toBe(error);
  });

  it("does not mutate supplied entities or history", async () => {
    const data = fixture();

    const before = structuredClone(data);

    await read(data);

    expect(data).toEqual(before);
  });
});

function queueAdapterRead(
  data: ReturnType<typeof fixture>,
) {
  mocks.get.mockResolvedValueOnce(
    snapshot(
      COLLECTIONS.GROWTH_PATHS,
      data.path,
    ),
  );

  queueReads(data);
}

describe("Development Path complete adapter pipeline", () => {
  it("binds the Growth Development Path resource", () => {
    expect(growthPathAdapter.definition).toMatchObject({
      module: "growth",
      resourceType: reference.resourceType,
    });
  });

  it("returns the canonical shared projection", async () => {
    const data = fixture();

    queueAdapterRead(data);

    const result =
      await growthPathAdapter.readSharedContent(
        transaction,
        reference,
      );

    expect(result?.summary).toMatchObject({
      reference,
      title: data.path.title,
      archived: false,
    });

    expect(result?.content).toEqual(
      projectGrowthPath(data.path, data.steps),
    );
  });

  it("reads the parent, steps and history transactionally", async () => {
    const data = fixture();

    queueAdapterRead(data);

    await growthPathAdapter.readSharedContent(
      transaction,
      reference,
    );

    expect(mocks.get).toHaveBeenCalledTimes(3);

    expect(mocks.get).toHaveBeenNthCalledWith(
      1,
      {
        id: pathId,
        path: growthDocumentPathString(
          userId,
          COLLECTIONS.GROWTH_PATHS,
          pathId,
        ),
      },
    );

    expect(mocks.collection).toHaveBeenCalledTimes(2);

    expect(mocks.collection).toHaveBeenCalledWith(
      growthCollectionPathString(
        userId,
        COLLECTIONS.GROWTH_PATH_STEPS,
      ),
    );

    expect(mocks.collection).toHaveBeenCalledWith(
      growthCollectionPathString(
        userId,
        COLLECTIONS.GROWTH_PATH_EVENTS,
      ),
    );

    expect(mocks.discoveryGet).not.toHaveBeenCalled();
  });

  it("returns null for missing parents without child reads", async () => {
    mocks.get.mockResolvedValueOnce({
      id: pathId,
      exists: false,
      data: vi.fn(),
    });

    expect(
      await growthPathAdapter.readSharedContent(
        transaction,
        reference,
      ),
    ).toBeNull();

    expect(mocks.get).toHaveBeenCalledTimes(1);
    expect(mocks.collection).not.toHaveBeenCalled();
  });

  it("returns null for archived parents without child reads", async () => {
    const data = fixture();

    data.path = {
      ...data.path,
      archivedAt: timestamp,
    };

    queueAdapterRead(data);

    expect(
      await growthPathAdapter.readSharedContent(
        transaction,
        reference,
      ),
    ).toBeNull();

    expect(mocks.get).toHaveBeenCalledTimes(1);
    expect(mocks.collection).not.toHaveBeenCalled();
  });

  it("rejects foreign-owned parents", async () => {
    const data = fixture();

    data.path = {
      ...data.path,
      userId: "foreign-owner",
    };

    queueAdapterRead(data);

    await expect(
      growthPathAdapter.readSharedContent(
        transaction,
        reference,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(mocks.collection).not.toHaveBeenCalled();
  });

  it("rejects malformed parents", async () => {
    const data = fixture();

    Reflect.deleteProperty(data.path, "title");

    queueAdapterRead(data);

    await expect(
      growthPathAdapter.readSharedContent(
        transaction,
        reference,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(mocks.collection).not.toHaveBeenCalled();
  });

  it("rejects mismatched parent document identities", async () => {
    const data = fixture();

    mocks.get.mockResolvedValueOnce(
      snapshot(
        COLLECTIONS.GROWTH_PATHS,
        data.path,
        "wrong-document",
      ),
    );

    await expect(
      growthPathAdapter.readSharedContent(
        transaction,
        reference,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(mocks.collection).not.toHaveBeenCalled();
  });

  it("rejects mismatched resource types before reading", async () => {
    await expect(
      growthPathAdapter.readSharedContent(
        transaction,
        {
          ...reference,
          resourceType: "learning-item",
        },
      ),
    ).rejects.toThrow();

    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.collection).not.toHaveBeenCalled();
  });

  it("reads owner summaries without steps or history", async () => {
    const data = fixture();

    mocks.get.mockResolvedValueOnce(
      snapshot(
        COLLECTIONS.GROWTH_PATHS,
        data.path,
      ),
    );

    const result =
      await growthPathAdapter.readOwnedSummary(
        transaction,
        reference,
      );

    expect(result).toMatchObject({
      reference,
      title: data.path.title,
      archived: false,
    });

    expect(mocks.get).toHaveBeenCalledTimes(1);
    expect(mocks.collection).not.toHaveBeenCalled();
  });

  it("discovers paths without retrieving steps or history", async () => {
    const data = fixture();

    mocks.discoveryGet.mockResolvedValueOnce({
      size: 1,
      docs: [
        snapshot(
          COLLECTIONS.GROWTH_PATHS,
          data.path,
        ),
      ],
    });

    const result =
      await growthPathAdapter.discoverOwnedResources({
        ownerUserId: userId,
        limit: 10,
      });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].reference).toEqual(reference);

    expect(mocks.collection).toHaveBeenCalledTimes(1);

    expect(mocks.collection).toHaveBeenCalledWith(
      growthCollectionPathString(
        userId,
        COLLECTIONS.GROWTH_PATHS,
      ),
    );

    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.discoveryGet).toHaveBeenCalledTimes(1);
  });

  it("returns an integrity error for corrupted steps", async () => {
    const data = fixture();

    data.steps[0] = {
      ...data.steps[0],
      userId: "foreign-owner",
    };

    queueAdapterRead(data);

    await expect(
      growthPathAdapter.readSharedContent(
        transaction,
        reference,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("returns an integrity error for missing history", async () => {
    const data = fixture();

    data.events = [];

    queueAdapterRead(data);

    await expect(
      growthPathAdapter.readSharedContent(
        transaction,
        reference,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("returns an integrity error for malformed history", async () => {
    const data = fixture();

    Reflect.deleteProperty(
      data.events[0],
      "operationId",
    );

    queueAdapterRead(data);

    await expect(
      growthPathAdapter.readSharedContent(
        transaction,
        reference,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("returns an integrity error for historically divergent state", async () => {
    const data = fixture();

    data.steps[1].dependencyIds = ["step-1"];

    queueAdapterRead(data);

    await expect(
      growthPathAdapter.readSharedContent(
        transaction,
        reference,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("never exposes private path or step information", async () => {
    const data = fixture();

    data.path.notes = "private-parent-notes";
    data.steps[0].notes = "private-child-notes";

    queueAdapterRead(data);

    const result =
      await growthPathAdapter.readSharedContent(
        transaction,
        reference,
      );

    expect(result).not.toBeNull();

    const serialized = JSON.stringify(result?.content);

    for (const forbidden of [
      "private-parent-notes",
      "private-child-notes",
      "dependencyIds",
      "skillIds",
      "learningItemIds",
      "practiceSessionIds",
      "eventSequence",
      "operationId",
      "userId",
      "archivedAt",
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it("propagates unexpected parent persistence failures", async () => {
    const error = new Error("Parent persistence unavailable");

    mocks.get.mockRejectedValueOnce(error);

    await expect(
      growthPathAdapter.readSharedContent(
        transaction,
        reference,
      ),
    ).rejects.toBe(error);

    expect(mocks.collection).not.toHaveBeenCalled();
  });
});
