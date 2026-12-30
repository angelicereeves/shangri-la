import { testFirestoreHost } from "@/features/growth/testing/serverEmulators";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { randomUUID } from "node:crypto";

import {
  initializeApp,
  deleteApp,
  type App,
} from "firebase-admin/app";

import {
  getFirestore,
  type Firestore,
  type Transaction,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthCollectionName,
} from "@/config/growthPersistence";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

import {
  assertGrowthPathAssociations,
  assertGrowthPathStepAssociations,
} from "./pathAssociations";

import type {
  GrowthPathAssociationFields,
  GrowthPathStepAssociationFields,
} from "./pathAssociations";

/* =========================================================
   Emulator configuration
========================================================= */

const ENABLED =
  process.env.GROWTH_EMULATOR_TESTS === "1";

const PROJECT_ID = "demo-shangri-la";
const EMULATOR_HOST = testFirestoreHost;
const PREFIX = "growth-path-association-test-";

const CREATED_AT = "2026-12-16T08:00:00.000Z";
const ARCHIVED_AT = "2026-12-16T11:00:00.000Z";
const TIMESTAMP = "2026-12-16T12:00:00.000Z";

const DOMAIN_ID = "domain-001";
const CATEGORY_ID = "category-001";
const SUBCATEGORY_ID = "subcategory-001";
const TAG_ID = "tag-001";
const SKILL_ID = "skill-001";
const LEARNING_ID = "learning-001";
const PRACTICE_ID = "practice-001";

const TEST_COLLECTIONS = [
  COLLECTIONS.GROWTH_DOMAINS,
  COLLECTIONS.GROWTH_CATEGORIES,
  COLLECTIONS.GROWTH_TAGS,
  COLLECTIONS.GROWTH_SKILLS,
  COLLECTIONS.GROWTH_LEARNING_ITEMS,
  COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
] as const;

const describeEmulator =
  ENABLED ? describe : describe.skip;

/* =========================================================
   Canonical persisted fixtures
========================================================= */

function metadata(owner: string, id: string) {
  return {
    id,
    userId: owner,
    schemaVersion: 1 as const,
    version: 1,
    createdAt: CREATED_AT,
    updatedAt: TIMESTAMP,
  };
}

function domain(owner: string, id = DOMAIN_ID) {
  return {
    ...metadata(owner, id),
    kind: "domain" as const,
    name: "Professional development",
    normalizedName: "professional development",
    order: 0,
  };
}

function category(owner: string, id = CATEGORY_ID) {
  return {
    ...metadata(owner, id),
    kind: "category" as const,
    domainId: DOMAIN_ID,
    name: "Programming",
    normalizedName: "programming",
    order: 0,
  };
}

function subcategory(
  owner: string,
  id = SUBCATEGORY_ID,
) {
  return {
    ...metadata(owner, id),
    kind: "subcategory" as const,
    categoryId: CATEGORY_ID,
    name: "Web development",
    normalizedName: "web development",
    order: 0,
  };
}

function tag(owner: string, id = TAG_ID) {
  return {
    ...metadata(owner, id),
    name: "Frontend",
    normalizedName: "frontend",
  };
}

function skill(owner: string, id = SKILL_ID) {
  return {
    ...metadata(owner, id),
    title: "TypeScript",
    normalizedTitle: "typescript",
    favorite: false,
    tagIds: [],
    dependencyIds: [],
    currentProficiency: 0,
  };
}

function learningItem(
  owner: string,
  id = LEARNING_ID,
) {
  return {
    ...metadata(owner, id),
    title: "TypeScript course",
    normalizedTitle: "typescript course",
    type: "course" as const,
    favorite: false,
    tagIds: [],
    skillIds: [],
    status: "planned" as const,
    progressMode: "manual" as const,
    progressBasisPoints: 0,
    totalUnits: 0,
    completedUnits: 0,
    progressSequence: 1,
  };
}

function practiceSession(
  owner: string,
  id = PRACTICE_ID,
) {
  return {
    ...metadata(owner, id),
    title: "TypeScript practice",
    tagIds: [],
    skillIds: [],
    source: "manual" as const,
    startedAt: "2026-12-16T09:00:00.000Z",
    endedAt: "2026-12-16T09:30:00.000Z",
    durationMs: 1800000,
    status: "recorded" as const,
    currentRevisionId: `revision-${id}`,
    revisionNumber: 1,
  };
}

function pathAssociations(
  overrides: Partial<GrowthPathAssociationFields> = {},
): GrowthPathAssociationFields {
  return {
    tagIds: [],
    skillIds: [],
    ...overrides,
  };
}

function stepAssociations(
  overrides: Partial<GrowthPathStepAssociationFields> = {},
): GrowthPathStepAssociationFields {
  return {
    skillIds: [],
    learningItemIds: [],
    practiceSessionIds: [],
    ...overrides,
  };
}

/* =========================================================
   Firestore integration suite
========================================================= */

describeEmulator(
  "Development path association Firestore integration",
  { timeout: 30000 },
  () => {
    let app: App | undefined;
    let database: Firestore;
    let originalHost: string | undefined;
    let configured = false;

    const users = new Set<string>();

    beforeAll(() => {
      originalHost =
        process.env.FIRESTORE_EMULATOR_HOST;

      if (
        originalHost !== undefined &&
        originalHost !== EMULATOR_HOST
      ) {
        throw new Error("Unsafe emulator host.");
      }

      process.env.FIRESTORE_EMULATOR_HOST =
        EMULATOR_HOST;

      configured = true;

      app = initializeApp(
        { projectId: PROJECT_ID },
        `growth-path-association-${randomUUID()}`,
      );

      database = getFirestore(app);

      if (app.options.projectId !== PROJECT_ID) {
        throw new Error("Unsafe emulator project.");
      }
    });

    afterEach(async () => {
      if (!database || !configured) {
        return;
      }

      if (
        app?.options.projectId !== PROJECT_ID ||
        process.env.FIRESTORE_EMULATOR_HOST !==
          EMULATOR_HOST
      ) {
        throw new Error("Unsafe cleanup environment.");
      }

      for (const owner of users) {
        if (!owner.startsWith(PREFIX)) {
          throw new Error("Unsafe test user.");
        }

        for (const name of TEST_COLLECTIONS) {
          const snapshot =
            await collection(owner, name).get();

          for (
            let offset = 0;
            offset < snapshot.docs.length;
            offset += 400
          ) {
            const batch = database.batch();

            for (const document of snapshot.docs.slice(
              offset,
              offset + 400,
            )) {
              batch.delete(document.ref);
            }

            await batch.commit();
          }

          const remaining =
            await collection(owner, name).get();

          if (!remaining.empty) {
            throw new Error(
              "Association integration cleanup incomplete.",
            );
          }
        }

        users.delete(owner);
      }
    }, 30000);

    afterAll(async () => {
      try {
        if (app) {
          await deleteApp(app);
        }
      } finally {
        if (configured) {
          if (originalHost === undefined) {
            delete process.env.FIRESTORE_EMULATOR_HOST;
          } else {
            process.env.FIRESTORE_EMULATOR_HOST =
              originalHost;
          }
        }
      }
    });

    /* =====================================================
       Test helpers
    ===================================================== */

    function user(): string {
      const owner = `${PREFIX}${randomUUID()}`;

      users.add(owner);

      return owner;
    }

    function collection(
      owner: string,
      name: GrowthCollectionName,
    ) {
      return database
        .collection(COLLECTIONS.USERS)
        .doc(owner)
        .collection(name);
    }

    async function seed(
      owner: string,
      name: GrowthCollectionName,
      id: string,
      document: Record<string, unknown>,
    ): Promise<void> {
      if (
        !users.has(owner) ||
        !owner.startsWith(PREFIX) ||
        !TEST_COLLECTIONS.some(
          (allowed) => allowed === name,
        )
      ) {
        throw new Error("Unsafe integration seed.");
      }

      await collection(owner, name)
        .doc(id)
        .set(document);
    }

    async function seedHierarchy(
      owner: string,
      overrides: {
        domain?: Record<string, unknown>;
        category?: Record<string, unknown>;
        subcategory?: Record<string, unknown>;
      } = {},
    ): Promise<void> {
      await seed(
        owner,
        COLLECTIONS.GROWTH_DOMAINS,
        DOMAIN_ID,
        {
          ...domain(owner),
          ...overrides.domain,
        },
      );

      await seed(
        owner,
        COLLECTIONS.GROWTH_CATEGORIES,
        CATEGORY_ID,
        {
          ...category(owner),
          ...overrides.category,
        },
      );

      await seed(
        owner,
        COLLECTIONS.GROWTH_CATEGORIES,
        SUBCATEGORY_ID,
        {
          ...subcategory(owner),
          ...overrides.subcategory,
        },
      );
    }

    async function seedAll(owner: string): Promise<void> {
      await seedHierarchy(owner);

      await seed(
        owner,
        COLLECTIONS.GROWTH_TAGS,
        TAG_ID,
        tag(owner),
      );

      await seed(
        owner,
        COLLECTIONS.GROWTH_SKILLS,
        SKILL_ID,
        skill(owner),
      );

      await seed(
        owner,
        COLLECTIONS.GROWTH_LEARNING_ITEMS,
        LEARNING_ID,
        learningItem(owner),
      );

      await seed(
        owner,
        COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
        PRACTICE_ID,
        practiceSession(owner),
      );
    }

    function read<Result>(
      owner: string,
      operation: (
        context: GrowthPersistenceContext<Transaction>,
      ) => Promise<Result>,
    ): Promise<Result> {
      return database.runTransaction(
        async (transaction) =>
          operation({
            userId: owner,
            timestamp: TIMESTAMP,
            database,
            transaction,
          }),
      );
    }

    function validatePath(
      owner: string,
      candidate: GrowthPathAssociationFields,
      previous?: GrowthPathAssociationFields,
    ): Promise<void> {
      return read(
        owner,
        (context) =>
          assertGrowthPathAssociations(
            context,
            candidate,
            previous,
          ),
      );
    }

    function validateStep(
      owner: string,
      candidate: GrowthPathStepAssociationFields,
      previous?: GrowthPathStepAssociationFields,
    ): Promise<void> {
      return read(
        owner,
        (context) =>
          assertGrowthPathStepAssociations(
            context,
            candidate,
            previous,
          ),
      );
    }

    async function snapshot(owner: string) {
      const documents: {
        path: string;
        data: unknown;
        updateTime: string | undefined;
      }[] = [];

      for (const name of TEST_COLLECTIONS) {
        const result =
          await collection(owner, name).get();

        for (const document of result.docs) {
          documents.push({
            path: document.ref.path,
            data: document.data(),
            updateTime:
              document.updateTime?.valueOf(),
          });
        }
      }

      return documents.sort(
        (left, right) =>
          left.path.localeCompare(right.path),
      );
    }

    /* =====================================================
       Successful organization resolution
    ===================================================== */

    describe("Successful organization associations", () => {
      it.each([
        { kind: "domain", id: DOMAIN_ID },
        { kind: "category", id: CATEGORY_ID },
        { kind: "subcategory", id: SUBCATEGORY_ID },
      ] as const)(
        "resolves an active $kind hierarchy",
        async (organization) => {
          const owner = user();

          await seedHierarchy(owner);

          const before = await snapshot(owner);

          await expect(
            validatePath(
              owner,
              pathAssociations({ organization }),
            ),
          ).resolves.toBeUndefined();

          expect(await snapshot(owner))
            .toStrictEqual(before);
        },
      );
    });

    /* =====================================================
       Successful path and step resolution
    ===================================================== */

    describe("Successful association resolution", () => {
      it("accepts empty path associations", async () => {
        const owner = user();

        await expect(
          validatePath(
            owner,
            pathAssociations(),
          ),
        ).resolves.toBeUndefined();

        expect(await snapshot(owner)).toEqual([]);
      });

      it("accepts empty step associations", async () => {
        const owner = user();

        await expect(
          validateStep(
            owner,
            stepAssociations(),
          ),
        ).resolves.toBeUndefined();

        expect(await snapshot(owner)).toEqual([]);
      });

      it("resolves an active tag", async () => {
        const owner = user();

        await seed(
          owner,
          COLLECTIONS.GROWTH_TAGS,
          TAG_ID,
          tag(owner),
        );

        await expect(
          validatePath(
            owner,
            pathAssociations({
              tagIds: [TAG_ID],
            }),
          ),
        ).resolves.toBeUndefined();
      });

      it("resolves an active path skill", async () => {
        const owner = user();

        await seed(
          owner,
          COLLECTIONS.GROWTH_SKILLS,
          SKILL_ID,
          skill(owner),
        );

        await expect(
          validatePath(
            owner,
            pathAssociations({
              skillIds: [SKILL_ID],
            }),
          ),
        ).resolves.toBeUndefined();
      });

      it("resolves an active step skill", async () => {
        const owner = user();

        await seed(
          owner,
          COLLECTIONS.GROWTH_SKILLS,
          SKILL_ID,
          skill(owner),
        );

        await expect(
          validateStep(
            owner,
            stepAssociations({
              skillIds: [SKILL_ID],
            }),
          ),
        ).resolves.toBeUndefined();
      });

      it("resolves an active learning item", async () => {
        const owner = user();

        await seed(
          owner,
          COLLECTIONS.GROWTH_LEARNING_ITEMS,
          LEARNING_ID,
          learningItem(owner),
        );

        await expect(
          validateStep(
            owner,
            stepAssociations({
              learningItemIds: [LEARNING_ID],
            }),
          ),
        ).resolves.toBeUndefined();
      });

      it("resolves a recorded practice session", async () => {
        const owner = user();

        await seed(
          owner,
          COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
          PRACTICE_ID,
          practiceSession(owner),
        );

        await expect(
          validateStep(
            owner,
            stepAssociations({
              practiceSessionIds: [PRACTICE_ID],
            }),
          ),
        ).resolves.toBeUndefined();
      });

      it("resolves every path association without modifying documents", async () => {
        const owner = user();

        await seedAll(owner);

        const before = await snapshot(owner);

        expect(before).toHaveLength(7);

        await expect(
          validatePath(
            owner,
            pathAssociations({
              organization: {
                kind: "subcategory",
                id: SUBCATEGORY_ID,
              },
              tagIds: [TAG_ID],
              skillIds: [SKILL_ID],
            }),
          ),
        ).resolves.toBeUndefined();

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });

      it("resolves every step association without modifying documents", async () => {
        const owner = user();

        await seedAll(owner);

        const before = await snapshot(owner);

        expect(before).toHaveLength(7);

        await expect(
          validateStep(
            owner,
            stepAssociations({
              skillIds: [SKILL_ID],
              learningItemIds: [LEARNING_ID],
              practiceSessionIds: [PRACTICE_ID],
            }),
          ),
        ).resolves.toBeUndefined();

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });

      it("supports path and step validation in the same transaction", async () => {
        const owner = user();

        await seedAll(owner);

        const before = await snapshot(owner);

        await read(owner, async (context) => {
          await assertGrowthPathAssociations(
            context,
            pathAssociations({
              organization: {
                kind: "subcategory",
                id: SUBCATEGORY_ID,
              },
              tagIds: [TAG_ID],
              skillIds: [SKILL_ID],
            }),
          );

          await assertGrowthPathStepAssociations(
            context,
            stepAssociations({
              skillIds: [SKILL_ID],
              learningItemIds: [LEARNING_ID],
              practiceSessionIds: [PRACTICE_ID],
            }),
          );
        });

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });
    });

    /* =====================================================
       Persisted association reference integrity
    ===================================================== */

    interface ReferenceCase {
      readonly name: string;
      readonly collection: GrowthCollectionName;
      readonly id: string;
      readonly fixture: (
        owner: string,
      ) => Record<string, unknown>;
      readonly validate: (
        owner: string,
        id: string,
      ) => Promise<void>;
    }

    const referenceCases: readonly ReferenceCase[] = [
      {
        name: "path tag",
        collection: COLLECTIONS.GROWTH_TAGS,
        id: TAG_ID,
        fixture: tag,
        validate: (owner, id) =>
          validatePath(
            owner,
            pathAssociations({ tagIds: [id] }),
          ),
      },
      {
        name: "path skill",
        collection: COLLECTIONS.GROWTH_SKILLS,
        id: SKILL_ID,
        fixture: skill,
        validate: (owner, id) =>
          validatePath(
            owner,
            pathAssociations({ skillIds: [id] }),
          ),
      },
      {
        name: "step skill",
        collection: COLLECTIONS.GROWTH_SKILLS,
        id: SKILL_ID,
        fixture: skill,
        validate: (owner, id) =>
          validateStep(
            owner,
            stepAssociations({ skillIds: [id] }),
          ),
      },
      {
        name: "step learning item",
        collection: COLLECTIONS.GROWTH_LEARNING_ITEMS,
        id: LEARNING_ID,
        fixture: learningItem,
        validate: (owner, id) =>
          validateStep(
            owner,
            stepAssociations({
              learningItemIds: [id],
            }),
          ),
      },
      {
        name: "step practice session",
        collection: COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
        id: PRACTICE_ID,
        fixture: practiceSession,
        validate: (owner, id) =>
          validateStep(
            owner,
            stepAssociations({
              practiceSessionIds: [id],
            }),
          ),
      },
    ];

    describe.each(referenceCases)(
      "Persisted association reference integrity: $name",
      ({ collection: name, id, fixture, validate }) => {
        it("rejects a missing reference", async () => {
          const owner = user();

          await expect(
            validate(owner, id),
          ).rejects.toMatchObject({
            code: "REFERENCE_NOT_FOUND",
          });

          expect(await snapshot(owner)).toEqual([]);
        });

        it("does not resolve references from another user's collection", async () => {
          const owner = user();
          const foreignOwner = user();

          await seed(
            foreignOwner,
            name,
            id,
            fixture(foreignOwner),
          );

          const foreignBefore =
            await snapshot(foreignOwner);

          await expect(
            validate(owner, id),
          ).rejects.toMatchObject({
            code: "REFERENCE_NOT_FOUND",
          });

          expect(await snapshot(owner)).toEqual([]);

          expect(await snapshot(foreignOwner))
            .toStrictEqual(foreignBefore);
        });

        it("rejects foreign ownership inside the current user's collection", async () => {
          const owner = user();
          const foreignOwner = user();

          await seed(
            owner,
            name,
            id,
            fixture(foreignOwner),
          );

          const before = await snapshot(owner);

          await expect(
            validate(owner, id),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(await snapshot(owner))
            .toStrictEqual(before);

          expect(await snapshot(foreignOwner))
            .toEqual([]);
        });

        it("rejects inconsistent persisted document identity", async () => {
          const owner = user();

          await seed(
            owner,
            name,
            id,
            {
              ...fixture(owner),
              id: "incorrect-reference-001",
            },
          );

          const before = await snapshot(owner);

          await expect(
            validate(owner, id),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(await snapshot(owner))
            .toStrictEqual(before);
        });

        it("rejects a missing persisted ownership field", async () => {
          const owner = user();

          const document = {
            ...fixture(owner),
          };

          delete document.userId;

          await seed(owner, name, id, document);

          const before = await snapshot(owner);

          await expect(
            validate(owner, id),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(await snapshot(owner))
            .toStrictEqual(before);
        });

        it.each([
          {
            name: "invalid entity version",
            overrides: { version: 0 },
          },
          {
            name: "unsupported schema version",
            overrides: { schemaVersion: 999 },
          },
          {
            name: "reversed timestamps",
            overrides: {
              createdAt: TIMESTAMP,
              updatedAt: CREATED_AT,
            },
          },
          {
            name: "unexpected persisted field",
            overrides: {
              unexpectedField: true,
            },
          },
          {
            name: "malformed identifier",
            overrides: { id: "" },
          },
          {
            name: "invalid ownership type",
            overrides: { userId: 42 },
          },
        ])(
          "rejects $name",
          async ({ overrides }) => {
            const owner = user();

            await seed(
              owner,
              name,
              id,
              {
                ...fixture(owner),
                ...overrides,
              },
            );

            const before = await snapshot(owner);

            await expect(
              validate(owner, id),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            expect(await snapshot(owner))
              .toStrictEqual(before);
          },
        );

        it("resolves the owned reference when another user has the same identifier", async () => {
          const owner = user();
          const foreignOwner = user();

          await seed(
            owner,
            name,
            id,
            fixture(owner),
          );

          await seed(
            foreignOwner,
            name,
            id,
            {
              ...fixture(foreignOwner),
              version: 0,
            },
          );

          const before = await snapshot(owner);

          const foreignBefore =
            await snapshot(foreignOwner);

          await expect(
            validate(owner, id),
          ).resolves.toBeUndefined();

          expect(await snapshot(owner))
            .toStrictEqual(before);

          expect(await snapshot(foreignOwner))
            .toStrictEqual(foreignBefore);
        });
      },
    );


    /* =====================================================
       Persisted association lifecycle eligibility
    ===================================================== */

    describe.each(referenceCases)(
      "Persisted association lifecycle: $name",
      ({ collection: name, id, fixture, validate }) => {
        function unavailableDocument(
          owner: string,
        ): Record<string, unknown> {
          const document = fixture(owner);

          if (
            name === COLLECTIONS.GROWTH_PRACTICE_SESSIONS
          ) {
            return {
              ...document,
              status: "voided",
              version: 2,
              revisionNumber: 2,
              currentRevisionId: "revision-voided-002",
            };
          }

          return {
            ...document,
            archivedAt: ARCHIVED_AT,
          };
        }

        function unavailableCode(): string {
          return name ===
            COLLECTIONS.GROWTH_PRACTICE_SESSIONS
            ? "INVALID_TRANSITION"
            : "REFERENCE_ARCHIVED";
        }

        it("rejects a newly associated unavailable reference", async () => {
          const owner = user();

          await seed(
            owner,
            name,
            id,
            unavailableDocument(owner),
          );

          const before = await snapshot(owner);

          await expect(
            validate(owner, id),
          ).rejects.toMatchObject({
            code: unavailableCode(),
          });

          expect(await snapshot(owner))
            .toStrictEqual(before);
        });

        it("accepts an eligible reference before its lifecycle changes", async () => {
          const owner = user();

          await seed(
            owner,
            name,
            id,
            fixture(owner),
          );

          const before = await snapshot(owner);

          await expect(
            validate(owner, id),
          ).resolves.toBeUndefined();

          expect(await snapshot(owner))
            .toStrictEqual(before);

          await seed(
            owner,
            name,
            id,
            unavailableDocument(owner),
          );

          const unavailableBefore =
            await snapshot(owner);

          await expect(
            validate(owner, id),
          ).rejects.toMatchObject({
            code: unavailableCode(),
          });

          expect(await snapshot(owner))
            .toStrictEqual(unavailableBefore);
        });

        it("rejects malformed lifecycle metadata as an integrity failure", async () => {
          const owner = user();

          const document =
            name === COLLECTIONS.GROWTH_PRACTICE_SESSIONS
              ? {
                  ...fixture(owner),
                  status: "unsupported-status",
                }
              : {
                  ...fixture(owner),
                  archivedAt: "invalid-timestamp",
                };

          await seed(owner, name, id, document);

          const before = await snapshot(owner);

          await expect(
            validate(owner, id),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(await snapshot(owner))
            .toStrictEqual(before);
        });

        it("does not reuse eligibility from an earlier transaction", async () => {
          const owner = user();

          await seed(
            owner,
            name,
            id,
            fixture(owner),
          );

          await expect(
            validate(owner, id),
          ).resolves.toBeUndefined();

          await collection(owner, name)
            .doc(id)
            .delete();

          await expect(
            validate(owner, id),
          ).rejects.toMatchObject({
            code: "REFERENCE_NOT_FOUND",
          });

          expect(await snapshot(owner))
            .toEqual([]);
        });
      },
    );


    /* =====================================================
       Persisted organization hierarchy integrity
    ===================================================== */

    const hierarchyCases = [
      {
        kind: "domain",
        id: DOMAIN_ID,
        collection: COLLECTIONS.GROWTH_DOMAINS,
        fixture: domain,
      },
      {
        kind: "category",
        id: CATEGORY_ID,
        collection: COLLECTIONS.GROWTH_CATEGORIES,
        fixture: category,
      },
      {
        kind: "subcategory",
        id: SUBCATEGORY_ID,
        collection: COLLECTIONS.GROWTH_CATEGORIES,
        fixture: subcategory,
      },
    ] as const;

    describe.each(hierarchyCases)(
      "Persisted organization reference: $kind",
      ({ kind, id, collection: name, fixture }) => {
        function candidate(): GrowthPathAssociationFields {
          return pathAssociations({
            organization: { kind, id },
          });
        }

        it("rejects a missing organization reference", async () => {
          const owner = user();

          await expect(
            validatePath(owner, candidate()),
          ).rejects.toMatchObject({
            code: "REFERENCE_NOT_FOUND",
          });

          expect(await snapshot(owner)).toEqual([]);
        });

        it("rejects a directly archived organization reference", async () => {
          const owner = user();

          await seedHierarchy(owner);

          await seed(owner, name, id, {
            ...fixture(owner),
            archivedAt: ARCHIVED_AT,
          });

          const before = await snapshot(owner);

          await expect(
            validatePath(owner, candidate()),
          ).rejects.toMatchObject({
            code: "REFERENCE_ARCHIVED",
          });

          expect(await snapshot(owner))
            .toStrictEqual(before);
        });

        it("does not resolve another user's organization reference", async () => {
          const owner = user();
          const foreignOwner = user();

          await seedHierarchy(foreignOwner);

          const foreignBefore =
            await snapshot(foreignOwner);

          await expect(
            validatePath(owner, candidate()),
          ).rejects.toMatchObject({
            code: "REFERENCE_NOT_FOUND",
          });

          expect(await snapshot(owner)).toEqual([]);

          expect(await snapshot(foreignOwner))
            .toStrictEqual(foreignBefore);
        });

        it.each([
          {
            name: "foreign ownership",
            overrides: (foreignOwner: string) => ({
              userId: foreignOwner,
            }),
          },
          {
            name: "inconsistent identity",
            overrides: () => ({
              id: "incorrect-organization-001",
            }),
          },
          {
            name: "invalid version",
            overrides: () => ({
              version: 0,
            }),
          },
          {
            name: "malformed normalized name",
            overrides: () => ({
              normalizedName: "",
            }),
          },
          {
            name: "unsupported schema version",
            overrides: () => ({
              schemaVersion: 999,
            }),
          },
          {
            name: "invalid archive metadata",
            overrides: () => ({
              archivedAt: "invalid-timestamp",
            }),
          },
        ])(
          "rejects $name",
          async ({ overrides }) => {
            const owner = user();
            const foreignOwner = user();

            await seedHierarchy(owner);

            await seed(owner, name, id, {
              ...fixture(owner),
              ...overrides(foreignOwner),
            });

            const before = await snapshot(owner);

            await expect(
              validatePath(owner, candidate()),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            expect(await snapshot(owner))
              .toStrictEqual(before);
          },
        );

        it("resolves the owned hierarchy despite an identical foreign identifier", async () => {
          const owner = user();
          const foreignOwner = user();

          await seedHierarchy(owner);
          await seedHierarchy(foreignOwner);

          await seed(foreignOwner, name, id, {
            ...fixture(foreignOwner),
            version: 0,
          });

          const before = await snapshot(owner);

          const foreignBefore =
            await snapshot(foreignOwner);

          await expect(
            validatePath(owner, candidate()),
          ).resolves.toBeUndefined();

          expect(await snapshot(owner))
            .toStrictEqual(before);

          expect(await snapshot(foreignOwner))
            .toStrictEqual(foreignBefore);
        });
      },
    );

    /* =====================================================
       Inherited organization availability
    ===================================================== */

    describe("Inherited organization availability", () => {
      it.each([
        {
          name: "category under archived domain",
          kind: "category",
          id: CATEGORY_ID,
          overrides: {
            domain: { archivedAt: ARCHIVED_AT },
          },
        },
        {
          name: "subcategory under archived domain",
          kind: "subcategory",
          id: SUBCATEGORY_ID,
          overrides: {
            domain: { archivedAt: ARCHIVED_AT },
          },
        },
        {
          name: "subcategory under archived category",
          kind: "subcategory",
          id: SUBCATEGORY_ID,
          overrides: {
            category: { archivedAt: ARCHIVED_AT },
          },
        },
        {
          name: "subcategory under archived ancestors",
          kind: "subcategory",
          id: SUBCATEGORY_ID,
          overrides: {
            domain: { archivedAt: ARCHIVED_AT },
            category: { archivedAt: ARCHIVED_AT },
          },
        },
      ] as const)(
        "rejects $name",
        async ({ kind, id, overrides }) => {
          const owner = user();

          await seedHierarchy(owner, overrides);

          const before = await snapshot(owner);

          await expect(
            validatePath(
              owner,
              pathAssociations({
                organization: { kind, id },
              }),
            ),
          ).rejects.toMatchObject({
            code: "REFERENCE_ARCHIVED",
          });

          expect(await snapshot(owner))
            .toStrictEqual(before);
        },
      );
    });

    /* =====================================================
       Missing persisted organization ancestors
    ===================================================== */

    describe("Missing persisted organization ancestors", () => {
      it.each([
        {
          name: "category with missing domain",
          kind: "category",
          id: CATEGORY_ID,
          missingCollection: COLLECTIONS.GROWTH_DOMAINS,
          missingId: DOMAIN_ID,
        },
        {
          name: "subcategory with missing category",
          kind: "subcategory",
          id: SUBCATEGORY_ID,
          missingCollection: COLLECTIONS.GROWTH_CATEGORIES,
          missingId: CATEGORY_ID,
        },
        {
          name: "subcategory with missing domain",
          kind: "subcategory",
          id: SUBCATEGORY_ID,
          missingCollection: COLLECTIONS.GROWTH_DOMAINS,
          missingId: DOMAIN_ID,
        },
      ] as const)(
        "rejects $name",
        async ({
          kind,
          id,
          missingCollection,
          missingId,
        }) => {
          const owner = user();

          await seedHierarchy(owner);

          await collection(owner, missingCollection)
            .doc(missingId)
            .delete();

          const before = await snapshot(owner);

          await expect(
            validatePath(
              owner,
              pathAssociations({
                organization: { kind, id },
              }),
            ),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(await snapshot(owner))
            .toStrictEqual(before);
        },
      );
    });

    /* =====================================================
       Persisted ancestor integrity
    ===================================================== */

    describe("Persisted ancestor integrity", () => {
      describe.each([
        {
          name: "category with corrupted domain",
          kind: "category",
          id: CATEGORY_ID,
          ancestorCollection: COLLECTIONS.GROWTH_DOMAINS,
          ancestorId: DOMAIN_ID,
          fixture: domain,
        },
        {
          name: "subcategory with corrupted domain",
          kind: "subcategory",
          id: SUBCATEGORY_ID,
          ancestorCollection: COLLECTIONS.GROWTH_DOMAINS,
          ancestorId: DOMAIN_ID,
          fixture: domain,
        },
        {
          name: "subcategory with corrupted category",
          kind: "subcategory",
          id: SUBCATEGORY_ID,
          ancestorCollection: COLLECTIONS.GROWTH_CATEGORIES,
          ancestorId: CATEGORY_ID,
          fixture: category,
        },
      ] as const)(
        "$name",
        ({
          kind,
          id,
          ancestorCollection,
          ancestorId,
          fixture,
        }) => {
          it.each([
            "foreign ownership",
            "incorrect identity",
            "invalid version",
          ] as const)(
            "rejects %s",
            async (corruption) => {
              const owner = user();
              const foreignOwner = user();

              await seedHierarchy(owner);

              const overrides =
                corruption === "foreign ownership"
                  ? { userId: foreignOwner }
                  : corruption === "incorrect identity"
                    ? { id: "incorrect-ancestor-001" }
                    : { version: 0 };

              await seed(
                owner,
                ancestorCollection,
                ancestorId,
                {
                  ...fixture(owner),
                  ...overrides,
                },
              );

              const before = await snapshot(owner);

              await expect(
                validatePath(
                  owner,
                  pathAssociations({
                    organization: { kind, id },
                  }),
                ),
              ).rejects.toMatchObject({
                code: "INTEGRITY_ERROR",
              });

              expect(await snapshot(owner))
                .toStrictEqual(before);
            },
          );
        },
      );
    });


    /* =====================================================
       Persisted association delta semantics
    ===================================================== */

    interface DeltaCase {
      readonly name: string;
      readonly collection: GrowthCollectionName;
      readonly fixture: (
        owner: string,
        id: string,
      ) => Record<string, unknown>;
      readonly validate: (
        owner: string,
        candidate: string[],
        previous: string[],
      ) => Promise<void>;
    }

    const deltaCases: readonly DeltaCase[] = [
      {
        name: "path tag",
        collection: COLLECTIONS.GROWTH_TAGS,
        fixture: tag,
        validate: (owner, candidate, previous) =>
          validatePath(
            owner,
            pathAssociations({ tagIds: candidate }),
            pathAssociations({ tagIds: previous }),
          ),
      },
      {
        name: "path skill",
        collection: COLLECTIONS.GROWTH_SKILLS,
        fixture: skill,
        validate: (owner, candidate, previous) =>
          validatePath(
            owner,
            pathAssociations({ skillIds: candidate }),
            pathAssociations({ skillIds: previous }),
          ),
      },
      {
        name: "step skill",
        collection: COLLECTIONS.GROWTH_SKILLS,
        fixture: skill,
        validate: (owner, candidate, previous) =>
          validateStep(
            owner,
            stepAssociations({ skillIds: candidate }),
            stepAssociations({ skillIds: previous }),
          ),
      },
      {
        name: "step learning item",
        collection: COLLECTIONS.GROWTH_LEARNING_ITEMS,
        fixture: learningItem,
        validate: (owner, candidate, previous) =>
          validateStep(
            owner,
            stepAssociations({
              learningItemIds: candidate,
            }),
            stepAssociations({
              learningItemIds: previous,
            }),
          ),
      },
      {
        name: "step practice session",
        collection: COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
        fixture: practiceSession,
        validate: (owner, candidate, previous) =>
          validateStep(
            owner,
            stepAssociations({
              practiceSessionIds: candidate,
            }),
            stepAssociations({
              practiceSessionIds: previous,
            }),
          ),
      },
    ];

    describe.each(deltaCases)(
      "Persisted association deltas: $name",
      ({ collection: name, fixture, validate }) => {
        const retainedId = "retained-reference-001";
        const introducedId = "introduced-reference-001";
        const secondId = "second-reference-001";

        function unavailableDocument(
          owner: string,
          id: string,
        ): Record<string, unknown> {
          const document = fixture(owner, id);

          return name ===
            COLLECTIONS.GROWTH_PRACTICE_SESSIONS
            ? {
                ...document,
                status: "voided",
                version: 2,
                revisionNumber: 2,
                currentRevisionId: "revision-voided-002",
              }
            : {
                ...document,
                archivedAt: ARCHIVED_AT,
              };
        }

        function unavailableCode(): string {
          return name ===
            COLLECTIONS.GROWTH_PRACTICE_SESSIONS
            ? "INVALID_TRANSITION"
            : "REFERENCE_ARCHIVED";
        }

        it("retains a missing historical reference", async () => {
          const owner = user();

          await expect(
            validate(
              owner,
              [retainedId],
              [retainedId],
            ),
          ).resolves.toBeUndefined();

          expect(await snapshot(owner)).toEqual([]);
        });

        it("retains an unavailable historical reference", async () => {
          const owner = user();

          await seed(
            owner,
            name,
            retainedId,
            unavailableDocument(owner, retainedId),
          );

          const before = await snapshot(owner);

          await expect(
            validate(
              owner,
              [retainedId],
              [retainedId],
            ),
          ).resolves.toBeUndefined();

          expect(await snapshot(owner))
            .toStrictEqual(before);
        });

        it("does not revalidate malformed retained references", async () => {
          const owner = user();

          await seed(owner, name, retainedId, {
            ...fixture(owner, retainedId),
            version: 0,
          });

          const before = await snapshot(owner);

          await expect(
            validate(
              owner,
              [retainedId],
              [retainedId],
            ),
          ).resolves.toBeUndefined();

          expect(await snapshot(owner))
            .toStrictEqual(before);
        });

        it("allows removal of a missing historical reference", async () => {
          const owner = user();

          await expect(
            validate(owner, [], [retainedId]),
          ).resolves.toBeUndefined();

          expect(await snapshot(owner)).toEqual([]);
        });

        it("allows removal of an unavailable historical reference", async () => {
          const owner = user();

          await seed(
            owner,
            name,
            retainedId,
            unavailableDocument(owner, retainedId),
          );

          const before = await snapshot(owner);

          await expect(
            validate(owner, [], [retainedId]),
          ).resolves.toBeUndefined();

          expect(await snapshot(owner))
            .toStrictEqual(before);
        });

        it("allows reordering of unavailable historical references", async () => {
          const owner = user();

          await seed(
            owner,
            name,
            retainedId,
            unavailableDocument(owner, retainedId),
          );

          const before = await snapshot(owner);

          await expect(
            validate(
              owner,
              [secondId, retainedId],
              [retainedId, secondId],
            ),
          ).resolves.toBeUndefined();

          expect(await snapshot(owner))
            .toStrictEqual(before);
        });

        it("accepts a new eligible reference alongside an unavailable retained reference", async () => {
          const owner = user();

          await seed(
            owner,
            name,
            retainedId,
            unavailableDocument(owner, retainedId),
          );

          await seed(
            owner,
            name,
            introducedId,
            fixture(owner, introducedId),
          );

          const before = await snapshot(owner);

          await expect(
            validate(
              owner,
              [retainedId, introducedId],
              [retainedId],
            ),
          ).resolves.toBeUndefined();

          expect(await snapshot(owner))
            .toStrictEqual(before);
        });

        it("rejects a newly introduced missing reference", async () => {
          const owner = user();

          await expect(
            validate(
              owner,
              [retainedId, introducedId],
              [retainedId],
            ),
          ).rejects.toMatchObject({
            code: "REFERENCE_NOT_FOUND",
          });

          expect(await snapshot(owner)).toEqual([]);
        });

        it("rejects a newly introduced unavailable reference", async () => {
          const owner = user();

          await seed(
            owner,
            name,
            introducedId,
            unavailableDocument(owner, introducedId),
          );

          const before = await snapshot(owner);

          await expect(
            validate(
              owner,
              [retainedId, introducedId],
              [retainedId],
            ),
          ).rejects.toMatchObject({
            code: unavailableCode(),
          });

          expect(await snapshot(owner))
            .toStrictEqual(before);
        });

        it("rejects reintroduction of a removed unavailable reference", async () => {
          const owner = user();

          await seed(
            owner,
            name,
            retainedId,
            unavailableDocument(owner, retainedId),
          );

          const before = await snapshot(owner);

          await expect(
            validate(owner, [], [retainedId]),
          ).resolves.toBeUndefined();

          await expect(
            validate(owner, [retainedId], []),
          ).rejects.toMatchObject({
            code: unavailableCode(),
          });

          expect(await snapshot(owner))
            .toStrictEqual(before);
        });

        it("rejects newly introduced malformed references", async () => {
          const owner = user();

          await seed(owner, name, introducedId, {
            ...fixture(owner, introducedId),
            version: 0,
          });

          const before = await snapshot(owner);

          await expect(
            validate(
              owner,
              [retainedId, introducedId],
              [retainedId],
            ),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(await snapshot(owner))
            .toStrictEqual(before);
        });

        it("does not treat a foreign reference as an eligible introduction", async () => {
          const owner = user();
          const foreignOwner = user();

          await seed(
            foreignOwner,
            name,
            introducedId,
            fixture(foreignOwner, introducedId),
          );

          const foreignBefore =
            await snapshot(foreignOwner);

          await expect(
            validate(
              owner,
              [retainedId, introducedId],
              [retainedId],
            ),
          ).rejects.toMatchObject({
            code: "REFERENCE_NOT_FOUND",
          });

          expect(await snapshot(owner)).toEqual([]);

          expect(await snapshot(foreignOwner))
            .toStrictEqual(foreignBefore);
        });
      },
    );


    /* =====================================================
       Persisted organization delta semantics
    ===================================================== */

    describe.each(hierarchyCases)(
      "Persisted organization deltas: $kind",
      ({ kind, id, collection: name, fixture }) => {
        function associated(): GrowthPathAssociationFields {
          return pathAssociations({
            organization: { kind, id },
          });
        }

        it("retains a missing organization reference", async () => {
          const owner = user();

          await expect(
            validatePath(
              owner,
              associated(),
              associated(),
            ),
          ).resolves.toBeUndefined();

          expect(await snapshot(owner)).toEqual([]);
        });

        it("retains an archived organization reference", async () => {
          const owner = user();

          await seedHierarchy(owner);

          await seed(owner, name, id, {
            ...fixture(owner),
            archivedAt: ARCHIVED_AT,
          });

          const before = await snapshot(owner);

          await expect(
            validatePath(
              owner,
              associated(),
              associated(),
            ),
          ).resolves.toBeUndefined();

          expect(await snapshot(owner))
            .toStrictEqual(before);
        });

        it("retains a malformed organization reference without revalidation", async () => {
          const owner = user();

          await seedHierarchy(owner);

          await seed(owner, name, id, {
            ...fixture(owner),
            version: 0,
          });

          const before = await snapshot(owner);

          await expect(
            validatePath(
              owner,
              associated(),
              associated(),
            ),
          ).resolves.toBeUndefined();

          expect(await snapshot(owner))
            .toStrictEqual(before);
        });

        it("allows removal of a missing organization reference", async () => {
          const owner = user();

          await expect(
            validatePath(
              owner,
              pathAssociations(),
              associated(),
            ),
          ).resolves.toBeUndefined();

          expect(await snapshot(owner)).toEqual([]);
        });

        it("allows removal of an archived organization reference", async () => {
          const owner = user();

          await seedHierarchy(owner);

          await seed(owner, name, id, {
            ...fixture(owner),
            archivedAt: ARCHIVED_AT,
          });

          const before = await snapshot(owner);

          await expect(
            validatePath(
              owner,
              pathAssociations(),
              associated(),
            ),
          ).resolves.toBeUndefined();

          expect(await snapshot(owner))
            .toStrictEqual(before);
        });

        it("rejects reintroduction of an archived organization reference", async () => {
          const owner = user();

          await seedHierarchy(owner);

          await seed(owner, name, id, {
            ...fixture(owner),
            archivedAt: ARCHIVED_AT,
          });

          const before = await snapshot(owner);

          await expect(
            validatePath(
              owner,
              pathAssociations(),
              associated(),
            ),
          ).resolves.toBeUndefined();

          await expect(
            validatePath(
              owner,
              associated(),
              pathAssociations(),
            ),
          ).rejects.toMatchObject({
            code: "REFERENCE_ARCHIVED",
          });

          expect(await snapshot(owner))
            .toStrictEqual(before);
        });
      },
    );

    describe("Organization association transitions", () => {
      const domainAssociation = pathAssociations({
        organization: {
          kind: "domain",
          id: DOMAIN_ID,
        },
      });

      const categoryAssociation = pathAssociations({
        organization: {
          kind: "category",
          id: CATEGORY_ID,
        },
      });

      const subcategoryAssociation = pathAssociations({
        organization: {
          kind: "subcategory",
          id: SUBCATEGORY_ID,
        },
      });

      it("accepts a change from domain to category", async () => {
        const owner = user();

        await seedHierarchy(owner);

        const before = await snapshot(owner);

        await expect(
          validatePath(
            owner,
            categoryAssociation,
            domainAssociation,
          ),
        ).resolves.toBeUndefined();

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });

      it("accepts a change from category to subcategory", async () => {
        const owner = user();

        await seedHierarchy(owner);

        const before = await snapshot(owner);

        await expect(
          validatePath(
            owner,
            subcategoryAssociation,
            categoryAssociation,
          ),
        ).resolves.toBeUndefined();

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });

      it("rejects a change to an unavailable hierarchy", async () => {
        const owner = user();

        await seedHierarchy(owner, {
          category: {
            archivedAt: ARCHIVED_AT,
          },
        });

        const before = await snapshot(owner);

        await expect(
          validatePath(
            owner,
            subcategoryAssociation,
            domainAssociation,
          ),
        ).rejects.toMatchObject({
          code: "REFERENCE_ARCHIVED",
        });

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });

      it("retains a subcategory under an archived ancestor", async () => {
        const owner = user();

        await seedHierarchy(owner, {
          domain: {
            archivedAt: ARCHIVED_AT,
          },
        });

        const before = await snapshot(owner);

        await expect(
          validatePath(
            owner,
            subcategoryAssociation,
            subcategoryAssociation,
          ),
        ).resolves.toBeUndefined();

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });

      it("accepts a new eligible organization despite a missing previous reference", async () => {
        const owner = user();

        await seedHierarchy(owner);

        const before = await snapshot(owner);

        await expect(
          validatePath(
            owner,
            subcategoryAssociation,
            pathAssociations({
              organization: {
                kind: "domain",
                id: "missing-domain-001",
              },
            }),
          ),
        ).resolves.toBeUndefined();

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });

      it("rejects a newly introduced missing organization", async () => {
        const owner = user();

        await seedHierarchy(owner);

        const before = await snapshot(owner);

        await expect(
          validatePath(
            owner,
            pathAssociations({
              organization: {
                kind: "domain",
                id: "missing-domain-001",
              },
            }),
            domainAssociation,
          ),
        ).rejects.toMatchObject({
          code: "REFERENCE_NOT_FOUND",
        });

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });
    });

    /* =====================================================
       Association collection identity isolation
    ===================================================== */

    describe("Association collection identity isolation", () => {
      const sharedId = "shared-reference-001";

      it("resolves identical tag and skill identifiers independently", async () => {
        const owner = user();

        await seed(
          owner,
          COLLECTIONS.GROWTH_TAGS,
          sharedId,
          tag(owner, sharedId),
        );

        await seed(
          owner,
          COLLECTIONS.GROWTH_SKILLS,
          sharedId,
          skill(owner, sharedId),
        );

        const before = await snapshot(owner);

        await expect(
          validatePath(
            owner,
            pathAssociations({
              tagIds: [sharedId],
              skillIds: [sharedId],
            }),
          ),
        ).resolves.toBeUndefined();

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });

      it("resolves identical step association identifiers independently", async () => {
        const owner = user();

        await seed(
          owner,
          COLLECTIONS.GROWTH_SKILLS,
          sharedId,
          skill(owner, sharedId),
        );

        await seed(
          owner,
          COLLECTIONS.GROWTH_LEARNING_ITEMS,
          sharedId,
          learningItem(owner, sharedId),
        );

        await seed(
          owner,
          COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
          sharedId,
          practiceSession(owner, sharedId),
        );

        const before = await snapshot(owner);

        await expect(
          validateStep(
            owner,
            stepAssociations({
              skillIds: [sharedId],
              learningItemIds: [sharedId],
              practiceSessionIds: [sharedId],
            }),
          ),
        ).resolves.toBeUndefined();

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });

      it("does not substitute a tag for a missing skill", async () => {
        const owner = user();

        await seed(
          owner,
          COLLECTIONS.GROWTH_TAGS,
          sharedId,
          tag(owner, sharedId),
        );

        const before = await snapshot(owner);

        await expect(
          validatePath(
            owner,
            pathAssociations({
              tagIds: [sharedId],
              skillIds: [sharedId],
            }),
          ),
        ).rejects.toMatchObject({
          code: "REFERENCE_NOT_FOUND",
        });

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });

      it("does not substitute a skill for a missing learning item", async () => {
        const owner = user();

        await seed(
          owner,
          COLLECTIONS.GROWTH_SKILLS,
          sharedId,
          skill(owner, sharedId),
        );

        const before = await snapshot(owner);

        await expect(
          validateStep(
            owner,
            stepAssociations({
              skillIds: [sharedId],
              learningItemIds: [sharedId],
            }),
          ),
        ).rejects.toMatchObject({
          code: "REFERENCE_NOT_FOUND",
        });

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });

      it("does not substitute a learning item for a missing practice session", async () => {
        const owner = user();

        await seed(
          owner,
          COLLECTIONS.GROWTH_LEARNING_ITEMS,
          sharedId,
          learningItem(owner, sharedId),
        );

        const before = await snapshot(owner);

        await expect(
          validateStep(
            owner,
            stepAssociations({
              learningItemIds: [sharedId],
              practiceSessionIds: [sharedId],
            }),
          ),
        ).rejects.toMatchObject({
          code: "REFERENCE_NOT_FOUND",
        });

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });

      it("does not transfer retained learning eligibility to a new practice association", async () => {
        const owner = user();

        await seed(
          owner,
          COLLECTIONS.GROWTH_LEARNING_ITEMS,
          sharedId,
          learningItem(owner, sharedId),
        );

        const before = await snapshot(owner);

        await expect(
          validateStep(
            owner,
            stepAssociations({
              learningItemIds: [sharedId],
              practiceSessionIds: [sharedId],
            }),
            stepAssociations({
              learningItemIds: [sharedId],
            }),
          ),
        ).rejects.toMatchObject({
          code: "REFERENCE_NOT_FOUND",
        });

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });
    });


    /* =====================================================
       Association transaction boundaries
    ===================================================== */

    describe("Association transaction boundaries", () => {
      it("propagates a path association failure through the transaction", async () => {
        const owner = user();

        await seedAll(owner);

        const before = await snapshot(owner);

        await expect(
          read(owner, async (context) => {
            await assertGrowthPathAssociations(
              context,
              pathAssociations({
                tagIds: [TAG_ID],
                skillIds: ["missing-skill-001"],
              }),
            );

            throw new Error(
              "Unexpected continuation after validation failure.",
            );
          }),
        ).rejects.toMatchObject({
          code: "REFERENCE_NOT_FOUND",
        });

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });

      it("propagates a step association failure through the transaction", async () => {
        const owner = user();

        await seedAll(owner);

        const before = await snapshot(owner);

        await expect(
          read(owner, async (context) => {
            await assertGrowthPathStepAssociations(
              context,
              stepAssociations({
                skillIds: [SKILL_ID],
                learningItemIds: [LEARNING_ID],
                practiceSessionIds: [
                  "missing-practice-001",
                ],
              }),
            );

            throw new Error(
              "Unexpected continuation after validation failure.",
            );
          }),
        ).rejects.toMatchObject({
          code: "REFERENCE_NOT_FOUND",
        });

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });

      it("supports validation followed by a transactional write", async () => {
        const owner = user();

        await seedAll(owner);

        const reference = collection(
          owner,
          COLLECTIONS.GROWTH_TAGS,
        ).doc(TAG_ID);

        await read(owner, async (context) => {
          await assertGrowthPathAssociations(
            context,
            pathAssociations({
              tagIds: [TAG_ID],
              skillIds: [SKILL_ID],
            }),
          );

          context.transaction.update(reference, {
            version: 2,
          });
        });

        const stored = await reference.get();

        expect(stored.data()).toStrictEqual({
          ...tag(owner),
          version: 2,
        });
      });

      it("supports both validators before transactional writes", async () => {
        const owner = user();

        await seedAll(owner);

        const tagReference = collection(
          owner,
          COLLECTIONS.GROWTH_TAGS,
        ).doc(TAG_ID);

        const skillReference = collection(
          owner,
          COLLECTIONS.GROWTH_SKILLS,
        ).doc(SKILL_ID);

        await read(owner, async (context) => {
          await assertGrowthPathAssociations(
            context,
            pathAssociations({
              tagIds: [TAG_ID],
              skillIds: [SKILL_ID],
            }),
          );

          await assertGrowthPathStepAssociations(
            context,
            stepAssociations({
              skillIds: [SKILL_ID],
              learningItemIds: [LEARNING_ID],
              practiceSessionIds: [PRACTICE_ID],
            }),
          );

          context.transaction.update(tagReference, {
            version: 2,
          });

          context.transaction.update(skillReference, {
            version: 2,
          });
        });

        expect((await tagReference.get()).data())
          .toStrictEqual({
            ...tag(owner),
            version: 2,
          });

        expect((await skillReference.get()).data())
          .toStrictEqual({
            ...skill(owner),
            version: 2,
          });
      });

      it("rolls back a staged write when the transaction fails after validation", async () => {
        const owner = user();

        await seedAll(owner);

        const before = await snapshot(owner);

        const reference = collection(
          owner,
          COLLECTIONS.GROWTH_TAGS,
        ).doc(TAG_ID);

        const failure = new Error(
          "Intentional transaction failure.",
        );

        await expect(
          read(owner, async (context) => {
            await assertGrowthPathAssociations(
              context,
              pathAssociations({
                tagIds: [TAG_ID],
              }),
            );

            context.transaction.update(reference, {
              version: 2,
            });

            throw failure;
          }),
        ).rejects.toThrow(
          "Intentional transaction failure.",
        );

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });

      it("does not commit writes after a later validator rejects", async () => {
        const owner = user();

        await seedAll(owner);

        const before = await snapshot(owner);

        const reference = collection(
          owner,
          COLLECTIONS.GROWTH_TAGS,
        ).doc(TAG_ID);

        const stageWrite = vi.fn();

        await expect(
          read(owner, async (context) => {
            await assertGrowthPathAssociations(
              context,
              pathAssociations({
                tagIds: [TAG_ID],
              }),
            );

            await assertGrowthPathStepAssociations(
              context,
              stepAssociations({
                learningItemIds: [
                  "missing-learning-001",
                ],
              }),
            );

            stageWrite();

            context.transaction.update(reference, {
              version: 2,
            });
          }),
        ).rejects.toMatchObject({
          code: "REFERENCE_NOT_FOUND",
        });

        expect(stageWrite).not.toHaveBeenCalled();

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });

      it("does not carry successful validation into another user's transaction", async () => {
        const owner = user();
        const foreignOwner = user();

        await seedAll(owner);

        const before = await snapshot(owner);

        const candidate = pathAssociations({
          tagIds: [TAG_ID],
          skillIds: [SKILL_ID],
        });

        await expect(
          validatePath(owner, candidate),
        ).resolves.toBeUndefined();

        await expect(
          validatePath(foreignOwner, candidate),
        ).rejects.toMatchObject({
          code: "REFERENCE_NOT_FOUND",
        });

        expect(await snapshot(owner))
          .toStrictEqual(before);

        expect(await snapshot(foreignOwner))
          .toEqual([]);
      });

      it("supports independent concurrent user transactions", async () => {
        const firstOwner = user();
        const secondOwner = user();

        await seedAll(firstOwner);
        await seedAll(secondOwner);

        const firstBefore =
          await snapshot(firstOwner);

        const secondBefore =
          await snapshot(secondOwner);

        const candidate = stepAssociations({
          skillIds: [SKILL_ID],
          learningItemIds: [LEARNING_ID],
          practiceSessionIds: [PRACTICE_ID],
        });

        await expect(
          Promise.all([
            validateStep(firstOwner, candidate),
            validateStep(secondOwner, candidate),
          ]),
        ).resolves.toEqual([
          undefined,
          undefined,
        ]);

        expect(await snapshot(firstOwner))
          .toStrictEqual(firstBefore);

        expect(await snapshot(secondOwner))
          .toStrictEqual(secondBefore);
      });

      it("isolates concurrent successful and rejected transactions", async () => {
        const firstOwner = user();
        const secondOwner = user();

        await seedAll(firstOwner);

        const before = await snapshot(firstOwner);

        const candidate = stepAssociations({
          skillIds: [SKILL_ID],
          learningItemIds: [LEARNING_ID],
          practiceSessionIds: [PRACTICE_ID],
        });

        const results = await Promise.allSettled([
          validateStep(firstOwner, candidate),
          validateStep(secondOwner, candidate),
        ]);

        expect(results[0]).toStrictEqual({
          status: "fulfilled",
          value: undefined,
        });

        expect(results[1]).toMatchObject({
          status: "rejected",
          reason: {
            code: "REFERENCE_NOT_FOUND",
          },
        });

        expect(await snapshot(firstOwner))
          .toStrictEqual(before);

        expect(await snapshot(secondOwner))
          .toEqual([]);
      });

      it("allows a subsequent valid transaction after a rejected transaction", async () => {
        const owner = user();

        await seedAll(owner);

        const before = await snapshot(owner);

        await expect(
          validateStep(
            owner,
            stepAssociations({
              skillIds: ["missing-skill-001"],
            }),
          ),
        ).rejects.toMatchObject({
          code: "REFERENCE_NOT_FOUND",
        });

        await expect(
          validateStep(
            owner,
            stepAssociations({
              skillIds: [SKILL_ID],
              learningItemIds: [LEARNING_ID],
              practiceSessionIds: [PRACTICE_ID],
            }),
          ),
        ).resolves.toBeUndefined();

        expect(await snapshot(owner))
          .toStrictEqual(before);
      });
    });

  },
);
