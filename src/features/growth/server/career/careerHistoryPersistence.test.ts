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
  growthDocumentPathString,
} from "@/lib/firebase/growthPaths";

import {
  growthCreateCareerHistoryPayloadSchema,
  growthCareerHistoryChangesSchema,
} from "@/lib/validation/growth/careerMutations";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

import {
  prepareGrowthCareerHistoryCreation,
  prepareGrowthCareerHistoryCorrection,
  prepareGrowthCareerHistoryVoid,
  prepareGrowthCareerHistoryRestore,
} from "./careerHistoryPreparation";

import {
  loadGrowthCareerHistory,
  stageGrowthCareerHistoryCreation,
  stageGrowthCareerHistoryMutation,
} from "./careerHistoryPersistence";

/* =========================================================
   Fixtures and transaction harness
========================================================= */

const USER_ID = "user-001";
const ENTITY_ID = "history-001";
const REVISION_ID = "revision-001";

const CREATED_AT = "2026-12-17T19:00:00.000Z";
const UPDATED_AT = "2026-12-17T20:00:00.000Z";

const ENTITY_PATH = growthDocumentPathString(
  USER_ID,
  COLLECTIONS.GROWTH_CAREER_HISTORY,
  ENTITY_ID,
);

const REVISION_PATH = growthDocumentPathString(
  USER_ID,
  COLLECTIONS.GROWTH_RECORD_REVISIONS,
  REVISION_ID,
);

function initialHistory() {
  return prepareGrowthCareerHistoryCreation(
    {
      userId: USER_ID,
      timestamp: CREATED_AT,
    },
    {
      entityId: ENTITY_ID,
      revisionId: REVISION_ID,
      operationId: "operation-001",

      payload: growthCreateCareerHistoryPayloadSchema.parse({
        title: "Software Developer",
        experienceType: "employment",
        organizationName: "Example Company",
        notes: "Original notes",
      }),
    },
  );
}

function createHarness(timestamp = UPDATED_AT) {
  const documents = new Map<string, unknown>();

  const doc = vi.fn((path: string) => ({
    id: path.split("/").at(-1)!,
    path,
  }));

  const get = vi.fn(
    async (reference: { id: string; path: string }) => ({
      id: reference.id,
      ref: reference,
      exists: documents.has(reference.path),

      data: () =>
        structuredClone(documents.get(reference.path)),
    }),
  );

  const create = vi.fn();
  const set = vi.fn();
  const update = vi.fn();
  const remove = vi.fn();

  const context: GrowthPersistenceContext = {
    database: {
      doc,
    } as unknown as Firestore,

    transaction: {
      get,
      create,
      set,
      update,
      delete: remove,
    } as unknown as Transaction,

    userId: USER_ID,
    timestamp,
  };

  function assertReadOnly() {
    expect(create).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  }

  return {
    context,
    documents,
    doc,
    get,
    create,
    set,
    update,
    remove,
    assertReadOnly,
  };
}

function seededHarness() {
  const harness = createHarness();
  const initial = initialHistory();

  harness.documents.set(
    ENTITY_PATH,
    initial.entityDocument,
  );

  harness.documents.set(
    REVISION_PATH,
    initial.revisionDocument,
  );

  return {
    ...harness,
    initial,
  };
}

async function mutationFixture() {
  const harness = seededHarness();

  const loaded = await loadGrowthCareerHistory(
    harness.context,
    ENTITY_ID,
  );

  const input = {
    documentId: loaded.reference.id,
    revisionDocumentId: loaded.revisionReference.id,
    entity: loaded.entity,
    revision: loaded.revision,
    expectedVersion: loaded.entity.version,
    newRevisionId: "revision-002",
    operationId: "operation-002",
  };

  return {
    ...harness,
    loaded,
    input,
  };
}

/* =========================================================
   Authoritative loading
========================================================= */

describe("Career history authoritative persistence", () => {
  it("loads the entity and current revision without writes", async () => {
    const harness = seededHarness();

    const loaded = await loadGrowthCareerHistory(
      harness.context,
      ENTITY_ID,
      {
        expectedVersion: 1,
        status: "recorded",
      },
    );

    expect(loaded.entity).toStrictEqual(
      harness.initial.entity,
    );

    expect(loaded.revision).toStrictEqual(
      harness.initial.revision,
    );

    expect(loaded.reference.path).toBe(ENTITY_PATH);

    expect(loaded.revisionReference.path).toBe(
      REVISION_PATH,
    );

    expect(harness.get).toHaveBeenCalledTimes(2);

    harness.assertReadOnly();
  });

  it("rejects a missing current revision", async () => {
    const harness = seededHarness();

    harness.documents.delete(REVISION_PATH);

    await expect(
      loadGrowthCareerHistory(
        harness.context,
        ENTITY_ID,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.assertReadOnly();
  });

  it("rejects corrupted authoritative snapshots", async () => {
    const harness = seededHarness();

    harness.documents.set(REVISION_PATH, {
      ...harness.initial.revision,

      snapshot: {
        ...harness.initial.revision.snapshot,
        title: "Corrupted history",
      },
    });

    await expect(
      loadGrowthCareerHistory(
        harness.context,
        ENTITY_ID,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.assertReadOnly();
  });

  it("rejects a revision belonging to another user", async () => {
    const harness = seededHarness();

    harness.documents.set(REVISION_PATH, {
      ...harness.initial.revision,
      userId: "other-user",
    });

    await expect(
      loadGrowthCareerHistory(
        harness.context,
        ENTITY_ID,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.assertReadOnly();
  });

  it("enforces optimistic concurrency", async () => {
    const harness = seededHarness();

    await expect(
      loadGrowthCareerHistory(
        harness.context,
        ENTITY_ID,
        { expectedVersion: 2 },
      ),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    harness.assertReadOnly();
  });

  it("enforces historical lifecycle policy", async () => {
    const harness = seededHarness();

    await expect(
      loadGrowthCareerHistory(
        harness.context,
        ENTITY_ID,
        { status: "voided" },
      ),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    harness.assertReadOnly();
  });
});

/* =========================================================
   Initial persistence
========================================================= */

describe("Career history creation staging", () => {
  it("creates both canonical documents without overwriting", () => {
    const harness = createHarness(CREATED_AT);
    const prepared = initialHistory();

    stageGrowthCareerHistoryCreation(
      harness.context,
      {
        entityId: ENTITY_ID,
        revisionId: REVISION_ID,
        operationId: "operation-001",
        prepared,
      },
    );

    expect(harness.create).toHaveBeenCalledTimes(2);

    expect(harness.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ path: ENTITY_PATH }),
      prepared.entityDocument,
    );

    expect(harness.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ path: REVISION_PATH }),
      prepared.revisionDocument,
    );

    expect(harness.set).not.toHaveBeenCalled();
    expect(harness.update).not.toHaveBeenCalled();
    expect(harness.remove).not.toHaveBeenCalled();
  });

  it("rejects mismatched execution metadata before writes", () => {
    const harness = createHarness(CREATED_AT);

    expect(() =>
      stageGrowthCareerHistoryCreation(
        harness.context,
        {
          entityId: ENTITY_ID,
          revisionId: REVISION_ID,
          operationId: "unexpected-operation",
          prepared: initialHistory(),
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    harness.assertReadOnly();
  });

  it("rejects inconsistent prepared documents before writes", () => {
    const harness = createHarness(CREATED_AT);
    const prepared = initialHistory();

    expect(() =>
      stageGrowthCareerHistoryCreation(
        harness.context,
        {
          entityId: ENTITY_ID,
          revisionId: REVISION_ID,
          operationId: "operation-001",

          prepared: {
            ...prepared,

            entityDocument: {
              ...prepared.entityDocument,
              title: "Different title",
            },
          },
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    harness.assertReadOnly();
  });
});

/* =========================================================
   Successor persistence
========================================================= */

describe("Career history mutation staging", () => {
  it("replaces the entity and creates one immutable successor", async () => {
    const harness = await mutationFixture();

    const prepared = prepareGrowthCareerHistoryCorrection(
      harness.context,
      {
        ...harness.input,

        changes: growthCareerHistoryChangesSchema.parse({
          title: "Senior Software Developer",
          notes: null,
        }),
      },
    );

    stageGrowthCareerHistoryMutation(
      harness.context,
      {
        loaded: harness.loaded,
        newRevisionId: harness.input.newRevisionId,
        operationId: harness.input.operationId,
        prepared,
      },
    );

    expect(prepared.changed).toBe(true);

    expect(harness.set).toHaveBeenCalledTimes(1);

    expect(harness.set).toHaveBeenCalledWith(
      harness.loaded.reference,
      prepared.entityDocument,
    );

    expect(prepared.entityDocument)
      .not.toHaveProperty("notes");

    expect(harness.create).toHaveBeenCalledTimes(1);

    expect(harness.create).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "revision-002",
      }),
      prepared.revisionDocument,
    );

    expect(harness.update).not.toHaveBeenCalled();
    expect(harness.remove).not.toHaveBeenCalled();
  });

  it("does not write unchanged corrections", async () => {
    const harness = await mutationFixture();

    const prepared = prepareGrowthCareerHistoryCorrection(
      harness.context,
      {
        ...harness.input,

        changes: growthCareerHistoryChangesSchema.parse({
          title: "Software Developer",
        }),
      },
    );

    expect(prepared.changed).toBe(false);

    stageGrowthCareerHistoryMutation(
      harness.context,
      {
        loaded: harness.loaded,
        newRevisionId: harness.input.newRevisionId,
        operationId: harness.input.operationId,
        prepared,
      },
    );

    harness.assertReadOnly();
  });

  it("stages void and restore successors", async () => {
    const harness = await mutationFixture();

    const voided = prepareGrowthCareerHistoryVoid(
      harness.context,
      harness.input,
    );

    stageGrowthCareerHistoryMutation(
      harness.context,
      {
        loaded: harness.loaded,
        newRevisionId: harness.input.newRevisionId,
        operationId: harness.input.operationId,
        prepared: voided,
      },
    );

    expect(voided.entity.status).toBe("voided");

    harness.documents.set(
      ENTITY_PATH,
      voided.entityDocument,
    );

    harness.documents.set(
      growthDocumentPathString(
        USER_ID,
        COLLECTIONS.GROWTH_RECORD_REVISIONS,
        voided.revision.id,
      ),
      voided.revisionDocument,
    );

    const loaded = await loadGrowthCareerHistory(
      harness.context,
      ENTITY_ID,
      { status: "voided" },
    );

    const restored = prepareGrowthCareerHistoryRestore(
      harness.context,
      {
        documentId: loaded.reference.id,
        revisionDocumentId: loaded.revisionReference.id,
        entity: loaded.entity,
        revision: loaded.revision,
        expectedVersion: loaded.entity.version,
        newRevisionId: "revision-003",
        operationId: "operation-003",
      },
    );

    stageGrowthCareerHistoryMutation(
      harness.context,
      {
        loaded,
        newRevisionId: "revision-003",
        operationId: "operation-003",
        prepared: restored,
      },
    );

    expect(restored.entity.status).toBe("recorded");
    expect(restored.entity.version).toBe(3);
    expect(restored.revision.previousRevisionId)
      .toBe("revision-002");

    expect(harness.set).toHaveBeenCalledTimes(2);
    expect(harness.create).toHaveBeenCalledTimes(2);
    expect(harness.remove).not.toHaveBeenCalled();
  });

  it("rejects an incorrect predecessor before writes", async () => {
    const harness = await mutationFixture();

    const prepared = prepareGrowthCareerHistoryVoid(
      harness.context,
      harness.input,
    );

    const revision = {
      ...prepared.revision,
      action: "voided" as const,
      previousRevisionId: "unexpected-predecessor",
    };

    expect(() =>
      stageGrowthCareerHistoryMutation(
        harness.context,
        {
          loaded: harness.loaded,
          newRevisionId: harness.input.newRevisionId,
          operationId: harness.input.operationId,

          prepared: {
            ...prepared,
            revision,

            revisionDocument: {
              ...prepared.revisionDocument,
              previousRevisionId: "unexpected-predecessor",
            },
          },
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    harness.assertReadOnly();
  });

  it("rejects a successor for another execution", async () => {
    const harness = await mutationFixture();

    const prepared = prepareGrowthCareerHistoryVoid(
      harness.context,
      harness.input,
    );

    expect(() =>
      stageGrowthCareerHistoryMutation(
        harness.context,
        {
          loaded: harness.loaded,
          newRevisionId: harness.input.newRevisionId,
          operationId: "different-operation",
          prepared,
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    harness.assertReadOnly();
  });
});
