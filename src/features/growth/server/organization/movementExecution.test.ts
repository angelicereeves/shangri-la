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
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthCategoryCandidate,
  createGrowthSubcategoryCandidate,
} from "./entityConstruction";

import {
  createGrowthCategoryMovementCandidate,
  createGrowthSubcategoryMovementCandidate,
} from "./movementCandidates";

import {
  prepareGrowthCategoryMovement,
  prepareGrowthSubcategoryMovement,
} from "./movementPreparation";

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
  executeGrowthOrganizationMovement,
  type GrowthMovementExecutionInput,
  type GrowthPreparedMovement,
} from "./movementExecution";

import type {
  GrowthUpdateExecutionContext,
} from "./updateExecution";

/* =========================================================
   Shared constants
========================================================= */

const USER_ID = "user-1";
const ENTITY_ID = "entity-1";

const CREATED_AT =
  "2026-12-13T12:00:00.000Z";

const MOVED_AT =
  "2026-12-15T12:00:00.000Z";

const creationContext = {
  userId: USER_ID,
  generatedEntityId: ENTITY_ID,
  timestamp: CREATED_AT,
};

const presentation = {
  name: "Programming",
  description: "Original description",
  color: "#123456",
  icon: "code",
  order: 4,
};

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
   Movement definitions
========================================================= */

const definitions = [
  {
    kind: "category",
    sourceParentId: "domain-1",
    destinationParentId: "domain-2",
    parentField: "domainId",
    entity: createGrowthCategoryCandidate(
      creationContext,
      {
        ...presentation,
        domainId: "domain-1",
      },
    ).entity,
  },
  {
    kind: "subcategory",
    sourceParentId: "category-1",
    destinationParentId: "category-2",
    parentField: "categoryId",
    entity: createGrowthSubcategoryCandidate(
      creationContext,
      {
        ...presentation,
        categoryId: "category-1",
      },
    ).entity,
  },
] as const;

type Definition = (typeof definitions)[number];

function prepareMovement(
  context: GrowthUpdateExecutionContext,
  definition: Definition,
  destinationParentId: string,
): GrowthPreparedMovement {
  switch (definition.kind) {
    case "category": {
      const stored = structuredClone(
        definition.entity,
      );

      const movement =
        createGrowthCategoryMovementCandidate(
          stored,
          destinationParentId,
        );

      const input = {
        stored,
        destinationParentId,
        movement,
      };

      return {
        kind: "category",
        ...input,
        prepared: prepareGrowthCategoryMovement(
          context,
          input,
        ),
      };
    }

    case "subcategory": {
      const stored = structuredClone(
        definition.entity,
      );

      const movement =
        createGrowthSubcategoryMovementCandidate(
          stored,
          destinationParentId,
        );

      const input = {
        stored,
        destinationParentId,
        movement,
      };

      return {
        kind: "subcategory",
        ...input,
        prepared: prepareGrowthSubcategoryMovement(
          context,
          input,
        ),
      };
    }
  }
}

function destinationEntity(
  movement: GrowthPreparedMovement,
): GrowthReservationIdentityEntity {
  switch (movement.kind) {
    case "category":
      return {
        kind: "category",
        entity: movement.prepared.entity,
      };

    case "subcategory":
      return {
        kind: "subcategory",
        entity: movement.prepared.entity,
      };
  }
}

/* =========================================================
   Authoritative reservation preparation
========================================================= */

async function createFixture(
  definition: Definition,
  destinationParentId: string =
    definition.destinationParentId,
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
    userId: USER_ID,
    documentId: ENTITY_ID,
    expectedVersion: definition.entity.version,
    timestamp: MOVED_AT,
    database,
    transaction,
  };

  const movement = prepareMovement(
    context,
    definition,
    destinationParentId,
  );

  const sourceIdentity =
    deriveGrowthEntityReservationIdentity(
      definition,
    );

  const destination =
    destinationEntity(movement);

  const destinationIdentity =
    deriveGrowthEntityReservationIdentity(
      destination,
    );

  const sourceId =
    deriveGrowthOrganizationNameReservationId(
      sourceIdentity,
    );

  const destinationId =
    deriveGrowthOrganizationNameReservationId(
      destinationIdentity,
    );

  const sourcePath =
    `users/${USER_ID}/growthUniqueKeys/${sourceId}`;

  const destinationPath =
    `users/${USER_ID}/growthUniqueKeys/${destinationId}`;

  const entityPath =
    `users/${USER_ID}/${COLLECTIONS.GROWTH_CATEGORIES}/${ENTITY_ID}`;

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

  if (sourceId !== destinationId) {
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

  const input: GrowthMovementExecutionInput = {
    movement,
    reservation,
  };

  function expectNoWrites(): void {
    expect(create).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(updateDocument).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  }

  function execute(): void {
    executeGrowthOrganizationMovement(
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
    destinationId,
    destinationPath,
    sourceIdentity,
    destinationIdentity,
    get,
    create,
    set,
    updateDocument,
    remove,
    expectNoWrites,
    execute,
  };
}

type Fixture =
  Awaited<ReturnType<typeof createFixture>>;

/* =========================================================
   Integrity testing helpers
========================================================= */

function withMovementChanges(
  movement: GrowthPreparedMovement,
  changes: Record<string, unknown>,
): GrowthPreparedMovement {
  return {
    ...movement,
    ...changes,
  } as GrowthPreparedMovement;
}

function withPreparedChanges(
  movement: GrowthPreparedMovement,
  changes: Record<string, unknown>,
): GrowthPreparedMovement {
  return withMovementChanges(
    movement,
    {
      prepared: {
        ...movement.prepared,
        ...changes,
      },
    },
  );
}

function withCandidateChanges(
  movement: GrowthPreparedMovement,
  changes: Record<string, unknown>,
): GrowthPreparedMovement {
  return withMovementChanges(
    movement,
    {
      movement: {
        ...movement.movement,
        candidate: {
          ...movement.movement.candidate,
          ...changes,
        },
      },
    },
  );
}

function expectRejected(
  fixture: Fixture,
  input: GrowthMovementExecutionInput,
  context = fixture.context,
  code?: string,
): void {
  fixture.get.mockClear();

  const execute = () =>
    executeGrowthOrganizationMovement(
      context,
      input,
    );

  expect(execute).toThrow(GrowthDomainError);

  if (code !== undefined) {
    expect(execute).toThrow(
      expect.objectContaining({ code }),
    );
  }

  fixture.expectNoWrites();

  expect(fixture.get).not.toHaveBeenCalled();
}

/* =========================================================
   Successful movement execution
========================================================= */

describe.each(definitions)(
  "$kind successful movement execution",
  (definition) => {
    it("prepares both reservations without writing", async () => {
      const fixture =
        await createFixture(definition);

      expect(fixture.get).toHaveBeenCalledTimes(2);

      expect(
        fixture.input.reservation.changed,
      ).toBe(true);

      expect(fixture.sourceId).not.toBe(
        fixture.destinationId,
      );

      fixture.expectNoWrites();
    });

    it("stages exactly three persistence operations", async () => {
      const fixture =
        await createFixture(definition);

      fixture.execute();

      expect(fixture.create).toHaveBeenCalledTimes(1);
      expect(fixture.remove).toHaveBeenCalledTimes(1);
      expect(fixture.set).toHaveBeenCalledTimes(1);

      expect(
        fixture.updateDocument,
      ).not.toHaveBeenCalled();
    });

    it("creates the canonical destination reservation", async () => {
      const fixture =
        await createFixture(definition);

      fixture.execute();

      expect(fixture.create).toHaveBeenCalledWith(
        expect.objectContaining({
          id: fixture.destinationId,
          path: fixture.destinationPath,
        }),
        {
          id: fixture.destinationId,
          userId: USER_ID,
          entityId: ENTITY_ID,
          scope: fixture.destinationIdentity.scope,
          normalizedName:
            definition.entity.normalizedName,
          createdAt: MOVED_AT,
        },
      );
    });

    it("releases the original reservation", async () => {
      const fixture =
        await createFixture(definition);

      fixture.execute();

      expect(fixture.remove).toHaveBeenCalledWith(
        expect.objectContaining({
          id: fixture.sourceId,
          path: fixture.sourcePath,
        }),
      );
    });

    it("persists exactly the expected entity", async () => {
      const fixture =
        await createFixture(definition);

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledWith(
        expect.objectContaining({
          id: ENTITY_ID,
          path: fixture.entityPath,
        }),
        {
          ...definition.entity,
          [definition.parentField]:
            definition.destinationParentId,
          version: definition.entity.version + 1,
          updatedAt: MOVED_AT,
        },
      );

      expect(
        fixture.set.mock.calls[0],
      ).toHaveLength(2);
    });

    it("preserves the original ordering", async () => {
      const fixture =
        await createFixture(definition);

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          order: definition.entity.order,
        }),
      );
    });

    it("preserves the canonical name", async () => {
      const fixture =
        await createFixture(definition);

      fixture.execute();

      expect(fixture.set).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          name: definition.entity.name,
          normalizedName:
            definition.entity.normalizedName,
        }),
      );
    });

    it("completes all reads before any write", async () => {
      const fixture =
        await createFixture(definition);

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

    it("stages reservations before entity replacement", async () => {
      const fixture =
        await createFixture(definition);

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

    it("performs no execution-time reads", async () => {
      const fixture =
        await createFixture(definition);

      fixture.get.mockClear();

      fixture.execute();

      expect(fixture.get).not.toHaveBeenCalled();
    });

    it("does not mutate movement preparation", async () => {
      const fixture =
        await createFixture(definition);

      const original = structuredClone(
        fixture.input.movement,
      );

      fixture.execute();

      expect(
        fixture.input.movement,
      ).toEqual(original);
    });

    it("does not mutate reservation identities", async () => {
      const fixture =
        await createFixture(definition);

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
   Same-parent movement
========================================================= */

describe.each(definitions)(
  "$kind unchanged movement execution",
  (definition) => {
    it("verifies the existing reservation", async () => {
      const fixture = await createFixture(
        definition,
        definition.sourceParentId,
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
        definition.sourceParentId,
      );

      fixture.execute();

      fixture.expectNoWrites();
    });

    it("preserves the complete stored entity", async () => {
      const fixture = await createFixture(
        definition,
        definition.sourceParentId,
      );

      expect(
        fixture.input.movement.prepared,
      ).toEqual({
        entity: definition.entity,
        version: definition.entity.version,
        changed: false,
        document: null,
      });

      fixture.execute();

      fixture.expectNoWrites();
    });

    it("performs no execution-time reads", async () => {
      const fixture = await createFixture(
        definition,
        definition.sourceParentId,
      );

      fixture.get.mockClear();

      fixture.execute();

      expect(fixture.get).not.toHaveBeenCalled();
    });
  },
);

/* =========================================================
   Movement-specific protected fields
========================================================= */

const protectedChanges = [
  { id: "other-entity" },
  { userId: "other-user" },
  { kind: "domain" },
  { schemaVersion: 999 },
  { version: 99 },
  { createdAt: MOVED_AT },
  { updatedAt: "2026-12-16T12:00:00.000Z" },
  { name: "Renamed" },
  { normalizedName: "renamed" },
  {
    name: "Renamed",
    normalizedName: "renamed",
  },
  {
    name: "PROGRAMMING",
    normalizedName: "programming",
  },
  { description: "Changed description" },
  { description: undefined },
  { description: null },
  { color: "#ABCDEF" },
  { color: undefined },
  { icon: "book-open" },
  { icon: undefined },
  { order: 0 },
  { order: 99 },
  { archivedAt: MOVED_AT },
  { archivedAt: undefined },
  { unexpectedField: true },
  { tagIds: ["tag-1"] },
];

describe.each(definitions)(
  "$kind movement-specific integrity",
  (definition) => {
    describe.each([
      {
        label: "changed movement",
        destination: definition.destinationParentId,
      },
      {
        label: "unchanged movement",
        destination: definition.sourceParentId,
      },
    ])(
      "$label",
      ({ destination }) => {
        it.each(protectedChanges)(
          "rejects candidate changes %j",
          async (changes) => {
            const fixture = await createFixture(
              definition,
              destination,
            );

            expectRejected(
              fixture,
              {
                ...fixture.input,
                movement: withCandidateChanges(
                  fixture.input.movement,
                  changes,
                ),
              },
              fixture.context,
              "INTEGRITY_ERROR",
            );
          },
        );

        it.each(protectedChanges)(
          "rejects prepared entity changes %j",
          async (changes) => {
            const fixture = await createFixture(
              definition,
              destination,
            );

            const movement = fixture.input.movement;

            expectRejected(
              fixture,
              {
                ...fixture.input,
                movement: withPreparedChanges(
                  movement,
                  {
                    entity: {
                      ...movement.prepared.entity,
                      ...changes,
                    },
                  },
                ),
              },
              fixture.context,
              "INTEGRITY_ERROR",
            );
          },
        );

        it("rejects an incorrect source parent", async () => {
          const fixture = await createFixture(
            definition,
            destination,
          );

          const movement = fixture.input.movement;

          expectRejected(
            fixture,
            {
              ...fixture.input,
              movement: withMovementChanges(
                movement,
                {
                  movement: {
                    ...movement.movement,
                    previousParentId: "wrong-parent",
                  },
                },
              ),
            },
            fixture.context,
            "INTEGRITY_ERROR",
          );
        });

        it("rejects an incorrect destination parent", async () => {
          const fixture = await createFixture(
            definition,
            destination,
          );

          expectRejected(
            fixture,
            {
              ...fixture.input,
              movement: withMovementChanges(
                fixture.input.movement,
                {
                  destinationParentId: "wrong-parent",
                },
              ),
            },
            fixture.context,
            "INTEGRITY_ERROR",
          );
        });

        it("rejects a forged candidate change indicator", async () => {
          const fixture = await createFixture(
            definition,
            destination,
          );

          const movement = fixture.input.movement;

          expectRejected(
            fixture,
            {
              ...fixture.input,
              movement: withMovementChanges(
                movement,
                {
                  movement: {
                    ...movement.movement,
                    changed: !movement.movement.changed,
                  },
                },
              ),
            },
            fixture.context,
            "INTEGRITY_ERROR",
          );
        });

        it("rejects a forged prepared change indicator", async () => {
          const fixture = await createFixture(
            definition,
            destination,
          );

          const movement = fixture.input.movement;

          expectRejected(
            fixture,
            {
              ...fixture.input,
              movement: withPreparedChanges(
                movement,
                {
                  changed: !movement.prepared.changed,
                },
              ),
            },
            fixture.context,
            "INTEGRITY_ERROR",
          );
        });

        it("rejects an incorrect prepared result version", async () => {
          const fixture = await createFixture(
            definition,
            destination,
          );

          const movement = fixture.input.movement;

          expectRejected(
            fixture,
            {
              ...fixture.input,
              movement: withPreparedChanges(
                movement,
                {
                  version: movement.prepared.version + 1,
                },
              ),
            },
            fixture.context,
            "INTEGRITY_ERROR",
          );
        });
      },
    );

    it.each(protectedChanges)(
      "rejects prepared document changes %j",
      async (changes) => {
        const fixture =
          await createFixture(definition);

        const movement = fixture.input.movement;

        expectRejected(
          fixture,
          {
            ...fixture.input,
            movement: withPreparedChanges(
              movement,
              {
                document: {
                  ...movement.prepared.document,
                  ...changes,
                },
              },
            ),
          },
          fixture.context,
          "INTEGRITY_ERROR",
        );
      },
    );

    it.each(protectedChanges)(
      "rejects consistent prepared entity and document changes %j",
      async (changes) => {
        const fixture =
          await createFixture(definition);

        const movement = fixture.input.movement;

        expectRejected(
          fixture,
          {
            ...fixture.input,
            movement: withPreparedChanges(
              movement,
              {
                entity: {
                  ...movement.prepared.entity,
                  ...changes,
                },
                document: {
                  ...movement.prepared.document,
                  ...changes,
                },
              },
            ),
          },
          fixture.context,
          "INTEGRITY_ERROR",
        );
      },
    );

    it("rejects a changed movement without a document", async () => {
      const fixture =
        await createFixture(definition);

      expectRejected(
        fixture,
        {
          ...fixture.input,
          movement: withPreparedChanges(
            fixture.input.movement,
            { document: null },
          ),
        },
        fixture.context,
        "INTEGRITY_ERROR",
      );
    });

    it("rejects an unchanged movement with a document", async () => {
      const fixture = await createFixture(
        definition,
        definition.sourceParentId,
      );

      expectRejected(
        fixture,
        {
          ...fixture.input,
          movement: withPreparedChanges(
            fixture.input.movement,
            {
              document: {
                ...definition.entity,
              },
            },
          ),
        },
        fixture.context,
        "INTEGRITY_ERROR",
      );
    });

    it("rejects a substituted prepared destination", async () => {
      const fixture =
        await createFixture(definition);

      const other = prepareMovement(
        fixture.context,
        definition,
        "another-parent",
      );

      expectRejected(
        fixture,
        {
          ...fixture.input,
          movement: withPreparedChanges(
            fixture.input.movement,
            {
              ...other.prepared,
            },
          ),
        },
        fixture.context,
        "INTEGRITY_ERROR",
      );
    });

    it("rejects an unsupported movement kind", async () => {
      const fixture =
        await createFixture(definition);

      expectRejected(
        fixture,
        {
          ...fixture.input,
          movement: withMovementChanges(
            fixture.input.movement,
            { kind: "domain" },
          ),
        },
        fixture.context,
        "INTEGRITY_ERROR",
      );
    });
  },
);

/* =========================================================
   Trusted execution context
========================================================= */

describe.each(definitions)(
  "$kind trusted movement context",
  (definition) => {
    it.each([
      { userId: "other-user" },
      { documentId: "other-entity" },
      { expectedVersion: 0 },
      { expectedVersion: 2 },
      { timestamp: "invalid" },
      { timestamp: CREATED_AT },
      {
        timestamp: "2026-12-16T12:00:00.000Z",
      },
    ])(
      "rejects inconsistent context %j",
      async (changes) => {
        const fixture =
          await createFixture(definition);

        expectRejected(
          fixture,
          fixture.input,
          {
            ...fixture.context,
            ...changes,
          },
        );
      },
    );

    it.each([
      "",
      " ",
      "parent/child",
      "__reserved__",
      ".",
      "..",
      ENTITY_ID,
    ])(
      "rejects an invalid destination %j",
      async (destinationParentId) => {
        const fixture =
          await createFixture(definition);

        expectRejected(
          fixture,
          {
            ...fixture.input,
            movement: withMovementChanges(
              fixture.input.movement,
              { destinationParentId },
            ),
          },
          fixture.context,
          "VALIDATION_FAILED",
        );
      },
    );
  },
);

/* =========================================================
   Reservation scope and provenance
========================================================= */

describe.each(definitions)(
  "$kind movement reservation integrity",
  (definition) => {
    describe.each([
      definition.destinationParentId,
      definition.sourceParentId,
    ])(
      "destination %s",
      (destination) => {
        it("rejects another reservation owner", async () => {
          const fixture = await createFixture(
            definition,
            destination,
          );

          expectRejected(
            fixture,
            {
              ...fixture.input,
              reservation: {
                ...fixture.input.reservation,
                entityId: "other-entity",
              },
            },
          );
        });

        it("rejects an incorrect transition indicator", async () => {
          const fixture = await createFixture(
            definition,
            destination,
          );

          expectRejected(
            fixture,
            {
              ...fixture.input,
              reservation: {
                ...fixture.input.reservation,
                changed:
                  !fixture.input.reservation.changed,
              } as GrowthMovementExecutionInput["reservation"],
            },
          );
        });

        it.each([
          "source",
          "destination",
        ] as const)(
          "rejects copied %s reservation provenance",
          async (field) => {
            const fixture = await createFixture(
              definition,
              destination,
            );

            expectRejected(
              fixture,
              {
                ...fixture.input,
                reservation: {
                  ...fixture.input.reservation,
                  [field]: {
                    ...fixture.input.reservation[field],
                  },
                },
              },
            );
          },
        );

        it("rejects another transaction", async () => {
          const fixture = await createFixture(
            definition,
            destination,
          );

          const other = await createFixture(
            definition,
            destination,
          );

          expectRejected(
            fixture,
            fixture.input,
            {
              ...fixture.context,
              transaction: other.context.transaction,
            },
          );

          other.expectNoWrites();
        });

        it("rejects another database", async () => {
          const fixture = await createFixture(
            definition,
            destination,
          );

          const other = await createFixture(
            definition,
            destination,
          );

          expectRejected(
            fixture,
            fixture.input,
            {
              ...fixture.context,
              database: other.context.database,
            },
          );

          other.expectNoWrites();
        });

        it.each([
          "source",
          "destination",
        ] as const)(
          "rejects independently loaded %s reservations",
          async (field) => {
            const fixture = await createFixture(
              definition,
              destination,
            );

            const other = await createFixture(
              definition,
              destination,
            );

            expectRejected(
              fixture,
              {
                ...fixture.input,
                reservation: {
                  ...fixture.input.reservation,
                  [field]: other.input.reservation[field],
                },
              },
            );

            other.expectNoWrites();
          },
        );
      },
    );

    it("rejects a valid movement using an unchanged reservation", async () => {
      const fixture = await createFixture(
        definition,
        definition.sourceParentId,
      );

      const movement = prepareMovement(
        fixture.context,
        definition,
        definition.destinationParentId,
      );

      expectRejected(
        fixture,
        {
          ...fixture.input,
          movement,
        },
      );
    });

    it("rejects an unchanged movement using a transfer reservation", async () => {
      const fixture =
        await createFixture(definition);

      const movement = prepareMovement(
        fixture.context,
        definition,
        definition.sourceParentId,
      );

      expectRejected(
        fixture,
        {
          ...fixture.input,
          movement,
        },
      );
    });

    it("rejects a valid movement targeting a different reserved scope", async () => {
      const fixture =
        await createFixture(definition);

      const movement = prepareMovement(
        fixture.context,
        definition,
        "another-parent",
      );

      expectRejected(
        fixture,
        {
          ...fixture.input,
          movement,
        },
      );
    });
  },
);

/* =========================================================
   Transaction failure propagation

   These tests verify staging behavior. Firestore
   rollback is verified separately in integration tests.
========================================================= */

describe.each(definitions)(
  "$kind movement failure propagation",
  (definition) => {
    it("propagates destination reservation creation failure", async () => {
      const fixture =
        await createFixture(definition);

      const failure =
        new Error("Reservation creation failed");

      fixture.create.mockImplementationOnce(() => {
        throw failure;
      });

      expect(fixture.execute).toThrow(failure);

      expect(fixture.create).toHaveBeenCalledTimes(1);
      expect(fixture.remove).not.toHaveBeenCalled();
      expect(fixture.set).not.toHaveBeenCalled();
    });

    it("propagates source reservation release failure", async () => {
      const fixture =
        await createFixture(definition);

      const failure =
        new Error("Reservation release failed");

      fixture.remove.mockImplementationOnce(() => {
        throw failure;
      });

      expect(fixture.execute).toThrow(failure);

      expect(fixture.remove).toHaveBeenCalledTimes(1);
      expect(fixture.set).not.toHaveBeenCalled();
    });

    it("propagates entity replacement failure", async () => {
      const fixture =
        await createFixture(definition);

      const failure =
        new Error("Entity replacement failed");

      fixture.set.mockImplementationOnce(() => {
        throw failure;
      });

      expect(fixture.execute).toThrow(failure);

      expect(fixture.create).toHaveBeenCalledTimes(1);
      expect(fixture.remove).toHaveBeenCalledTimes(1);
      expect(fixture.set).toHaveBeenCalledTimes(1);

      expect(
        fixture.updateDocument,
      ).not.toHaveBeenCalled();
    });

    it("preserves movement preparation after failure", async () => {
      const fixture =
        await createFixture(definition);

      const original = structuredClone(
        fixture.input.movement,
      );

      fixture.set.mockImplementationOnce(() => {
        throw new Error("Replacement failed");
      });

      expect(fixture.execute).toThrow();

      expect(
        fixture.input.movement,
      ).toEqual(original);
    });
  },
);
