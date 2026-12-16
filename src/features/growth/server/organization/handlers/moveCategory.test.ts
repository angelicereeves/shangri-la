import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  DocumentReference,
  Firestore,
  Transaction,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";
import { GROWTH_VALIDATION_LIMITS } from "@/config/growth";

import {
  handleGrowthMoveCategory,
} from "./moveCategory";

import {
  createGrowthDomainCandidate,
  createGrowthCategoryCandidate,
} from "../entityConstruction";

import {
  deriveGrowthEntityReservationIdentity,
} from "../entityReservationIdentity";

import {
  deriveGrowthOrganizationNameReservationId,
} from "../nameReservationIdentity";

import type {
  GrowthOrganizationExecutionContext,
} from "../transactionContracts";

/* =========================================================
   Test constants
========================================================= */

const USER_ID = "user-001";

const SOURCE_DOMAIN_ID = "domain-source";

const DESTINATION_DOMAIN_ID = "domain-destination";

const ENTITY_ID = "category-001";

const OPERATION_ID = "operation-001";

const CREATED_AT = "2026-12-13T12:00:00.000Z";

const UPDATED_AT = "2026-12-15T12:00:00.000Z";

const OPERATION =
  "organization.moveCategory" as const;

type ExecutionContext =
  GrowthOrganizationExecutionContext<
    typeof OPERATION
  >;

type Payload =
  ExecutionContext["request"]["payload"];

/* =========================================================
   Firestore reference fixtures
========================================================= */

function reference(path: string) {
  return {
    id: path.split("/").at(-1),

    path,

    collection: (name: string) =>
      collection(`${path}/${name}`),
  };
}

function collection(path: string) {
  return {
    doc: (id: string) =>
      reference(`${path}/${id}`),
  };
}

/* =========================================================
   Authoritative category movement fixture
========================================================= */

function createHarness(
  options: {
    payload?: Partial<Payload>;
    timestamp?: string;
  } = {},
) {
  const sourceDomain =
    createGrowthDomainCandidate(
      {
        userId: USER_ID,
        generatedEntityId: SOURCE_DOMAIN_ID,
        timestamp: CREATED_AT,
      },
      {
        name: "Professional development",
        order: 0,
      },
    );

  const destinationDomain =
    createGrowthDomainCandidate(
      {
        userId: USER_ID,
        generatedEntityId: DESTINATION_DOMAIN_ID,
        timestamp: CREATED_AT,
      },
      {
        name: "Personal development",
        order: 1,
      },
    );

  const stored =
    createGrowthCategoryCandidate(
      {
        userId: USER_ID,
        generatedEntityId: ENTITY_ID,
        timestamp: CREATED_AT,
      },
      {
        domainId: SOURCE_DOMAIN_ID,
        name: "Software development",
        description: "Original description",
        color: "#123456",
        icon: "code",
        order: 4,
      },
    );

  const sourceIdentity =
    deriveGrowthEntityReservationIdentity({
      kind: "category",
      entity: stored.entity,
    });

  const destinationIdentity =
    deriveGrowthEntityReservationIdentity({
      kind: "category",
      entity: {
        ...stored.entity,
        domainId: DESTINATION_DOMAIN_ID,
      },
    });

  const sourceReservationId =
    deriveGrowthOrganizationNameReservationId(
      sourceIdentity,
    );

  const destinationReservationId =
    deriveGrowthOrganizationNameReservationId(
      destinationIdentity,
    );

  const userPath =
    `${COLLECTIONS.USERS}/${USER_ID}`;

  const entityPath =
    `${userPath}/${COLLECTIONS.GROWTH_CATEGORIES}/${ENTITY_ID}`;

  const sourceDomainPath =
    `${userPath}/${COLLECTIONS.GROWTH_DOMAINS}/${SOURCE_DOMAIN_ID}`;

  const destinationDomainPath =
    `${userPath}/${COLLECTIONS.GROWTH_DOMAINS}/${DESTINATION_DOMAIN_ID}`;

  const sourceReservationPath =
    `${userPath}/${COLLECTIONS.GROWTH_UNIQUE_KEYS}/${sourceReservationId}`;

  const destinationReservationPath =
    `${userPath}/${COLLECTIONS.GROWTH_UNIQUE_KEYS}/${destinationReservationId}`;

  const sourceReservation = {
    id: sourceReservationId,
    userId: USER_ID,
    entityId: ENTITY_ID,
    scope: sourceIdentity.scope,
    normalizedName: sourceIdentity.normalizedName,
    createdAt: CREATED_AT,
  };

  const documents =
    new Map<string, Record<string, unknown>>([
      [
        entityPath,
        structuredClone(stored.document),
      ],
      [
        sourceDomainPath,
        structuredClone(sourceDomain.document),
      ],
      [
        destinationDomainPath,
        structuredClone(destinationDomain.document),
      ],
      [
        sourceReservationPath,
        structuredClone(sourceReservation),
      ],
    ]);

  const events: string[] = [];

  const get = vi.fn(
    async (ref: DocumentReference) => {
      events.push(`get:${ref.path}`);

      const document =
        documents.get(ref.path);

      return {
        id: ref.id,
        ref,
        exists: document !== undefined,
        data: () =>
          document === undefined
            ? undefined
            : structuredClone(document),
      };
    },
  );

  const create = vi.fn(
    (ref: DocumentReference, _document: unknown) => {
      void _document;
      events.push(`create:${ref.path}`);
    },
  );

  const set = vi.fn(
    (ref: DocumentReference, _document: unknown) => {
      void _document;
      events.push(`set:${ref.path}`);
    },
  );

  const update = vi.fn(
    (ref: DocumentReference, _document: unknown) => {
      void _document;
      events.push(`update:${ref.path}`);
    },
  );

  const remove = vi.fn(
    (ref: DocumentReference) => {
      events.push(`delete:${ref.path}`);
    },
  );

  const database = {
    collection,
    doc: reference,
  } as unknown as Firestore;

  const transaction = {
    get,
    create,
    set,
    update,
    delete: remove,
  } as unknown as Transaction;

  const context: ExecutionContext = {
    operationType: OPERATION,
    userId: USER_ID,
    database,
    transaction,
    timestamp: options.timestamp ?? UPDATED_AT,

    request: {
      operationId: OPERATION_ID,
      operationType: OPERATION,

      payload: {
        entityId: ENTITY_ID,
        expectedVersion: 1,
        domainId: DESTINATION_DOMAIN_ID,
        ...options.payload,
      },
    },
  };

  function execute() {
    return handleGrowthMoveCategory(context);
  }

  function expectNoWrites() {
    expect(create).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  }

  function readPaths() {
    return get.mock.calls.map(
      ([ref]) => ref.path,
    );
  }

  return {
    sourceDomain,
    destinationDomain,
    stored,
    sourceIdentity,
    destinationIdentity,
    sourceReservation,
    sourceReservationId,
    destinationReservationId,
    entityPath,
    sourceDomainPath,
    destinationDomainPath,
    sourceReservationPath,
    destinationReservationPath,
    documents,
    events,
    context,
    get,
    create,
    set,
    update,
    remove,
    execute,
    expectNoWrites,
    readPaths,
  };
}

/* =========================================================
   Successful category movements
========================================================= */

describe("handleGrowthMoveCategory", () => {
  it("moves a category to an available destination domain", async () => {
    const harness = createHarness();

    await expect(
      harness.execute(),
    ).resolves.toEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });

    expect(harness.set).toHaveBeenCalledTimes(1);

    expect(harness.set).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.entityPath,
      }),
      {
        ...harness.stored.document,
        domainId: DESTINATION_DOMAIN_ID,
        version: 2,
        updatedAt: UPDATED_AT,
      },
    );
  });

  it("acquires the destination name reservation", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.create).toHaveBeenCalledTimes(1);

    expect(harness.create).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.destinationReservationPath,
      }),
      {
        id: harness.destinationReservationId,
        userId: USER_ID,
        entityId: ENTITY_ID,
        scope: harness.destinationIdentity.scope,
        normalizedName:
          harness.destinationIdentity.normalizedName,
        createdAt: UPDATED_AT,
      },
    );
  });

  it("releases the original name reservation", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.remove).toHaveBeenCalledTimes(1);

    expect(harness.remove).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.sourceReservationPath,
      }),
    );
  });

  it("reads both hierarchies and reservation scopes", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.readPaths()).toEqual([
      harness.entityPath,
      harness.sourceDomainPath,
      harness.destinationDomainPath,
      harness.sourceReservationPath,
      harness.destinationReservationPath,
    ]);
  });

  it("completes every authoritative read before staging writes", async () => {
    const harness = createHarness();

    await harness.execute();

    const firstWrite =
      harness.events.findIndex(
        (event) => !event.startsWith("get:"),
      );

    expect(firstWrite).toBeGreaterThan(0);

    expect(
      harness.events
        .slice(firstWrite)
        .every(
          (event) => !event.startsWith("get:"),
        ),
    ).toBe(true);
  });

  it("stages exactly the required three document writes", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.create).toHaveBeenCalledTimes(1);
    expect(harness.remove).toHaveBeenCalledTimes(1);
    expect(harness.set).toHaveBeenCalledTimes(1);
    expect(harness.update).not.toHaveBeenCalled();
  });

  it("does not mutate authoritative fixture documents", async () => {
    const harness = createHarness();

    const before =
      structuredClone(harness.documents);

    await harness.execute();

    expect(harness.documents).toEqual(before);
  });

  /* =======================================================
     Same-parent movements
  ======================================================= */

  it("returns an unchanged result for the existing parent", async () => {
    const harness = createHarness({
      payload: {
        domainId: SOURCE_DOMAIN_ID,
      },
    });

    await expect(
      harness.execute(),
    ).resolves.toEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: false,
    });

    harness.expectNoWrites();
  });

  it("does not reread the existing parent during a no-op", async () => {
    const harness = createHarness({
      payload: {
        domainId: SOURCE_DOMAIN_ID,
      },
    });

    await harness.execute();

    expect(harness.readPaths()).toEqual([
      harness.entityPath,
      harness.sourceDomainPath,
      harness.sourceReservationPath,
    ]);

    harness.expectNoWrites();
  });

  it("requires the original reservation even during a no-op", async () => {
    const harness = createHarness({
      payload: {
        domainId: SOURCE_DOMAIN_ID,
      },
    });

    harness.documents.delete(
      harness.sourceReservationPath,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();
  });
});

/* =========================================================
   Source category and hierarchy validation
========================================================= */

describe("category movement source validation", () => {
  describe.each([
    {
      label: "changed parent",
      domainId: DESTINATION_DOMAIN_ID,
    },
    {
      label: "same parent",
      domainId: SOURCE_DOMAIN_ID,
    },
  ])("$label", ({ domainId }) => {
    it("rejects a missing target category", async () => {
      const harness = createHarness({
        payload: { domainId },
      });

      harness.documents.delete(
        harness.entityPath,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(harness.readPaths()).toEqual([
        harness.entityPath,
      ]);

      harness.expectNoWrites();
    });

    it("rejects an archived target category", async () => {
      const harness = createHarness({
        payload: { domainId },
      });

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          archivedAt: CREATED_AT,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INVALID_TRANSITION",
      });

      expect(harness.readPaths()).toEqual([
        harness.entityPath,
      ]);

      harness.expectNoWrites();
    });

    it("rejects a missing persisted source domain", async () => {
      const harness = createHarness({
        payload: { domainId },
      });

      harness.documents.delete(
        harness.sourceDomainPath,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toEqual([
        harness.entityPath,
        harness.sourceDomainPath,
      ]);

      harness.expectNoWrites();
    });

    it("rejects an archived source domain", async () => {
      const harness = createHarness({
        payload: { domainId },
      });

      harness.documents.set(
        harness.sourceDomainPath,
        {
          ...harness.sourceDomain.document,
          archivedAt: CREATED_AT,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      expect(harness.readPaths()).toEqual([
        harness.entityPath,
        harness.sourceDomainPath,
      ]);

      harness.expectNoWrites();
    });

    it.each([
      { id: "incorrect-category" },
      { userId: "incorrect-user" },
      { kind: "domain" },
      { schemaVersion: 999 },
      { version: 0 },
      { version: -1 },
      { version: 1.5 },
      { name: "" },
      { normalizedName: "incorrect-name" },
      { domainId: "" },
      { domainId: ENTITY_ID },
      { domainId: "invalid/parent" },
      { order: -1 },
      { order: 1.5 },
      { createdAt: "invalid" },
      { updatedAt: "invalid" },
      {
        updatedAt: "2026-12-12T12:00:00.000Z",
      },
      {
        archivedAt: "2026-12-16T12:00:00.000Z",
      },
      { unexpectedField: true },
    ])(
      "rejects corrupted target category %j",
      async (changes) => {
        const harness = createHarness({
          payload: { domainId },
        });

        harness.documents.set(
          harness.entityPath,
          {
            ...harness.stored.document,
            ...changes,
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.readPaths()).toEqual([
          harness.entityPath,
        ]);

        harness.expectNoWrites();
      },
    );

    it.each([
      { id: "incorrect-domain" },
      { userId: "incorrect-user" },
      { kind: "category" },
      { schemaVersion: 999 },
      { version: 0 },
      { name: "" },
      { normalizedName: "incorrect-name" },
      { order: -1 },
      { createdAt: "invalid" },
      { updatedAt: "invalid" },
      { unexpectedField: true },
    ])(
      "rejects corrupted source domain %j",
      async (changes) => {
        const harness = createHarness({
          payload: { domainId },
        });

        harness.documents.set(
          harness.sourceDomainPath,
          {
            ...harness.sourceDomain.document,
            ...changes,
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.readPaths()).toEqual([
          harness.entityPath,
          harness.sourceDomainPath,
        ]);

        harness.expectNoWrites();
      },
    );
  });
});

/* =========================================================
   Optimistic concurrency
========================================================= */

describe("category movement optimistic concurrency", () => {
  describe.each([
    DESTINATION_DOMAIN_ID,
    SOURCE_DOMAIN_ID,
  ])("destination %s", (domainId) => {
    it.each([2, 3, 10, 100])(
      "rejects mismatched expected version %i",
      async (expectedVersion) => {
        const harness = createHarness({
          payload: {
            domainId,
            expectedVersion,
          },
        });

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });

        expect(harness.readPaths()).toEqual([
          harness.entityPath,
        ]);

        harness.expectNoWrites();
      },
    );

    it("rejects an outdated version after a previous update", async () => {
      const harness = createHarness({
        payload: {
          domainId,
          expectedVersion: 1,
        },
      });

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          version: 2,
          updatedAt: UPDATED_AT,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(harness.readPaths()).toEqual([
        harness.entityPath,
      ]);

      harness.expectNoWrites();
    });
  });

  it("increments the authoritative current version", async () => {
    const harness = createHarness({
      payload: {
        expectedVersion: 7,
      },
    });

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        version: 7,
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toEqual({
      entityId: ENTITY_ID,
      version: 8,
      changed: true,
    });

    expect(harness.set).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.entityPath,
      }),
      expect.objectContaining({
        version: 8,
        domainId: DESTINATION_DOMAIN_ID,
      }),
    );
  });

  it("preserves the authoritative version during a no-op", async () => {
    const harness = createHarness({
      payload: {
        domainId: SOURCE_DOMAIN_ID,
        expectedVersion: 7,
      },
    });

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        version: 7,
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toEqual({
      entityId: ENTITY_ID,
      version: 7,
      changed: false,
    });

    harness.expectNoWrites();
  });

  it("rejects a movement timestamp preceding the previous update", async () => {
    const harness = createHarness({
      timestamp: CREATED_AT,
    });

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        updatedAt: UPDATED_AT,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();
  });

  it("allows consecutive movements with equal server timestamps", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        updatedAt: UPDATED_AT,
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });
  });
});

/* =========================================================
   Destination hierarchy validation
========================================================= */

describe("category movement destination validation", () => {
  it("rejects a missing destination domain", async () => {
    const harness = createHarness();

    harness.documents.delete(
      harness.destinationDomainPath,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(harness.readPaths()).toEqual([
      harness.entityPath,
      harness.sourceDomainPath,
      harness.destinationDomainPath,
    ]);

    harness.expectNoWrites();
  });

  it("rejects an archived destination domain", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.destinationDomainPath,
      {
        ...harness.destinationDomain.document,
        archivedAt: CREATED_AT,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    expect(harness.readPaths()).toEqual([
      harness.entityPath,
      harness.sourceDomainPath,
      harness.destinationDomainPath,
    ]);

    harness.expectNoWrites();
  });

  it.each([
    { id: "incorrect-domain" },
    { userId: "incorrect-user" },
    { kind: "category" },
    { kind: "subcategory" },
    { kind: "tag" },
    { schemaVersion: 999 },
    { version: 0 },
    { version: -1 },
    { version: 1.5 },
    { name: "" },
    { normalizedName: "incorrect-name" },
    { order: -1 },
    { order: 1.5 },
    { createdAt: "invalid" },
    { updatedAt: "invalid" },
    {
      updatedAt: "2026-12-12T12:00:00.000Z",
    },
    {
      archivedAt: "2026-12-16T12:00:00.000Z",
    },
    { color: "invalid-color" },
    { unexpectedField: true },
  ])(
    "rejects corrupted destination domain %j",
    async (changes) => {
      const harness = createHarness();

      harness.documents.set(
        harness.destinationDomainPath,
        {
          ...harness.destinationDomain.document,
          ...changes,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toEqual([
        harness.entityPath,
        harness.sourceDomainPath,
        harness.destinationDomainPath,
      ]);

      harness.expectNoWrites();
    },
  );

  it("does not inspect reservations when the destination is missing", async () => {
    const harness = createHarness();

    harness.documents.delete(
      harness.destinationDomainPath,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(harness.readPaths()).not.toContain(
      harness.sourceReservationPath,
    );

    expect(harness.readPaths()).not.toContain(
      harness.destinationReservationPath,
    );

    harness.expectNoWrites();
  });

  it("does not inspect reservations when the destination is archived", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.destinationDomainPath,
      {
        ...harness.destinationDomain.document,
        archivedAt: CREATED_AT,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    expect(harness.readPaths()).not.toContain(
      harness.sourceReservationPath,
    );

    expect(harness.readPaths()).not.toContain(
      harness.destinationReservationPath,
    );

    harness.expectNoWrites();
  });

  it("does not require an unrelated destination during a same-parent movement", async () => {
    const harness = createHarness({
      payload: {
        domainId: SOURCE_DOMAIN_ID,
      },
    });

    harness.documents.delete(
      harness.destinationDomainPath,
    );

    await expect(
      harness.execute(),
    ).resolves.toEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: false,
    });

    expect(harness.readPaths()).not.toContain(
      harness.destinationDomainPath,
    );

    harness.expectNoWrites();
  });

  it("does not inspect an unrelated corrupted domain during a no-op", async () => {
    const harness = createHarness({
      payload: {
        domainId: SOURCE_DOMAIN_ID,
      },
    });

    harness.documents.set(
      harness.destinationDomainPath,
      {
        invalid: true,
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: false,
    });

    expect(harness.readPaths()).not.toContain(
      harness.destinationDomainPath,
    );

    harness.expectNoWrites();
  });

  it("does not rewrite either domain during a successful movement", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.set.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toEqual([
      harness.entityPath,
    ]);

    expect(harness.update).not.toHaveBeenCalled();
  });

  it("does not require the destination domain version to match the category version", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.destinationDomainPath,
      {
        ...harness.destinationDomain.document,
        version: 17,
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });
  });

  it("does not require the source domain version to match the category version", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.sourceDomainPath,
      {
        ...harness.sourceDomain.document,
        version: 23,
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });
  });
});

/* =========================================================
   Maximum-version boundaries
========================================================= */

describe("category movement version limits", () => {
  const maximumVersion =
    GROWTH_VALIDATION_LIMITS.maximumVersion;

  it("allows movement to the maximum supported version", async () => {
    const harness = createHarness({
      payload: {
        expectedVersion: maximumVersion - 1,
      },
    });

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        version: maximumVersion - 1,
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toEqual({
      entityId: ENTITY_ID,
      version: maximumVersion,
      changed: true,
    });

    expect(harness.set).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.entityPath,
      }),
      expect.objectContaining({
        version: maximumVersion,
        domainId: DESTINATION_DOMAIN_ID,
      }),
    );
  });

  it("rejects changed-parent movement at the maximum version", async () => {
    const harness = createHarness({
      payload: {
        expectedVersion: maximumVersion,
      },
    });

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        version: maximumVersion,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "LIMIT_EXCEEDED",
    });

    expect(harness.readPaths()).not.toContain(
      harness.sourceReservationPath,
    );

    expect(harness.readPaths()).not.toContain(
      harness.destinationReservationPath,
    );

    harness.expectNoWrites();
  });

  it("allows a same-parent movement at the maximum version", async () => {
    const harness = createHarness({
      payload: {
        domainId: SOURCE_DOMAIN_ID,
        expectedVersion: maximumVersion,
      },
    });

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        version: maximumVersion,
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toEqual({
      entityId: ENTITY_ID,
      version: maximumVersion,
      changed: false,
    });

    expect(harness.readPaths()).toEqual([
      harness.entityPath,
      harness.sourceDomainPath,
      harness.sourceReservationPath,
    ]);

    harness.expectNoWrites();
  });

  it("rejects a stale expected version at the maximum version", async () => {
    const harness = createHarness({
      payload: {
        expectedVersion: maximumVersion - 1,
      },
    });

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        version: maximumVersion,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    expect(harness.readPaths()).toEqual([
      harness.entityPath,
    ]);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Source reservation integrity
========================================================= */

describe("category movement source reservation integrity", () => {
  describe.each([
    DESTINATION_DOMAIN_ID,
    SOURCE_DOMAIN_ID,
  ])("destination %s", (domainId) => {
    it("rejects a missing source reservation", async () => {
      const harness = createHarness({
        payload: { domainId },
      });

      harness.documents.delete(
        harness.sourceReservationPath,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).not.toContain(
        harness.destinationReservationPath,
      );

      harness.expectNoWrites();
    });

    it.each([
      { id: "incorrect-reservation" },
      { userId: "incorrect-user" },
      { entityId: "incorrect-category" },
      { normalizedName: "incorrect-name" },
      { normalizedName: "" },
      { scope: null },
      { scope: {} },
      { scope: "incorrect-scope" },
      { createdAt: "invalid" },
      { createdAt: null },
      { unexpectedField: true },
    ])(
      "rejects corrupted source reservation %j",
      async (changes) => {
        const harness = createHarness({
          payload: { domainId },
        });

        harness.documents.set(
          harness.sourceReservationPath,
          {
            ...harness.sourceReservation,
            ...changes,
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.readPaths()).not.toContain(
          harness.destinationReservationPath,
        );

        harness.expectNoWrites();
      },
    );

    it("rejects a source reservation with a destination scope", async () => {
      const harness = createHarness({
        payload: { domainId },
      });

      harness.documents.set(
        harness.sourceReservationPath,
        {
          ...harness.sourceReservation,
          scope: harness.destinationIdentity.scope,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();
    });

    it.each([
      "id",
      "userId",
      "entityId",
      "scope",
      "normalizedName",
      "createdAt",
    ])(
      "rejects a source reservation missing %s",
      async (field) => {
        const harness = createHarness({
          payload: { domainId },
        });

        const document: Record<string, unknown> = {
          ...harness.sourceReservation,
        };

        delete document[field];

        harness.documents.set(
          harness.sourceReservationPath,
          document,
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        harness.expectNoWrites();
      },
    );
  });
});

/* =========================================================
   Destination reservation fixtures
========================================================= */

function installDestinationReservation(
  harness: ReturnType<typeof createHarness>,
  holderId = "category-existing",
) {
  const holder = createGrowthCategoryCandidate(
    {
      userId: USER_ID,
      generatedEntityId: holderId,
      timestamp: CREATED_AT,
    },
    {
      domainId: DESTINATION_DOMAIN_ID,
      name: harness.stored.entity.name,
      order: 0,
    },
  );

  const holderPath =
    `${COLLECTIONS.USERS}/${USER_ID}/${COLLECTIONS.GROWTH_CATEGORIES}/${holderId}`;

  const reservation = {
    id: harness.destinationReservationId,
    userId: USER_ID,
    entityId: holderId,
    scope: harness.destinationIdentity.scope,
    normalizedName:
      harness.destinationIdentity.normalizedName,
    createdAt: CREATED_AT,
  };

  harness.documents.set(
    holderPath,
    structuredClone(holder.document),
  );

  harness.documents.set(
    harness.destinationReservationPath,
    structuredClone(reservation),
  );

  return {
    holder,
    holderPath,
    reservation,
  };
}

/* =========================================================
   Destination reservation integrity
========================================================= */

describe("category movement destination reservation integrity", () => {
  it("rejects an occupied destination name", async () => {
    const harness = createHarness();

    const existing =
      installDestinationReservation(harness);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.readPaths()).toContain(
      harness.destinationReservationPath,
    );

    expect(harness.readPaths()).toContain(
      existing.holderPath,
    );

    harness.expectNoWrites();
  });

  it("rejects a destination reservation whose holder is missing", async () => {
    const harness = createHarness();

    const existing =
      installDestinationReservation(harness);

    harness.documents.delete(
      existing.holderPath,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();
  });

  it("rejects a destination reservation incorrectly held by the moving category", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.destinationReservationPath,
      {
        id: harness.destinationReservationId,
        userId: USER_ID,
        entityId: ENTITY_ID,
        scope: harness.destinationIdentity.scope,
        normalizedName:
          harness.destinationIdentity.normalizedName,
        createdAt: CREATED_AT,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();
  });

  it.each([
    { id: "incorrect-reservation" },
    { userId: "incorrect-user" },
    { entityId: "" },
    { entityId: "invalid/holder" },
    { normalizedName: "incorrect-name" },
    { normalizedName: "" },
    { scope: null },
    { scope: {} },
    { scope: "incorrect-scope" },
    { createdAt: "invalid" },
    { createdAt: null },
    { unexpectedField: true },
  ])(
    "rejects corrupted destination reservation %j",
    async (changes) => {
      const harness = createHarness();

      const existing =
        installDestinationReservation(harness);

      harness.documents.set(
        harness.destinationReservationPath,
        {
          ...existing.reservation,
          ...changes,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();
    },
  );

  it("rejects a destination reservation with the original scope", async () => {
    const harness = createHarness();

    const existing =
      installDestinationReservation(harness);

    harness.documents.set(
      harness.destinationReservationPath,
      {
        ...existing.reservation,
        scope: harness.sourceIdentity.scope,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();
  });

  it.each([
    { id: "incorrect-holder" },
    { userId: "incorrect-user" },
    { kind: "domain" },
    { kind: "subcategory" },
    { domainId: SOURCE_DOMAIN_ID },
    {
      name: "Different category",
      normalizedName: "different category",
    },
    { normalizedName: "incorrect-name" },
    { schemaVersion: 999 },
    { version: 0 },
    { order: -1 },
    { createdAt: "invalid" },
    { updatedAt: "invalid" },
    { unexpectedField: true },
  ])(
    "rejects corrupted destination holder %j",
    async (changes) => {
      const harness = createHarness();

      const existing =
        installDestinationReservation(harness);

      harness.documents.set(
        existing.holderPath,
        {
          ...existing.holder.document,
          ...changes,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();
    },
  );

  it("does not inspect an occupied unrelated destination during a no-op", async () => {
    const harness = createHarness({
      payload: {
        domainId: SOURCE_DOMAIN_ID,
      },
    });

    const existing =
      installDestinationReservation(harness);

    await expect(
      harness.execute(),
    ).resolves.toEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: false,
    });

    expect(harness.readPaths()).not.toContain(
      harness.destinationReservationPath,
    );

    expect(harness.readPaths()).not.toContain(
      existing.holderPath,
    );

    harness.expectNoWrites();
  });

  it("does not inspect a corrupted unrelated destination reservation during a no-op", async () => {
    const harness = createHarness({
      payload: {
        domainId: SOURCE_DOMAIN_ID,
      },
    });

    harness.documents.set(
      harness.destinationReservationPath,
      {
        invalid: true,
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: false,
    });

    expect(harness.readPaths()).not.toContain(
      harness.destinationReservationPath,
    );

    harness.expectNoWrites();
  });

  it("preserves all authoritative documents after a naming conflict", async () => {
    const harness = createHarness();

    installDestinationReservation(harness);

    const before =
      structuredClone(harness.documents);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.documents).toEqual(before);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Infrastructure failure propagation
========================================================= */

describe("category movement infrastructure failures", () => {
  it.each([0, 1, 2, 3, 4])(
    "propagates failure during authoritative read %i",
    async (failureIndex) => {
      const harness = createHarness();

      const failure = new Error(
        "Firestore read failure",
      );

      const original =
        harness.get.getMockImplementation()!;

      let readIndex = 0;

      harness.get.mockImplementation(
        async (ref) => {
          if (readIndex++ === failureIndex) {
            throw failure;
          }

          return original(ref);
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.get).toHaveBeenCalledTimes(
        failureIndex + 1,
      );

      harness.expectNoWrites();
    },
  );

  it.each([0, 1, 2])(
    "propagates same-parent read failure %i",
    async (failureIndex) => {
      const harness = createHarness({
        payload: {
          domainId: SOURCE_DOMAIN_ID,
        },
      });

      const failure = new Error(
        "Firestore no-op read failure",
      );

      const original =
        harness.get.getMockImplementation()!;

      let readIndex = 0;

      harness.get.mockImplementation(
        async (ref) => {
          if (readIndex++ === failureIndex) {
            throw failure;
          }

          return original(ref);
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.get).toHaveBeenCalledTimes(
        failureIndex + 1,
      );

      harness.expectNoWrites();
    },
  );

  it("propagates a destination reservation creation failure", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Reservation creation failure",
    );

    harness.create.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.get).toHaveBeenCalledTimes(5);
    expect(harness.create).toHaveBeenCalledTimes(1);

    expect(harness.remove).not.toHaveBeenCalled();
    expect(harness.set).not.toHaveBeenCalled();
    expect(harness.update).not.toHaveBeenCalled();
  });

  it("propagates a source reservation release failure", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Reservation release failure",
    );

    harness.remove.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.get).toHaveBeenCalledTimes(5);
    expect(harness.create).toHaveBeenCalledTimes(1);
    expect(harness.remove).toHaveBeenCalledTimes(1);

    expect(harness.set).not.toHaveBeenCalled();
    expect(harness.update).not.toHaveBeenCalled();
  });

  it("propagates a category persistence failure", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Category persistence failure",
    );

    harness.set.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.get).toHaveBeenCalledTimes(5);
    expect(harness.create).toHaveBeenCalledTimes(1);
    expect(harness.remove).toHaveBeenCalledTimes(1);
    expect(harness.set).toHaveBeenCalledTimes(1);

    expect(harness.update).not.toHaveBeenCalled();
  });

  it("propagates a destination holder read failure", async () => {
    const harness = createHarness();

    const existing =
      installDestinationReservation(harness);

    const failure = new Error(
      "Reservation holder read failure",
    );

    const original =
      harness.get.getMockImplementation()!;

    harness.get.mockImplementation(
      async (ref) => {
        if (ref.path === existing.holderPath) {
          throw failure;
        }

        return original(ref);
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Deterministic movement execution
========================================================= */

describe("category movement determinism", () => {
  it.each([
    DESTINATION_DOMAIN_ID,
    SOURCE_DOMAIN_ID,
  ])(
    "produces equivalent results for destination %s",
    async (domainId) => {
      const first = createHarness({
        payload: { domainId },
      });

      const second = createHarness({
        payload: { domainId },
      });

      const firstResult =
        await first.execute();

      const secondResult =
        await second.execute();

      expect(firstResult).toEqual(secondResult);

      expect(first.events).toEqual(second.events);

      expect(first.readPaths()).toEqual(
        second.readPaths(),
      );

      expect(
        first.create.mock.calls.map(
          ([ref, document]) => ({
            path: ref.path,
            document,
          }),
        ),
      ).toEqual(
        second.create.mock.calls.map(
          ([ref, document]) => ({
            path: ref.path,
            document,
          }),
        ),
      );

      expect(
        first.set.mock.calls.map(
          ([ref, document]) => ({
            path: ref.path,
            document,
          }),
        ),
      ).toEqual(
        second.set.mock.calls.map(
          ([ref, document]) => ({
            path: ref.path,
            document,
          }),
        ),
      );

      expect(
        first.remove.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toEqual(
        second.remove.mock.calls.map(
          ([ref]) => ref.path,
        ),
      );
    },
  );

  it("uses the supplied server timestamp for every changed document", async () => {
    const timestamp =
      "2026-12-15T18:30:45.123Z";

    const harness = createHarness({
      timestamp,
    });

    await harness.execute();

    expect(harness.set).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.entityPath,
      }),
      expect.objectContaining({
        updatedAt: timestamp,
        createdAt: CREATED_AT,
      }),
    );

    expect(harness.create).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.destinationReservationPath,
      }),
      expect.objectContaining({
        createdAt: timestamp,
      }),
    );
  });

  it("preserves zero ordering during movement", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        order: 0,
      },
    );

    await harness.execute();

    expect(harness.set).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.entityPath,
      }),
      expect.objectContaining({
        order: 0,
      }),
    );
  });

  it("preserves maximum safe ordering during movement", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        order: Number.MAX_SAFE_INTEGER,
      },
    );

    await harness.execute();

    expect(harness.set).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.entityPath,
      }),
      expect.objectContaining({
        order: Number.MAX_SAFE_INTEGER,
      }),
    );
  });

  it("preserves absent optional presentation fields", async () => {
    const harness = createHarness();

    const document: Record<string, unknown> = {
      ...harness.stored.document,
    };

    delete document.description;
    delete document.color;
    delete document.icon;

    harness.documents.set(
      harness.entityPath,
      document,
    );

    await harness.execute();

    const written =
      harness.set.mock.calls[0]?.[1];

    expect(written).toEqual({
      ...document,
      domainId: DESTINATION_DOMAIN_ID,
      version: 2,
      updatedAt: UPDATED_AT,
    });

    expect(written).not.toHaveProperty("description");
    expect(written).not.toHaveProperty("color");
    expect(written).not.toHaveProperty("icon");
  });

  it("does not mutate the supplied request payload", async () => {
    const harness = createHarness();

    const before =
      structuredClone(harness.context.request);

    Object.freeze(
      harness.context.request.payload,
    );

    Object.freeze(
      harness.context.request,
    );

    await harness.execute();

    expect(
      harness.context.request,
    ).toEqual(before);
  });

  it("preserves unrelated documents during movement", async () => {
    const harness = createHarness();

    const unrelatedPath =
      `${COLLECTIONS.USERS}/${USER_ID}/${COLLECTIONS.GROWTH_CATEGORIES}/unrelated-category`;

    const unrelatedDocument = {
      ...harness.stored.document,
      id: "unrelated-category",
    };

    harness.documents.set(
      unrelatedPath,
      unrelatedDocument,
    );

    await harness.execute();

    expect(harness.readPaths()).not.toContain(
      unrelatedPath,
    );

    expect(
      harness.set.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).not.toContain(unrelatedPath);

    expect(
      harness.remove.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).not.toContain(unrelatedPath);

    expect(
      harness.documents.get(unrelatedPath),
    ).toEqual(unrelatedDocument);
  });
});

/* =========================================================
   Archived reservation holder lifecycle policy
========================================================= */

describe("category movement archived reservation holders", () => {
  it.each([1, 2, 5, 25])(
    "rejects a name held by an archived category at version %i",
    async (version) => {
      const harness = createHarness();

      const existing =
        installDestinationReservation(harness);

      harness.documents.set(
        existing.holderPath,
        {
          ...existing.holder.document,
          version,
          archivedAt: CREATED_AT,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        message:
          "This name is already in use within the selected organization scope.",
      });

      expect(harness.readPaths()).toContain(
        existing.holderPath,
      );

      harness.expectNoWrites();
    },
  );

  it("preserves the archived holder and both reservations after rejection", async () => {
    const harness = createHarness();

    const existing =
      installDestinationReservation(harness);

    harness.documents.set(
      existing.holderPath,
      {
        ...existing.holder.document,
        archivedAt: CREATED_AT,
      },
    );

    const before =
      structuredClone(harness.documents);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.documents).toEqual(before);

    harness.expectNoWrites();
  });

  it.each([
    { userId: "incorrect-user" },
    { id: "incorrect-holder" },
    { domainId: SOURCE_DOMAIN_ID },
    { normalizedName: "incorrect-name" },
    { archivedAt: "invalid" },
    {
      archivedAt: "2026-12-16T12:00:00.000Z",
    },
  ])(
    "rejects corrupted archived holder %j",
    async (changes) => {
      const harness = createHarness();

      const existing =
        installDestinationReservation(harness);

      harness.documents.set(
        existing.holderPath,
        {
          ...existing.holder.document,
          archivedAt: CREATED_AT,
          ...changes,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();
    },
  );

  it("does not inspect an unrelated archived holder during a no-op", async () => {
    const harness = createHarness({
      payload: {
        domainId: SOURCE_DOMAIN_ID,
      },
    });

    const existing =
      installDestinationReservation(harness);

    harness.documents.set(
      existing.holderPath,
      {
        ...existing.holder.document,
        archivedAt: CREATED_AT,
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: false,
    });

    expect(harness.readPaths()).not.toContain(
      existing.holderPath,
    );

    expect(harness.readPaths()).not.toContain(
      harness.destinationReservationPath,
    );

    harness.expectNoWrites();
  });
});

/* =========================================================
   Authoritative error precedence
========================================================= */

describe("category movement error precedence", () => {
  it.each([
    SOURCE_DOMAIN_ID,
    DESTINATION_DOMAIN_ID,
  ])(
    "prioritizes version conflict over target archival for destination %s",
    async (domainId) => {
      const harness = createHarness({
        payload: {
          domainId,
          expectedVersion: 1,
        },
      });

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          version: 2,
          archivedAt: CREATED_AT,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(harness.readPaths()).toEqual([
        harness.entityPath,
      ]);

      harness.expectNoWrites();
    },
  );

  it("prioritizes target integrity over archival availability", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        userId: "incorrect-user",
        archivedAt: CREATED_AT,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.readPaths()).toEqual([
      harness.entityPath,
    ]);

    harness.expectNoWrites();
  });

  it("prioritizes source hierarchy failure over destination availability", async () => {
    const harness = createHarness();

    harness.documents.delete(
      harness.sourceDomainPath,
    );

    harness.documents.delete(
      harness.destinationDomainPath,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.readPaths()).toEqual([
      harness.entityPath,
      harness.sourceDomainPath,
    ]);

    harness.expectNoWrites();
  });

  it("prioritizes source reservation integrity over destination naming conflict", async () => {
    const harness = createHarness();

    installDestinationReservation(harness);

    harness.documents.delete(
      harness.sourceReservationPath,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.readPaths()).not.toContain(
      harness.destinationReservationPath,
    );

    harness.expectNoWrites();
  });
});
