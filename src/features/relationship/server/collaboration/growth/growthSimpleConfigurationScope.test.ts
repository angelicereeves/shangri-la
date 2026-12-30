import {
  afterAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  initializeApp,
  deleteApp,
} from "firebase-admin/app";

import {
  getFirestore,
  type Transaction,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";

import {
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  createGrowthSimpleConfigurationScope,
  resolveGrowthSimpleConfigurationCollection,
} from "./growthSimpleConfigurationScope";

import type {
  GrowthSimpleConfigurationResourceType,
} from "./growthSimpleConfigurationPayload";

const app = initializeApp(
  {
    projectId: "demo-growth-simple-configuration-scope",
  },
  "growth-simple-configuration-scope-tests",
);

const database = getFirestore(app);

const OWNER = "owner-a";
const COLLABORATOR = "collaborator-a";
const ENTITY = "entity-a";
const OTHER_ENTITY = "entity-b";

const resources = [
  {
    resourceType: "interest",
    collection: COLLECTIONS.GROWTH_INTERESTS,
  },
  {
    resourceType: "development-area",
    collection: COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
  },
  {
    resourceType: "career-direction",
    collection: COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
  },
  {
    resourceType: "career-role",
    collection: COLLECTIONS.GROWTH_CAREER_ROLES,
  },
] as const;

afterAll(async () => {
  await deleteApp(app);
});

function fixture(
  resourceType: GrowthSimpleConfigurationResourceType,
) {
  const native = {
    get: vi.fn().mockResolvedValue({
      exists: true,
    }),

    set: vi.fn(),
    create: vi.fn(),
    delete: vi.fn(),
    update: vi.fn(),
  };

  const transaction =
    native as unknown as Transaction;

  const scope =
    createGrowthSimpleConfigurationScope({
      database,
      transaction,
      ownerUserId: OWNER,
      resourceType,
      entityId: ENTITY,
    });

  return {
    native,
    transaction,
    scope,
  };
}

function expectNoWrites(
  f: ReturnType<typeof fixture>,
) {
  expect(f.native.set).not.toHaveBeenCalled();
  expect(f.native.create).not.toHaveBeenCalled();
  expect(f.native.delete).not.toHaveBeenCalled();
  expect(f.native.update).not.toHaveBeenCalled();
}

describe("Growth simple configuration collection mapping", () => {
  it.each(resources)(
    "maps $resourceType to its canonical collection",
    ({ resourceType, collection }) => {
      expect(
        resolveGrowthSimpleConfigurationCollection(
          resourceType,
        ),
      ).toBe(collection);
    },
  );

  it.each([
    "skill",
    "learning-item",
    "path",
    "journal",
    "practice",
    "career-history",
    "configuration",
    "",
    "__proto__",
    "constructor",
    "prototype",
    "toString",
    null,
    undefined,
    123,
    {},
  ])("rejects unsupported resource type %j", (value) => {
    expect(() =>
      resolveGrowthSimpleConfigurationCollection(
        value as GrowthSimpleConfigurationResourceType,
      ),
    ).toThrow();
  });
});

describe.each(resources)(
  "collaborative Growth $resourceType persistence scope",
  ({ resourceType, collection }) => {
    function targetReference() {
      return growthAdminDocument(
        database,
        OWNER,
        collection,
        ENTITY,
      );
    }

    function unauthorizedReferences() {
      return [
        growthAdminDocument(
          database,
          OWNER,
          collection,
          OTHER_ENTITY,
        ),

        growthAdminDocument(
          database,
          COLLABORATOR,
          collection,
          ENTITY,
        ),

        ...resources
          .filter(
            (resource) =>
              resource.resourceType !== resourceType,
          )
          .map(
            (resource) =>
              growthAdminDocument(
                database,
                OWNER,
                resource.collection,
                ENTITY,
              ),
          ),

        ...[
          COLLECTIONS.GROWTH_SKILLS,
          COLLECTIONS.GROWTH_TAGS,
          COLLECTIONS.GROWTH_DOMAINS,
          COLLECTIONS.GROWTH_CATEGORIES,
          COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
          COLLECTIONS.GROWTH_LEARNING_ITEMS,
          COLLECTIONS.GROWTH_PATHS,
        ].map(
          (otherCollection) =>
            growthAdminDocument(
              database,
              OWNER,
              otherCollection,
              ENTITY,
            ),
        ),
      ];
    }

    describe("authorized reads", () => {
      it("reads the designated canonical entity", async () => {
        const f = fixture(resourceType);

        await f.scope.transaction.get(
          targetReference(),
        );

        expect(f.native.get)
          .toHaveBeenCalledExactlyOnceWith(
            targetReference(),
          );

        expectNoWrites(f);
      });

      it("permits repeated authorized reads", async () => {
        const f = fixture(resourceType);

        await f.scope.transaction.get(
          targetReference(),
        );

        await f.scope.transaction.get(
          targetReference(),
        );

        expect(f.native.get)
          .toHaveBeenCalledTimes(2);

        expectNoWrites(f);
      });
    });

    describe("unauthorized reads", () => {
      it.each(
        unauthorizedReferences().map(
          (reference) =>
            [reference.path, reference] as const,
        ),
      )("rejects reading %s", async (_path, reference) => {
        const f = fixture(resourceType);

        await expect(
          async () =>
            f.scope.transaction.get(reference),
        ).rejects.toThrow();

        expect(f.native.get)
          .not.toHaveBeenCalled();

        expect(() => f.scope.prepare()).toThrow();

        expectNoWrites(f);
      });

      it("rejects collection reads", async () => {
        const f = fixture(resourceType);

        await expect(
          async () =>
            f.scope.transaction.get(
              targetReference().parent,
            ),
        ).rejects.toThrow();

        expect(f.native.get)
          .not.toHaveBeenCalled();

        expectNoWrites(f);
      });

      it("rejects filtered collection queries", async () => {
        const f = fixture(resourceType);

        const query = targetReference()
          .parent
          .where("title", "==", "Example");

        await expect(
          async () =>
            f.scope.transaction.get(query),
        ).rejects.toThrow();

        expect(f.native.get)
          .not.toHaveBeenCalled();

        expectNoWrites(f);
      });

      it("rejects aggregate queries", async () => {
        const f = fixture(resourceType);

        await expect(
          async () =>
            f.scope.transaction.get(
              targetReference().parent.count(),
            ),
        ).rejects.toThrow();

        expect(f.native.get)
          .not.toHaveBeenCalled();

        expectNoWrites(f);
      });
    });

    describe("authorized staged writes", () => {
      it("stages one canonical replacement", () => {
        const f = fixture(resourceType);

        const document = {
          title: "Updated title",
          version: 2,
        };

        f.scope.transaction.set(
          targetReference(),
          document,
        );

        expectNoWrites(f);

        const prepared = f.scope.prepare();

        expect(prepared.writeCount).toBe(1);

        expect(prepared.inspect()[0]).toMatchObject({
          kind: "set",
          data: document,
        });

        prepared.apply(f.transaction);

        expect(f.native.set)
          .toHaveBeenCalledExactlyOnceWith(
            targetReference(),
            document,
          );

        expect(f.native.create)
          .not.toHaveBeenCalled();

        expect(f.native.delete)
          .not.toHaveBeenCalled();

        expect(f.native.update)
          .not.toHaveBeenCalled();
      });

      it("permits preparation without canonical writes", () => {
        const f = fixture(resourceType);

        const prepared = f.scope.prepare();

        expect(prepared.writeCount).toBe(0);
        expect(prepared.inspect()).toEqual([]);

        prepared.apply(f.transaction);

        expectNoWrites(f);
      });
    });

    describe("unauthorized writes", () => {
      it.each(
        unauthorizedReferences().map(
          (reference) =>
            [reference.path, reference] as const,
        ),
      )("rejects replacing %s", (_path, reference) => {
        const f = fixture(resourceType);

        expect(() =>
          f.scope.transaction.set(
            reference,
            { title: "Unauthorized update" },
          ),
        ).toThrow();

        expect(() => f.scope.prepare()).toThrow();

        expectNoWrites(f);
      });

      it("rejects creation of the designated entity", () => {
        const f = fixture(resourceType);

        expect(() =>
          f.scope.transaction.create(
            targetReference(),
            { title: "Unauthorized creation" },
          ),
        ).toThrow();

        expectNoWrites(f);
      });

      it("rejects creation of another entity", () => {
        const f = fixture(resourceType);

        expect(() =>
          f.scope.transaction.create(
            growthAdminDocument(
              database,
              OWNER,
              collection,
              OTHER_ENTITY,
            ),
            { title: "Unauthorized creation" },
          ),
        ).toThrow();

        expectNoWrites(f);
      });

      it("rejects deletion of the designated entity", () => {
        const f = fixture(resourceType);

        expect(() =>
          f.scope.transaction.delete(
            targetReference(),
          ),
        ).toThrow();

        expectNoWrites(f);
      });

      it("rejects partial update operations", () => {
        const f = fixture(resourceType);

        expect(() =>
          // @ts-expect-error -- Partial updates are unsupported.
          f.scope.transaction.update(
            targetReference(),
            { title: "Partial update" },
          ),
        ).toThrow();

        expectNoWrites(f);
      });

      it("rejects merge writes", () => {
        const f = fixture(resourceType);

        expect(() =>
          f.scope.transaction.set(
            targetReference(),
            { title: "Merged update" },
            // @ts-expect-error -- Merge options are unsupported.
            { merge: true },
          ),
        ).toThrow();

        expectNoWrites(f);
      });

      it("rejects merge field writes", () => {
        const f = fixture(resourceType);

        expect(() =>
          f.scope.transaction.set(
            targetReference(),
            { title: "Merged update" },
            // @ts-expect-error -- Merge options are unsupported.
            { mergeFields: ["title"] },
          ),
        ).toThrow();

        expectNoWrites(f);
      });
    });

    describe("transaction isolation", () => {
      it("rejects applying writes to another transaction", () => {
        const f = fixture(resourceType);
        const other = fixture(resourceType);

        f.scope.transaction.set(
          targetReference(),
          { title: "Updated title" },
        );

        const prepared = f.scope.prepare();

        expect(() =>
          prepared.apply(other.transaction),
        ).toThrow();

        expectNoWrites(f);
        expectNoWrites(other);
      });

      it("rejects applying prepared writes twice", () => {
        const f = fixture(resourceType);

        f.scope.transaction.set(
          targetReference(),
          { title: "Updated title" },
        );

        const prepared = f.scope.prepare();

        prepared.apply(f.transaction);

        expect(() =>
          prepared.apply(f.transaction),
        ).toThrow();

        expect(f.native.set)
          .toHaveBeenCalledTimes(1);
      });

      it("rejects duplicate staged replacements", () => {
        const f = fixture(resourceType);

        f.scope.transaction.set(
          targetReference(),
          { title: "First update" },
        );

        expect(() =>
          f.scope.transaction.set(
            targetReference(),
            { title: "Second update" },
          ),
        ).toThrow();

        expectNoWrites(f);
      });

      it("discards staged writes after an unauthorized write", () => {
        const f = fixture(resourceType);

        f.scope.transaction.set(
          targetReference(),
          { title: "Authorized update" },
        );

        expect(() =>
          f.scope.transaction.set(
            growthAdminDocument(
              database,
              OWNER,
              collection,
              OTHER_ENTITY,
            ),
            { title: "Unauthorized update" },
          ),
        ).toThrow();

        expect(() => f.scope.prepare()).toThrow();

        expectNoWrites(f);
      });

      it("discards staged writes after an unauthorized read", async () => {
        const f = fixture(resourceType);

        f.scope.transaction.set(
          targetReference(),
          { title: "Authorized update" },
        );

        await expect(
          async () =>
            f.scope.transaction.get(
              growthAdminDocument(
                database,
                COLLABORATOR,
                collection,
                ENTITY,
              ),
            ),
        ).rejects.toThrow();

        expect(() => f.scope.prepare()).toThrow();

        expectNoWrites(f);
      });

      it("rejects reads after preparation", async () => {
        const f = fixture(resourceType);

        f.scope.prepare();

        await expect(
          async () =>
            f.scope.transaction.get(
              targetReference(),
            ),
        ).rejects.toThrow();

        expect(f.native.get)
          .not.toHaveBeenCalled();

        expectNoWrites(f);
      });
    });
  },
);
