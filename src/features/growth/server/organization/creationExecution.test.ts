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
  deriveGrowthEntityReservationIdentity,
  type GrowthReservationIdentityEntity,
} from "./entityReservationIdentity";

import {
  deriveGrowthOrganizationNameReservationId,
} from "./nameReservationIdentity";

import {
  prepareGrowthReservationAcquisition,
} from "./nameReservationPreparation";

import {
  executeGrowthOrganizationCreation,
  type GrowthCreationExecutionContext,
  type GrowthPreparedCreation,
} from "./creationExecution";

/* =========================================================
   Shared constants
========================================================= */

const USER_ID = "user-1";
const ENTITY_ID = "entity-1";
const TIMESTAMP = "2026-12-13T12:00:00.000Z";

const creationContext = Object.freeze({
  userId: USER_ID,
  generatedEntityId: ENTITY_ID,
  timestamp: TIMESTAMP,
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
   Organization creation fixtures
========================================================= */

interface CreationFixtureDefinition {
  readonly creation: GrowthPreparedCreation;

  readonly identity: GrowthReservationIdentityEntity;

  readonly collectionName: string;
}

const domain = createGrowthDomainCandidate(
  creationContext,
  {
    name: "Development",
    order: 0,
  },
);

const category = createGrowthCategoryCandidate(
  creationContext,
  {
    name: "Programming",
    domainId: "domain-1",
    order: 0,
  },
);

const subcategory = createGrowthSubcategoryCandidate(
  creationContext,
  {
    name: "TypeScript",
    categoryId: "category-1",
    order: 0,
  },
);

const tag = createGrowthTagCandidate(
  creationContext,
  {
    name: "Learning",
  },
);

const fixtures = [
  {
    creation: {
      kind: "domain",
      constructed: domain,
    },
    identity: {
      kind: "domain",
      entity: domain.entity,
    },
    collectionName: COLLECTIONS.GROWTH_DOMAINS,
  },
  {
    creation: {
      kind: "category",
      constructed: category,
    },
    identity: {
      kind: "category",
      entity: category.entity,
    },
    collectionName: COLLECTIONS.GROWTH_CATEGORIES,
  },
  {
    creation: {
      kind: "subcategory",
      constructed: subcategory,
    },
    identity: {
      kind: "subcategory",
      entity: subcategory.entity,
    },
    collectionName: COLLECTIONS.GROWTH_CATEGORIES,
  },
  {
    creation: {
      kind: "tag",
      constructed: tag,
    },
    identity: {
      kind: "tag",
      entity: tag.entity,
    },
    collectionName: COLLECTIONS.GROWTH_TAGS,
  },
] as const satisfies readonly CreationFixtureDefinition[];

/* =========================================================
   Transaction fixture

   Only Firestore infrastructure is mocked.

   Construction, reservation preparation, provenance
   registration, and execution remain production behavior.
========================================================= */

async function createFixture(
  definition: CreationFixtureDefinition,
) {
  const creation = structuredClone(
    definition.creation,
  );

  const identity =
    deriveGrowthEntityReservationIdentity(
      definition.identity,
    );

  const reservationId =
    deriveGrowthOrganizationNameReservationId(
      identity,
    );

  const database = {
    collection,
    doc: reference,
  } as unknown as Firestore;

  const get = vi.fn();
  const create = vi.fn();
  const set = vi.fn();
  const update = vi.fn();
  const remove = vi.fn();

  const transaction = {
    get,
    create,
    set,
    update,
    delete: remove,
  } as unknown as Transaction;

  const context: GrowthCreationExecutionContext = {
    ...creationContext,
    database,
    transaction,
  };

  const reservationPath =
    `users/${USER_ID}/growthUniqueKeys/${reservationId}`;

  const entityPath =
    `users/${USER_ID}/${definition.collectionName}/${ENTITY_ID}`;

  get.mockImplementationOnce(
    async (ref: DocumentReference) => {
      expect(ref.id).toBe(reservationId);

      expect(ref.path).toBe(reservationPath);

      return {
        id: reservationId,
        exists: false,
        ref,
        data: () => undefined,
      };
    },
  );

  const reservation =
    await prepareGrowthReservationAcquisition(
      context,
      definition.identity,
    );

  const input = {
    creation,
    reservation,
  };

  const expectedReservation = {
    id: reservationId,
    userId: USER_ID,
    entityId: ENTITY_ID,
    scope: identity.scope,
    normalizedName: identity.normalizedName,
    createdAt: TIMESTAMP,
  };

  function expectNoWrites(): void {
    expect(create).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  }

  return {
    context,
    input,
    reservationId,
    reservationPath,
    entityPath,
    expectedReservation,
    get,
    create,
    set,
    update,
    remove,
    expectNoWrites,
  };
}

/* =========================================================
   Successful organization creation
========================================================= */

describe.each(fixtures)(
  "$creation.kind creation execution",
  (definition) => {
    it("prepares without staging writes", async () => {
      const fixture = await createFixture(definition);

      expect(fixture.get).toHaveBeenCalledTimes(1);

      fixture.expectNoWrites();
    });

    it("stages exactly two creation writes", async () => {
      const fixture = await createFixture(definition);

      executeGrowthOrganizationCreation(
        fixture.context,
        fixture.input,
      );

      expect(fixture.create).toHaveBeenCalledTimes(2);
    });

    it("creates the expected reservation", async () => {
      const fixture = await createFixture(definition);

      executeGrowthOrganizationCreation(
        fixture.context,
        fixture.input,
      );

      expect(fixture.create).toHaveBeenCalledWith(
        expect.objectContaining({
          id: fixture.reservationId,
          path: fixture.reservationPath,
        }),
        fixture.expectedReservation,
      );
    });

    it("routes the entity to its correct collection", async () => {
      const fixture = await createFixture(definition);

      executeGrowthOrganizationCreation(
        fixture.context,
        fixture.input,
      );

      expect(fixture.create).toHaveBeenCalledWith(
        expect.objectContaining({
          id: ENTITY_ID,
          path: fixture.entityPath,
        }),
        fixture.input.creation.constructed.document,
      );
    });

    it("persists the complete canonical entity", async () => {
      const fixture = await createFixture(definition);

      executeGrowthOrganizationCreation(
        fixture.context,
        fixture.input,
      );

      expect(fixture.create).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          path: fixture.entityPath,
        }),
        definition.creation.constructed.entity,
      );
    });

    it("uses create-only persistence", async () => {
      const fixture = await createFixture(definition);

      executeGrowthOrganizationCreation(
        fixture.context,
        fixture.input,
      );

      expect(fixture.create).toHaveBeenCalledTimes(2);
      expect(fixture.set).not.toHaveBeenCalled();
      expect(fixture.update).not.toHaveBeenCalled();
      expect(fixture.remove).not.toHaveBeenCalled();
    });

    it("performs no additional reads during execution", async () => {
      const fixture = await createFixture(definition);

      fixture.get.mockClear();

      executeGrowthOrganizationCreation(
        fixture.context,
        fixture.input,
      );

      expect(fixture.get).not.toHaveBeenCalled();
    });

    it("completes preparation reads before staging writes", async () => {
      const fixture = await createFixture(definition);

      executeGrowthOrganizationCreation(
        fixture.context,
        fixture.input,
      );

      const readOrder =
        fixture.get.mock.invocationCallOrder[0];

      const writeOrders =
        fixture.create.mock.invocationCallOrder;

      expect(readOrder).toBeLessThan(writeOrders[0]);

      expect(readOrder).toBeLessThan(writeOrders[1]);
    });

    it("stages the reservation before the entity", async () => {
      const fixture = await createFixture(definition);

      executeGrowthOrganizationCreation(
        fixture.context,
        fixture.input,
      );

      expect(fixture.create).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          path: fixture.reservationPath,
        }),
        fixture.expectedReservation,
      );

      expect(fixture.create).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          path: fixture.entityPath,
        }),
        fixture.input.creation.constructed.document,
      );
    });

    it("does not mutate the constructed entity or document", async () => {
      const fixture = await createFixture(definition);

      const original = structuredClone(
        fixture.input.creation,
      );

      executeGrowthOrganizationCreation(
        fixture.context,
        fixture.input,
      );

      expect(fixture.input.creation).toEqual(original);
    });
  },
);

/* =========================================================
   Integrity test helpers
========================================================= */

function withDocumentChanges(
  creation: GrowthPreparedCreation,
  changes: Record<string, unknown>,
): GrowthPreparedCreation {
  return {
    ...creation,
    constructed: {
      ...creation.constructed,
      document: {
        ...creation.constructed.document,
        ...changes,
      },
    },
  } as GrowthPreparedCreation;
}

function withEntityChanges(
  creation: GrowthPreparedCreation,
  changes: Record<string, unknown>,
): GrowthPreparedCreation {
  return {
    ...creation,
    constructed: {
      ...creation.constructed,
      entity: {
        ...creation.constructed.entity,
        ...changes,
      },
    },
  } as GrowthPreparedCreation;
}

function withConsistentChanges(
  creation: GrowthPreparedCreation,
  changes: Record<string, unknown>,
): GrowthPreparedCreation {
  return withEntityChanges(
    withDocumentChanges(creation, changes),
    changes,
  );
}

/* =========================================================
   Trusted execution context integrity
========================================================= */

describe.each(fixtures)(
  "$creation.kind execution context integrity",
  (definition) => {
    it.each([
      { userId: "another-user" },
      { generatedEntityId: "another-entity" },
      { timestamp: "2026-12-13T13:00:00.000Z" },
    ])(
      "rejects inconsistent execution context: %j",
      async (changes) => {
        const fixture = await createFixture(definition);

        fixture.get.mockClear();

        expect(() =>
          executeGrowthOrganizationCreation(
            {
              ...fixture.context,
              ...changes,
            },
            fixture.input,
          ),
        ).toThrow(
          expect.objectContaining({
            code: "INTEGRITY_ERROR",
          }),
        );

        fixture.expectNoWrites();

        expect(fixture.get).not.toHaveBeenCalled();
      },
    );

    it.each([
      { userId: "" },
      { generatedEntityId: "" },
      { generatedEntityId: "invalid/entity" },
      { timestamp: "" },
      { timestamp: "invalid-timestamp" },
      { timestamp: "2026-12-13" },
    ])(
      "rejects invalid execution context: %j",
      async (changes) => {
        const fixture = await createFixture(definition);

        fixture.get.mockClear();

        expect(() =>
          executeGrowthOrganizationCreation(
            {
              ...fixture.context,
              ...changes,
            },
            fixture.input,
          ),
        ).toThrow();

        fixture.expectNoWrites();

        expect(fixture.get).not.toHaveBeenCalled();
      },
    );
  },
);

/* =========================================================
   Entity and document agreement
========================================================= */

describe.each(fixtures)(
  "$creation.kind entity-document agreement",
  (definition) => {
    const inconsistentFields = [
      { name: "Different Name" },
      { description: "Unexpected description" },
      { color: "#654321" },
      { id: "another-entity" },
      { userId: "another-user" },
      { version: 2 },
      { createdAt: "2026-12-13T11:00:00.000Z" },
      { updatedAt: "2026-12-13T13:00:00.000Z" },
    ];

    it.each(inconsistentFields)(
      "rejects entity-only changes: %j",
      async (changes) => {
        const fixture = await createFixture(definition);

        fixture.get.mockClear();

        expect(() =>
          executeGrowthOrganizationCreation(
            fixture.context,
            {
              ...fixture.input,
              creation: withEntityChanges(
                fixture.input.creation,
                changes,
              ),
            },
          ),
        ).toThrow(
          expect.objectContaining({
            code: "INTEGRITY_ERROR",
          }),
        );

        fixture.expectNoWrites();

        expect(fixture.get).not.toHaveBeenCalled();
      },
    );

    it.each([
      { name: "Different Name", normalizedName: "different name" },
      { description: "Unexpected description" },
      { color: "#654321" },
      { id: "another-entity" },
      { userId: "another-user" },
      { version: 2 },
      { createdAt: "2026-12-13T11:00:00.000Z" },
      { updatedAt: "2026-12-13T13:00:00.000Z" },
    ])(
      "rejects document-only changes: %j",
      async (changes) => {
        const fixture = await createFixture(definition);

        fixture.get.mockClear();

        expect(() =>
          executeGrowthOrganizationCreation(
            fixture.context,
            {
              ...fixture.input,
              creation: withDocumentChanges(
                fixture.input.creation,
                changes,
              ),
            },
          ),
        ).toThrow();

        fixture.expectNoWrites();

        expect(fixture.get).not.toHaveBeenCalled();
      },
    );
  },
);

/* =========================================================
   Consistent but unauthorized metadata changes
========================================================= */

describe.each(fixtures)(
  "$creation.kind trusted metadata integrity",
  (definition) => {
    it.each([
      { id: "another-entity" },
      { userId: "another-user" },
      { version: 2 },
      { version: 99 },
      { schemaVersion: 999 },
      { createdAt: "2026-12-13T11:00:00.000Z" },
      { updatedAt: "2026-12-13T13:00:00.000Z" },
      {
        createdAt: "2026-12-13T13:00:00.000Z",
        updatedAt: "2026-12-13T13:00:00.000Z",
      },
    ])(
      "rejects consistent metadata tampering: %j",
      async (changes) => {
        const fixture = await createFixture(definition);

        fixture.get.mockClear();

        expect(() =>
          executeGrowthOrganizationCreation(
            fixture.context,
            {
              ...fixture.input,
              creation: withConsistentChanges(
                fixture.input.creation,
                changes,
              ),
            },
          ),
        ).toThrow();

        fixture.expectNoWrites();

        expect(fixture.get).not.toHaveBeenCalled();
      },
    );

    it("rejects creation of an archived entity", async () => {
      const fixture = await createFixture(definition);

      fixture.get.mockClear();

      expect(() =>
        executeGrowthOrganizationCreation(
          fixture.context,
          {
            ...fixture.input,
            creation: withConsistentChanges(
              fixture.input.creation,
              {
                archivedAt: TIMESTAMP,
              },
            ),
          },
        ),
      ).toThrow(
        "New organization entities cannot be archived.",
      );

      fixture.expectNoWrites();

      expect(fixture.get).not.toHaveBeenCalled();
    });
  },
);

/* =========================================================
   Canonical persistence document integrity
========================================================= */

describe.each(fixtures)(
  "$creation.kind canonical document integrity",
  (definition) => {
    it.each([
      { name: "" },
      { name: null },
      { name: 123 },
      { normalizedName: "incorrect-name" },
      { description: null },
      { color: "red" },
      { version: 0 },
      { version: -1 },
      { version: 1.5 },
      { version: Number.MAX_SAFE_INTEGER + 1 },
      { createdAt: "invalid-timestamp" },
      { updatedAt: "invalid-timestamp" },
      { updatedAt: "2026-12-13T11:00:00.000Z" },
      { unexpectedField: true },
      { description: undefined },
    ])(
      "rejects invalid persisted values: %j",
      async (changes) => {
        const fixture = await createFixture(definition);

        fixture.get.mockClear();

        expect(() =>
          executeGrowthOrganizationCreation(
            fixture.context,
            {
              ...fixture.input,
              creation: withConsistentChanges(
                fixture.input.creation,
                changes,
              ),
            },
          ),
        ).toThrow();

        fixture.expectNoWrites();

        expect(fixture.get).not.toHaveBeenCalled();
      },
    );

    it("rejects a noncanonical display name", async () => {
      const fixture = await createFixture(definition);

      const name =
        fixture.input.creation.constructed.entity.name;

      fixture.get.mockClear();

      expect(() =>
        executeGrowthOrganizationCreation(
          fixture.context,
          {
            ...fixture.input,
            creation: withConsistentChanges(
              fixture.input.creation,
              {
                name: ` ${name} `,
              },
            ),
          },
        ),
      ).toThrow();

      fixture.expectNoWrites();

      expect(fixture.get).not.toHaveBeenCalled();
    });
  },
);

/* =========================================================
   Organization kind and parent integrity
========================================================= */

describe("creation kind and parent integrity", () => {
  it.each([
    { fixtureIndex: 0, kind: "category" },
    { fixtureIndex: 1, kind: "subcategory" },
    { fixtureIndex: 2, kind: "domain" },
    { fixtureIndex: 3, kind: "domain" },
  ])(
    "rejects incorrect entity kind: %j",
    async ({ fixtureIndex, kind }) => {
      const fixture = await createFixture(
        fixtures[fixtureIndex],
      );

      expect(() =>
        executeGrowthOrganizationCreation(
          fixture.context,
          {
            ...fixture.input,
            creation: withConsistentChanges(
              fixture.input.creation,
              { kind },
            ),
          },
        ),
      ).toThrow();

      fixture.expectNoWrites();
    },
  );

  it("rejects a self-parent category", async () => {
    const fixture = await createFixture(fixtures[1]);

    expect(() =>
      executeGrowthOrganizationCreation(
        fixture.context,
        {
          ...fixture.input,
          creation: withConsistentChanges(
            fixture.input.creation,
            {
              domainId: ENTITY_ID,
            },
          ),
        },
      ),
    ).toThrow();

    fixture.expectNoWrites();
  });

  it("rejects a self-parent subcategory", async () => {
    const fixture = await createFixture(fixtures[2]);

    expect(() =>
      executeGrowthOrganizationCreation(
        fixture.context,
        {
          ...fixture.input,
          creation: withConsistentChanges(
            fixture.input.creation,
            {
              categoryId: ENTITY_ID,
            },
          ),
        },
      ),
    ).toThrow();

    fixture.expectNoWrites();
  });

  it("rejects an unsupported creation discriminator", async () => {
    const fixture = await createFixture(fixtures[0]);

    expect(() =>
      executeGrowthOrganizationCreation(
        fixture.context,
        {
          ...fixture.input,
          creation: {
            ...fixture.input.creation,
            kind: "unsupported",
          } as unknown as GrowthPreparedCreation,
        },
      ),
    ).toThrow(
      "Unsupported organization creation kind.",
    );

    fixture.expectNoWrites();
  });
});

/* =========================================================
   Prepared reservation identity integrity
========================================================= */

describe.each(fixtures)(
  "$creation.kind reservation identity integrity",
  (definition) => {
    it("rejects a mismatched reservation entity identifier", async () => {
      const fixture = await createFixture(definition);

      fixture.get.mockClear();

      expect(() =>
        executeGrowthOrganizationCreation(
          fixture.context,
          {
            ...fixture.input,
            reservation: {
              ...fixture.input.reservation,
              entityId: "another-entity",
            },
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();

      expect(fixture.get).not.toHaveBeenCalled();
    });

    it("rejects a reservation for a different canonical name", async () => {
      const fixture = await createFixture(definition);

      fixture.get.mockClear();

      expect(() =>
        executeGrowthOrganizationCreation(
          fixture.context,
          {
            ...fixture.input,
            creation: withConsistentChanges(
              fixture.input.creation,
              {
                name: "Different Name",
                normalizedName: "different name",
              },
            ),
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();

      expect(fixture.get).not.toHaveBeenCalled();
    });

    it("rejects a fabricated reservation identity", async () => {
      const fixture = await createFixture(definition);

      const destination =
        fixture.input.reservation.destination;

      expect(() =>
        executeGrowthOrganizationCreation(
          fixture.context,
          {
            ...fixture.input,
            reservation: {
              ...fixture.input.reservation,
              destination: {
                ...destination,
                identity: {
                  ...destination.identity,
                  normalizedName: "fabricated-name",
                },
              },
            },
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
    });

    it("rejects a mismatched reservation document identifier", async () => {
      const fixture = await createFixture(definition);

      expect(() =>
        executeGrowthOrganizationCreation(
          fixture.context,
          {
            ...fixture.input,
            reservation: {
              ...fixture.input.reservation,
              destination: {
                ...fixture.input.reservation.destination,
                documentId: "b".repeat(64),
              },
            },
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
    });

    it("accepts capitalization changes preserving canonical identity", async () => {
      const fixture = await createFixture(definition);

      const name =
        fixture.input.creation.constructed.entity.name;

      const creation = withConsistentChanges(
        fixture.input.creation,
        {
          name: name.toUpperCase(),
        },
      );

      executeGrowthOrganizationCreation(
        fixture.context,
        {
          ...fixture.input,
          creation,
        },
      );

      expect(fixture.create).toHaveBeenCalledTimes(2);

      expect(fixture.create).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          path: fixture.reservationPath,
        }),
        fixture.expectedReservation,
      );

      expect(fixture.create).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          path: fixture.entityPath,
        }),
        creation.constructed.document,
      );
    });
  },
);

/* =========================================================
   Reservation scope integrity
========================================================= */

describe("creation reservation scope integrity", () => {
  it("rejects a category reservation for another domain", async () => {
    const fixture = await createFixture(fixtures[1]);

    expect(() =>
      executeGrowthOrganizationCreation(
        fixture.context,
        {
          ...fixture.input,
          creation: withConsistentChanges(
            fixture.input.creation,
            {
              domainId: "another-domain",
            },
          ),
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoWrites();
  });

  it("rejects a subcategory reservation for another category", async () => {
    const fixture = await createFixture(fixtures[2]);

    expect(() =>
      executeGrowthOrganizationCreation(
        fixture.context,
        {
          ...fixture.input,
          creation: withConsistentChanges(
            fixture.input.creation,
            {
              categoryId: "another-category",
            },
          ),
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoWrites();
  });

  const crossKindCases = fixtures.flatMap(
    (_, sourceIndex) =>
      fixtures.flatMap(
        (_, destinationIndex) =>
          sourceIndex === destinationIndex
            ? []
            : [{ sourceIndex, destinationIndex }],
      ),
  );

  it.each(crossKindCases)(
    "rejects cross-kind reservation: %j",
    async ({ sourceIndex, destinationIndex }) => {
      const source = await createFixture(
        fixtures[sourceIndex],
      );

      const destination = await createFixture(
        fixtures[destinationIndex],
      );

      expect(() =>
        executeGrowthOrganizationCreation(
          source.context,
          {
            ...source.input,
            reservation: destination.input.reservation,
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      source.expectNoWrites();

      destination.expectNoWrites();
    },
  );
});

/* =========================================================
   Reservation provenance and transaction isolation
========================================================= */

describe.each(fixtures)(
  "$creation.kind reservation provenance",
  (definition) => {
    it("rejects a copied reservation loading result", async () => {
      const fixture = await createFixture(definition);

      expect(() =>
        executeGrowthOrganizationCreation(
          fixture.context,
          {
            ...fixture.input,
            reservation: {
              ...fixture.input.reservation,
              destination: {
                ...fixture.input.reservation.destination,
              },
            },
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
    });

    it("rejects a deeply cloned reservation preparation", async () => {
      const fixture = await createFixture(definition);

      const destination =
        fixture.input.reservation.destination;

      const clonedReservation = {
        ...fixture.input.reservation,
        destination: {
          ...destination,
          identity: structuredClone(
            destination.identity,
          ),
        },
      };

      expect(() =>
        executeGrowthOrganizationCreation(
          fixture.context,
          {
            ...fixture.input,
            reservation: clonedReservation,
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
    });

    it("rejects a reservation prepared in another transaction", async () => {
      const first = await createFixture(definition);

      const second = await createFixture(definition);

      first.get.mockClear();
      second.get.mockClear();

      expect(() =>
        executeGrowthOrganizationCreation(
          second.context,
          {
            ...second.input,
            reservation: first.input.reservation,
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      first.expectNoWrites();
      second.expectNoWrites();

      expect(first.get).not.toHaveBeenCalled();
      expect(second.get).not.toHaveBeenCalled();
    });

    it("rejects a reservation prepared against another database", async () => {
      const first = await createFixture(definition);

      const second = await createFixture(definition);

      expect(() =>
        executeGrowthOrganizationCreation(
          {
            ...first.context,
            database: second.context.database,
          },
          first.input,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      first.expectNoWrites();
      second.expectNoWrites();
    });

    it("rejects a reservation reference belonging to another user", async () => {
      const fixture = await createFixture(definition);

      const destination =
        fixture.input.reservation.destination;

      expect(() =>
        executeGrowthOrganizationCreation(
          fixture.context,
          {
            ...fixture.input,
            reservation: {
              ...fixture.input.reservation,
              destination: {
                ...destination,
                reference: {
                  id: destination.documentId,
                  path:
                    `users/another-user/growthUniqueKeys/${destination.documentId}`,
                } as unknown as DocumentReference,
              },
            },
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
    });

    it("rejects a reservation reference in another collection", async () => {
      const fixture = await createFixture(definition);

      const destination =
        fixture.input.reservation.destination;

      expect(() =>
        executeGrowthOrganizationCreation(
          fixture.context,
          {
            ...fixture.input,
            reservation: {
              ...fixture.input.reservation,
              destination: {
                ...destination,
                reference: {
                  id: destination.documentId,
                  path:
                    `users/${USER_ID}/incorrectCollection/${destination.documentId}`,
                } as unknown as DocumentReference,
              },
            },
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
    });
  },
);

/* =========================================================
   Transaction failure propagation
========================================================= */

describe.each(fixtures)(
  "$creation.kind execution failure propagation",
  (definition) => {
    it("propagates reservation staging failures", async () => {
      const fixture = await createFixture(definition);

      const failure = new Error(
        "Reservation creation staging failed.",
      );

      fixture.get.mockClear();

      fixture.create.mockImplementationOnce(() => {
        throw failure;
      });

      expect(() =>
        executeGrowthOrganizationCreation(
          fixture.context,
          fixture.input,
        ),
      ).toThrow(failure);

      expect(fixture.create).toHaveBeenCalledTimes(1);

      expect(fixture.create).toHaveBeenCalledWith(
        expect.objectContaining({
          path: fixture.reservationPath,
        }),
        fixture.expectedReservation,
      );

      expect(fixture.get).not.toHaveBeenCalled();
      expect(fixture.set).not.toHaveBeenCalled();
      expect(fixture.update).not.toHaveBeenCalled();
      expect(fixture.remove).not.toHaveBeenCalled();
    });

    it("propagates entity staging failures", async () => {
      const fixture = await createFixture(definition);

      const failure = new Error(
        "Entity creation staging failed.",
      );

      fixture.get.mockClear();

      fixture.create
        .mockImplementationOnce(() => undefined)
        .mockImplementationOnce(() => {
          throw failure;
        });

      expect(() =>
        executeGrowthOrganizationCreation(
          fixture.context,
          fixture.input,
        ),
      ).toThrow(failure);

      expect(fixture.create).toHaveBeenCalledTimes(2);

      expect(fixture.get).not.toHaveBeenCalled();
      expect(fixture.set).not.toHaveBeenCalled();
      expect(fixture.update).not.toHaveBeenCalled();
      expect(fixture.remove).not.toHaveBeenCalled();
    });

    it("preserves reservation preparation during execution", async () => {
      const fixture = await createFixture(definition);

      const reservation =
        fixture.input.reservation;

      const destination = reservation.destination;

      const originalIdentity = structuredClone(
        destination.identity,
      );

      const originalDocumentId =
        destination.documentId;

      executeGrowthOrganizationCreation(
        fixture.context,
        fixture.input,
      );

      expect(fixture.input.reservation).toBe(
        reservation,
      );

      expect(reservation.destination).toBe(
        destination,
      );

      expect(destination.identity).toEqual(
        originalIdentity,
      );

      expect(destination.documentId).toBe(
        originalDocumentId,
      );

      expect(reservation.entityId).toBe(ENTITY_ID);
    });
  },
);
