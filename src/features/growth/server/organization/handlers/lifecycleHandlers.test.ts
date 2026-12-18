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

import {
  createGrowthDomainCandidate,
  createGrowthCategoryCandidate,
  createGrowthSubcategoryCandidate,
  createGrowthTagCandidate,
} from "../entityConstruction";

import {
  deriveGrowthEntityReservationIdentity,
} from "../entityReservationIdentity";

import {
  deriveGrowthOrganizationNameReservationId,
} from "../nameReservationIdentity";

import type {
  GrowthOrganizationExecutionContext,
  GrowthOrganizationMutationHandler,
} from "../transactionContracts";

import type {
  GrowthOrganizationOperation,
} from "@/types/growth/organizationOperations";

import { handleGrowthArchiveDomain } from "./archiveDomain";
import { handleGrowthArchiveCategory } from "./archiveCategory";
import { handleGrowthArchiveSubcategory } from "./archiveSubcategory";
import { handleGrowthArchiveTag } from "./archiveTag";

import { handleGrowthRestoreDomain } from "./restoreDomain";
import { handleGrowthRestoreCategory } from "./restoreCategory";
import { handleGrowthRestoreSubcategory } from "./restoreSubcategory";
import { handleGrowthRestoreTag } from "./restoreTag";

const USER_ID = "user-001";

const CREATED_AT = "2026-12-13T12:00:00.000Z";
const ARCHIVED_AT = "2026-12-14T12:00:00.000Z";
const UPDATED_AT = "2026-12-16T12:00:00.000Z";

const KINDS = [
  "domain",
  "category",
  "subcategory",
  "tag",
] as const;

type Kind = typeof KINDS[number];
type Action = "archive" | "restore";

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

function userPath(
  collectionName: string,
  id: string,
) {
  return [
    COLLECTIONS.USERS,
    USER_ID,
    collectionName,
    id,
  ].join("/");
}

function createHarness(
  kind: Kind,
  options: {
    archived?: boolean;
    archivedDomain?: boolean;
    archivedCategory?: boolean;
    missingReservation?: boolean;
  } = {},
) {
  function context(generatedEntityId: string) {
    return {
      userId: USER_ID,
      generatedEntityId,
      timestamp: CREATED_AT,
    };
  }

  const domain = createGrowthDomainCandidate(
    context("domain-001"),
    {
      name: "Professional development",
      order: 0,
    },
  );

  const category = createGrowthCategoryCandidate(
    context("category-001"),
    {
      domainId: domain.entity.id,
      name: "Software development",
      order: 1,
    },
  );

  const subcategory = createGrowthSubcategoryCandidate(
    context("subcategory-001"),
    {
      categoryId: category.entity.id,
      name: "Frontend development",
      order: 2,
    },
  );

  const tag = createGrowthTagCandidate(
    context("tag-001"),
    {
      name: "Practice",
    },
  );

  const fixtures = {
    domain: {
      candidate: domain,
      collection: COLLECTIONS.GROWTH_DOMAINS,
      identity: deriveGrowthEntityReservationIdentity({
        kind: "domain",
        entity: domain.entity,
      }),
    },
    category: {
      candidate: category,
      collection: COLLECTIONS.GROWTH_CATEGORIES,
      identity: deriveGrowthEntityReservationIdentity({
        kind: "category",
        entity: category.entity,
      }),
    },
    subcategory: {
      candidate: subcategory,
      collection: COLLECTIONS.GROWTH_CATEGORIES,
      identity: deriveGrowthEntityReservationIdentity({
        kind: "subcategory",
        entity: subcategory.entity,
      }),
    },
    tag: {
      candidate: tag,
      collection: COLLECTIONS.GROWTH_TAGS,
      identity: deriveGrowthEntityReservationIdentity({
        kind: "tag",
        entity: tag.entity,
      }),
    },
  };

  const documents = new Map<string, unknown>();

  for (const fixtureKind of KINDS) {
    const fixture = fixtures[fixtureKind];

    const archived =
      (fixtureKind === kind && options.archived) ||
      (fixtureKind === "domain" &&
        options.archivedDomain) ||
      (fixtureKind === "category" &&
        options.archivedCategory);

    const document = {
      ...fixture.candidate.document,
      ...(archived
        ? {
            archivedAt: ARCHIVED_AT,
            updatedAt: ARCHIVED_AT,
            version: 2,
          }
        : {}),
    };

    documents.set(
      userPath(
        fixture.collection,
        fixture.candidate.entity.id,
      ),
      document,
    );

    const reservationId =
      deriveGrowthOrganizationNameReservationId(
        fixture.identity,
      );

    if (
      fixtureKind === kind &&
      options.missingReservation
    ) {
      continue;
    }

    documents.set(
      userPath(
        COLLECTIONS.GROWTH_UNIQUE_KEYS,
        reservationId,
      ),
      {
        id: reservationId,
        userId: USER_ID,
        entityId: fixture.candidate.entity.id,
        scope: fixture.identity.scope,
        normalizedName:
          fixture.identity.normalizedName,
        createdAt: CREATED_AT,
      },
    );
  }

  const target = fixtures[kind];
  const entityId = target.candidate.entity.id;

  const entityPath = userPath(
    target.collection,
    entityId,
  );

  const stored = documents.get(entityPath) as {
    version: number;
    archivedAt?: string;
    updatedAt: string;
  };

  const database = {
    collection,
    doc: reference,
  } as unknown as Firestore;

  const get = vi.fn(
    async (ref: DocumentReference) => ({
      id: ref.id,
      ref,
      exists: documents.has(ref.path),
      data: () =>
        structuredClone(documents.get(ref.path)),
    }),
  );

  const set = vi.fn();
  const create = vi.fn();
  const update = vi.fn();
  const remove = vi.fn();

  const transaction = {
    get,
    set,
    create,
    update,
    delete: remove,
  } as unknown as Transaction;

  function execute<
    Operation extends GrowthOrganizationOperation,
  >(
    operationType: Operation,
    handler: GrowthOrganizationMutationHandler<Operation>,
    expectedVersion = stored.version,
  ) {
    const executionContext = {
      userId: USER_ID,
      timestamp: UPDATED_AT,
      operationType,
      request: {
        operationId: "operation-001",
        operationType,
        payload: {
          entityId,
          expectedVersion,
        },
      },
      database,
      transaction,
    } as GrowthOrganizationExecutionContext<Operation>;

    return handler(executionContext);
  }

  function run(
    action: Action,
    expectedVersion = stored.version,
  ) {
    switch (kind) {
      case "domain":
        return action === "archive"
          ? execute(
              "organization.archiveDomain",
              handleGrowthArchiveDomain,
              expectedVersion,
            )
          : execute(
              "organization.restoreDomain",
              handleGrowthRestoreDomain,
              expectedVersion,
            );

      case "category":
        return action === "archive"
          ? execute(
              "organization.archiveCategory",
              handleGrowthArchiveCategory,
              expectedVersion,
            )
          : execute(
              "organization.restoreCategory",
              handleGrowthRestoreCategory,
              expectedVersion,
            );

      case "subcategory":
        return action === "archive"
          ? execute(
              "organization.archiveSubcategory",
              handleGrowthArchiveSubcategory,
              expectedVersion,
            )
          : execute(
              "organization.restoreSubcategory",
              handleGrowthRestoreSubcategory,
              expectedVersion,
            );

      case "tag":
        return action === "archive"
          ? execute(
              "organization.archiveTag",
              handleGrowthArchiveTag,
              expectedVersion,
            )
          : execute(
              "organization.restoreTag",
              handleGrowthRestoreTag,
              expectedVersion,
            );
    }
  }

  function expectNoWrites() {
    expect(set).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  }

  function expectOnlyEntityWrite(
    expected: unknown,
  ) {
    expect(set).toHaveBeenCalledTimes(1);

    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        id: entityId,
        path: entityPath,
      }),
      expected,
    );

    expect(create).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  }

  return {
    entityId,
    stored,
    documents,
    run,
    expectNoWrites,
    expectOnlyEntityWrite,
  };
}

describe.each(KINDS)(
  "Growth lifecycle handlers: %s",
  (kind) => {
    it("archives with one canonical entity write", async () => {
      const fixture = createHarness(kind);

      await expect(
        fixture.run("archive"),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      fixture.expectOnlyEntityWrite({
        ...fixture.stored,
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
        version: 2,
      });
    });

    it("restores with one canonical entity write", async () => {
      const fixture = createHarness(kind, {
        archived: true,
      });

      await expect(
        fixture.run("restore"),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 3,
        changed: true,
      });

      const expected = {
        ...fixture.stored,
        updatedAt: UPDATED_AT,
        version: 3,
      };

      delete expected.archivedAt;

      fixture.expectOnlyEntityWrite(expected);
    });

    it("rejects archiving an archived entity", async () => {
      const fixture = createHarness(kind, {
        archived: true,
      });

      await expect(
        fixture.run("archive"),
      ).rejects.toThrow();

      fixture.expectNoWrites();
    });

    it("rejects restoring an active entity", async () => {
      const fixture = createHarness(kind);

      await expect(
        fixture.run("restore"),
      ).rejects.toThrow();

      fixture.expectNoWrites();
    });

    it.each(["archive", "restore"] as const)(
      "rejects a stale version during %s",
      async (action) => {
        const fixture = createHarness(kind, {
          archived: action === "restore",
        });

        await expect(
          fixture.run(
            action,
            fixture.stored.version + 1,
          ),
        ).rejects.toThrow();

        fixture.expectNoWrites();
      },
    );

    it.each(["archive", "restore"] as const)(
      "rejects a missing reservation during %s",
      async (action) => {
        const fixture = createHarness(kind, {
          archived: action === "restore",
          missingReservation: true,
        });

        await expect(
          fixture.run(action),
        ).rejects.toThrow();

        fixture.expectNoWrites();
      },
    );
  },
);

describe("Growth lifecycle ancestor policy", () => {
  it.each([
    "category",
    "subcategory",
  ] as const)(
    "allows archiving %s beneath an archived domain",
    async (kind) => {
      const fixture = createHarness(kind, {
        archivedDomain: true,
      });

      await expect(
        fixture.run("archive"),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      fixture.expectOnlyEntityWrite({
        ...fixture.stored,
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
        version: 2,
      });
    },
  );

  it.each([
    "category",
    "subcategory",
  ] as const)(
    "rejects restoring %s beneath an archived domain",
    async (kind) => {
      const fixture = createHarness(kind, {
        archived: true,
        archivedDomain: true,
      });

      await expect(
        fixture.run("restore"),
      ).rejects.toThrow();

      fixture.expectNoWrites();
    },
  );

  it("allows archiving beneath an archived category", async () => {
    const fixture = createHarness("subcategory", {
      archivedCategory: true,
    });

    await expect(
      fixture.run("archive"),
    ).resolves.toStrictEqual({
      entityId: fixture.entityId,
      version: 2,
      changed: true,
    });

    fixture.expectOnlyEntityWrite({
      ...fixture.stored,
      archivedAt: UPDATED_AT,
      updatedAt: UPDATED_AT,
      version: 2,
    });
  });

  it("rejects restoring beneath an archived category", async () => {
    const fixture = createHarness("subcategory", {
      archived: true,
      archivedCategory: true,
    });

    await expect(
      fixture.run("restore"),
    ).rejects.toThrow();

    fixture.expectNoWrites();
  });
});
