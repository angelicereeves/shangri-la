import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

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
  loadTestNameReservation,
} from "./nameReservationTestFixtures";

import {
  acquireGrowthOrganizationNameReservation,
} from "./nameReservationAcquisition";

import {
  releaseGrowthOrganizationNameReservation,
} from "./nameReservationRelease";

import {
  transferGrowthOrganizationNameReservation,
} from "./nameReservationTransfer";

import type {
  GrowthMissingNameReservation,
  GrowthExistingNameReservation,
} from "./nameReservationAssertions";

const USER_ID = "user-1";
const ENTITY_ID = "entity-1";
const CREATED_AT = "2026-12-13T12:00:00.000Z";
const TIMESTAMP = "2026-12-13T13:00:00.000Z";

function createMissing(
  name: string,
): GrowthMissingNameReservation {
  const identity =
    createGrowthOrganizationNameReservationIdentity(
      { kind: "domain" },
      name,
    );

  const documentId =
    deriveGrowthOrganizationNameReservationId(
      identity,
    );

  return {
    status: "missing",
    identity,
    documentId,
    reference: {
      id: documentId,
      path: `users/${USER_ID}/growthUniqueKeys/${documentId}`,
    } as unknown as DocumentReference,
  };
}

function createExisting(
  name: string,
): GrowthExistingNameReservation {
  const missing = createMissing(name);

  return {
    ...missing,
    status: "existing",
    reservation: {
      id: missing.documentId,
      userId: USER_ID,
      entityId: ENTITY_ID,
      scope: missing.identity.scope,
      normalizedName: missing.identity.normalizedName,
      createdAt: CREATED_AT,
    },
  };
}

async function createFixture() {
  const doc = vi.fn((path: string) => ({
    id: path.split("/").at(-1),
    path,
  }));

  const database = {
    doc,
    collection: (collectionName: string) => ({
      doc: (userId: string) => ({
        collection: (childCollection: string) => ({
          doc: (documentId: string) =>
            doc(
              `${collectionName}/${userId}/${childCollection}/${documentId}`,
            ),
        }),
      }),
    }),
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

  const source = await loadTestNameReservation(
    context,
    createExisting("Development"),
  );

  const destination = await loadTestNameReservation(
    context,
    createMissing("Programming"),
  );

  get.mockClear();

  function expectNoEffects() {
    expect(get).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  }

  return {
    context,
    source,
    destination,
    get,
    create,
    remove,
    expectNoEffects,
  };
}

type Fixture = Awaited<
  ReturnType<typeof createFixture>
>;

const operations = [
  "acquisition",
  "release",
  "transfer",
] as const;

type Operation = typeof operations[number];

function execute(
  operation: Operation,
  fixture: Fixture,
  context = fixture.context,
  source = fixture.source,
  destination = fixture.destination,
) {
  switch (operation) {
    case "acquisition":
      return acquireGrowthOrganizationNameReservation(
        context,
        {
          loaded: destination,
          entityId: ENTITY_ID,
          timestamp: TIMESTAMP,
        },
      );

    case "release":
      return releaseGrowthOrganizationNameReservation(
        context,
        {
          loaded: source,
          entityId: ENTITY_ID,
        },
      );

    case "transfer":
      return transferGrowthOrganizationNameReservation(
        context,
        {
          source,
          destination,
          entityId: ENTITY_ID,
          timestamp: TIMESTAMP,
        },
      );
  }
}

/* =========================================================
   Authoritative mutation controls
========================================================= */

describe("reservation mutation provenance controls", () => {
  it.each(operations)(
    "accepts authoritative results for %s",
    async (operation) => {
      const fixture = await createFixture();

      expect(() =>
        execute(operation, fixture),
      ).not.toThrow();

      expect(fixture.get).not.toHaveBeenCalled();

      expect(fixture.create).toHaveBeenCalledTimes(
        operation === "release" ? 0 : 1,
      );

      expect(fixture.remove).toHaveBeenCalledTimes(
        operation === "acquisition" ? 0 : 1,
      );
    },
  );
});

/* =========================================================
   Context isolation across every mutation utility
========================================================= */

describe("reservation mutation context isolation", () => {
  it.each(operations)(
    "rejects cross-transaction %s",
    async (operation) => {
      const fixture = await createFixture();
      const another = await createFixture();

      expect(() =>
        execute(
          operation,
          fixture,
          {
            ...fixture.context,
            transaction: another.context.transaction,
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoEffects();
      another.expectNoEffects();
    },
  );

  it.each(operations)(
    "rejects cross-database %s",
    async (operation) => {
      const fixture = await createFixture();
      const another = await createFixture();

      expect(() =>
        execute(
          operation,
          fixture,
          {
            ...fixture.context,
            database: another.context.database,
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoEffects();
      another.expectNoEffects();
    },
  );

  it.each(operations)(
    "rejects cross-user %s",
    async (operation) => {
      const fixture = await createFixture();

      expect(() =>
        execute(
          operation,
          fixture,
          {
            ...fixture.context,
            userId: "another-user",
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoEffects();
    },
  );
});

/* =========================================================
   Fabricated and copied mutation inputs
========================================================= */

describe("reservation mutation authenticity", () => {
  it.each(operations)(
    "rejects fabricated results for %s",
    async (operation) => {
      const fixture = await createFixture();

      expect(() =>
        execute(
          operation,
          fixture,
          fixture.context,
          createExisting("Development"),
          createMissing("Programming"),
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoEffects();
    },
  );

  it.each(operations)(
    "rejects copied results for %s",
    async (operation) => {
      const fixture = await createFixture();

      expect(() =>
        execute(
          operation,
          fixture,
          fixture.context,
          { ...fixture.source },
          { ...fixture.destination },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoEffects();
    },
  );

  it("rejects an unauthoritative transfer source independently", async () => {
    const fixture = await createFixture();

    expect(() =>
      execute(
        "transfer",
        fixture,
        fixture.context,
        { ...fixture.source },
        fixture.destination,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoEffects();
  });

  it("rejects an unauthoritative transfer destination independently", async () => {
    const fixture = await createFixture();

    expect(() =>
      execute(
        "transfer",
        fixture,
        fixture.context,
        fixture.source,
        { ...fixture.destination },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoEffects();
  });

  it("rejects a transfer source from another transaction", async () => {
    const fixture = await createFixture();
    const another = await createFixture();

    expect(() =>
      execute(
        "transfer",
        fixture,
        fixture.context,
        another.source,
        fixture.destination,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoEffects();
    another.expectNoEffects();
  });

  it("rejects a transfer destination from another transaction", async () => {
    const fixture = await createFixture();
    const another = await createFixture();

    expect(() =>
      execute(
        "transfer",
        fixture,
        fixture.context,
        fixture.source,
        another.destination,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoEffects();
    another.expectNoEffects();
  });

  it("enforces provenance for unchanged transfers", async () => {
    const fixture = await createFixture();

    expect(() =>
      transferGrowthOrganizationNameReservation(
        fixture.context,
        {
          source: fixture.source,
          destination: { ...fixture.source },
          entityId: ENTITY_ID,
          timestamp: TIMESTAMP,
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoEffects();
  });
});

/* =========================================================
   Transaction retry-attempt isolation
========================================================= */

describe("reservation mutation retry-attempt isolation", () => {
  it.each(operations)(
    "rejects previous-attempt results for %s",
    async (operation) => {
      const fixture = await createFixture();

      const retryContext = {
        ...fixture.context,
      };

      expect(retryContext).not.toBe(fixture.context);

      expect(retryContext.transaction).toBe(
        fixture.context.transaction,
      );

      expect(() =>
        execute(
          operation,
          fixture,
          retryContext,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoEffects();
    },
  );

  it.each(operations)(
    "accepts freshly loaded retry results for %s",
    async (operation) => {
      const fixture = await createFixture();

      const retryContext = {
        ...fixture.context,
      };

      const source = await loadTestNameReservation(
        retryContext,
        createExisting("Development"),
      );

      const destination = await loadTestNameReservation(
        retryContext,
        createMissing("Programming"),
      );

      fixture.get.mockClear();

      expect(() =>
        execute(
          operation,
          fixture,
          retryContext,
          source,
          destination,
        ),
      ).not.toThrow();

      expect(fixture.get).not.toHaveBeenCalled();

      expect(fixture.create).toHaveBeenCalledTimes(
        operation === "release" ? 0 : 1,
      );

      expect(fixture.remove).toHaveBeenCalledTimes(
        operation === "acquisition" ? 0 : 1,
      );
    },
  );

  it("rejects a stale transfer source with a fresh destination", async () => {
    const fixture = await createFixture();

    const retryContext = {
      ...fixture.context,
    };

    const destination = await loadTestNameReservation(
      retryContext,
      createMissing("Programming"),
    );

    fixture.get.mockClear();

    expect(() =>
      execute(
        "transfer",
        fixture,
        retryContext,
        fixture.source,
        destination,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoEffects();
  });

  it("rejects a fresh transfer source with a stale destination", async () => {
    const fixture = await createFixture();

    const retryContext = {
      ...fixture.context,
    };

    const source = await loadTestNameReservation(
      retryContext,
      createExisting("Development"),
    );

    fixture.get.mockClear();

    expect(() =>
      execute(
        "transfer",
        fixture,
        retryContext,
        source,
        fixture.destination,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoEffects();
  });
});

describe("reservation write consumption", () => {
  it.each([
    ["acquisition", "acquisition"],
    ["release", "release"],
    ["transfer", "transfer"],
    ["release", "transfer"],
    ["acquisition", "transfer"],
    ["transfer", "release"],
    ["transfer", "acquisition"],
  ] as const)("rejects %s followed by overlapping %s", async (first, second) => {
    const fixture = await createFixture();
    execute(first, fixture);
    fixture.create.mockClear();
    fixture.remove.mockClear();
    expect(() => execute(second, fixture)).toThrow(
      expect.objectContaining({ code: "INTEGRITY_ERROR" }),
    );
    fixture.expectNoEffects();
  });

  it("allows disjoint writes but rejects another load of the same key", async () => {
    const fixture = await createFixture();
    const duplicate = await loadTestNameReservation(
      fixture.context, createExisting("Development"),
    );
    execute("acquisition", fixture);
    execute("release", fixture);
    expect(() => execute("release", fixture, fixture.context, duplicate))
      .toThrow(expect.objectContaining({ code: "INTEGRITY_ERROR" }));
    expect(fixture.remove).toHaveBeenCalledTimes(1);
  });
});
