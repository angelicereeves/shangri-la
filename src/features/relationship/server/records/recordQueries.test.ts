import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  recordRef: vi.fn(),
  recordsRef: vi.fn(),
  get: vi.fn(),
  orderBy: vi.fn(),
  where: vi.fn(),
  startAfter: vi.fn(),
  limit: vi.fn(),
  queryGet: vi.fn(),
}));

vi.mock(
  "@/lib/firebase/relationshipAdminReferences",
  () => ({
    relationshipRecordAdminRef:
      mocks.recordRef,
    relationshipRecordsAdminRef:
      mocks.recordsRef,
  }),
);

import {
  buildRelationshipRecord,
} from "../../shared/connectionPolicy";

import {
  getOwnedRelationship,
  listOwnedRelationships,
} from "./recordQueries";

function record(id: string) {
  return buildRelationshipRecord({
    id,
    ownerUserId: "user-a",
    presentation: {
      name: id,
      category: "friendship",
    },
    now: "2026-01-01T10:00:00.000Z",
  });
}

function document(id: string) {
  return {
    id,
    data: () => record(id),
  };
}

beforeEach(() => {
  vi.resetAllMocks();

  const query = {
    orderBy: mocks.orderBy,
    where: mocks.where,
    startAfter: mocks.startAfter,
    limit: mocks.limit,
    get: mocks.queryGet,
  };

  mocks.recordRef.mockReturnValue({
    get: mocks.get,
  });

  mocks.recordsRef.mockReturnValue(query);

  mocks.orderBy.mockReturnValue(query);
  mocks.where.mockReturnValue(query);
  mocks.startAfter.mockReturnValue(query);
  mocks.limit.mockReturnValue(query);

  mocks.get.mockResolvedValue({
    exists: true,
    data: () => record("record-a"),
  });

  mocks.queryGet.mockResolvedValue({
    docs: [],
  });
});

describe("owned relationship retrieval", () => {
  it("retrieves an owned record", async () => {
    await expect(
      getOwnedRelationship(
        "user-a",
        "record-a",
      ),
    ).resolves.toEqual(record("record-a"));

    expect(mocks.recordRef)
      .toHaveBeenCalledWith(
        "user-a",
        "record-a",
      );
  });

  it("rejects missing records", async () => {
    mocks.get.mockResolvedValue({
      exists: false,
    });

    await expect(
      getOwnedRelationship(
        "user-a",
        "record-a",
      ),
    ).rejects.toThrow("NOT_FOUND");
  });

  it("rejects mismatched stored ownership", async () => {
    mocks.get.mockResolvedValue({
      exists: true,
      data: () => ({
        ...record("record-a"),
        ownerUserId: "user-b",
      }),
    });

    await expect(
      getOwnedRelationship(
        "user-a",
        "record-a",
      ),
    ).rejects.toThrow("INTEGRITY_ERROR");
  });
});

describe("owned relationship listing", () => {
  it("returns an empty result", async () => {
    await expect(
      listOwnedRelationships("user-a"),
    ).resolves.toEqual({
      records: [],
      nextCursor: null,
    });
  });

  it("returns a bounded page and continuation cursor", async () => {
    mocks.queryGet.mockResolvedValue({
      docs: [
        document("record-a"),
        document("record-b"),
        document("record-c"),
      ],
    });

    const result = await listOwnedRelationships(
      "user-a",
      { limit: 2 },
    );

    expect(result.records.map((item) => item.id))
      .toEqual(["record-a", "record-b"]);

    expect(result.nextCursor).toBe("record-b");

    expect(mocks.limit)
      .toHaveBeenCalledWith(3);
  });

  it("supports status filters and continuation", async () => {
    await listOwnedRelationships(
      "user-a",
      {
        status: "active",
        afterId: "record-a",
      },
    );

    expect(mocks.where)
      .toHaveBeenCalledWith(
        "status",
        "==",
        "active",
      );

    expect(mocks.startAfter)
      .toHaveBeenCalledWith("record-a");
  });

  it.each([0, -1, 101, 1.5, NaN])(
    "rejects invalid page size %s",
    async (limit) => {
      await expect(
        listOwnedRelationships(
          "user-a",
          { limit },
        ),
      ).rejects.toThrow("VALIDATION_FAILED");

      expect(mocks.queryGet)
        .not.toHaveBeenCalled();
    },
  );
});
