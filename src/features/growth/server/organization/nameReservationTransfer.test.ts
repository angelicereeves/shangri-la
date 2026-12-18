import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  loadTestNameReservation,
} from "./nameReservationTestFixtures";

import type {
  Firestore,
  Transaction,
  DocumentReference,
} from "firebase-admin/firestore";

import {
  createGrowthOrganizationNameReservationIdentity,
  deriveGrowthOrganizationNameReservationId,
} from "./nameReservationIdentity";

import {
  transferGrowthOrganizationNameReservation,
} from "./nameReservationTransfer";

import type {
  TransferGrowthNameReservationInput,
} from "./nameReservationTransfer";

import type {
  GrowthMissingNameReservation,
  GrowthExistingNameReservation,
} from "./nameReservationAssertions";

import type {
  GrowthOrganizationNameScope,
} from "@/types/growth/organization";

const USER_ID = "user-1";
const ENTITY_ID = "entity-1";
const CREATED_AT = "2026-12-13T12:00:00.000Z";
const TIMESTAMP = "2026-12-13T13:00:00.000Z";

const scopes = [
  { kind: "domain" },
  { kind: "category", domainId: "domain-1" },
  { kind: "subcategory", categoryId: "category-1" },
  { kind: "tag" },
] as const;

/* =========================================================
   Transactional transfer fixtures
========================================================= */

function createReference(
  documentId: string,
  userId = USER_ID,
): DocumentReference {
  return {
    id: documentId,
    path: `users/${userId}/growthUniqueKeys/${documentId}`,
  } as unknown as DocumentReference;
}

function createMissing(
  scope: GrowthOrganizationNameScope,
  name: string,
): GrowthMissingNameReservation {
  const identity =
    createGrowthOrganizationNameReservationIdentity(
      scope,
      name,
    );

  const documentId =
    deriveGrowthOrganizationNameReservationId(
      identity,
    );

  return {
    status: "missing",
    reference: createReference(documentId),
    documentId,
    identity,
  };
}

function createExisting(
  scope: GrowthOrganizationNameScope,
  name: string,
  entityId = ENTITY_ID,
  createdAt = CREATED_AT,
): GrowthExistingNameReservation {
  const missing = createMissing(scope, name);

  return {
    ...missing,
    status: "existing",
    reservation: {
      id: missing.documentId,
      userId: USER_ID,
      entityId,
      scope: missing.identity.scope,
      normalizedName: missing.identity.normalizedName,
      createdAt,
    },
  };
}

async function createFixture(
  sourceScope: GrowthOrganizationNameScope = {
    kind: "domain",
  },
  destinationScope: GrowthOrganizationNameScope =
    sourceScope,
  sourceName = "Development",
  destinationName = "Programming",
) {
  const source = createExisting(
    sourceScope,
    sourceName,
  );

  const destination = createMissing(
    destinationScope,
    destinationName,
  );

  const doc = vi.fn((path: string) => ({
    id: path.split("/").at(-1),
    path,
  }));

  const rootCollection = vi.fn(
    (collectionName: string) => ({
      doc: (userId: string) => ({
        collection: (childCollection: string) => ({
          doc: (documentId: string) =>
            doc(
              `${collectionName}/${userId}/${childCollection}/${documentId}`,
            ),
        }),
      }),
    }),
  );

  const database = {
    collection: rootCollection,
    doc,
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

  const context = {
    userId: USER_ID,
    database,
    transaction,
  };

  const authoritativeSource =
    await loadTestNameReservation(context, source);

  const authoritativeDestination =
    source.documentId === destination.documentId
      ? authoritativeSource
      : await loadTestNameReservation(context, destination);

  get.mockClear();

  const input: TransferGrowthNameReservationInput = {
    source: authoritativeSource,
    destination: authoritativeDestination,
    entityId: ENTITY_ID,
    timestamp: TIMESTAMP,
  };

  function expectNoWrites() {
    expect(create).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  }

  return {
    source: authoritativeSource,
    destination: authoritativeDestination,
    context,
    input,
    get,
    create,
    set,
    update,
    remove,
    expectNoWrites,
  };
}

/* =========================================================
   Successful reservation transfers
========================================================= */

describe("transactional reservation transfer", () => {
  it.each(scopes)(
    "transfers a renamed $kind reservation",
    async (scope) => {
      const fixture = await createFixture(scope);

      const result =
        transferGrowthOrganizationNameReservation(
          fixture.context,
          fixture.input,
        );

      const expected = {
        id: fixture.destination.documentId,
        userId: USER_ID,
        entityId: ENTITY_ID,
        scope: fixture.destination.identity.scope,
        normalizedName: "programming",
        createdAt: TIMESTAMP,
      };

      expect(result).toEqual({
        changed: true,
        previousReservation: fixture.source.reservation,
        reservation: expected,
      });

      expect(fixture.create).toHaveBeenCalledTimes(1);

      expect(fixture.create).toHaveBeenCalledWith(
        fixture.destination.reference,
        expected,
      );

      expect(fixture.remove).toHaveBeenCalledTimes(1);

      expect(fixture.remove).toHaveBeenCalledWith(
        fixture.source.reference,
      );

      expect(fixture.set).not.toHaveBeenCalled();
      expect(fixture.update).not.toHaveBeenCalled();
      expect(fixture.get).not.toHaveBeenCalled();
    },
  );

  it("transfers a category between domains", async () => {
    const fixture = await createFixture(
      { kind: "category", domainId: "domain-1" },
      { kind: "category", domainId: "domain-2" },
      "Development",
      "Development",
    );

    const result =
      transferGrowthOrganizationNameReservation(
        fixture.context,
        fixture.input,
      );

    expect(result.changed).toBe(true);

    expect(result.reservation.scope).toEqual({
      kind: "category",
      domainId: "domain-2",
    });

    expect(result.reservation.normalizedName).toBe(
      "development",
    );

    expect(result.reservation.entityId).toBe(
      ENTITY_ID,
    );

    expect(fixture.create).toHaveBeenCalledTimes(1);
    expect(fixture.remove).toHaveBeenCalledTimes(1);
  });

  it("transfers a subcategory between categories", async () => {
    const fixture = await createFixture(
      { kind: "subcategory", categoryId: "category-1" },
      { kind: "subcategory", categoryId: "category-2" },
      "Development",
      "Development",
    );

    const result =
      transferGrowthOrganizationNameReservation(
        fixture.context,
        fixture.input,
      );

    expect(result.changed).toBe(true);

    expect(result.reservation.scope).toEqual({
      kind: "subcategory",
      categoryId: "category-2",
    });

    expect(result.reservation.entityId).toBe(
      ENTITY_ID,
    );

    expect(fixture.create).toHaveBeenCalledTimes(1);
    expect(fixture.remove).toHaveBeenCalledTimes(1);
  });

  it("supports simultaneous name and scope changes", async () => {
    const fixture = await createFixture(
      { kind: "category", domainId: "domain-1" },
      { kind: "category", domainId: "domain-2" },
    );

    const result =
      transferGrowthOrganizationNameReservation(
        fixture.context,
        fixture.input,
      );

    expect(result.changed).toBe(true);

    expect(result.reservation.scope).toEqual({
      kind: "category",
      domainId: "domain-2",
    });

    expect(result.reservation.normalizedName).toBe(
      "programming",
    );
  });

  it("stages creation before deletion", async () => {
    const fixture = await createFixture();

    transferGrowthOrganizationNameReservation(
      fixture.context,
      fixture.input,
    );

    expect(
      fixture.create.mock.invocationCallOrder[0],
    ).toBeLessThan(
      fixture.remove.mock.invocationCallOrder[0],
    );
  });
});

/* =========================================================
   Unchanged canonical identities
========================================================= */

describe("unchanged reservation transfers", () => {
  it.each(scopes)(
    "preserves an unchanged $kind reservation",
    async (scope) => {
      const fixture = await createFixture(scope);

      const result =
        transferGrowthOrganizationNameReservation(
          fixture.context,
          {
            ...fixture.input,
            destination: fixture.source,
          },
        );

      expect(result).toEqual({
        changed: false,
        reservation: fixture.source.reservation,
      });

      fixture.expectNoWrites();
      expect(fixture.get).not.toHaveBeenCalled();
    },
  );

  it.each(scopes)(
    "preserves a capitalization-only $kind rename",
    async (scope) => {
      const fixture = await createFixture(scope);

      const destination = await loadTestNameReservation(
        fixture.context,
        createExisting(scope, "DEVELOPMENT"),
      );

      fixture.get.mockClear();

      const result =
        transferGrowthOrganizationNameReservation(
          fixture.context,
          {
            ...fixture.input,
            destination,
          },
        );

      expect(result.changed).toBe(false);

      expect(result.reservation.createdAt).toBe(
        CREATED_AT,
      );

      fixture.expectNoWrites();
    },
  );

  it("preserves canonically equivalent Unicode names", async () => {
    const scope = { kind: "domain" } as const;

    const fixture = await createFixture(
      scope,
      scope,
      "Café",
      "Cafe\u0301",
    );

    const destination = await loadTestNameReservation(
      fixture.context,
      createExisting(scope, "Cafe\u0301"),
    );

    fixture.get.mockClear();

    const result =
      transferGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          destination,
        },
      );

    expect(result.changed).toBe(false);
    fixture.expectNoWrites();
  });

  it("rejects a missing unchanged destination", async () => {
    const fixture = await createFixture();

    const alternative = await loadTestNameReservation(
      fixture.context,
      createMissing(
            { kind: "domain" },
            "Development",
          ),
    );

    fixture.get.mockClear();

    expect(() =>
      transferGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          destination: alternative,
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoWrites();
  });

  it("rejects inconsistent unchanged timestamps", async () => {
    const fixture = await createFixture();

    const alternative = await loadTestNameReservation(
      fixture.context,
      createExisting(
            { kind: "domain" },
            "Development",
            ENTITY_ID,
            TIMESTAMP,
          ),
    );

    fixture.get.mockClear();

    expect(() =>
      transferGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          destination: alternative,
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoWrites();
  });
});

/* =========================================================
   Reservation conflicts
========================================================= */

describe("reservation transfer conflicts", () => {
  it.each(scopes)(
    "rejects an occupied $kind destination",
    async (scope) => {
      const fixture = await createFixture(scope);

      const alternative = await loadTestNameReservation(
        fixture.context,
        createExisting(
              scope,
              "Programming",
              "another-entity",
            ),
      );

      fixture.get.mockClear();

      expect(() =>
        transferGrowthOrganizationNameReservation(
          fixture.context,
          {
            ...fixture.input,
            destination: alternative,
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "VALIDATION_FAILED",
        }),
      );

      fixture.expectNoWrites();
    },
  );

  it.each(scopes)(
    "rejects duplicate $kind ownership",
    async (scope) => {
      const fixture = await createFixture(scope);

      const alternative = await loadTestNameReservation(
        fixture.context,
        createExisting(
              scope,
              "Programming",
            ),
      );

      fixture.get.mockClear();

      expect(() =>
        transferGrowthOrganizationNameReservation(
          fixture.context,
          {
            ...fixture.input,
            destination: alternative,
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
    },
  );

  it.each(scopes)(
    "rejects a missing $kind source",
    async (scope) => {
      const fixture = await createFixture(scope);

      const alternative = await loadTestNameReservation(
        fixture.context,
        createMissing(
              scope,
              "Development",
            ),
      );

      fixture.get.mockClear();

      expect(() =>
        transferGrowthOrganizationNameReservation(
          fixture.context,
          {
            ...fixture.input,
            source: alternative,
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
    },
  );

  it.each(scopes)(
    "rejects incorrect $kind source ownership",
    async (scope) => {
      const fixture = await createFixture(scope);

      const alternative = await loadTestNameReservation(
        fixture.context,
        createExisting(
              scope,
              "Development",
              "another-entity",
            ),
      );

      fixture.get.mockClear();

      expect(() =>
        transferGrowthOrganizationNameReservation(
          fixture.context,
          {
            ...fixture.input,
            source: alternative,
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
    },
  );
});

/* =========================================================
   Transfer integrity
========================================================= */

describe("reservation transfer integrity", () => {
  const incompatibleScopes = scopes.flatMap(
    (source) =>
      scopes
        .filter(
          (destination) =>
            source.kind !== destination.kind,
        )
        .map(
          (destination) =>
            [source, destination] as const,
        ),
  );

  it.each(incompatibleScopes)(
    "rejects incompatible entity kinds %#",
    async (sourceScope, destinationScope) => {
      const fixture = await createFixture(
        sourceScope,
        destinationScope,
      );

      expect(() =>
        transferGrowthOrganizationNameReservation(
          fixture.context,
          fixture.input,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
    },
  );

  it.each(["source", "destination"] as const)(
    "rejects an incorrect %s owner reference",
    async (side) => {
      const fixture = await createFixture();

      const loaded = fixture[side];

      expect(() =>
        transferGrowthOrganizationNameReservation(
          fixture.context,
          {
            ...fixture.input,
            [side]: {
              ...loaded,
              reference: createReference(
                loaded.documentId,
                "another-user",
              ),
            },
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
    },
  );

  it.each(["source", "destination"] as const)(
    "rejects a mismatched %s identifier",
    async (side) => {
      const fixture = await createFixture();

      expect(() =>
        transferGrowthOrganizationNameReservation(
          fixture.context,
          {
            ...fixture.input,
            [side]: {
              ...fixture[side],
              documentId: "b".repeat(64),
            },
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
    },
  );

  it.each([
    { userId: "another-user" },
    { normalizedName: "incorrect" },
    { createdAt: "invalid-timestamp" },
    { id: "b".repeat(64) },
    { scope: { kind: "tag" as const } },
    { unexpected: true },
  ])("rejects corrupted source documents %#", async (changes) => {
    const fixture = await createFixture();

    expect(() =>
      transferGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          source: {
            ...fixture.source,
            reservation: {
              ...fixture.source.reservation,
              ...changes,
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

  it.each([
    "",
    " ",
    "invalid/entity",
    " entity-1",
    "entity-1 ",
  ])("rejects invalid entity identifiers %#", async (entityId) => {
    const fixture = await createFixture();

    expect(() =>
      transferGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          entityId,
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoWrites();
  });

  it.each([
    "",
    "invalid-timestamp",
    "2026-12-13",
  ])("rejects invalid replacement timestamps %#", async (timestamp) => {
    const fixture = await createFixture();

    expect(() =>
      transferGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          timestamp,
        },
      ),
    ).toThrow();

    fixture.expectNoWrites();
  });

  it("rejects a replacement timestamp preceding the source", async () => {
    const fixture = await createFixture();

    expect(() =>
      transferGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          timestamp: "2026-12-13T11:00:00.000Z",
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoWrites();
  });

  it("rejects a self-parent category destination", async () => {
    const fixture = await createFixture(
      { kind: "category", domainId: "domain-1" },
      { kind: "category", domainId: ENTITY_ID },
    );

    expect(() =>
      transferGrowthOrganizationNameReservation(
        fixture.context,
        fixture.input,
      ),
    ).toThrow();

    fixture.expectNoWrites();
  });

  it("rejects a self-parent subcategory destination", async () => {
    const fixture = await createFixture(
      { kind: "subcategory", categoryId: "category-1" },
      { kind: "subcategory", categoryId: ENTITY_ID },
    );

    expect(() =>
      transferGrowthOrganizationNameReservation(
        fixture.context,
        fixture.input,
      ),
    ).toThrow();

    fixture.expectNoWrites();
  });
});

/* =========================================================
   Isolation and transaction failure propagation
========================================================= */

describe("reservation transfer isolation", () => {
  it("does not mutate transfer inputs", async () => {
    const fixture = await createFixture();

    const original = structuredClone(fixture.input);

    transferGrowthOrganizationNameReservation(
      fixture.context,
      fixture.input,
    );

    expect(fixture.input).toEqual(original);
  });

  it("does not delete the source if creation staging fails", async () => {
    const fixture = await createFixture();

    const failure = new Error(
      "Creation staging failed",
    );

    fixture.create.mockImplementation(() => {
      throw failure;
    });

    expect(() =>
      transferGrowthOrganizationNameReservation(
        fixture.context,
        fixture.input,
      ),
    ).toThrow(failure);

    expect(fixture.create).toHaveBeenCalledTimes(1);
    expect(fixture.remove).not.toHaveBeenCalled();
  });

  it("propagates deletion staging failures", async () => {
    const fixture = await createFixture();

    const failure = new Error(
      "Deletion staging failed",
    );

    fixture.remove.mockImplementation(() => {
      throw failure;
    });

    expect(() =>
      transferGrowthOrganizationNameReservation(
        fixture.context,
        fixture.input,
      ),
    ).toThrow(failure);

    expect(fixture.create).toHaveBeenCalledTimes(1);
    expect(fixture.remove).toHaveBeenCalledTimes(1);
  });

  it("returns independently parsed reservation objects", async () => {
    const fixture = await createFixture();

    const result =
      transferGrowthOrganizationNameReservation(
        fixture.context,
        fixture.input,
      );

    expect(result.changed).toBe(true);

    if (result.changed) {
      expect(result.previousReservation).not.toBe(
        fixture.source.reservation,
      );

      expect(result.reservation.scope).not.toBe(
        fixture.destination.identity.scope,
      );
    }
  });
});
