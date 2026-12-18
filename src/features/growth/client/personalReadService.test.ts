import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { COLLECTIONS } from "@/config/database";
import { GROWTH_SCHEMA_VERSION } from "@/config/growth";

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
}));

vi.mock("@/lib/firebase/growthReferences", () => ({
  growthCollection: mocks.growthCollection,
  growthDocument: mocks.growthDocument,
}));

vi.mock("firebase/firestore", () => ({
  getDocsFromServer: mocks.getDocsFromServer,
  getDocFromServer: mocks.getDocFromServer,
}));

import {
  readGrowthInterests,
  readGrowthInterest,
  readGrowthDevelopmentAreas,
  readGrowthDevelopmentArea,
  readGrowthPersonal,
} from "./personalReadService";

/* =========================================================
   Fixtures
========================================================= */

const USER = "personal-test-user";
const ENTITY = "personal-001";

const CREATED = "2026-12-17T08:00:00.000Z";
const ARCHIVED = "2026-12-17T09:00:00.000Z";
const UPDATED = "2026-12-17T10:00:00.000Z";

const INTEGRITY_ERROR = {
  code: "INTEGRITY_ERROR",
};

const VALIDATION_ERROR = {
  code: "VALIDATION_FAILED",
};

const EMPTY_WORKSPACE = {
  interests: [],
  developmentAreas: [],
};

function entityData(
  id = ENTITY,
  changes: Record<string, unknown> = {},
) {
  return {
    id,
    userId: USER,
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 1,
    createdAt: CREATED,
    updatedAt: UPDATED,
    title: "Learn Guitar",
    normalizedTitle: "learn guitar",
    favorite: false,
    tagIds: [],
    ...changes,
  };
}

function document(
  id = ENTITY,
  changes: Record<string, unknown> = {},
) {
  return {
    id,
    data: () => structuredClone(
      entityData(id, changes),
    ),
  };
}

function documentSnapshot(
  id = ENTITY,
  changes: Record<string, unknown> = {},
) {
  return {
    ...document(id, changes),
    exists: () => true,
  };
}

function missingSnapshot(id = ENTITY) {
  return {
    id,
    exists: () => false,
    data: vi.fn(() => undefined),
  };
}

function expectNoReads() {
  expect(mocks.growthCollection)
    .not.toHaveBeenCalled();

  expect(mocks.growthDocument)
    .not.toHaveBeenCalled();

  expect(mocks.getDocsFromServer)
    .not.toHaveBeenCalled();

  expect(mocks.getDocFromServer)
    .not.toHaveBeenCalled();
}

function deferred<T>() {
  let resolve!: (value: T) => void;

  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });

  return { promise, resolve };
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

  mocks.getDocsFromServer.mockResolvedValue({
    docs: [],
  });

  mocks.getDocFromServer.mockResolvedValue(
    documentSnapshot(),
  );
});

const entityCases = [
  {
    name: "interests",
    collection: COLLECTIONS.GROWTH_INTERESTS,
    readCollection: readGrowthInterests,
    readDocument: readGrowthInterest,
  },
  {
    name: "development areas",
    collection:
      COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    readCollection: readGrowthDevelopmentAreas,
    readDocument: readGrowthDevelopmentArea,
  },
] as const;

/* =========================================================
   Collection retrieval
========================================================= */

describe.each(entityCases)(
  "Growth $name collection retrieval",
  ({ collection, readCollection }) => {
    it("retrieves only the requested owner collection", async () => {
      mocks.getDocsFromServer.mockResolvedValueOnce({
        docs: [document()],
      });

      expect(
        await readCollection(USER),
      ).toStrictEqual([entityData()]);

      expect(mocks.growthCollection)
        .toHaveBeenCalledExactlyOnceWith(
          USER,
          collection,
        );

      expect(mocks.getDocsFromServer)
        .toHaveBeenCalledExactlyOnceWith({
          userId: USER,
          collectionName: collection,
        });

      expect(mocks.growthDocument)
        .not.toHaveBeenCalled();

      expect(mocks.getDocFromServer)
        .not.toHaveBeenCalled();
    });

    it("returns an empty collection", async () => {
      expect(
        await readCollection(USER),
      ).toStrictEqual([]);
    });

    it("includes archived records by default", async () => {
      mocks.getDocsFromServer.mockResolvedValueOnce({
        docs: [
          document("active"),
          document("archived", {
            archivedAt: ARCHIVED,
          }),
        ],
      });

      const result = await readCollection(USER);

      expect(result.map((entity) => entity.id))
        .toEqual(["active", "archived"]);
    });

    it.each([
      ["all", ["active", "archived"]],
      ["active", ["active"]],
      ["archived", ["archived"]],
    ] as const)(
      "applies %s filtering after retrieval",
      async (archive, expected) => {
        mocks.getDocsFromServer.mockResolvedValueOnce({
          docs: [
            document("archived", {
              archivedAt: ARCHIVED,
            }),
            document("active"),
          ],
        });

        const result = await readCollection(
          USER,
          { archive },
        );

        expect(result.map((entity) => entity.id))
          .toEqual(expected);

        expect(mocks.getDocsFromServer)
          .toHaveBeenCalledTimes(1);
      },
    );

    it("preserves deterministic favorite and title ordering", async () => {
      mocks.getDocsFromServer.mockResolvedValueOnce({
        docs: [
          document("zulu", {
            title: "Zulu",
            normalizedTitle: "zulu",
          }),
          document("favorite", {
            favorite: true,
          }),
          document("alpha-b", {
            title: "Alpha",
            normalizedTitle: "alpha",
          }),
          document("alpha-a", {
            title: "Alpha",
            normalizedTitle: "alpha",
          }),
        ],
      });

      const result = await readCollection(USER);

      expect(result.map((entity) => entity.id))
        .toEqual([
          "favorite",
          "alpha-a",
          "alpha-b",
          "zulu",
        ]);
    });

    it("preserves unresolved associations", async () => {
      const changes = {
        organization: {
          kind: "subcategory",
          id: "unresolved-organization",
        },
        tagIds: [
          "unresolved-tag-b",
          "unresolved-tag-a",
        ],
      };

      mocks.getDocsFromServer.mockResolvedValueOnce({
        docs: [document(ENTITY, changes)],
      });

      expect(
        await readCollection(USER),
      ).toStrictEqual([
        entityData(ENTITY, changes),
      ]);

      expect(mocks.getDocsFromServer)
        .toHaveBeenCalledTimes(1);
    });

    it.each([
      { userId: "foreign-user" },
      { id: "different-id" },
      { version: 0 },
      { normalizedTitle: "incorrect" },
      { favorite: null },
      { unexpectedField: true },
      { tagIds: ["duplicate", "duplicate"] },
    ])(
      "rejects malformed stored documents %j",
      async (changes) => {
        mocks.getDocsFromServer.mockResolvedValueOnce({
          docs: [document(ENTITY, changes)],
        });

        await expect(
          readCollection(USER),
        ).rejects.toMatchObject(INTEGRITY_ERROR);
      },
    );

    it("rejects duplicate document identities", async () => {
      mocks.getDocsFromServer.mockResolvedValueOnce({
        docs: [
          document(),
          document(),
        ],
      });

      await expect(
        readCollection(USER),
      ).rejects.toMatchObject(INTEGRITY_ERROR);
    });

    it("validates archived documents before active filtering", async () => {
      mocks.getDocsFromServer.mockResolvedValueOnce({
        docs: [
          document("active"),
          document("archived", {
            archivedAt: ARCHIVED,
            userId: "foreign-user",
          }),
        ],
      });

      await expect(
        readCollection(USER, {
          archive: "active",
        }),
      ).rejects.toMatchObject(INTEGRITY_ERROR);
    });

    it("validates active documents before archived filtering", async () => {
      mocks.getDocsFromServer.mockResolvedValueOnce({
        docs: [
          document("archived", {
            archivedAt: ARCHIVED,
          }),
          document("active", {
            version: 0,
          }),
        ],
      });

      await expect(
        readCollection(USER, {
          archive: "archived",
        }),
      ).rejects.toMatchObject(INTEGRITY_ERROR);
    });

    it.each([
      "",
      "invalid",
      "ACTIVE",
      null,
      false,
      1,
      {},
      [],
    ])(
      "rejects invalid archive filter %j before retrieval",
      async (archive) => {
        await expect(
          readCollection(USER, {
            archive: archive as GrowthArchiveFilter,
          }),
        ).rejects.toMatchObject(VALIDATION_ERROR);

        expectNoReads();
      },
    );
  },
);

/* =========================================================
   Individual document retrieval
========================================================= */

describe.each(entityCases)(
  "Growth $name individual retrieval",
  ({ collection, readDocument }) => {
    it("retrieves only the requested owner document", async () => {
      expect(
        await readDocument(USER, ENTITY),
      ).toStrictEqual(entityData());

      expect(mocks.growthDocument)
        .toHaveBeenCalledExactlyOnceWith(
          USER,
          collection,
          ENTITY,
        );

      expect(mocks.getDocFromServer)
        .toHaveBeenCalledExactlyOnceWith({
          userId: USER,
          collectionName: collection,
          documentId: ENTITY,
        });

      expect(mocks.growthCollection)
        .not.toHaveBeenCalled();

      expect(mocks.getDocsFromServer)
        .not.toHaveBeenCalled();
    });

    it("returns null for a missing document without reading its data", async () => {
      const snapshot = missingSnapshot();

      mocks.getDocFromServer.mockResolvedValueOnce(
        snapshot,
      );

      expect(
        await readDocument(USER, ENTITY),
      ).toBeNull();

      expect(snapshot.data)
        .not.toHaveBeenCalled();
    });

    it("returns archived documents", async () => {
      const changes = {
        archivedAt: ARCHIVED,
        version: 2,
      };

      mocks.getDocFromServer.mockResolvedValueOnce(
        documentSnapshot(ENTITY, changes),
      );

      expect(
        await readDocument(USER, ENTITY),
      ).toStrictEqual(
        entityData(ENTITY, changes),
      );
    });

    it("rejects an unexpected snapshot identity before reading data", async () => {
      const data = vi.fn(() => entityData());

      mocks.getDocFromServer.mockResolvedValueOnce({
        id: "different-document",
        exists: () => true,
        data,
      });

      await expect(
        readDocument(USER, ENTITY),
      ).rejects.toMatchObject(INTEGRITY_ERROR);

      expect(data).not.toHaveBeenCalled();
    });

    it.each([
      { id: "different-id" },
      { userId: "foreign-user" },
      { version: 0 },
      { normalizedTitle: "incorrect" },
      { unexpectedField: true },
      { archivedAt: null },
      { tagIds: ["duplicate", "duplicate"] },
    ])(
      "rejects malformed stored documents %j",
      async (changes) => {
        mocks.getDocFromServer.mockResolvedValueOnce(
          documentSnapshot(ENTITY, changes),
        );

        await expect(
          readDocument(USER, ENTITY),
        ).rejects.toMatchObject(INTEGRITY_ERROR);
      },
    );

    it.each([
      "",
      " ",
      "invalid/entity",
      ".",
      "..",
      "__reserved__",
    ])(
      "rejects invalid entity identifier %j before retrieval",
      async (entityId) => {
        await expect(
          readDocument(USER, entityId),
        ).rejects.toMatchObject(VALIDATION_ERROR);

        expectNoReads();
      },
    );
  },
);

/* =========================================================
   Entity-specific contracts
========================================================= */

describe("Personal Growth entity-specific retrieval", () => {
  it("preserves development area desired outcomes", async () => {
    const changes = {
      desiredOutcome: "Communicate confidently.",
    };

    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [document(ENTITY, changes)],
    });

    mocks.getDocFromServer.mockResolvedValueOnce(
      documentSnapshot(ENTITY, changes),
    );

    expect(
      await readGrowthDevelopmentAreas(USER),
    ).toStrictEqual([
      entityData(ENTITY, changes),
    ]);

    expect(
      await readGrowthDevelopmentArea(USER, ENTITY),
    ).toStrictEqual(
      entityData(ENTITY, changes),
    );
  });

  it("rejects development-only fields in interest collections", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [
        document(ENTITY, {
          desiredOutcome: "Invalid interest field.",
        }),
      ],
    });

    await expect(
      readGrowthInterests(USER),
    ).rejects.toMatchObject(INTEGRITY_ERROR);
  });

  it("rejects development-only fields in individual interests", async () => {
    mocks.getDocFromServer.mockResolvedValueOnce(
      documentSnapshot(ENTITY, {
        desiredOutcome: "Invalid interest field.",
      }),
    );

    await expect(
      readGrowthInterest(USER, ENTITY),
    ).rejects.toMatchObject(INTEGRITY_ERROR);
  });

  it.each([null, 1, true, {}, []])(
    "rejects invalid desired outcome %j",
    async (desiredOutcome) => {
      mocks.getDocsFromServer.mockResolvedValueOnce({
        docs: [
          document(ENTITY, { desiredOutcome }),
        ],
      });

      mocks.getDocFromServer.mockResolvedValueOnce(
        documentSnapshot(ENTITY, { desiredOutcome }),
      );

      await expect(
        readGrowthDevelopmentAreas(USER),
      ).rejects.toMatchObject(INTEGRITY_ERROR);

      await expect(
        readGrowthDevelopmentArea(USER, ENTITY),
      ).rejects.toMatchObject(INTEGRITY_ERROR);
    },
  );
});

/* =========================================================
   Combined personal workspace retrieval
========================================================= */

describe("Combined Personal Growth retrieval", () => {
  it("retrieves exactly two owner-scoped collections", async () => {
    expect(
      await readGrowthPersonal(USER),
    ).toStrictEqual(EMPTY_WORKSPACE);

    const collections = [
      COLLECTIONS.GROWTH_INTERESTS,
      COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    ];

    expect(mocks.growthCollection.mock.calls)
      .toStrictEqual(
        collections.map((name) => [USER, name]),
      );

    expect(mocks.getDocsFromServer.mock.calls)
      .toStrictEqual(
        collections.map((name) => [{
          userId: USER,
          collectionName: name,
        }]),
      );

    expect(mocks.growthDocument)
      .not.toHaveBeenCalled();

    expect(mocks.getDocFromServer)
      .not.toHaveBeenCalled();
  });

  it("returns both validated collections", async () => {
    const changes = {
      desiredOutcome: "Improve confidence.",
    };

    mocks.getDocsFromServer
      .mockResolvedValueOnce({
        docs: [document("interest-001")],
      })
      .mockResolvedValueOnce({
        docs: [document("area-001", changes)],
      });

    expect(
      await readGrowthPersonal(USER),
    ).toStrictEqual({
      interests: [
        entityData("interest-001"),
      ],
      developmentAreas: [
        entityData("area-001", changes),
      ],
    });
  });

  it.each([0, 1])(
    "supports an empty collection at position %i",
    async (emptyIndex) => {
      const snapshots = [
        { docs: [document("interest-001")] },
        { docs: [document("area-001")] },
      ];

      snapshots[emptyIndex] = { docs: [] };

      mocks.getDocsFromServer
        .mockResolvedValueOnce(snapshots[0])
        .mockResolvedValueOnce(snapshots[1]);

      expect(
        await readGrowthPersonal(USER),
      ).toStrictEqual({
        interests: emptyIndex === 0
          ? []
          : [entityData("interest-001")],
        developmentAreas: emptyIndex === 1
          ? []
          : [entityData("area-001")],
      });
    },
  );

  it("allows identical IDs across separate collections", async () => {
    mocks.getDocsFromServer
      .mockResolvedValueOnce({
        docs: [document("shared-id")],
      })
      .mockResolvedValueOnce({
        docs: [
          document("shared-id", {
            desiredOutcome: "Improve confidence.",
          }),
        ],
      });

    const result = await readGrowthPersonal(USER);

    expect(result.interests[0].id)
      .toBe("shared-id");

    expect(result.developmentAreas[0].id)
      .toBe("shared-id");
  });

  it.each([
    "all",
    "active",
    "archived",
  ] as const)(
    "applies %s filtering to both collections",
    async (archive) => {
      mocks.getDocsFromServer
        .mockResolvedValueOnce({
          docs: [
            document("interest-active"),
            document("interest-archived", {
              archivedAt: ARCHIVED,
            }),
          ],
        })
        .mockResolvedValueOnce({
          docs: [
            document("area-active"),
            document("area-archived", {
              archivedAt: ARCHIVED,
            }),
          ],
        });

      const result = await readGrowthPersonal(
        USER,
        { archive },
      );

      const suffixes = archive === "all"
        ? ["active", "archived"]
        : [archive];

      expect(
        result.interests.map((entity) => entity.id),
      ).toEqual(
        suffixes.map((suffix) => `interest-${suffix}`),
      );

      expect(
        result.developmentAreas.map(
          (entity) => entity.id,
        ),
      ).toEqual(
        suffixes.map((suffix) => `area-${suffix}`),
      );
    },
  );

  it("starts both reads before either completes", async () => {
    const interests = deferred<{
      docs: ReturnType<typeof document>[];
    }>();

    const areas = deferred<{
      docs: ReturnType<typeof document>[];
    }>();

    mocks.getDocsFromServer
      .mockReturnValueOnce(interests.promise)
      .mockReturnValueOnce(areas.promise);

    const pending = readGrowthPersonal(USER);

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(2);

    areas.resolve({
      docs: [document("area-001")],
    });

    interests.resolve({
      docs: [document("interest-001")],
    });

    expect(await pending).toStrictEqual({
      interests: [entityData("interest-001")],
      developmentAreas: [entityData("area-001")],
    });
  });

  it.each([0, 1])(
    "rejects corruption in collection %i without returning partial results",
    async (corruptIndex) => {
      const snapshots = [
        { docs: [document("interest-001")] },
        { docs: [document("area-001")] },
      ];

      snapshots[corruptIndex].docs.push(
        document("corrupt", {
          userId: "foreign-user",
        }),
      );

      mocks.getDocsFromServer
        .mockResolvedValueOnce(snapshots[0])
        .mockResolvedValueOnce(snapshots[1]);

      await expect(
        readGrowthPersonal(USER),
      ).rejects.toMatchObject(INTEGRITY_ERROR);
    },
  );

  it.each([0, 1])(
    "rejects duplicate identities in collection %i",
    async (duplicateIndex) => {
      const snapshots = [
        { docs: [document("interest-001")] },
        { docs: [document("area-001")] },
      ];

      snapshots[duplicateIndex].docs.push(
        snapshots[duplicateIndex].docs[0],
      );

      mocks.getDocsFromServer
        .mockResolvedValueOnce(snapshots[0])
        .mockResolvedValueOnce(snapshots[1]);

      await expect(
        readGrowthPersonal(USER),
      ).rejects.toMatchObject(INTEGRITY_ERROR);
    },
  );

  it.each([0, 1])(
    "propagates failure from collection %i without retrying",
    async (failedIndex) => {
      const failure = new Error(
        "Firestore unavailable",
      );

      for (let index = 0; index < 2; index++) {
        if (index === failedIndex) {
          mocks.getDocsFromServer
            .mockRejectedValueOnce(failure);
        } else {
          mocks.getDocsFromServer
            .mockResolvedValueOnce({
              docs: [document()],
            });
        }
      }

      await expect(
        readGrowthPersonal(USER),
      ).rejects.toBe(failure);

      expect(mocks.getDocsFromServer)
        .toHaveBeenCalledTimes(2);
    },
  );

  it.each([
    "",
    "invalid",
    "ACTIVE",
    null,
    false,
    1,
    {},
    [],
  ])(
    "rejects invalid workspace archive filter %j",
    async (archive) => {
      await expect(
        readGrowthPersonal(USER, {
          archive: archive as GrowthArchiveFilter,
        }),
      ).rejects.toMatchObject(VALIDATION_ERROR);

      expectNoReads();
    },
  );
});

/* =========================================================
   Shared request boundaries
========================================================= */

const readers = [
  {
    name: "interest collection",
    transport: "collection",
    count: 1,
    read: (userId: string, signal?: AbortSignal) =>
      readGrowthInterests(userId, { signal }),
  },
  {
    name: "interest document",
    transport: "document",
    count: 1,
    read: (userId: string, signal?: AbortSignal) =>
      readGrowthInterest(userId, ENTITY, { signal }),
  },
  {
    name: "development area collection",
    transport: "collection",
    count: 1,
    read: (userId: string, signal?: AbortSignal) =>
      readGrowthDevelopmentAreas(userId, { signal }),
  },
  {
    name: "development area document",
    transport: "document",
    count: 1,
    read: (userId: string, signal?: AbortSignal) =>
      readGrowthDevelopmentArea(
        userId,
        ENTITY,
        { signal },
      ),
  },
  {
    name: "combined workspace",
    transport: "collection",
    count: 2,
    read: (userId: string, signal?: AbortSignal) =>
      readGrowthPersonal(userId, { signal }),
  },
] as const;

describe.each(readers)(
  "Growth personal $name request boundaries",
  ({ read, transport, count }) => {
    it.each([
      "",
      " ",
      "invalid/user",
      ".",
      "..",
    ])(
      "rejects invalid user identifier %j",
      async (userId) => {
        await expect(
          read(userId),
        ).rejects.toMatchObject(VALIDATION_ERROR);

        expectNoReads();
      },
    );

    it("rejects cancellation before retrieval", async () => {
      const controller = new AbortController();
      controller.abort();

      await expect(
        read(USER, controller.signal),
      ).rejects.toBeInstanceOf(
        RequestCancelledError,
      );

      expectNoReads();
    });

    it("checks cancellation before identifier validation", async () => {
      const controller = new AbortController();
      controller.abort();

      await expect(
        read("", controller.signal),
      ).rejects.toBeInstanceOf(
        RequestCancelledError,
      );

      expectNoReads();
    });

    it("rejects cancellation during retrieval", async () => {
      const controller = new AbortController();

      const mock = transport === "collection"
        ? mocks.getDocsFromServer
        : mocks.getDocFromServer;

      const response = transport === "collection"
        ? { docs: [document()] }
        : documentSnapshot();

      const request = deferred<typeof response>();

      mock.mockReturnValueOnce(request.promise);

      const pending = read(USER, controller.signal);

      const assertion = expect(pending)
        .rejects.toBeInstanceOf(
          RequestCancelledError,
        );

      expect(mock).toHaveBeenCalledTimes(count);

      controller.abort();
      request.resolve(response);

      await assertion;

      expect(mock).toHaveBeenCalledTimes(count);
    });

    it("does not decode documents after retrieval is cancelled", async () => {
      const controller = new AbortController();

      const data = vi.fn(() => entityData());

      const mock = transport === "collection"
        ? mocks.getDocsFromServer
        : mocks.getDocFromServer;

      mock.mockImplementationOnce(async () => {
        controller.abort();

        return transport === "collection"
          ? {
              docs: [{ id: ENTITY, data }],
            }
          : {
              id: ENTITY,
              exists: () => true,
              data,
            };
      });

      await expect(
        read(USER, controller.signal),
      ).rejects.toBeInstanceOf(
        RequestCancelledError,
      );

      expect(data).not.toHaveBeenCalled();
    });

    it("checks cancellation after document decoding", async () => {
      const controller = new AbortController();

      const entry = {
        id: ENTITY,
        data: () => {
          controller.abort();
          return entityData();
        },
      };

      if (transport === "collection") {
        mocks.getDocsFromServer.mockResolvedValueOnce({
          docs: [entry],
        });
      } else {
        mocks.getDocFromServer.mockResolvedValueOnce({
          ...entry,
          exists: () => true,
        });
      }

      await expect(
        read(USER, controller.signal),
      ).rejects.toBeInstanceOf(
        RequestCancelledError,
      );
    });

    it("propagates Firestore failures without retrying", async () => {
      const failure = new Error(
        "Firestore unavailable",
      );

      const mock = transport === "collection"
        ? mocks.getDocsFromServer
        : mocks.getDocFromServer;

      mock.mockRejectedValueOnce(failure);

      await expect(
        read(USER),
      ).rejects.toBe(failure);

      expect(mock).toHaveBeenCalledTimes(count);
    });
  },
);

/* =========================================================
   Additional cancellation boundaries
========================================================= */

describe("Personal Growth cancellation boundaries", () => {
  it.each(entityCases)(
    "does not return a cancelled missing $name document",
    async ({ readDocument }) => {
      const controller = new AbortController();

      mocks.getDocFromServer.mockImplementationOnce(
        async () => {
          controller.abort();
          return missingSnapshot();
        },
      );

      await expect(
        readDocument(USER, ENTITY, {
          signal: controller.signal,
        }),
      ).rejects.toBeInstanceOf(
        RequestCancelledError,
      );
    },
  );

  it.each([0, 1])(
    "rejects workspace cancellation while collection %i is pending",
    async (pendingIndex) => {
      const controller = new AbortController();

      const delayed = deferred<{
        docs: ReturnType<typeof document>[];
      }>();

      for (let index = 0; index < 2; index++) {
        if (index === pendingIndex) {
          mocks.getDocsFromServer
            .mockReturnValueOnce(delayed.promise);
        } else {
          mocks.getDocsFromServer
            .mockResolvedValueOnce({
              docs: [document()],
            });
        }
      }

      const pending = readGrowthPersonal(USER, {
        signal: controller.signal,
      });

      const assertion = expect(pending)
        .rejects.toBeInstanceOf(
          RequestCancelledError,
        );

      expect(mocks.getDocsFromServer)
        .toHaveBeenCalledTimes(2);

      controller.abort();

      delayed.resolve({
        docs: [document()],
      });

      await assertion;
    },
  );
});
