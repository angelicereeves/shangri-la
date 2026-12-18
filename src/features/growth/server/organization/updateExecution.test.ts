import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import type {
  DocumentReference,
  Firestore,
  Transaction,
} from "firebase-admin/firestore";

import { COLLECTIONS } from "@/config/database";

import {
  createGrowthDomainCandidate,
  createGrowthCategoryCandidate,
  createGrowthSubcategoryCandidate,
  createGrowthTagCandidate,
} from "./entityConstruction";

import {
  prepareGrowthDomainUpdate,
  prepareGrowthCategoryUpdate,
  prepareGrowthSubcategoryUpdate,
  prepareGrowthTagUpdate,
} from "./updatePreparation";

import {
  deriveGrowthEntityReservationIdentity,
  type GrowthReservationIdentityEntity,
} from "./entityReservationIdentity";

import {
  deriveGrowthOrganizationNameReservationId,
} from "./nameReservationIdentity";

import {
  prepareGrowthReservationTransition,
} from "./nameReservationPreparation";

import {
  executeGrowthOrganizationUpdate,
  type GrowthUpdateExecutionContext,
  type GrowthPreparedUpdate,
} from "./updateExecution";

/* =========================================================
   Shared constants
========================================================= */

const USER_ID = "user-1";
const ENTITY_ID = "entity-1";

const CREATED_AT =
  "2026-12-13T12:00:00.000Z";

const UPDATED_AT =
  "2026-12-15T12:00:00.000Z";

const creationContext = Object.freeze({
  userId: USER_ID,
  generatedEntityId: ENTITY_ID,
  timestamp: CREATED_AT,
});

const updateContext = Object.freeze({
  userId: USER_ID,
  documentId: ENTITY_ID,
  expectedVersion: 1,
  timestamp: UPDATED_AT,
});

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
   Stored organization fixtures
========================================================= */

const domain = createGrowthDomainCandidate(
  creationContext,
  {
    name: "Development",
    description: "Original description",
    color: "#123456",
    order: 0,
  },
).entity;

const category = createGrowthCategoryCandidate(
  creationContext,
  {
    name: "Programming",
    description: "Original description",
    color: "#123456",
    domainId: "domain-1",
    order: 0,
  },
).entity;

const subcategory = createGrowthSubcategoryCandidate(
  creationContext,
  {
    name: "TypeScript",
    description: "Original description",
    color: "#123456",
    categoryId: "category-1",
    order: 0,
  },
).entity;

const tag = createGrowthTagCandidate(
  creationContext,
  {
    name: "Learning",
    description: "Original description",
    color: "#123456",
  },
).entity;

const fixtures = [
  {
    kind: "domain",
    entity: domain,
    collectionName: COLLECTIONS.GROWTH_DOMAINS,
  },
  {
    kind: "category",
    entity: category,
    collectionName: COLLECTIONS.GROWTH_CATEGORIES,
  },
  {
    kind: "subcategory",
    entity: subcategory,
    collectionName: COLLECTIONS.GROWTH_CATEGORIES,
  },
  {
    kind: "tag",
    entity: tag,
    collectionName: COLLECTIONS.GROWTH_TAGS,
  },
] as const satisfies readonly (
  GrowthReservationIdentityEntity & {
    readonly collectionName: string;
  }
)[];

type FixtureDefinition =
  (typeof fixtures)[number];

/* =========================================================
   Candidate preparation
========================================================= */

function applyFixtureChanges<Entity extends object>(
  stored: Entity,
  changes: Record<string, unknown>,
): Entity {
  const candidate = {
    ...stored,
    ...changes,
  };

  for (const [field, value] of Object.entries(changes)) {
    if (value === undefined) {
      Reflect.deleteProperty(candidate, field);
    }
  }

  return candidate;
}

function prepareUpdate(
  definition: FixtureDefinition,
  changes: Record<string, unknown>,
  changed: boolean,
): GrowthPreparedUpdate {
  switch (definition.kind) {
    case "domain": {
      const stored = structuredClone(
        definition.entity,
      );

      return {
        kind: "domain",
        stored,
        prepared: prepareGrowthDomainUpdate(
          updateContext,
          {
            stored,
            candidate: applyFixtureChanges(
              stored,
              changes,
            ),
            changed,
          },
        ),
      };
    }

    case "category": {
      const stored = structuredClone(
        definition.entity,
      );

      return {
        kind: "category",
        stored,
        prepared: prepareGrowthCategoryUpdate(
          updateContext,
          {
            stored,
            candidate: applyFixtureChanges(
              stored,
              changes,
            ),
            changed,
          },
        ),
      };
    }

    case "subcategory": {
      const stored = structuredClone(
        definition.entity,
      );

      return {
        kind: "subcategory",
        stored,
        prepared: prepareGrowthSubcategoryUpdate(
          updateContext,
          {
            stored,
            candidate: applyFixtureChanges(
              stored,
              changes,
            ),
            changed,
          },
        ),
      };
    }

    case "tag": {
      const stored = structuredClone(
        definition.entity,
      );

      return {
        kind: "tag",
        stored,
        prepared: prepareGrowthTagUpdate(
          updateContext,
          {
            stored,
            candidate: applyFixtureChanges(
              stored,
              changes,
            ),
            changed,
          },
        ),
      };
    }
  }
}

function destinationIdentity(
  update: GrowthPreparedUpdate,
): GrowthReservationIdentityEntity {
  switch (update.kind) {
    case "domain":
      return {
        kind: "domain",
        entity: update.prepared.entity,
      };

    case "category":
      return {
        kind: "category",
        entity: update.prepared.entity,
      };

    case "subcategory":
      return {
        kind: "subcategory",
        entity: update.prepared.entity,
      };

    case "tag":
      return {
        kind: "tag",
        entity: update.prepared.entity,
      };
  }
}

/* =========================================================
   Transaction fixtures
========================================================= */

async function createFixture(
  definition: FixtureDefinition,
  changes: Record<string, unknown> = {
    description: "Updated description",
  },
  changed = true,
) {
  const database = {
    collection,
    doc: reference,
  } as unknown as Firestore;

  const get = vi.fn();
  const create = vi.fn();
  const set = vi.fn();
  const updateDocument = vi.fn();
  const remove = vi.fn();

  const transaction = {
    get,
    create,
    set,
    update: updateDocument,
    delete: remove,
  } as unknown as Transaction;

  const context: GrowthUpdateExecutionContext = {
    ...updateContext,
    database,
    transaction,
  };

  const update = prepareUpdate(
    definition,
    changes,
    changed,
  );

  const sourceIdentity =
    deriveGrowthEntityReservationIdentity(
      definition,
    );

  const sourceId =
    deriveGrowthOrganizationNameReservationId(
      sourceIdentity,
    );

  const sourcePath =
    `users/${USER_ID}/growthUniqueKeys/${sourceId}`;

  const sourceReservation = {
    id: sourceId,
    userId: USER_ID,
    entityId: ENTITY_ID,
    scope: sourceIdentity.scope,
    normalizedName: sourceIdentity.normalizedName,
    createdAt: CREATED_AT,
  };

  get.mockImplementationOnce(
    async (ref: DocumentReference) => {
      expect(ref.id).toBe(sourceId);
      expect(ref.path).toBe(sourcePath);

      return {
        id: sourceId,
        exists: true,
        ref,
        data: () =>
          structuredClone(sourceReservation),
      };
    },
  );

  const destination = destinationIdentity(update);

  const destinationReservationIdentity =
    deriveGrowthEntityReservationIdentity(
      destination,
    );

  const destinationId =
    deriveGrowthOrganizationNameReservationId(
      destinationReservationIdentity,
    );

  const destinationPath =
    `users/${USER_ID}/growthUniqueKeys/${destinationId}`;

  if (destinationId !== sourceId) {
    get.mockImplementationOnce(
      async (ref: DocumentReference) => {
        expect(ref.id).toBe(destinationId);
        expect(ref.path).toBe(destinationPath);

        return {
          id: destinationId,
          exists: false,
          ref,
          data: () => undefined,
        };
      },
    );
  }

  const reservation =
    await prepareGrowthReservationTransition(
      context,
      definition,
      destination,
    );

  const input = {
    update,
    reservation,
  };

  const entityPath =
    `users/${USER_ID}/${definition.collectionName}/${ENTITY_ID}`;

  function expectNoWrites(): void {
    expect(create).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(updateDocument).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  }

  function execute(): void {
    executeGrowthOrganizationUpdate(
      context,
      input,
    );
  }

  return {
    context,
    input,
    entityPath,
    sourceId,
    sourcePath,
    sourceReservation,
    destinationId,
    destinationPath,
    get,
    create,
    set,
    updateDocument,
    remove,
    expectNoWrites,
    execute,
  };
}

/* =========================================================
   Successful non-identity updates
========================================================= */

describe.each(fixtures)(
  "$kind successful update execution",
  (definition) => {
    it("prepares without staging writes", async () => {
      const fixture = await createFixture(definition);

      expect(fixture.get).toHaveBeenCalledTimes(1);

      fixture.expectNoWrites();
    });

    it("stages exactly one entity replacement", async () => {
      const fixture = await createFixture(definition);

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledTimes(1);
    });

    it("routes the updated entity to the correct collection", async () => {
      const fixture = await createFixture(definition);

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledWith(
        expect.objectContaining({
          id: ENTITY_ID,
          path: fixture.entityPath,
        }),
        fixture.input.update.prepared.document,
      );
    });

    it("uses full replacement without merge options", async () => {
      const fixture = await createFixture(definition);

      fixture.execute();

      expect(fixture.set.mock.calls[0]).toHaveLength(2);
    });

    it("persists the updated description", async () => {
      const fixture = await createFixture(definition);

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledWith(
        expect.objectContaining({
          path: fixture.entityPath,
        }),
        expect.objectContaining({
          description: "Updated description",
        }),
      );
    });

    it("advances the entity version exactly once", async () => {
      const fixture = await createFixture(definition);

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          version: 2,
        }),
      );
    });

    it("preserves immutable creation metadata", async () => {
      const fixture = await createFixture(definition);

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          id: ENTITY_ID,
          userId: USER_ID,
          createdAt: CREATED_AT,
          schemaVersion:
            definition.entity.schemaVersion,
        }),
      );
    });

    it("uses the trusted update timestamp", async () => {
      const fixture = await createFixture(definition);

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          updatedAt: UPDATED_AT,
        }),
      );
    });

    it("preserves the existing name reservation", async () => {
      const fixture = await createFixture(definition);

      fixture.execute();

      expect(fixture.create).not.toHaveBeenCalled();
      expect(fixture.remove).not.toHaveBeenCalled();
    });

    it("does not use partial document updates", async () => {
      const fixture = await createFixture(definition);

      fixture.execute();

      expect(
        fixture.updateDocument,
      ).not.toHaveBeenCalled();
    });

    it("performs no additional reads during execution", async () => {
      const fixture = await createFixture(definition);

      fixture.get.mockClear();

      fixture.execute();

      expect(fixture.get).not.toHaveBeenCalled();
    });

    it("completes preparation reads before writes", async () => {
      const fixture = await createFixture(definition);

      fixture.execute();

      expect(
        fixture.get.mock.invocationCallOrder[0],
      ).toBeLessThan(
        fixture.set.mock.invocationCallOrder[0],
      );
    });

    it("does not mutate the stored or prepared entity", async () => {
      const fixture = await createFixture(definition);

      const original = structuredClone(
        fixture.input.update,
      );

      fixture.execute();

      expect(fixture.input.update).toEqual(original);
    });

    it("supports color updates without reservation changes", async () => {
      const fixture = await createFixture(
        definition,
        {
          color: "#654321",
        },
      );

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          color: "#654321",
        }),
      );

      expect(fixture.create).not.toHaveBeenCalled();
      expect(fixture.remove).not.toHaveBeenCalled();
    });
  },
);

/* =========================================================
   Unchanged mutation execution
========================================================= */

describe.each(fixtures)(
  "$kind unchanged update execution",
  (definition) => {
    it("verifies the existing reservation during preparation", async () => {
      const fixture = await createFixture(
        definition,
        {},
        false,
      );

      expect(fixture.get).toHaveBeenCalledTimes(1);

      expect(
        fixture.input.reservation.changed,
      ).toBe(false);

      expect(
        fixture.input.reservation.source,
      ).toBe(
        fixture.input.reservation.destination,
      );

      fixture.expectNoWrites();
    });

    it("stages no writes", async () => {
      const fixture = await createFixture(
        definition,
        {},
        false,
      );

      fixture.execute();

      fixture.expectNoWrites();
    });

    it("preserves the entity version", async () => {
      const fixture = await createFixture(
        definition,
        {},
        false,
      );

      fixture.execute();

      expect(
        fixture.input.update.prepared.entity.version,
      ).toBe(1);
    });

    it("preserves the original timestamps", async () => {
      const fixture = await createFixture(
        definition,
        {},
        false,
      );

      fixture.execute();

      expect(
        fixture.input.update.prepared.entity,
      ).toMatchObject({
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      });
    });

    it("does not produce a replacement document", async () => {
      const fixture = await createFixture(
        definition,
        {},
        false,
      );

      expect(
        fixture.input.update.prepared.document,
      ).toBeNull();

      fixture.execute();

      fixture.expectNoWrites();
    });

    it("performs no additional execution reads", async () => {
      const fixture = await createFixture(
        definition,
        {},
        false,
      );

      fixture.get.mockClear();

      fixture.execute();

      expect(fixture.get).not.toHaveBeenCalled();
    });
  },
);

/* =========================================================
   Canonical rename execution
========================================================= */

describe.each(fixtures)(
  "$kind canonical rename execution",
  (definition) => {
    const rename = {
      name: "Renamed Entity",
      normalizedName: "renamed entity",
    };

    it("prepares both reservation identities before writing", async () => {
      const fixture = await createFixture(
        definition,
        rename,
      );

      expect(fixture.get).toHaveBeenCalledTimes(2);

      expect(
        fixture.input.reservation.changed,
      ).toBe(true);

      expect(fixture.destinationId).not.toBe(
        fixture.sourceId,
      );

      fixture.expectNoWrites();
    });

    it("creates exactly one destination reservation", async () => {
      const fixture = await createFixture(
        definition,
        rename,
      );

      fixture.execute();

      expect(fixture.create).toHaveBeenCalledTimes(1);

      expect(fixture.create).toHaveBeenCalledWith(
        expect.objectContaining({
          id: fixture.destinationId,
          path: fixture.destinationPath,
        }),
        {
          id: fixture.destinationId,
          userId: USER_ID,
          entityId: ENTITY_ID,
          scope:
            fixture.input.reservation.destination.identity.scope,
          normalizedName: "renamed entity",
          createdAt: UPDATED_AT,
        },
      );
    });

    it("releases exactly one source reservation", async () => {
      const fixture = await createFixture(
        definition,
        rename,
      );

      fixture.execute();

      expect(fixture.remove).toHaveBeenCalledTimes(1);

      expect(fixture.remove).toHaveBeenCalledWith(
        expect.objectContaining({
          id: fixture.sourceId,
          path: fixture.sourcePath,
        }),
      );
    });

    it("replaces the renamed entity document", async () => {
      const fixture = await createFixture(
        definition,
        rename,
      );

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledTimes(1);

      expect(fixture.set).toHaveBeenCalledWith(
        expect.objectContaining({
          path: fixture.entityPath,
        }),
        expect.objectContaining({
          ...rename,
          version: 2,
          updatedAt: UPDATED_AT,
        }),
      );
    });

    it("stages exactly three persistence operations", async () => {
      const fixture = await createFixture(
        definition,
        rename,
      );

      fixture.execute();

      expect(fixture.create).toHaveBeenCalledTimes(1);
      expect(fixture.set).toHaveBeenCalledTimes(1);
      expect(fixture.remove).toHaveBeenCalledTimes(1);

      expect(
        fixture.updateDocument,
      ).not.toHaveBeenCalled();
    });

    it("completes both reservation reads before any write", async () => {
      const fixture = await createFixture(
        definition,
        rename,
      );

      fixture.execute();

      const lastRead = Math.max(
        ...fixture.get.mock.invocationCallOrder,
      );

      const firstWrite = Math.min(
        ...fixture.create.mock.invocationCallOrder,
        ...fixture.remove.mock.invocationCallOrder,
        ...fixture.set.mock.invocationCallOrder,
      );

      expect(lastRead).toBeLessThan(firstWrite);
    });

    it("completes reservation staging before entity replacement", async () => {
      const fixture = await createFixture(
        definition,
        rename,
      );

      fixture.execute();

      const entityWrite =
        fixture.set.mock.invocationCallOrder[0];

      expect(
        fixture.create.mock.invocationCallOrder[0],
      ).toBeLessThan(entityWrite);

      expect(
        fixture.remove.mock.invocationCallOrder[0],
      ).toBeLessThan(entityWrite);
    });

    it("performs no additional reads during transfer execution", async () => {
      const fixture = await createFixture(
        definition,
        rename,
      );

      fixture.get.mockClear();

      fixture.execute();

      expect(fixture.get).not.toHaveBeenCalled();
    });

    it("preserves the original entity identity and creation metadata", async () => {
      const fixture = await createFixture(
        definition,
        rename,
      );

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          id: ENTITY_ID,
          userId: USER_ID,
          createdAt: CREATED_AT,
          schemaVersion:
            definition.entity.schemaVersion,
        }),
      );
    });

    it("does not mutate the prepared reservation identities", async () => {
      const fixture = await createFixture(
        definition,
        rename,
      );

      const source = structuredClone(
        fixture.input.reservation.source.identity,
      );

      const destination = structuredClone(
        fixture.input.reservation.destination.identity,
      );

      fixture.execute();

      expect(
        fixture.input.reservation.source.identity,
      ).toEqual(source);

      expect(
        fixture.input.reservation.destination.identity,
      ).toEqual(destination);
    });
  },
);

/* =========================================================
   Canonical identity preservation
========================================================= */

describe.each(fixtures)(
  "$kind canonical identity preservation",
  (definition) => {
    it("supports capitalization-only renaming", async () => {
      const name =
        definition.entity.name.toUpperCase();

      const fixture = await createFixture(
        definition,
        { name },
      );

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          name,
          normalizedName:
            definition.entity.normalizedName,
          version: 2,
        }),
      );

      expect(fixture.create).not.toHaveBeenCalled();
      expect(fixture.remove).not.toHaveBeenCalled();
    });

    it("does not prepare a second reservation for capitalization changes", async () => {
      const fixture = await createFixture(
        definition,
        {
          name: definition.entity.name.toUpperCase(),
        },
      );

      expect(fixture.get).toHaveBeenCalledTimes(1);

      expect(
        fixture.input.reservation.changed,
      ).toBe(false);

      expect(fixture.destinationId).toBe(
        fixture.sourceId,
      );

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledTimes(1);
    });

    it("preserves reservations when multiple presentation fields change", async () => {
      const fixture = await createFixture(
        definition,
        {
          description: "New description",
          color: "#654321",
        },
      );

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledTimes(1);
      expect(fixture.create).not.toHaveBeenCalled();
      expect(fixture.remove).not.toHaveBeenCalled();

      expect(fixture.set).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          description: "New description",
          color: "#654321",
          version: 2,
        }),
      );
    });
  },
);

/* =========================================================
   Parent scope movement
========================================================= */

const movementCases = [
  {
    definition: fixtures[1],
    changes: {
      domainId: "domain-2",
    },
    expectedScope: {
      kind: "category",
      domainId: "domain-2",
    },
  },
  {
    definition: fixtures[2],
    changes: {
      categoryId: "category-2",
    },
    expectedScope: {
      kind: "subcategory",
      categoryId: "category-2",
    },
  },
] as const;

describe.each(movementCases)(
  "$definition.kind parent movement execution",
  ({ definition, changes, expectedScope }) => {
    it("prepares a different reservation scope", async () => {
      const fixture = await createFixture(
        definition,
        changes,
      );

      expect(
        fixture.input.reservation.changed,
      ).toBe(true);

      expect(fixture.destinationId).not.toBe(
        fixture.sourceId,
      );

      expect(
        fixture.input.reservation.destination.identity.scope,
      ).toEqual(expectedScope);

      expect(fixture.get).toHaveBeenCalledTimes(2);

      fixture.expectNoWrites();
    });

    it("creates the reservation in the new parent scope", async () => {
      const fixture = await createFixture(
        definition,
        changes,
      );

      fixture.execute();

      expect(fixture.create).toHaveBeenCalledWith(
        expect.objectContaining({
          path: fixture.destinationPath,
        }),
        expect.objectContaining({
          scope: expectedScope,
          normalizedName:
            definition.entity.normalizedName,
          entityId: ENTITY_ID,
        }),
      );
    });

    it("releases the previous parent scope reservation", async () => {
      const fixture = await createFixture(
        definition,
        changes,
      );

      fixture.execute();

      expect(fixture.remove).toHaveBeenCalledTimes(1);

      expect(fixture.remove).toHaveBeenCalledWith(
        expect.objectContaining({
          path: fixture.sourcePath,
        }),
      );
    });

    it("preserves the entity identifier and collection", async () => {
      const fixture = await createFixture(
        definition,
        changes,
      );

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledWith(
        expect.objectContaining({
          id: ENTITY_ID,
          path: fixture.entityPath,
        }),
        expect.objectContaining({
          ...changes,
          id: ENTITY_ID,
          userId: USER_ID,
          version: 2,
        }),
      );
    });

    it("supports a combined parent movement and canonical rename", async () => {
      const fixture = await createFixture(
        definition,
        {
          ...changes,
          name: "Moved and Renamed",
          normalizedName: "moved and renamed",
        },
      );

      fixture.execute();

      expect(fixture.create).toHaveBeenCalledTimes(1);
      expect(fixture.remove).toHaveBeenCalledTimes(1);
      expect(fixture.set).toHaveBeenCalledTimes(1);

      expect(fixture.create).toHaveBeenCalledWith(
        expect.objectContaining({
          path: fixture.destinationPath,
        }),
        expect.objectContaining({
          scope: expectedScope,
          normalizedName: "moved and renamed",
        }),
      );
    });

    it("performs no additional reads during movement execution", async () => {
      const fixture = await createFixture(
        definition,
        changes,
      );

      fixture.get.mockClear();

      fixture.execute();

      expect(fixture.get).not.toHaveBeenCalled();
    });
  },
);

/* =========================================================
   Optional field removal
========================================================= */

describe.each(fixtures)(
  "$kind optional field removal",
  (definition) => {
    it.each([
      "description",
      "color",
    ] as const)(
      "removes the optional %s field through document replacement",
      async (field) => {
        const fixture = await createFixture(
          definition,
          {
            [field]: undefined,
          },
        );

        fixture.execute();

        const document =
          fixture.set.mock.calls[0][1];

        expect(
          Object.hasOwn(document, field),
        ).toBe(false);

        expect(fixture.set.mock.calls[0]).toHaveLength(2);

        expect(fixture.create).not.toHaveBeenCalled();
        expect(fixture.remove).not.toHaveBeenCalled();
      },
    );

    it("removes multiple optional fields in one version advancement", async () => {
      const fixture = await createFixture(
        definition,
        {
          description: undefined,
          color: undefined,
        },
      );

      fixture.execute();

      const document =
        fixture.set.mock.calls[0][1];

      expect(
        Object.hasOwn(document, "description"),
      ).toBe(false);

      expect(
        Object.hasOwn(document, "color"),
      ).toBe(false);

      expect(document.version).toBe(2);

      expect(fixture.set).toHaveBeenCalledTimes(1);
    });
  },
);

/* =========================================================
   Archive and restore execution

   These tests verify persistence mechanics only.
   Operation-specific lifecycle eligibility belongs
   to the concrete mutation handlers.
========================================================= */

describe.each(fixtures)(
  "$kind lifecycle execution",
  (definition) => {
    it("persists an archive timestamp without releasing the reservation", async () => {
      const fixture = await createFixture(
        definition,
        {
          archivedAt: UPDATED_AT,
        },
      );

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          archivedAt: UPDATED_AT,
          updatedAt: UPDATED_AT,
          version: 2,
        }),
      );

      expect(fixture.create).not.toHaveBeenCalled();
      expect(fixture.remove).not.toHaveBeenCalled();
    });

    it("retains the original reservation identity when archiving", async () => {
      const fixture = await createFixture(
        definition,
        {
          archivedAt: UPDATED_AT,
        },
      );

      expect(
        fixture.input.reservation.changed,
      ).toBe(false);

      expect(fixture.destinationId).toBe(
        fixture.sourceId,
      );

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledTimes(1);
    });

    it("restores an archived entity through document replacement", async () => {
      const archivedDefinition = {
        ...definition,
        entity: {
          ...definition.entity,
          archivedAt: CREATED_AT,
        },
      } as FixtureDefinition;

      const fixture = await createFixture(
        archivedDefinition,
        {
          archivedAt: undefined,
        },
      );

      fixture.execute();

      const document =
        fixture.set.mock.calls[0][1];

      expect(
        Object.hasOwn(document, "archivedAt"),
      ).toBe(false);

      expect(document.version).toBe(2);

      expect(fixture.create).not.toHaveBeenCalled();
      expect(fixture.remove).not.toHaveBeenCalled();
    });

    it("verifies the existing reservation before restoring", async () => {
      const archivedDefinition = {
        ...definition,
        entity: {
          ...definition.entity,
          archivedAt: CREATED_AT,
        },
      } as FixtureDefinition;

      const fixture = await createFixture(
        archivedDefinition,
        {
          archivedAt: undefined,
        },
      );

      expect(fixture.get).toHaveBeenCalledTimes(1);

      expect(
        fixture.input.reservation.source.status,
      ).toBe("existing");

      expect(
        fixture.input.reservation.changed,
      ).toBe(false);

      fixture.expectNoWrites();

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledTimes(1);
    });
  },
);

/* =========================================================
   Organization ordering
========================================================= */

describe.each([
  fixtures[0],
  fixtures[1],
  fixtures[2],
])(
  "$kind reorder execution",
  (definition) => {
    it("persists a changed order without transferring reservations", async () => {
      const fixture = await createFixture(
        definition,
        {
          order: 5,
        },
      );

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          order: 5,
          version: 2,
        }),
      );

      expect(fixture.create).not.toHaveBeenCalled();
      expect(fixture.remove).not.toHaveBeenCalled();
    });

    it("does not write when the order is unchanged", async () => {
      const fixture = await createFixture(
        definition,
        {
          order: definition.entity.order,
        },
        false,
      );

      fixture.execute();

      fixture.expectNoWrites();
    });

    it("preserves parent and reservation identity when reordering", async () => {
      const fixture = await createFixture(
        definition,
        {
          order: 10,
        },
      );

      expect(
        fixture.input.reservation.changed,
      ).toBe(false);

      fixture.execute();

      expect(fixture.destinationId).toBe(
        fixture.sourceId,
      );

      expect(fixture.set).toHaveBeenCalledTimes(1);
    });
  },
);

/* =========================================================
   Integrity testing helpers
========================================================= */

function withPreparedEntityChanges(
  update: GrowthPreparedUpdate,
  changes: Record<string, unknown>,
): GrowthPreparedUpdate {
  return {
    ...update,
    prepared: {
      ...update.prepared,
      entity: {
        ...update.prepared.entity,
        ...changes,
      },
    },
  } as GrowthPreparedUpdate;
}

function withPreparedDocumentChanges(
  update: GrowthPreparedUpdate,
  changes: Record<string, unknown>,
): GrowthPreparedUpdate {
  return {
    ...update,
    prepared: {
      ...update.prepared,
      document: {
        ...update.prepared.document,
        ...changes,
      },
    },
  } as GrowthPreparedUpdate;
}

function withConsistentPreparedChanges(
  update: GrowthPreparedUpdate,
  changes: Record<string, unknown>,
): GrowthPreparedUpdate {
  return withPreparedDocumentChanges(
    withPreparedEntityChanges(
      update,
      changes,
    ),
    changes,
  );
}

function withStoredEntityChanges(
  update: GrowthPreparedUpdate,
  changes: Record<string, unknown>,
): GrowthPreparedUpdate {
  return {
    ...update,
    stored: {
      ...update.stored,
      ...changes,
    },
  } as GrowthPreparedUpdate;
}

/* =========================================================
   Trusted execution context integrity
========================================================= */

describe.each(fixtures)(
  "$kind trusted update context integrity",
  (definition) => {
    it.each([
      ["different user", { userId: "user-2" }],
      ["different document", { documentId: "entity-2" }],
      ["stale version", { expectedVersion: 0 }],
      ["future version", { expectedVersion: 2 }],
      [
        "different timestamp",
        { timestamp: "2026-12-16T12:00:00.000Z" },
      ],
      [
        "invalid timestamp",
        { timestamp: "invalid-timestamp" },
      ],
      [
        "earlier timestamp",
        { timestamp: "2026-12-12T12:00:00.000Z" },
      ],
    ] as const)(
      "rejects a %s before staging writes",
      async (_label, changes) => {
        const fixture = await createFixture(definition);

        expect(() =>
          executeGrowthOrganizationUpdate(
            {
              ...fixture.context,
              ...changes,
            },
            fixture.input,
          ),
        ).toThrow();

        fixture.expectNoWrites();
      },
    );
  },
);

/* =========================================================
   Prepared entity and document agreement
========================================================= */

describe.each(fixtures)(
  "$kind prepared update agreement",
  (definition) => {
    const inconsistentChanges = [
      ["identifier", { id: "entity-2" }],
      ["owner", { userId: "user-2" }],
      ["version", { version: 3 }],
      ["schema version", { schemaVersion: 999 }],
      [
        "creation timestamp",
        { createdAt: "2026-12-12T12:00:00.000Z" },
      ],
      [
        "update timestamp",
        { updatedAt: "2026-12-16T12:00:00.000Z" },
      ],
      ["description", { description: "Tampered description" }],
      ["color", { color: "#ABCDEF" }],
      [
        "name",
        {
          name: "Tampered Name",
          normalizedName: "tampered name",
        },
      ],
    ] as const;

    it.each(inconsistentChanges)(
      "rejects a mismatched prepared entity %s",
      async (_label, changes) => {
        const fixture = await createFixture(definition);

        expect(() =>
          executeGrowthOrganizationUpdate(
            fixture.context,
            {
              ...fixture.input,
              update: withPreparedEntityChanges(
                fixture.input.update,
                changes,
              ),
            },
          ),
        ).toThrow();

        fixture.expectNoWrites();
      },
    );

    it.each(inconsistentChanges)(
      "rejects a mismatched prepared document %s",
      async (_label, changes) => {
        const fixture = await createFixture(definition);

        expect(() =>
          executeGrowthOrganizationUpdate(
            fixture.context,
            {
              ...fixture.input,
              update: withPreparedDocumentChanges(
                fixture.input.update,
                changes,
              ),
            },
          ),
        ).toThrow();

        fixture.expectNoWrites();
      },
    );
  },
);

/* =========================================================
   Consistent but invalid metadata

   Matching entity and document values must not bypass
   trusted metadata reconstruction.
========================================================= */

describe.each(fixtures)(
  "$kind controlled update metadata integrity",
  (definition) => {
    it.each([
      ["identifier", { id: "entity-2" }],
      ["owner", { userId: "user-2" }],
      ["unchanged version", { version: 1 }],
      ["skipped version", { version: 3 }],
      ["negative version", { version: -1 }],
      ["fractional version", { version: 2.5 }],
      ["schema version", { schemaVersion: 999 }],
      [
        "creation timestamp",
        { createdAt: "2026-12-12T12:00:00.000Z" },
      ],
      [
        "update timestamp",
        { updatedAt: "2026-12-16T12:00:00.000Z" },
      ],
      [
        "invalid update timestamp",
        { updatedAt: "invalid-timestamp" },
      ],
    ] as const)(
      "rejects a consistently tampered %s",
      async (_label, changes) => {
        const fixture = await createFixture(definition);

        expect(() =>
          executeGrowthOrganizationUpdate(
            fixture.context,
            {
              ...fixture.input,
              update: withConsistentPreparedChanges(
                fixture.input.update,
                changes,
              ),
            },
          ),
        ).toThrow();

        fixture.expectNoWrites();
      },
    );
  },
);

/* =========================================================
   Canonical persistence integrity
========================================================= */

describe.each(fixtures)(
  "$kind canonical update integrity",
  (definition) => {
    it.each([
      ["unknown field", { unexpectedField: true }],
      ["undefined field", { description: undefined }],
      ["null name", { name: null }],
      ["empty name", { name: "" }],
      ["invalid color", { color: "not-a-color" }],
      ["invalid description", { description: 123 }],
      [
        "incorrect normalized name",
        { normalizedName: "incorrect-name" },
      ],
      [
        "invalid archive timestamp",
        { archivedAt: "invalid-timestamp" },
      ],
    ] as const)(
      "rejects a consistent but noncanonical %s",
      async (_label, changes) => {
        const fixture = await createFixture(definition);

        expect(() =>
          executeGrowthOrganizationUpdate(
            fixture.context,
            {
              ...fixture.input,
              update: withConsistentPreparedChanges(
                fixture.input.update,
                changes,
              ),
            },
          ),
        ).toThrow();

        fixture.expectNoWrites();
      },
    );

    it.each([
      ["unknown field", { unexpectedField: true }],
      ["undefined field", { description: undefined }],
      ["incorrect owner", { userId: "user-2" }],
      ["incorrect identifier", { id: "entity-2" }],
      ["incorrect version", { version: 2 }],
      ["invalid version", { version: -1 }],
      [
        "invalid normalized name",
        { normalizedName: "incorrect-name" },
      ],
      [
        "invalid creation timestamp",
        { createdAt: "invalid-timestamp" },
      ],
    ] as const)(
      "rejects a stored entity containing an %s",
      async (_label, changes) => {
        const fixture = await createFixture(definition);

        expect(() =>
          executeGrowthOrganizationUpdate(
            fixture.context,
            {
              ...fixture.input,
              update: withStoredEntityChanges(
                fixture.input.update,
                changes,
              ),
            },
          ),
        ).toThrow();

        fixture.expectNoWrites();
      },
    );
  },
);

/* =========================================================
   Changed and unchanged result consistency
========================================================= */

describe.each(fixtures)(
  "$kind update change indicator integrity",
  (definition) => {
    it("rejects a changed update marked as unchanged", async () => {
      const fixture = await createFixture(definition);

      const update = {
        ...fixture.input.update,
        prepared: {
          ...fixture.input.update.prepared,
          changed: false,
        },
      } as GrowthPreparedUpdate;

      expect(() =>
        executeGrowthOrganizationUpdate(
          fixture.context,
          {
            ...fixture.input,
            update,
          },
        ),
      ).toThrow();

      fixture.expectNoWrites();
    });

    it("rejects an unchanged update marked as changed", async () => {
      const fixture = await createFixture(
        definition,
        {},
        false,
      );

      const update = {
        ...fixture.input.update,
        prepared: {
          ...fixture.input.update.prepared,
          changed: true,
        },
      } as GrowthPreparedUpdate;

      expect(() =>
        executeGrowthOrganizationUpdate(
          fixture.context,
          {
            ...fixture.input,
            update,
          },
        ),
      ).toThrow();

      fixture.expectNoWrites();
    });

    it("rejects a changed update without a replacement document", async () => {
      const fixture = await createFixture(definition);

      const update = {
        ...fixture.input.update,
        prepared: {
          ...fixture.input.update.prepared,
          document: null,
        },
      } as GrowthPreparedUpdate;

      expect(() =>
        executeGrowthOrganizationUpdate(
          fixture.context,
          {
            ...fixture.input,
            update,
          },
        ),
      ).toThrow();

      fixture.expectNoWrites();
    });

    it("rejects an unchanged update with a replacement document", async () => {
      const fixture = await createFixture(
        definition,
        {},
        false,
      );

      const update = {
        ...fixture.input.update,
        prepared: {
          ...fixture.input.update.prepared,
          document: {
            ...fixture.input.update.prepared.entity,
          },
        },
      } as GrowthPreparedUpdate;

      expect(() =>
        executeGrowthOrganizationUpdate(
          fixture.context,
          {
            ...fixture.input,
            update,
          },
        ),
      ).toThrow();

      fixture.expectNoWrites();
    });

    it("rejects an unchanged result with an advanced version", async () => {
      const fixture = await createFixture(
        definition,
        {},
        false,
      );

      expect(() =>
        executeGrowthOrganizationUpdate(
          fixture.context,
          {
            ...fixture.input,
            update: withPreparedEntityChanges(
              fixture.input.update,
              { version: 2 },
            ),
          },
        ),
      ).toThrow();

      fixture.expectNoWrites();
    });

    it("rejects an unchanged result with an altered timestamp", async () => {
      const fixture = await createFixture(
        definition,
        {},
        false,
      );

      expect(() =>
        executeGrowthOrganizationUpdate(
          fixture.context,
          {
            ...fixture.input,
            update: withPreparedEntityChanges(
              fixture.input.update,
              { updatedAt: UPDATED_AT },
            ),
          },
        ),
      ).toThrow();

      fixture.expectNoWrites();
    });

    it("rejects a changed result whose candidate matches the stored entity", async () => {
      const fixture = await createFixture(definition);

      expect(() =>
        executeGrowthOrganizationUpdate(
          fixture.context,
          {
            ...fixture.input,
            update: withConsistentPreparedChanges(
              fixture.input.update,
              {
                description:
                  definition.entity.description,
              },
            ),
          },
        ),
      ).toThrow();

      fixture.expectNoWrites();
    });
  },
);

/* =========================================================
   Reservation execution integrity
========================================================= */

type UpdateExecutionInput =
  Parameters<typeof executeGrowthOrganizationUpdate>[1];

type PreparedTransition =
  UpdateExecutionInput["reservation"];

function withTransitionChanges(
  reservation: PreparedTransition,
  changes: Record<string, unknown>,
): PreparedTransition {
  return {
    ...reservation,
    ...changes,
  } as PreparedTransition;
}

describe.each(fixtures)(
  "$kind reservation transition integrity",
  (definition) => {
    it("rejects a reservation belonging to another entity", async () => {
      const fixture = await createFixture(definition);

      expect(() =>
        executeGrowthOrganizationUpdate(
          fixture.context,
          {
            ...fixture.input,
            reservation: withTransitionChanges(
              fixture.input.reservation,
              {
                entityId: "entity-2",
              },
            ),
          },
        ),
      ).toThrow();

      fixture.expectNoWrites();
    });

    it("rejects an incorrect unchanged transition indicator", async () => {
      const fixture = await createFixture(definition);

      expect(() =>
        executeGrowthOrganizationUpdate(
          fixture.context,
          {
            ...fixture.input,
            reservation: withTransitionChanges(
              fixture.input.reservation,
              {
                changed: true,
              },
            ),
          },
        ),
      ).toThrow();

      fixture.expectNoWrites();
    });

    it("rejects an incorrect changed transition indicator", async () => {
      const fixture = await createFixture(
        definition,
        {
          name: "Renamed Entity",
          normalizedName: "renamed entity",
        },
      );

      expect(() =>
        executeGrowthOrganizationUpdate(
          fixture.context,
          {
            ...fixture.input,
            reservation: withTransitionChanges(
              fixture.input.reservation,
              {
                changed: false,
              },
            ),
          },
        ),
      ).toThrow();

      fixture.expectNoWrites();
    });

    it("rejects a substituted source reservation identity", async () => {
      const fixture = await createFixture(definition);

      const source = {
        ...fixture.input.reservation.source,
        identity: {
          ...fixture.input.reservation.source.identity,
          normalizedName: "incorrect-name",
        },
      };

      expect(() =>
        executeGrowthOrganizationUpdate(
          fixture.context,
          {
            ...fixture.input,
            reservation: withTransitionChanges(
              fixture.input.reservation,
              { source },
            ),
          },
        ),
      ).toThrow();

      fixture.expectNoWrites();
    });

    it("rejects a substituted destination reservation identity", async () => {
      const fixture = await createFixture(
        definition,
        {
          name: "Renamed Entity",
          normalizedName: "renamed entity",
        },
      );

      const destination = {
        ...fixture.input.reservation.destination,
        identity: {
          ...fixture.input.reservation.destination.identity,
          normalizedName: "incorrect-name",
        },
      };

      expect(() =>
        executeGrowthOrganizationUpdate(
          fixture.context,
          {
            ...fixture.input,
            reservation: withTransitionChanges(
              fixture.input.reservation,
              { destination },
            ),
          },
        ),
      ).toThrow();

      fixture.expectNoWrites();
    });

    it("rejects a canonical rename using the original unchanged reservation", async () => {
      const fixture = await createFixture(definition);

      const update = prepareUpdate(
        definition,
        {
          name: "Renamed Entity",
          normalizedName: "renamed entity",
        },
        true,
      );

      expect(() =>
        executeGrowthOrganizationUpdate(
          fixture.context,
          {
            ...fixture.input,
            update,
          },
        ),
      ).toThrow();

      fixture.expectNoWrites();
    });

    it("rejects a reservation transfer for an unchanged entity", async () => {
      const fixture = await createFixture(
        definition,
        {
          name: "Renamed Entity",
          normalizedName: "renamed entity",
        },
      );

      const update = prepareUpdate(
        definition,
        {},
        false,
      );

      expect(() =>
        executeGrowthOrganizationUpdate(
          fixture.context,
          {
            ...fixture.input,
            update,
          },
        ),
      ).toThrow();

      fixture.expectNoWrites();
    });

    it("rejects reversed source and destination reservations", async () => {
      const fixture = await createFixture(
        definition,
        {
          name: "Renamed Entity",
          normalizedName: "renamed entity",
        },
      );

      expect(() =>
        executeGrowthOrganizationUpdate(
          fixture.context,
          {
            ...fixture.input,
            reservation: withTransitionChanges(
              fixture.input.reservation,
              {
                source:
                  fixture.input.reservation.destination,
                destination:
                  fixture.input.reservation.source,
              },
            ),
          },
        ),
      ).toThrow();

      fixture.expectNoWrites();
    });
  },
);

/* =========================================================
   Reservation provenance and transaction isolation
========================================================= */

const provenanceCases = [
  {
    label: "non-identity update",
    changes: {
      description: "Updated description",
    },
    changed: true,
  },
  {
    label: "canonical rename",
    changes: {
      name: "Renamed Entity",
      normalizedName: "renamed entity",
    },
    changed: true,
  },
  {
    label: "unchanged mutation",
    changes: {},
    changed: false,
  },
] as const;

describe.each(fixtures)(
  "$kind reservation provenance",
  (definition) => {
    describe.each(provenanceCases)(
      "$label",
      ({ changes, changed }) => {
        it("rejects a copied source reservation", async () => {
          const fixture = await createFixture(
            definition,
            changes,
            changed,
          );

          const source = {
            ...fixture.input.reservation.source,
          };

          expect(() =>
            executeGrowthOrganizationUpdate(
              fixture.context,
              {
                ...fixture.input,
                reservation: withTransitionChanges(
                  fixture.input.reservation,
                  { source },
                ),
              },
            ),
          ).toThrow();

          fixture.expectNoWrites();
        });

        it("rejects a copied destination reservation", async () => {
          const fixture = await createFixture(
            definition,
            changes,
            changed,
          );

          const destination = {
            ...fixture.input.reservation.destination,
          };

          expect(() =>
            executeGrowthOrganizationUpdate(
              fixture.context,
              {
                ...fixture.input,
                reservation: withTransitionChanges(
                  fixture.input.reservation,
                  { destination },
                ),
              },
            ),
          ).toThrow();

          fixture.expectNoWrites();
        });

        it("rejects reservations prepared in another transaction", async () => {
          const fixture = await createFixture(
            definition,
            changes,
            changed,
          );

          const other = await createFixture(
            definition,
            changes,
            changed,
          );

          expect(() =>
            executeGrowthOrganizationUpdate(
              {
                ...fixture.context,
                transaction:
                  other.context.transaction,
              },
              fixture.input,
            ),
          ).toThrow();

          fixture.expectNoWrites();
          other.expectNoWrites();
        });

        it("rejects reservations prepared against another database", async () => {
          const fixture = await createFixture(
            definition,
            changes,
            changed,
          );

          const other = await createFixture(
            definition,
            changes,
            changed,
          );

          expect(() =>
            executeGrowthOrganizationUpdate(
              {
                ...fixture.context,
                database:
                  other.context.database,
              },
              fixture.input,
            ),
          ).toThrow();

          fixture.expectNoWrites();
          other.expectNoWrites();
        });

        it("rejects an independently prepared source from another fixture", async () => {
          const fixture = await createFixture(
            definition,
            changes,
            changed,
          );

          const other = await createFixture(
            definition,
            changes,
            changed,
          );

          expect(() =>
            executeGrowthOrganizationUpdate(
              fixture.context,
              {
                ...fixture.input,
                reservation: withTransitionChanges(
                  fixture.input.reservation,
                  {
                    source:
                      other.input.reservation.source,
                  },
                ),
              },
            ),
          ).toThrow();

          fixture.expectNoWrites();
          other.expectNoWrites();
        });

        it("rejects an independently prepared destination from another fixture", async () => {
          const fixture = await createFixture(
            definition,
            changes,
            changed,
          );

          const other = await createFixture(
            definition,
            changes,
            changed,
          );

          expect(() =>
            executeGrowthOrganizationUpdate(
              fixture.context,
              {
                ...fixture.input,
                reservation: withTransitionChanges(
                  fixture.input.reservation,
                  {
                    destination:
                      other.input.reservation.destination,
                  },
                ),
              },
            ),
          ).toThrow();

          fixture.expectNoWrites();
          other.expectNoWrites();
        });
      },
    );
  },
);

/* =========================================================
   Transaction failure propagation

   Mocked transaction methods verify that execution
   propagates errors and stops subsequent staging.
   Actual rollback requires Firestore integration tests.
========================================================= */

describe.each(fixtures)(
  "$kind update failure propagation",
  (definition) => {
    it("propagates an entity replacement failure", async () => {
      const fixture = await createFixture(definition);

      const failure = new Error(
        "Entity replacement failed",
      );

      fixture.set.mockImplementationOnce(() => {
        throw failure;
      });

      expect(() =>
        fixture.execute(),
      ).toThrow(failure);

      expect(fixture.set).toHaveBeenCalledTimes(1);

      expect(fixture.create).not.toHaveBeenCalled();
      expect(fixture.remove).not.toHaveBeenCalled();

      expect(
        fixture.updateDocument,
      ).not.toHaveBeenCalled();
    });

    it("propagates destination reservation creation failures", async () => {
      const fixture = await createFixture(
        definition,
        {
          name: "Renamed Entity",
          normalizedName: "renamed entity",
        },
      );

      const failure = new Error(
        "Destination reservation creation failed",
      );

      fixture.create.mockImplementationOnce(() => {
        throw failure;
      });

      expect(() =>
        fixture.execute(),
      ).toThrow(failure);

      expect(fixture.create).toHaveBeenCalledTimes(1);

      expect(fixture.set).not.toHaveBeenCalled();

      expect(
        fixture.updateDocument,
      ).not.toHaveBeenCalled();
    });

    it("propagates source reservation release failures", async () => {
      const fixture = await createFixture(
        definition,
        {
          name: "Renamed Entity",
          normalizedName: "renamed entity",
        },
      );

      const failure = new Error(
        "Source reservation release failed",
      );

      fixture.remove.mockImplementationOnce(() => {
        throw failure;
      });

      expect(() =>
        fixture.execute(),
      ).toThrow(failure);

      expect(fixture.remove).toHaveBeenCalledTimes(1);

      expect(fixture.set).not.toHaveBeenCalled();

      expect(
        fixture.updateDocument,
      ).not.toHaveBeenCalled();
    });

    it("propagates replacement failures after reservation transfer staging", async () => {
      const fixture = await createFixture(
        definition,
        {
          name: "Renamed Entity",
          normalizedName: "renamed entity",
        },
      );

      const failure = new Error(
        "Replacement after transfer failed",
      );

      fixture.set.mockImplementationOnce(() => {
        throw failure;
      });

      expect(() =>
        fixture.execute(),
      ).toThrow(failure);

      expect(fixture.create).toHaveBeenCalledTimes(1);
      expect(fixture.remove).toHaveBeenCalledTimes(1);
      expect(fixture.set).toHaveBeenCalledTimes(1);

      expect(
        fixture.updateDocument,
      ).not.toHaveBeenCalled();
    });

    it("preserves prepared entity data when replacement fails", async () => {
      const fixture = await createFixture(definition);

      const original = structuredClone(
        fixture.input.update,
      );

      fixture.set.mockImplementationOnce(() => {
        throw new Error("Replacement failed");
      });

      expect(() =>
        fixture.execute(),
      ).toThrow();

      expect(fixture.input.update).toEqual(original);
    });

    it("preserves reservation identities when transfer fails", async () => {
      const fixture = await createFixture(
        definition,
        {
          name: "Renamed Entity",
          normalizedName: "renamed entity",
        },
      );

      const source = structuredClone(
        fixture.input.reservation.source.identity,
      );

      const destination = structuredClone(
        fixture.input.reservation.destination.identity,
      );

      fixture.create.mockImplementationOnce(() => {
        throw new Error("Transfer failed");
      });

      expect(() =>
        fixture.execute(),
      ).toThrow();

      expect(
        fixture.input.reservation.source.identity,
      ).toEqual(source);

      expect(
        fixture.input.reservation.destination.identity,
      ).toEqual(destination);
    });
  },
);
