import { describe, expect, it } from "vitest";

import {
  growthDomainSchema,
  growthCategorySchema,
  growthSubcategorySchema,
  growthTagSchema,
} from "@/lib/validation/growth/organizationDocuments";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import {
  createGrowthEntityMetadata,
  resolveGrowthEntityUpdateMetadata,
} from "./entityMetadata";

import {
  prepareGrowthEntityDocument,
  assertGrowthImmutableMetadata,
} from "./immutableMetadata";

import {
  prepareGrowthOrganizationRequestFor,
} from "./organizationRequests";

import {
  createGrowthOrganizationReceipt,
} from "./organizationReceipts";

import {
  resolveGrowthOrganizationReceipt,
} from "./organizationReceiptResolution";

import {
  assertNoGrowthOperationReceiptConflict,
} from "./operationReceipts";

/* =========================================================
   Shared lifecycle fixtures
========================================================= */

const USER_ID = "user-123";

const CREATED_AT = "2026-12-11T12:00:00.000Z";

const COMPLETED_AT = "2026-12-11T12:00:01.000Z";

const creationFixtures = [
  {
    operationType: "organization.createDomain",
    operationId: "create-domain-operation",
    entityId: "domain-123",
    schema: growthDomainSchema,
    payload: {
      name: "Software Development",
      description: "Professional development",
      color: "#10b981",
      icon: "code",
      order: 0,
    },
    documentFields: {
      kind: "domain",
    },
  },
  {
    operationType: "organization.createCategory",
    operationId: "create-category-operation",
    entityId: "category-123",
    schema: growthCategorySchema,
    payload: {
      domainId: "domain-123",
      name: "Frontend Development",
      order: 1,
    },
    documentFields: {
      kind: "category",
    },
  },
  {
    operationType: "organization.createSubcategory",
    operationId: "create-subcategory-operation",
    entityId: "subcategory-123",
    schema: growthSubcategorySchema,
    payload: {
      categoryId: "category-123",
      name: "React",
      order: 2,
    },
    documentFields: {
      kind: "subcategory",
    },
  },
  {
    operationType: "organization.createTag",
    operationId: "create-tag-operation",
    entityId: "tag-123",
    schema: growthTagSchema,
    payload: {
      name: "TypeScript",
      color: "#3178c6",
    },
    documentFields: {},
  },
] as const;

type CreationFixture =
  (typeof creationFixtures)[number];

/* =========================================================
   Creation lifecycle preparation
========================================================= */

function prepareCreationLifecycle(
  fixture: CreationFixture,
) {
  const prepared = prepareGrowthOrganizationRequestFor(
    fixture.operationType,
    {
      operationId: fixture.operationId,
      operationType: fixture.operationType,
      payload: fixture.payload,
    },
  );

  const initialResolution =
    resolveGrowthOrganizationReceipt({
      userId: USER_ID,
      prepared,
      stored: undefined,
    });

  assertNoGrowthOperationReceiptConflict(
    initialResolution,
  );

  if (initialResolution.state !== "not-found") {
    throw new Error(
      "Creation requires a missing operation receipt.",
    );
  }

  const metadata = createGrowthEntityMetadata({
    documentId: fixture.entityId,
    userId: USER_ID,
    timestamp: CREATED_AT,
  });

  const payload = prepared.request.payload;

  const document = prepareGrowthEntityDocument(
    {
      ...payload,
      ...fixture.documentFields,
      normalizedName: normalizeGrowthText(payload.name),
      ...metadata,
    },
    fixture.schema,
    metadata,
  );

  const result = {
    entityId: metadata.id,
    version: metadata.version,
    changed: true,
  } as const;

  const receipt = createGrowthOrganizationReceipt({
    userId: USER_ID,
    prepared,
    result,
    completedAt: COMPLETED_AT,
  });

  return {
    prepared,
    initialResolution,
    metadata,
    document,
    result,
    receipt,
  };
}

/* =========================================================
   Successful organization creation lifecycle
========================================================= */

describe("Growth organization creation lifecycle", () => {
  for (const fixture of creationFixtures) {
    describe(fixture.operationType, () => {
      it("resolves a missing receipt before creation", () => {
        const lifecycle =
          prepareCreationLifecycle(fixture);

        expect(lifecycle.initialResolution).toEqual({
          state: "not-found",
        });
      });

      it("prepares a valid initial entity document", () => {
        const { document, metadata } =
          prepareCreationLifecycle(fixture);

        expect(
          fixture.schema.safeParse(document).success,
        ).toBe(true);

        expect(document).toMatchObject({
          ...fixture.payload,
          ...fixture.documentFields,
          id: fixture.entityId,
          userId: USER_ID,
          schemaVersion: metadata.schemaVersion,
          version: 1,
          createdAt: CREATED_AT,
          updatedAt: CREATED_AT,
          normalizedName: normalizeGrowthText(
            fixture.payload.name,
          ),
        });

        expect(document).not.toHaveProperty(
          "archivedAt",
        );
      });

      it("constructs a receipt matching the created entity", () => {
        const {
          document,
          prepared,
          receipt,
        } = prepareCreationLifecycle(fixture);

        expect(receipt).toMatchObject({
          id: fixture.operationId,
          userId: USER_ID,
          operationType: fixture.operationType,
          requestFingerprint:
            prepared.requestFingerprint,
          completedAt: COMPLETED_AT,
          result: {
            entityId: document.id,
            version: document.version,
            changed: true,
          },
        });

        expect(receipt.result.version).toBe(1);
      });

      it("replays the original successful creation result", () => {
        const {
          prepared,
          receipt,
          result,
        } = prepareCreationLifecycle(fixture);

        const resolution =
          resolveGrowthOrganizationReceipt({
            userId: USER_ID,
            prepared,
            stored: receipt,
          });

        assertNoGrowthOperationReceiptConflict(
          resolution,
        );

        expect(resolution).toEqual({
          state: "replay",
          result,
        });
      });

      it("preserves document and receipt compatibility after serialization", () => {
        const {
          prepared,
          document,
          receipt,
          result,
        } = prepareCreationLifecycle(fixture);

        const storedDocument: unknown = JSON.parse(
          JSON.stringify(document),
        );

        const storedReceipt: unknown = JSON.parse(
          JSON.stringify(receipt),
        );

        expect(
          fixture.schema.parse(storedDocument),
        ).toEqual(document);

        expect(
          resolveGrowthOrganizationReceipt({
            userId: USER_ID,
            prepared,
            stored: storedReceipt,
          }),
        ).toEqual({
          state: "replay",
          result,
        });
      });
    });
  }
});

/* =========================================================
   Organization update lifecycle fixtures
========================================================= */

const UPDATE_TIMESTAMP =
  "2026-12-11T13:00:00.000Z";

const UPDATE_COMPLETED_AT =
  "2026-12-11T13:00:01.000Z";

const updateFixtures = [
  {
    creation: creationFixtures[0],
    operationType: "organization.updateDomain",
    updatedName: "Advanced Software Development",
  },
  {
    creation: creationFixtures[1],
    operationType: "organization.updateCategory",
    updatedName: "Modern Frontend Development",
  },
  {
    creation: creationFixtures[2],
    operationType: "organization.updateSubcategory",
    updatedName: "Advanced React",
  },
  {
    creation: creationFixtures[3],
    operationType: "organization.updateTag",
    updatedName: "Advanced TypeScript",
  },
] as const;

type UpdateFixture =
  (typeof updateFixtures)[number];

type LifecycleUpdateChanges = {
  readonly name?: string;
  readonly description?: string | null;
  readonly color?: string | null;
  readonly icon?: string | null;
};

/* =========================================================
   Update lifecycle preparation
========================================================= */

function prepareUpdateLifecycle(
  fixture: UpdateFixture,
  changes: LifecycleUpdateChanges,
  initialFields: Record<string, unknown> = {},
) {
  const creation =
    prepareCreationLifecycle(fixture.creation);

  const previous = prepareGrowthEntityDocument(
    {
      ...creation.document,
      ...initialFields,
    },
    fixture.creation.schema,
    creation.metadata,
  );

  const prepared = prepareGrowthOrganizationRequestFor(
    fixture.operationType,
    {
      operationId: `update-${fixture.creation.entityId}`,
      operationType: fixture.operationType,
      payload: {
        entityId: fixture.creation.entityId,
        expectedVersion: 1,
        changes,
      },
    },
  );

  const initialResolution =
    resolveGrowthOrganizationReceipt({
      userId: USER_ID,
      prepared,
      stored: undefined,
    });

  assertNoGrowthOperationReceiptConflict(
    initialResolution,
  );

  if (initialResolution.state !== "not-found") {
    throw new Error(
      "Update requires a missing operation receipt.",
    );
  }

  const payload = prepared.request.payload;

  const candidate = { ...previous };

  let changed = false;

  for (const [field, value] of Object.entries(
    payload.changes,
  )) {
    if (value === undefined) {
      continue;
    }

    if (value === null) {
      if (
        Object.prototype.hasOwnProperty.call(
          candidate,
          field,
        )
      ) {
        delete candidate[field];
        changed = true;
      }

      continue;
    }

    if (candidate[field] !== value) {
      candidate[field] = value;
      changed = true;
    }
  }

  if (payload.changes.name !== undefined) {
    candidate.normalizedName =
      normalizeGrowthText(payload.changes.name);
  }

  const metadata =
    resolveGrowthEntityUpdateMetadata({
      stored: previous,
      documentId: payload.entityId,
      userId: USER_ID,
      expectedVersion: payload.expectedVersion,
      changed,
      timestamp: UPDATE_TIMESTAMP,
    });

  const document = prepareGrowthEntityDocument(
    {
      ...candidate,
      ...metadata,
    },
    fixture.creation.schema,
    metadata,
  );

  assertGrowthImmutableMetadata(
    previous,
    document,
    payload.entityId,
    USER_ID,
  );

  const result = {
    entityId: metadata.id,
    version: metadata.version,
    changed,
  };

  const receipt = createGrowthOrganizationReceipt({
    userId: USER_ID,
    prepared,
    result,
    completedAt: UPDATE_COMPLETED_AT,
  });

  return {
    previous,
    prepared,
    initialResolution,
    metadata,
    document,
    changed,
    result,
    receipt,
  };
}

/* =========================================================
   Changed and unchanged organization updates
========================================================= */

describe("Growth organization update lifecycle", () => {
  for (const fixture of updateFixtures) {
    describe(fixture.operationType, () => {
      it("prepares a meaningful name update", () => {
        const lifecycle = prepareUpdateLifecycle(
          fixture,
          {
            name: fixture.updatedName,
          },
        );

        expect(lifecycle.changed).toBe(true);

        expect(lifecycle.document).toMatchObject({
          name: fixture.updatedName,
          normalizedName: normalizeGrowthText(
            fixture.updatedName,
          ),
          version: 2,
          updatedAt: UPDATE_TIMESTAMP,
        });

        expect(
          fixture.creation.schema.safeParse(
            lifecycle.document,
          ).success,
        ).toBe(true);
      });

      it("preserves immutable metadata and unrelated fields", () => {
        const { previous, document } =
          prepareUpdateLifecycle(fixture, {
            name: fixture.updatedName,
          });

        expect(document).toEqual({
          ...previous,
          name: fixture.updatedName,
          normalizedName: normalizeGrowthText(
            fixture.updatedName,
          ),
          version: 2,
          updatedAt: UPDATE_TIMESTAMP,
        });

        expect(document.id).toBe(previous.id);
        expect(document.userId).toBe(previous.userId);
        expect(document.schemaVersion).toBe(
          previous.schemaVersion,
        );
        expect(document.createdAt).toBe(CREATED_AT);

        expect(previous.version).toBe(1);
        expect(previous.name).toBe(
          fixture.creation.payload.name,
        );
      });

      it("constructs a changed receipt matching the updated document", () => {
        const { document, receipt, prepared } =
          prepareUpdateLifecycle(fixture, {
            name: fixture.updatedName,
          });

        expect(receipt).toMatchObject({
          userId: USER_ID,
          operationType: fixture.operationType,
          requestFingerprint:
            prepared.requestFingerprint,
          completedAt: UPDATE_COMPLETED_AT,
          result: {
            entityId: document.id,
            version: 2,
            changed: true,
          },
        });
      });

      it("replays the original changed update result", () => {
        const { prepared, receipt, result } =
          prepareUpdateLifecycle(fixture, {
            name: fixture.updatedName,
          });

        expect(
          resolveGrowthOrganizationReceipt({
            userId: USER_ID,
            prepared,
            stored: receipt,
          }),
        ).toEqual({
          state: "replay",
          result,
        });
      });

      it("preserves the complete document during a no-op update", () => {
        const lifecycle = prepareUpdateLifecycle(
          fixture,
          {
            name: fixture.creation.payload.name,
          },
        );

        expect(lifecycle.changed).toBe(false);

        expect(lifecycle.document).toEqual(
          lifecycle.previous,
        );

        expect(lifecycle.document.version).toBe(1);

        expect(lifecycle.document.updatedAt).toBe(
          CREATED_AT,
        );
      });

      it("constructs and replays a successful no-op receipt", () => {
        const { prepared, receipt, document } =
          prepareUpdateLifecycle(fixture, {
            name: fixture.creation.payload.name,
          });

        const expectedResult = {
          entityId: document.id,
          version: 1,
          changed: false,
        };

        expect(receipt.result).toEqual(
          expectedResult,
        );

        expect(
          resolveGrowthOrganizationReceipt({
            userId: USER_ID,
            prepared,
            stored: receipt,
          }),
        ).toEqual({
          state: "replay",
          result: expectedResult,
        });
      });

      it("removes an existing optional field using null", () => {
        const { previous, document, receipt } =
          prepareUpdateLifecycle(
            fixture,
            {
              description: null,
            },
            {
              description: "Existing description",
            },
          );

        expect(previous.description).toBe(
          "Existing description",
        );

        expect(document).not.toHaveProperty(
          "description",
        );

        expect(document.version).toBe(2);

        expect(receipt.result).toMatchObject({
          version: 2,
          changed: true,
        });
      });

      it("treats removal of an absent optional field as a no-op", () => {
        const { previous, document, receipt } =
          prepareUpdateLifecycle(
            fixture,
            {
              description: null,
            },
            {
              description: undefined,
            },
          );

        expect(previous).not.toHaveProperty(
          "description",
        );

        expect(document).toEqual(previous);

        expect(receipt.result).toMatchObject({
          version: 1,
          changed: false,
        });
      });

      it("preserves explicitly undefined optional fields", () => {
        const { document, receipt } =
          prepareUpdateLifecycle(
            fixture,
            {
              name: fixture.updatedName,
              description: undefined,
            },
            {
              description: "Preserved description",
            },
          );

        expect(document.description).toBe(
          "Preserved description",
        );

        expect(document.name).toBe(
          fixture.updatedName,
        );

        expect(receipt.result).toMatchObject({
          version: 2,
          changed: true,
        });
      });

      it("preserves update document and receipt compatibility after serialization", () => {
        const { document, prepared, receipt, result } =
          prepareUpdateLifecycle(fixture, {
            name: fixture.updatedName,
          });

        const storedDocument: unknown = JSON.parse(
          JSON.stringify(document),
        );

        const storedReceipt: unknown = JSON.parse(
          JSON.stringify(receipt),
        );

        expect(
          fixture.creation.schema.parse(
            storedDocument,
          ),
        ).toEqual(document);

        expect(
          resolveGrowthOrganizationReceipt({
            userId: USER_ID,
            prepared,
            stored: storedReceipt,
          }),
        ).toEqual({
          state: "replay",
          result,
        });
      });
    });
  }
});

/* =========================================================
   Structural organization lifecycle fixtures
========================================================= */

const STRUCTURAL_TIMESTAMP =
  "2026-12-11T14:00:00.000Z";

const STRUCTURAL_COMPLETED_AT =
  "2026-12-11T14:00:01.000Z";

const structuralFixtures = [
  {
    creation: creationFixtures[0],
    operationType: "organization.archiveDomain",
    action: "archive",
  },
  {
    creation: creationFixtures[1],
    operationType: "organization.archiveCategory",
    action: "archive",
  },
  {
    creation: creationFixtures[2],
    operationType: "organization.archiveSubcategory",
    action: "archive",
  },
  {
    creation: creationFixtures[3],
    operationType: "organization.archiveTag",
    action: "archive",
  },
  {
    creation: creationFixtures[0],
    operationType: "organization.restoreDomain",
    action: "restore",
  },
  {
    creation: creationFixtures[1],
    operationType: "organization.restoreCategory",
    action: "restore",
  },
  {
    creation: creationFixtures[2],
    operationType: "organization.restoreSubcategory",
    action: "restore",
  },
  {
    creation: creationFixtures[3],
    operationType: "organization.restoreTag",
    action: "restore",
  },
  {
    creation: creationFixtures[1],
    operationType: "organization.moveCategory",
    action: "move",
    parentField: "domainId",
    destinationId: "destination-domain",
  },
  {
    creation: creationFixtures[2],
    operationType: "organization.moveSubcategory",
    action: "move",
    parentField: "categoryId",
    destinationId: "destination-category",
  },
  {
    creation: creationFixtures[0],
    operationType: "organization.reorderDomain",
    action: "reorder",
  },
  {
    creation: creationFixtures[1],
    operationType: "organization.reorderCategory",
    action: "reorder",
  },
  {
    creation: creationFixtures[2],
    operationType: "organization.reorderSubcategory",
    action: "reorder",
  },
] as const;

type StructuralFixture =
  (typeof structuralFixtures)[number];

/* =========================================================
   Structural lifecycle preparation
========================================================= */

function prepareStructuralLifecycle(
  fixture: StructuralFixture,
  requestChange: boolean,
) {
  const creation =
    prepareCreationLifecycle(fixture.creation);

  const initiallyArchived =
    (fixture.action === "archive" && !requestChange) ||
    (fixture.action === "restore" && requestChange);

  const initialMetadata = initiallyArchived
    ? resolveGrowthEntityUpdateMetadata({
        stored: creation.document,
        documentId: fixture.creation.entityId,
        userId: USER_ID,
        expectedVersion: 1,
        changed: true,
        timestamp: UPDATE_TIMESTAMP,
      })
    : creation.metadata;

  const previous = prepareGrowthEntityDocument(
    {
      ...creation.document,
      ...initialMetadata,
      ...(initiallyArchived
        ? { archivedAt: UPDATE_TIMESTAMP }
        : {}),
    },
    fixture.creation.schema,
    initialMetadata,
  );

  const requestPayload: Record<string, unknown> = {
    entityId: fixture.creation.entityId,
    expectedVersion: initialMetadata.version,
  };

  if (fixture.action === "move") {
    requestPayload[fixture.parentField] =
      requestChange
        ? fixture.destinationId
        : previous[fixture.parentField];
  }

  if (fixture.action === "reorder") {
    requestPayload.order = requestChange
      ? 10
      : previous.order;
  }

  const prepared = prepareGrowthOrganizationRequestFor(
    fixture.operationType,
    {
      operationId: `${fixture.action}-${fixture.creation.entityId}`,
      operationType: fixture.operationType,
      payload: requestPayload,
    },
  );

  const initialResolution =
    resolveGrowthOrganizationReceipt({
      userId: USER_ID,
      prepared,
      stored: undefined,
    });

  assertNoGrowthOperationReceiptConflict(
    initialResolution,
  );

  if (initialResolution.state !== "not-found") {
    throw new Error(
      "Structural mutation requires a missing receipt.",
    );
  }

  const request = prepared.request;
  const payload = request.payload;

  const candidate = { ...previous };

  let changed = false;

  switch (request.operationType) {
    case "organization.archiveDomain":
    case "organization.archiveCategory":
    case "organization.archiveSubcategory":
    case "organization.archiveTag": {
      if (candidate.archivedAt === undefined) {
        candidate.archivedAt = STRUCTURAL_TIMESTAMP;
        changed = true;
      }

      break;
    }

    case "organization.restoreDomain":
    case "organization.restoreCategory":
    case "organization.restoreSubcategory":
    case "organization.restoreTag": {
      if (candidate.archivedAt !== undefined) {
        delete candidate.archivedAt;
        changed = true;
      }

      break;
    }

    case "organization.moveCategory": {
      const destination = request.payload.domainId;

      if (candidate.domainId !== destination) {
        candidate.domainId = destination;
        changed = true;
      }

      break;
    }

    case "organization.moveSubcategory": {
      const destination = request.payload.categoryId;

      if (candidate.categoryId !== destination) {
        candidate.categoryId = destination;
        changed = true;
      }

      break;
    }

    case "organization.reorderDomain":
    case "organization.reorderCategory":
    case "organization.reorderSubcategory": {
      const order = request.payload.order;

      if (candidate.order !== order) {
        candidate.order = order;
        changed = true;
      }

      break;
    }
  }

  const metadata =
    resolveGrowthEntityUpdateMetadata({
      stored: previous,
      documentId: payload.entityId,
      userId: USER_ID,
      expectedVersion: payload.expectedVersion,
      changed,
      timestamp: STRUCTURAL_TIMESTAMP,
    });

  const document = prepareGrowthEntityDocument(
    {
      ...candidate,
      ...metadata,
    },
    fixture.creation.schema,
    metadata,
  );

  assertGrowthImmutableMetadata(
    previous,
    document,
    payload.entityId,
    USER_ID,
  );

  const result = {
    entityId: metadata.id,
    version: metadata.version,
    changed,
  };

  const receipt = createGrowthOrganizationReceipt({
    userId: USER_ID,
    prepared,
    result,
    completedAt: STRUCTURAL_COMPLETED_AT,
  });

  return {
    previous,
    initialMetadata,
    initialResolution,
    prepared,
    metadata,
    document,
    changed,
    result,
    receipt,
  };
}

/* =========================================================
   Successful structural mutation lifecycle
========================================================= */

describe("Growth organization structural lifecycle", () => {
  for (const fixture of structuralFixtures) {
    describe(fixture.operationType, () => {
      it("prepares a changed document while preserving unrelated fields", () => {
        const lifecycle =
          prepareStructuralLifecycle(fixture, true);

        const {
          previous,
          document,
          initialMetadata,
        } = lifecycle;

        expect(lifecycle.changed).toBe(true);

        expect(lifecycle.initialResolution).toEqual({
          state: "not-found",
        });

        const expected: Record<string, unknown> = {
          ...previous,
          version: initialMetadata.version + 1,
          updatedAt: STRUCTURAL_TIMESTAMP,
        };

        switch (fixture.action) {
          case "archive":
            expected.archivedAt = STRUCTURAL_TIMESTAMP;
            break;

          case "restore":
            delete expected.archivedAt;
            break;

          case "move":
            expected[fixture.parentField] =
              fixture.destinationId;
            break;

          case "reorder":
            expected.order = 10;
            break;
        }

        expect(document).toEqual(expected);

        expect(
          fixture.creation.schema.safeParse(document)
            .success,
        ).toBe(true);

        expect(previous.version).toBe(
          initialMetadata.version,
        );

        expect(document.createdAt).toBe(CREATED_AT);
      });

      it("preserves the complete document during a no-op", () => {
        const lifecycle =
          prepareStructuralLifecycle(fixture, false);

        expect(lifecycle.changed).toBe(false);

        expect(lifecycle.document).toEqual(
          lifecycle.previous,
        );

        expect(lifecycle.document.version).toBe(
          lifecycle.initialMetadata.version,
        );

        expect(lifecycle.document.updatedAt).toBe(
          lifecycle.initialMetadata.updatedAt,
        );

        expect(
          fixture.creation.schema.safeParse(
            lifecycle.document,
          ).success,
        ).toBe(true);
      });

      it("constructs and replays a changed structural receipt", () => {
        const {
          prepared,
          document,
          initialMetadata,
          receipt,
        } = prepareStructuralLifecycle(fixture, true);

        const expectedResult = {
          entityId: document.id,
          version: initialMetadata.version + 1,
          changed: true,
        };

        expect(receipt).toMatchObject({
          id: prepared.request.operationId,
          userId: USER_ID,
          operationType: fixture.operationType,
          requestFingerprint:
            prepared.requestFingerprint,
          completedAt: STRUCTURAL_COMPLETED_AT,
          result: expectedResult,
        });

        const storedReceipt: unknown = JSON.parse(
          JSON.stringify(receipt),
        );

        const resolution =
          resolveGrowthOrganizationReceipt({
            userId: USER_ID,
            prepared,
            stored: storedReceipt,
          });

        assertNoGrowthOperationReceiptConflict(
          resolution,
        );

        expect(resolution).toEqual({
          state: "replay",
          result: expectedResult,
        });
      });

      it("constructs and replays an unchanged structural receipt", () => {
        const {
          prepared,
          document,
          initialMetadata,
          receipt,
        } = prepareStructuralLifecycle(fixture, false);

        const expectedResult = {
          entityId: document.id,
          version: initialMetadata.version,
          changed: false,
        };

        expect(receipt.result).toEqual(expectedResult);

        const storedReceipt: unknown = JSON.parse(
          JSON.stringify(receipt),
        );

        const resolution =
          resolveGrowthOrganizationReceipt({
            userId: USER_ID,
            prepared,
            stored: storedReceipt,
          });

        assertNoGrowthOperationReceiptConflict(
          resolution,
        );

        expect(resolution).toEqual({
          state: "replay",
          result: expectedResult,
        });
      });
    });
  }
});

/* =========================================================
   Idempotent retry integration
========================================================= */

type RetryLifecycle =
  | ReturnType<typeof prepareCreationLifecycle>
  | ReturnType<typeof prepareUpdateLifecycle>
  | ReturnType<typeof prepareStructuralLifecycle>;

function executeReceiptFirstRetry(
  lifecycle: RetryLifecycle,
  executeMutation: () => never,
) {
  const resolution =
    resolveGrowthOrganizationReceipt({
      userId: USER_ID,
      prepared: lifecycle.prepared,
      stored: lifecycle.receipt,
    });

  assertNoGrowthOperationReceiptConflict(
    resolution,
  );

  if (resolution.state === "replay") {
    return resolution.result;
  }

  return executeMutation();
}

function assertSuccessfulLifecycleRetry(
  lifecycle: RetryLifecycle,
) {
  const before = structuredClone(lifecycle);

  let mutationExecutions = 0;

  const result = executeReceiptFirstRetry(
    lifecycle,
    () => {
      mutationExecutions += 1;

      throw new Error(
        "A successful retry must not execute the mutation.",
      );
    },
  );

  expect(result).toEqual(lifecycle.result);

  expect(mutationExecutions).toBe(0);

  expect(lifecycle).toEqual(before);

  expect(result).not.toBe(
    lifecycle.receipt.result,
  );
}

/* =========================================================
   Creation retries
========================================================= */

describe("Growth organization creation retries", () => {
  for (const fixture of creationFixtures) {
    it(`replays ${fixture.operationType} without another creation`, () => {
      const lifecycle =
        prepareCreationLifecycle(fixture);

      assertSuccessfulLifecycleRetry(lifecycle);

      expect(lifecycle.document.version).toBe(1);
    });
  }
});

/* =========================================================
   Update retries
========================================================= */

describe("Growth organization update retries", () => {
  for (const fixture of updateFixtures) {
    it(`replays changed ${fixture.operationType} without another update`, () => {
      const lifecycle = prepareUpdateLifecycle(
        fixture,
        {
          name: fixture.updatedName,
        },
      );

      assertSuccessfulLifecycleRetry(lifecycle);

      expect(lifecycle.document.version).toBe(2);

      expect(lifecycle.receipt.result.changed)
        .toBe(true);
    });

    it(`replays unchanged ${fixture.operationType} without another update`, () => {
      const lifecycle = prepareUpdateLifecycle(
        fixture,
        {
          name: fixture.creation.payload.name,
        },
      );

      assertSuccessfulLifecycleRetry(lifecycle);

      expect(lifecycle.document.version).toBe(1);

      expect(lifecycle.receipt.result.changed)
        .toBe(false);
    });
  }
});

/* =========================================================
   Structural mutation retries
========================================================= */

describe("Growth organization structural retries", () => {
  for (const fixture of structuralFixtures) {
    it(`replays changed ${fixture.operationType} without another mutation`, () => {
      const lifecycle =
        prepareStructuralLifecycle(fixture, true);

      assertSuccessfulLifecycleRetry(lifecycle);

      expect(lifecycle.document.version).toBe(
        lifecycle.initialMetadata.version + 1,
      );
    });

    it(`replays unchanged ${fixture.operationType} without another mutation`, () => {
      const lifecycle =
        prepareStructuralLifecycle(fixture, false);

      assertSuccessfulLifecycleRetry(lifecycle);

      expect(lifecycle.document.version).toBe(
        lifecycle.initialMetadata.version,
      );
    });
  }
});

/* =========================================================
   Receipt precedence over stale expected versions
========================================================= */

describe("Growth organization retry concurrency precedence", () => {
  for (const fixture of updateFixtures) {
    it(`replays ${fixture.operationType} before stale version validation`, () => {
      const lifecycle = prepareUpdateLifecycle(
        fixture,
        {
          name: fixture.updatedName,
        },
      );

      const payload =
        lifecycle.prepared.request.payload;

      expect(payload.expectedVersion).toBe(1);

      expect(lifecycle.document.version).toBe(2);

      const validateStaleVersion = () =>
        resolveGrowthEntityUpdateMetadata({
          stored: lifecycle.document,
          documentId: payload.entityId,
          userId: USER_ID,
          expectedVersion: payload.expectedVersion,
          changed: true,
          timestamp: STRUCTURAL_TIMESTAMP,
        });

      expect(validateStaleVersion).toThrow();

      let concurrencyChecks = 0;

      const result = executeReceiptFirstRetry(
        lifecycle,
        () => {
          concurrencyChecks += 1;

          validateStaleVersion();

          throw new Error(
            "Retry incorrectly reached mutation execution.",
          );
        },
      );

      expect(concurrencyChecks).toBe(0);

      expect(result).toEqual({
        entityId: lifecycle.document.id,
        version: 2,
        changed: true,
      });
    });
  }
});

/* =========================================================
   Normalized request retries
========================================================= */

describe("Growth organization normalized lifecycle retries", () => {
  it("replays an equivalent independently prepared creation request", () => {
    const fixture = creationFixtures[0];

    const lifecycle =
      prepareCreationLifecycle(fixture);

    const independentlyPrepared =
      prepareGrowthOrganizationRequestFor(
        fixture.operationType,
        {
          operationId: fixture.operationId,
          operationType: fixture.operationType,
          payload: {
            ...fixture.payload,
            name: `  ${fixture.payload.name}  `,
          },
        },
      );

    expect(
      independentlyPrepared.requestFingerprint,
    ).toBe(
      lifecycle.prepared.requestFingerprint,
    );

    const resolution =
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: independentlyPrepared,
        stored: lifecycle.receipt,
      });

    expect(resolution).toEqual({
      state: "replay",
      result: lifecycle.result,
    });
  });
});

/* =========================================================
   Conflict and failure lifecycle integration
========================================================= */

function executeOrganizationFailureBoundary(
  input: Parameters<
    typeof resolveGrowthOrganizationReceipt
  >[0],
  executeMutation: () => unknown,
) {
  const resolution =
    resolveGrowthOrganizationReceipt(input);

  assertNoGrowthOperationReceiptConflict(
    resolution,
  );

  if (resolution.state === "replay") {
    return resolution.result;
  }

  return executeMutation();
}

function expectLifecycleError(
  execute: () => unknown,
  code: string,
): void {
  try {
    execute();
  } catch (error) {
    expect(error).toMatchObject({ code });
    return;
  }

  throw new Error(
    `Expected Growth lifecycle error: ${code}`,
  );
}

/* =========================================================
   Conflicting creation requests
========================================================= */

describe("Growth organization creation conflict lifecycle", () => {
  for (const fixture of creationFixtures) {
    it(`blocks conflicting ${fixture.operationType} before mutation execution`, () => {
      const lifecycle =
        prepareCreationLifecycle(fixture);

      const before = structuredClone(lifecycle);

      const conflicting =
        prepareGrowthOrganizationRequestFor(
          fixture.operationType,
          {
            operationId: fixture.operationId,
            operationType: fixture.operationType,
            payload: {
              ...fixture.payload,
              name: "Conflicting Organization Name",
            },
          },
        );

      let mutationExecutions = 0;

      expectLifecycleError(
        () =>
          executeOrganizationFailureBoundary(
            {
              userId: USER_ID,
              prepared: conflicting,
              stored: lifecycle.receipt,
            },
            () => {
              mutationExecutions += 1;
            },
          ),
        "OPERATION_ID_CONFLICT",
      );

      expect(mutationExecutions).toBe(0);

      expect(lifecycle).toEqual(before);
    });
  }
});

/* =========================================================
   Conflicting update requests
========================================================= */

describe("Growth organization update conflict lifecycle", () => {
  for (const fixture of updateFixtures) {
    it(`blocks conflicting ${fixture.operationType} before mutation execution`, () => {
      const lifecycle = prepareUpdateLifecycle(
        fixture,
        {
          name: fixture.updatedName,
        },
      );

      const before = structuredClone(lifecycle);

      const conflicting =
        prepareGrowthOrganizationRequestFor(
          fixture.operationType,
          {
            operationId:
              lifecycle.prepared.request.operationId,
            operationType: fixture.operationType,
            payload: {
              ...lifecycle.prepared.request.payload,
              changes: {
                name: "Conflicting Update",
              },
            },
          },
        );

      let mutationExecutions = 0;

      expectLifecycleError(
        () =>
          executeOrganizationFailureBoundary(
            {
              userId: USER_ID,
              prepared: conflicting,
              stored: lifecycle.receipt,
            },
            () => {
              mutationExecutions += 1;
            },
          ),
        "OPERATION_ID_CONFLICT",
      );

      expect(mutationExecutions).toBe(0);

      expect(lifecycle).toEqual(before);
    });
  }
});

/* =========================================================
   Failed concurrency validation
========================================================= */

describe("Growth organization failed concurrency lifecycle", () => {
  for (const fixture of updateFixtures) {
    it(`prevents receipt construction after stale ${fixture.operationType}`, () => {
      const lifecycle = prepareUpdateLifecycle(
        fixture,
        {
          name: fixture.updatedName,
        },
      );

      const before = structuredClone(lifecycle);

      const prepared =
        prepareGrowthOrganizationRequestFor(
          fixture.operationType,
          {
            operationId:
              `stale-${fixture.creation.entityId}`,
            operationType: fixture.operationType,
            payload: {
              entityId: fixture.creation.entityId,
              expectedVersion: 1,
              changes: {
                name: "Another Update",
              },
            },
          },
        );

      let receiptConstructions = 0;

      expect(() =>
        executeOrganizationFailureBoundary(
          {
            userId: USER_ID,
            prepared,
            stored: undefined,
          },
          () => {
            const metadata =
              resolveGrowthEntityUpdateMetadata({
                stored: lifecycle.document,
                documentId:
                  fixture.creation.entityId,
                userId: USER_ID,
                expectedVersion: 1,
                changed: true,
                timestamp: STRUCTURAL_TIMESTAMP,
              });

            receiptConstructions += 1;

            return createGrowthOrganizationReceipt({
              userId: USER_ID,
              prepared,
              result: {
                entityId: metadata.id,
                version: metadata.version,
                changed: true,
              },
              completedAt: STRUCTURAL_COMPLETED_AT,
            });
          },
        ),
      ).toThrow();

      expect(receiptConstructions).toBe(0);

      expect(lifecycle).toEqual(before);

      expect(lifecycle.document.version).toBe(2);
    });
  }
});

/* =========================================================
   Failed document validation
========================================================= */

describe("Growth organization failed document lifecycle", () => {
  for (const fixture of creationFixtures) {
    it(`prevents receipt construction after invalid ${fixture.operationType} document preparation`, () => {
      const lifecycle =
        prepareCreationLifecycle(fixture);

      const before = structuredClone(lifecycle);

      let receiptConstructions = 0;

      expect(() =>
        executeOrganizationFailureBoundary(
          {
            userId: USER_ID,
            prepared: lifecycle.prepared,
            stored: undefined,
          },
          () => {
            const document =
              prepareGrowthEntityDocument(
                {
                  ...lifecycle.document,
                  normalizedName:
                    "intentionally-invalid-normalized-name",
                },
                fixture.schema,
                lifecycle.metadata,
              );

            receiptConstructions += 1;

            return createGrowthOrganizationReceipt({
              userId: USER_ID,
              prepared: lifecycle.prepared,
              result: {
                entityId: document.id,
                version: document.version,
                changed: true,
              },
              completedAt: COMPLETED_AT,
            });
          },
        ),
      ).toThrow();

      expect(receiptConstructions).toBe(0);

      expect(lifecycle).toEqual(before);
    });
  }
});

/* =========================================================
   Stored receipt integrity failures
========================================================= */

describe("Growth organization receipt integrity lifecycle", () => {
  it("blocks mutation execution when stored receipt ownership is inconsistent", () => {
    const lifecycle =
      prepareCreationLifecycle(creationFixtures[0]);

    let mutationExecutions = 0;

    expectLifecycleError(
      () =>
        executeOrganizationFailureBoundary(
          {
            userId: USER_ID,
            prepared: lifecycle.prepared,
            stored: {
              ...lifecycle.receipt,
              userId: "different-user",
            },
          },
          () => {
            mutationExecutions += 1;
          },
        ),
      "INTEGRITY_ERROR",
    );

    expect(mutationExecutions).toBe(0);
  });

  it("blocks mutation execution when the stored receipt result is invalid", () => {
    const lifecycle =
      prepareCreationLifecycle(creationFixtures[0]);

    let mutationExecutions = 0;

    expectLifecycleError(
      () =>
        executeOrganizationFailureBoundary(
          {
            userId: USER_ID,
            prepared: lifecycle.prepared,
            stored: {
              ...lifecycle.receipt,
              result: {
                ...lifecycle.receipt.result,
                version: 5,
              },
            },
          },
          () => {
            mutationExecutions += 1;
          },
        ),
      "INTEGRITY_ERROR",
    );

    expect(mutationExecutions).toBe(0);
  });
});

/* =========================================================
   Historical organization result stability
========================================================= */

const HISTORICAL_ADVANCEMENT_TIMESTAMP =
  "2026-12-11T15:00:00.000Z";

function assertHistoricalOrganizationResult(
  lifecycle: RetryLifecycle,
  schema: CreationFixture["schema"],
) {
  const historicalReceipt =
    structuredClone(lifecycle.receipt);

  const historicalDocument =
    structuredClone(lifecycle.document);

  const validatedHistoricalDocument =
    schema.parse(historicalDocument);

  const historicalResult =
    structuredClone(lifecycle.result);

  const currentName =
    `${validatedHistoricalDocument.name} Revised`;

  const currentMetadata =
    resolveGrowthEntityUpdateMetadata({
      stored: validatedHistoricalDocument,
      documentId: validatedHistoricalDocument.id,
      userId: USER_ID,
      expectedVersion: validatedHistoricalDocument.version,
      changed: true,
      timestamp: HISTORICAL_ADVANCEMENT_TIMESTAMP,
    });

  const currentDocument =
    prepareGrowthEntityDocument(
      {
        ...lifecycle.document,
        name: currentName,
        normalizedName:
          normalizeGrowthText(currentName),
        ...currentMetadata,
      },
      schema,
      currentMetadata,
    );

  const validatedCurrentDocument =
    schema.parse(currentDocument);

  assertGrowthImmutableMetadata(
    validatedHistoricalDocument,
    validatedCurrentDocument,
    validatedHistoricalDocument.id,
    USER_ID,
  );

  expect(validatedCurrentDocument.version).toBe(
    validatedHistoricalDocument.version + 1,
  );

  expect(currentDocument.updatedAt).toBe(
    HISTORICAL_ADVANCEMENT_TIMESTAMP,
  );

  expect(currentDocument.name).not.toBe(
    historicalDocument.name,
  );

  expect(currentDocument.id).toBe(
    historicalDocument.id,
  );

  const storedReceipt: unknown = JSON.parse(
    JSON.stringify(historicalReceipt),
  );

  let mutationExecutions = 0;

  const replayedResult =
    executeOrganizationFailureBoundary(
      {
        userId: USER_ID,
        prepared: lifecycle.prepared,
        stored: storedReceipt,
      },
      () => {
        mutationExecutions += 1;

        throw new Error(
          "Historical replay must not execute another mutation.",
        );
      },
    );

  expect(mutationExecutions).toBe(0);

  expect(replayedResult).toEqual(
    historicalResult,
  );

  expect(replayedResult).not.toBe(
    lifecycle.receipt.result,
  );

  expect(historicalResult.version).toBeLessThan(
    validatedCurrentDocument.version,
  );

  expect(lifecycle.receipt).toEqual(
    historicalReceipt,
  );

  expect(lifecycle.document).toEqual(
    historicalDocument,
  );

  expect(lifecycle.result).toEqual(
    historicalResult,
  );

  expect(lifecycle.receipt.result.changed).toBe(
    historicalResult.changed,
  );
}

/* =========================================================
   Historical creation results
========================================================= */

describe("Growth organization historical creation results", () => {
  for (const fixture of creationFixtures) {
    it(`preserves the original ${fixture.operationType} result after subsequent entity advancement`, () => {
      const lifecycle =
        prepareCreationLifecycle(fixture);

      assertHistoricalOrganizationResult(
        lifecycle,
        fixture.schema,
      );

      expect(lifecycle.receipt.result).toEqual({
        entityId: fixture.entityId,
        version: 1,
        changed: true,
      });
    });
  }
});

/* =========================================================
   Historical update results
========================================================= */

describe("Growth organization historical update results", () => {
  for (const fixture of updateFixtures) {
    it(`preserves the changed ${fixture.operationType} result after subsequent entity advancement`, () => {
      const lifecycle =
        prepareUpdateLifecycle(
          fixture,
          {
            name: fixture.updatedName,
          },
        );

      assertHistoricalOrganizationResult(
        lifecycle,
        fixture.creation.schema,
      );

      expect(lifecycle.receipt.result).toEqual({
        entityId: fixture.creation.entityId,
        version: 2,
        changed: true,
      });
    });

    it(`preserves the unchanged ${fixture.operationType} result after subsequent entity advancement`, () => {
      const lifecycle =
        prepareUpdateLifecycle(
          fixture,
          {
            name: fixture.creation.payload.name,
          },
        );

      assertHistoricalOrganizationResult(
        lifecycle,
        fixture.creation.schema,
      );

      expect(lifecycle.receipt.result).toEqual({
        entityId: fixture.creation.entityId,
        version: 1,
        changed: false,
      });
    });
  }
});

/* =========================================================
   Historical structural mutation results
========================================================= */

describe("Growth organization historical structural results", () => {
  for (const fixture of structuralFixtures) {
    it(`preserves the changed ${fixture.operationType} result after subsequent entity advancement`, () => {
      const lifecycle =
        prepareStructuralLifecycle(
          fixture,
          true,
        );

      assertHistoricalOrganizationResult(
        lifecycle,
        fixture.creation.schema,
      );

      expect(lifecycle.receipt.result).toEqual({
        entityId: fixture.creation.entityId,
        version:
          lifecycle.initialMetadata.version + 1,
        changed: true,
      });
    });

    it(`preserves the unchanged ${fixture.operationType} result after subsequent entity advancement`, () => {
      const lifecycle =
        prepareStructuralLifecycle(
          fixture,
          false,
        );

      assertHistoricalOrganizationResult(
        lifecycle,
        fixture.creation.schema,
      );

      expect(lifecycle.receipt.result).toEqual({
        entityId: fixture.creation.entityId,
        version:
          lifecycle.initialMetadata.version,
        changed: false,
      });
    });
  }
});
