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

import { handleGrowthReorderDomain } from "./reorderDomain";
import { handleGrowthReorderCategory } from "./reorderCategory";
import { handleGrowthReorderSubcategory } from "./reorderSubcategory";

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

const REORDER_KINDS = [
  "domain",
  "category",
  "subcategory",
] as const;

type Kind = typeof REORDER_KINDS[number];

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
    order: number;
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
    order: number,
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
          order,
        },
      },
      database,
      transaction,
    } as GrowthOrganizationExecutionContext<Operation>;

    return handler(executionContext);
  }

  function run(
    order: number,
    expectedVersion = stored.version,
  ) {
    switch (kind) {
      case "domain":
        return execute(
          "organization.reorderDomain",
          handleGrowthReorderDomain,
          order,
          expectedVersion,
        );

      case "category":
        return execute(
          "organization.reorderCategory",
          handleGrowthReorderCategory,
          order,
          expectedVersion,
        );

      case "subcategory":
        return execute(
          "organization.reorderSubcategory",
          handleGrowthReorderSubcategory,
          order,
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


describe.each(REORDER_KINDS)(
  "Growth reorder handlers: %s",
  (kind) => {
    it("changes only order and controlled update metadata", async () => {
      const fixture = createHarness(kind);

      const order = 50;

      await expect(
        fixture.run(order),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      fixture.expectOnlyEntityWrite({
        ...fixture.stored,
        order,
        updatedAt: UPDATED_AT,
        version: 2,
      });
    });

    it("preserves version and timestamp for unchanged order", async () => {
      const fixture = createHarness(kind);

      await expect(
        fixture.run(fixture.stored.order),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 1,
        changed: false,
      });

      fixture.expectNoWrites();
    });

    it.each(["changed", "unchanged"] as const)(
      "rejects stale version for %s order",
      async (mode) => {
        const fixture = createHarness(kind);

        const order =
          mode === "changed"
            ? 50
            : fixture.stored.order;

        await expect(
          fixture.run(
            order,
            fixture.stored.version + 1,
          ),
        ).rejects.toThrow();

        fixture.expectNoWrites();
      },
    );

    it("rejects an archived target", async () => {
      const fixture = createHarness(kind, {
        archived: true,
      });

      await expect(
        fixture.run(50),
      ).rejects.toThrow();

      fixture.expectNoWrites();
    });

    it.each(["changed", "unchanged"] as const)(
      "rejects missing reservation for %s order",
      async (mode) => {
        const fixture = createHarness(kind, {
          missingReservation: true,
        });

        const order =
          mode === "changed"
            ? 50
            : fixture.stored.order;

        await expect(
          fixture.run(order),
        ).rejects.toThrow();

        fixture.expectNoWrites();
      },
    );
  },
);

describe("Growth reorder ancestor availability", () => {
  const cases = [
    {
      kind: "category",
      options: { archivedDomain: true },
    },
    {
      kind: "subcategory",
      options: { archivedDomain: true },
    },
    {
      kind: "subcategory",
      options: { archivedCategory: true },
    },
  ] as const;

  it.each(cases)(
    "rejects unavailable hierarchy: $kind $options",
    async ({ kind, options }) => {
      const fixture = createHarness(kind, options);

      await expect(
        fixture.run(50),
      ).rejects.toThrow();

      fixture.expectNoWrites();
    },
  );
});
