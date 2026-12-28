import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  create: vi.fn(),
  set: vi.fn(),
  runTransaction: vi.fn(),
  recordRef: vi.fn(),
  recordsRef: vi.fn(),
  doc: vi.fn(),
}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore: () => ({
    runTransaction: mocks.runTransaction,
  }),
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
  archiveRelationshipRecord,
} from "../../shared/connectionPolicy";

import {
  createRelationshipRecord,
  updateOwnedRelationship,
  archiveOwnedRelationship,
  restoreOwnedRelationship,
} from "./recordMutations";

const NOW = "2026-01-01T10:00:00.000Z";

const reference = {
  id: "record-a",
};

function createRecord() {
  return buildRelationshipRecord({
    id: "record-a",
    ownerUserId: "user-a",
    presentation: {
      name: "Partner",
      category: "romantic",
    },
    now: NOW,
  });
}

beforeEach(() => {
  vi.resetAllMocks();

  mocks.recordRef.mockReturnValue(reference);

  mocks.recordsRef.mockReturnValue({
    doc: mocks.doc,
  });

  mocks.doc.mockReturnValue(reference);

  mocks.get.mockResolvedValue({
    exists: true,
    data: createRecord,
  });

  mocks.runTransaction.mockImplementation(
    async (callback) =>
      callback({
        get: mocks.get,
        create: mocks.create,
        set: mocks.set,
      }),
  );
});

describe("transactional relationship creation", () => {
  it("creates an independent owned record", async () => {
    const result = await createRelationshipRecord(
      "user-a",
      {
        name: "Partner",
        category: "romantic",
      },
    );

    expect(result.ownerUserId).toBe("user-a");
    expect(result.connectionId).toBeNull();
    expect(result.status).toBe("active");

    expect(mocks.recordsRef)
      .toHaveBeenCalledWith("user-a");

    expect(mocks.create)
      .toHaveBeenCalledWith(reference, result);
  });

  it("rejects injected ownership before writing", async () => {
    await expect(
      createRelationshipRecord(
        "user-a",
        {
          name: "Partner",
          category: "romantic",
          ownerUserId: "user-b",
        },
      ),
    ).rejects.toThrow();

    expect(mocks.create).not.toHaveBeenCalled();
  });
});

describe("transactional relationship updates", () => {
  it("updates the authenticated owner's record", async () => {
    const result = await updateOwnedRelationship(
      "user-a",
      "record-a",
      { name: "Updated partner" },
    );

    expect(result.name).toBe("Updated partner");

    expect(mocks.recordRef)
      .toHaveBeenCalledWith(
        "user-a",
        "record-a",
      );

    expect(mocks.set)
      .toHaveBeenCalledWith(reference, result);
  });

  it("avoids writes for unchanged information", async () => {
    await updateOwnedRelationship(
      "user-a",
      "record-a",
      { name: "Partner" },
    );

    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("rejects missing records", async () => {
    mocks.get.mockResolvedValue({
      exists: false,
    });

    await expect(
      updateOwnedRelationship(
        "user-a",
        "record-a",
        { name: "Updated" },
      ),
    ).rejects.toThrow("NOT_FOUND");

    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("rejects corrupted ownership", async () => {
    mocks.get.mockResolvedValue({
      exists: true,
      data: () => ({
        ...createRecord(),
        ownerUserId: "user-b",
      }),
    });

    await expect(
      updateOwnedRelationship(
        "user-a",
        "record-a",
        { name: "Updated" },
      ),
    ).rejects.toThrow("INTEGRITY_ERROR");

    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("rejects protected connection changes", async () => {
    await expect(
      updateOwnedRelationship(
        "user-a",
        "record-a",
        { connectionId: "connection-a" },
      ),
    ).rejects.toThrow();

    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("preserves an existing connection", async () => {
    mocks.get.mockResolvedValue({
      exists: true,
      data: () => ({
        ...createRecord(),
        connectionId: "connection-a",
      }),
    });

    const result = await updateOwnedRelationship(
      "user-a",
      "record-a",
      { name: "Updated" },
    );

    expect(result.connectionId)
      .toBe("connection-a");
  });
});

describe("transactional relationship lifecycle", () => {
  it("archives an owned relationship", async () => {
    const result = await archiveOwnedRelationship(
      "user-a",
      "record-a",
    );

    expect(result.status).toBe("archived");
    expect(result.archivedAt).not.toBeNull();

    expect(mocks.set)
      .toHaveBeenCalledWith(reference, result);
  });

  it("restores an archived relationship", async () => {
    mocks.get.mockResolvedValue({
      exists: true,
      data: () =>
        archiveRelationshipRecord(
          createRecord(),
          "user-a",
          NOW,
        ),
    });

    const result = await restoreOwnedRelationship(
      "user-a",
      "record-a",
    );

    expect(result.status).toBe("active");
    expect(result.archivedAt).toBeNull();
  });

  it("avoids repeated archive writes", async () => {
    mocks.get.mockResolvedValue({
      exists: true,
      data: () =>
        archiveRelationshipRecord(
          createRecord(),
          "user-a",
          NOW,
        ),
    });

    await archiveOwnedRelationship(
      "user-a",
      "record-a",
    );

    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("avoids repeated restore writes", async () => {
    await restoreOwnedRelationship(
      "user-a",
      "record-a",
    );

    expect(mocks.set).not.toHaveBeenCalled();
  });
});
