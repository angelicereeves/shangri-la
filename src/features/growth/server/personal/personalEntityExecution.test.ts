import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  resolveGrowthMutationVersion,
} from "@/features/growth/shared/concurrency";

import {
  growthInterestSchema,
  growthDevelopmentAreaSchema,
} from "@/lib/validation/growth/personal";

import {
  GROWTH_PERSONAL_REQUEST_SCHEMAS,
} from "@/lib/validation/growth/personalMutations";

import {
  executeGrowthCreateInterest,
  executeGrowthCreateDevelopmentArea,
  executeGrowthUpdateInterest,
  executeGrowthUpdateDevelopmentArea,
  executeGrowthArchiveInterest,
  executeGrowthRestoreInterest,
  executeGrowthArchiveDevelopmentArea,
  executeGrowthRestoreDevelopmentArea,
} from "./personalEntityExecution";

import {
  createPersonalExecutionHarness,
  PERSONAL_TEST_USER_ID,
  PERSONAL_TEST_TIMESTAMP,
  PERSONAL_TEST_ENTITY_ID,
} from "./personalExecutionTestFixtures";

import type {
  PersonalExecutionHarness,
} from "./personalExecutionTestFixtures";

/* =========================================================
   Shared fixtures
========================================================= */

const identifiers = {
  entityId: PERSONAL_TEST_ENTITY_ID,
};

const expectedResult = {
  entityId: PERSONAL_TEST_ENTITY_ID,
  version: 1,
  changed: true,
};

const metadata = {
  userId: PERSONAL_TEST_USER_ID,
  schemaVersion: 1,
  version: 1,
  createdAt: PERSONAL_TEST_TIMESTAMP,
  updatedAt: PERSONAL_TEST_TIMESTAMP,
};

const tag = {
  ...metadata,
  id: "tag-1",
  name: "Personal",
  normalizedName: "personal",
};

const secondTag = {
  ...metadata,
  id: "tag-2",
  name: "Learning",
  normalizedName: "learning",
};

/* =========================================================
   Operation adapters
========================================================= */

const cases = [
  {
    name: "interest",
    collection: COLLECTIONS.GROWTH_INTERESTS,
    schema: growthInterestSchema,

    execute(
      harness: PersonalExecutionHarness,
      payload: object,
    ) {
      const request =
        GROWTH_PERSONAL_REQUEST_SCHEMAS[
          "personal.createInterest"
        ].parse({
          operationId: "operation-1",
          operationType: "personal.createInterest",
          payload,
        });

      return executeGrowthCreateInterest(
        harness.context,
        request,
        identifiers,
      );
    },
  },
  {
    name: "development area",
    collection: COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    schema: growthDevelopmentAreaSchema,

    execute(
      harness: PersonalExecutionHarness,
      payload: object,
    ) {
      const request =
        GROWTH_PERSONAL_REQUEST_SCHEMAS[
          "personal.createDevelopmentArea"
        ].parse({
          operationId: "operation-1",
          operationType:
            "personal.createDevelopmentArea",
          payload,
        });

      return executeGrowthCreateDevelopmentArea(
        harness.context,
        request,
        identifiers,
      );
    },
  },
] as const;

/* =========================================================
   Shared creation execution behavior
========================================================= */

describe.each(cases)(
  "$name creation execution",
  ({ collection, schema, execute }) => {
    it("creates a minimal canonical document", async () => {
      const harness =
        createPersonalExecutionHarness();

      const result = await execute(harness, {
        title: "Learn Guitar",
      });

      expect(result).toEqual(expectedResult);

      expect(harness.reads).toEqual([]);

      expect(harness.create)
        .toHaveBeenCalledTimes(1);

      expect(harness.set)
        .not.toHaveBeenCalled();

      expect(harness.writes).toEqual([
        {
          method: "create",
          path: harness.path(
            collection,
            PERSONAL_TEST_ENTITY_ID,
          ),
          document: {
            ...metadata,
            id: PERSONAL_TEST_ENTITY_ID,
            title: "Learn Guitar",
            normalizedTitle: "learn guitar",
            favorite: false,
            tagIds: [],
          },
        },
      ]);

      expect(
        schema.safeParse(
          harness.writes[0].document,
        ).success,
      ).toBe(true);
    });

    it("persists supported optional fields", async () => {
      const harness =
        createPersonalExecutionHarness();

      await execute(harness, {
        title: "Learn Guitar",
        description: "Develop musical ability",
        motivation: "Creative expression",
        notes: "Practice every morning",
        favorite: true,
      });

      expect(harness.writes[0].document)
        .toEqual({
          ...metadata,
          id: PERSONAL_TEST_ENTITY_ID,
          title: "Learn Guitar",
          normalizedTitle: "learn guitar",
          description: "Develop musical ability",
          motivation: "Creative expression",
          notes: "Practice every morning",
          favorite: true,
          tagIds: [],
        });
    });

    it("uses authoritative ownership and timestamps", async () => {
      const harness =
        createPersonalExecutionHarness({
          userId: "another-user",
          timestamp: "2026-12-18T10:00:00.000Z",
        });

      await execute(harness, {
        title: "Personal Growth",
      });

      expect(harness.writes[0].document)
        .toMatchObject({
          userId: "another-user",
          version: 1,
          createdAt: "2026-12-18T10:00:00.000Z",
          updatedAt: "2026-12-18T10:00:00.000Z",
        });

      expect(harness.writes[0].path)
        .toBe(
          harness.path(
            collection,
            PERSONAL_TEST_ENTITY_ID,
            "another-user",
          ),
        );
    });

    it("normalizes the title before persistence", async () => {
      const harness =
        createPersonalExecutionHarness();

      await execute(harness, {
        title: "  Learn GUITAR  ",
      });

      expect(harness.writes[0].document)
        .toMatchObject({
          title: "Learn GUITAR",
          normalizedTitle: "learn guitar",
        });
    });

    it("validates an active tag before creation", async () => {
      const harness =
        createPersonalExecutionHarness();

      harness.seed(
        COLLECTIONS.GROWTH_TAGS,
        tag.id,
        tag,
      );

      await execute(harness, {
        title: "Learn Guitar",
        tagIds: [tag.id],
      });

      expect(harness.events).toEqual([
        `read:${harness.path(
          COLLECTIONS.GROWTH_TAGS,
          tag.id,
        )}`,
        `create:${harness.path(
          collection,
          PERSONAL_TEST_ENTITY_ID,
        )}`,
      ]);

      expect(harness.writes[0].document)
        .toMatchObject({
          tagIds: [tag.id],
        });
    });

    it("validates every tag before staging a write", async () => {
      const harness =
        createPersonalExecutionHarness();

      for (const document of [tag, secondTag]) {
        harness.seed(
          COLLECTIONS.GROWTH_TAGS,
          document.id,
          document,
        );
      }

      await execute(harness, {
        title: "Learn Guitar",
        tagIds: [secondTag.id, tag.id],
      });

      expect(harness.reads).toEqual([
        harness.path(
          COLLECTIONS.GROWTH_TAGS,
          secondTag.id,
        ),
        harness.path(
          COLLECTIONS.GROWTH_TAGS,
          tag.id,
        ),
      ]);

      expect(harness.writes).toHaveLength(1);

      expect(harness.writes[0].document)
        .toMatchObject({
          tagIds: [secondTag.id, tag.id],
        });
    });

    it("rejects a missing tag without writing", async () => {
      const harness =
        createPersonalExecutionHarness();

      await expect(
        execute(harness, {
          title: "Learn Guitar",
          tagIds: ["missing-tag"],
        }),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(harness.writes).toEqual([]);
    });

    it("rejects an archived tag without writing", async () => {
      const harness =
        createPersonalExecutionHarness();

      harness.seed(
        COLLECTIONS.GROWTH_TAGS,
        tag.id,
        {
          ...tag,
          archivedAt: PERSONAL_TEST_TIMESTAMP,
        },
      );

      await expect(
        execute(harness, {
          title: "Learn Guitar",
          tagIds: [tag.id],
        }),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      expect(harness.writes).toEqual([]);
    });

    it("cannot resolve a tag from another user's collection", async () => {
      const harness =
        createPersonalExecutionHarness();

      harness.seed(
        COLLECTIONS.GROWTH_TAGS,
        tag.id,
        {
          ...tag,
          userId: "foreign-user",
        },
        "foreign-user",
      );

      await expect(
        execute(harness, {
          title: "Learn Guitar",
          tagIds: [tag.id],
        }),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(harness.reads).toEqual([
        harness.path(
          COLLECTIONS.GROWTH_TAGS,
          tag.id,
        ),
      ]);

      expect(harness.writes).toEqual([]);
    });

    it.each([
      ["foreign ownership", {
        userId: "foreign-user",
      }],
      ["identifier mismatch", {
        id: "incorrect-id",
      }],
      ["invalid version", {
        version: 0,
      }],
      ["incorrect normalized name", {
        normalizedName: "incorrect",
      }],
      ["unknown field", {
        unexpected: true,
      }],
      ["noncanonical name", {
        name: "  Personal  ",
      }],
      ["invalid archive timestamp", {
        archivedAt: "2026-12-19T12:00:00.000Z",
      }],
    ])(
      "rejects a tag with %s",
      async (_name, changes) => {
        const harness =
          createPersonalExecutionHarness();

        harness.seed(
          COLLECTIONS.GROWTH_TAGS,
          tag.id,
          {
            ...tag,
            ...changes,
          },
        );

        await expect(
          execute(harness, {
            title: "Learn Guitar",
            tagIds: [tag.id],
          }),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.writes).toEqual([]);
      },
    );

    it("does not stage creation when a later tag fails", async () => {
      const harness =
        createPersonalExecutionHarness();

      harness.seed(
        COLLECTIONS.GROWTH_TAGS,
        tag.id,
        tag,
      );

      await expect(
        execute(harness, {
          title: "Learn Guitar",
          tagIds: [tag.id, "missing-tag"],
        }),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(harness.reads).toHaveLength(2);

      expect(harness.writes).toEqual([]);

      expect(harness.create)
        .not.toHaveBeenCalled();
    });

    it("propagates transaction read failures", async () => {
      const harness =
        createPersonalExecutionHarness();

      const failure = new Error(
        "Simulated transaction read failure",
      );

      harness.get.mockRejectedValueOnce(failure);

      await expect(
        execute(harness, {
          title: "Learn Guitar",
          tagIds: [tag.id],
        }),
      ).rejects.toBe(failure);

      expect(harness.writes).toEqual([]);
    });

    it("propagates transaction creation failures", async () => {
      const harness =
        createPersonalExecutionHarness();

      const failure = new Error(
        "Simulated transaction creation failure",
      );

      harness.create.mockImplementationOnce(() => {
        throw failure;
      });

      await expect(
        execute(harness, {
          title: "Learn Guitar",
        }),
      ).rejects.toBe(failure);

      expect(harness.writes).toEqual([]);
    });

    it("does not modify the supplied payload", async () => {
      const harness =
        createPersonalExecutionHarness();

      harness.seed(
        COLLECTIONS.GROWTH_TAGS,
        tag.id,
        tag,
      );

      const payload = {
        title: "Learn Guitar",
        description: "Creative development",
        tagIds: [tag.id],
      };

      const original = structuredClone(payload);

      Object.freeze(payload.tagIds);
      Object.freeze(payload);

      await execute(harness, payload);

      expect(payload).toEqual(original);

      expect(identifiers).toEqual({
        entityId: PERSONAL_TEST_ENTITY_ID,
      });
    });

    it("stages creation without mutating stored documents", async () => {
      const harness =
        createPersonalExecutionHarness();

      harness.seed(
        COLLECTIONS.GROWTH_TAGS,
        tag.id,
        tag,
      );

      await execute(harness, {
        title: "Learn Guitar",
        tagIds: [tag.id],
      });

      expect(
        harness.stored(
          COLLECTIONS.GROWTH_TAGS,
          tag.id,
        ),
      ).toEqual(tag);

      expect(
        harness.stored(
          collection,
          PERSONAL_TEST_ENTITY_ID,
        ),
      ).toBeUndefined();

      expect(harness.writes).toHaveLength(1);
    });
  },
);

/* =========================================================
   Entity-specific creation behavior
========================================================= */

describe("Personal entity collection isolation", () => {
  it("creates interests only in the interest collection", async () => {
    const harness =
      createPersonalExecutionHarness();

    await cases[0].execute(harness, {
      title: "Photography",
    });

    expect(harness.writes[0].path).toBe(
      harness.path(
        COLLECTIONS.GROWTH_INTERESTS,
        PERSONAL_TEST_ENTITY_ID,
      ),
    );
  });

  it("creates development areas only in their collection", async () => {
    const harness =
      createPersonalExecutionHarness();

    await cases[1].execute(harness, {
      title: "Communication",
      desiredOutcome: "Communicate more clearly",
    });

    expect(harness.writes[0].path).toBe(
      harness.path(
        COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
        PERSONAL_TEST_ENTITY_ID,
      ),
    );

    expect(harness.writes[0].document)
      .toMatchObject({
        desiredOutcome:
          "Communicate more clearly",
      });
  });

  it("omits an unspecified development outcome", async () => {
    const harness =
      createPersonalExecutionHarness();

    await cases[1].execute(harness, {
      title: "Communication",
    });

    expect(harness.writes[0].document)
      .not.toHaveProperty("desiredOutcome");
  });

  it("does not persist development-specific fields on interests", async () => {
    const harness =
      createPersonalExecutionHarness();

    await cases[0].execute(harness, {
      title: "Photography",
    });

    expect(harness.writes[0].document)
      .not.toHaveProperty("desiredOutcome");
  });
});

/* =========================================================
   Organization hierarchy fixtures
========================================================= */

const domain = {
  ...metadata,
  id: "domain-1",
  kind: "domain" as const,
  name: "Personal Development",
  normalizedName: "personal development",
  order: 0,
};

const category = {
  ...metadata,
  id: "category-1",
  kind: "category" as const,
  domainId: domain.id,
  name: "Creative Development",
  normalizedName: "creative development",
  order: 0,
};

const subcategory = {
  ...metadata,
  id: "subcategory-1",
  kind: "subcategory" as const,
  categoryId: category.id,
  name: "Music",
  normalizedName: "music",
  order: 0,
};

const organizationCases = [
  {
    kind: "domain",
    collection: COLLECTIONS.GROWTH_DOMAINS,
    document: domain,
    expectedReads: [
      {
        collection: COLLECTIONS.GROWTH_DOMAINS,
        id: domain.id,
      },
    ],
  },
  {
    kind: "category",
    collection: COLLECTIONS.GROWTH_CATEGORIES,
    document: category,
    expectedReads: [
      {
        collection: COLLECTIONS.GROWTH_CATEGORIES,
        id: category.id,
      },
      {
        collection: COLLECTIONS.GROWTH_DOMAINS,
        id: domain.id,
      },
    ],
  },
  {
    kind: "subcategory",
    collection: COLLECTIONS.GROWTH_CATEGORIES,
    document: subcategory,
    expectedReads: [
      {
        collection: COLLECTIONS.GROWTH_CATEGORIES,
        id: subcategory.id,
      },
      {
        collection: COLLECTIONS.GROWTH_CATEGORIES,
        id: category.id,
      },
      {
        collection: COLLECTIONS.GROWTH_DOMAINS,
        id: domain.id,
      },
    ],
  },
] as const;

function seedOrganizationHierarchy(
  harness: PersonalExecutionHarness,
): void {
  for (const entry of organizationCases) {
    harness.seed(
      entry.collection,
      entry.document.id,
      entry.document,
    );
  }
}

/* =========================================================
   Organization association execution
========================================================= */

describe.each(cases)(
  "$name organization association execution",
  ({ collection, execute }) => {
    describe.each(organizationCases)(
      "$kind association",
      (entry) => {
        const organization = {
          kind: entry.kind,
          id: entry.document.id,
        };

        it("accepts a complete active hierarchy", async () => {
          const harness =
            createPersonalExecutionHarness();

          seedOrganizationHierarchy(harness);

          const result = await execute(harness, {
            title: "Learn Guitar",
            organization,
          });

          expect(result).toEqual(expectedResult);

          expect(harness.reads).toEqual(
            entry.expectedReads.map((reference) =>
              harness.path(
                reference.collection,
                reference.id,
              ),
            ),
          );

          expect(harness.writes).toHaveLength(1);

          expect(harness.writes[0]).toMatchObject({
            method: "create",
            path: harness.path(
              collection,
              PERSONAL_TEST_ENTITY_ID,
            ),
            document: {
              organization,
            },
          });
        });

        it("rejects a missing direct reference", async () => {
          const harness =
            createPersonalExecutionHarness();

          seedOrganizationHierarchy(harness);

          harness.remove(
            entry.collection,
            entry.document.id,
          );

          await expect(
            execute(harness, {
              title: "Learn Guitar",
              organization,
            }),
          ).rejects.toMatchObject({
            code: "REFERENCE_NOT_FOUND",
          });

          expect(harness.writes).toEqual([]);
        });

        it("rejects an archived direct reference", async () => {
          const harness =
            createPersonalExecutionHarness();

          seedOrganizationHierarchy(harness);

          harness.seed(
            entry.collection,
            entry.document.id,
            {
              ...entry.document,
              archivedAt: PERSONAL_TEST_TIMESTAMP,
            },
          );

          await expect(
            execute(harness, {
              title: "Learn Guitar",
              organization,
            }),
          ).rejects.toMatchObject({
            code: "REFERENCE_ARCHIVED",
          });

          expect(harness.writes).toEqual([]);
        });

        it("cannot resolve a foreign user's reference", async () => {
          const harness =
            createPersonalExecutionHarness();

          seedOrganizationHierarchy(harness);

          harness.remove(
            entry.collection,
            entry.document.id,
          );

          harness.seed(
            entry.collection,
            entry.document.id,
            {
              ...entry.document,
              userId: "foreign-user",
            },
            "foreign-user",
          );

          await expect(
            execute(harness, {
              title: "Learn Guitar",
              organization,
            }),
          ).rejects.toMatchObject({
            code: "REFERENCE_NOT_FOUND",
          });

          expect(harness.reads).toEqual([
            harness.path(
              entry.collection,
              entry.document.id,
            ),
          ]);

          expect(harness.writes).toEqual([]);
        });

        it.each([
          ["foreign ownership", {
            userId: "foreign-user",
          }],
          ["incorrect identifier", {
            id: "incorrect-id",
          }],
          ["invalid version", {
            version: 0,
          }],
          ["incorrect normalized name", {
            normalizedName: "incorrect",
          }],
          ["unknown field", {
            unexpected: true,
          }],
          ["invalid archive timestamp", {
            archivedAt: "2026-12-19T12:00:00.000Z",
          }],
        ])(
          "rejects a stored reference with %s",
          async (_name, changes) => {
            const harness =
              createPersonalExecutionHarness();

            seedOrganizationHierarchy(harness);

            harness.seed(
              entry.collection,
              entry.document.id,
              {
                ...entry.document,
                ...changes,
              },
            );

            await expect(
              execute(harness, {
                title: "Learn Guitar",
                organization,
              }),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            expect(harness.writes).toEqual([]);
          },
        );

        it("validates organization and tags before writing", async () => {
          const harness =
            createPersonalExecutionHarness();

          seedOrganizationHierarchy(harness);

          harness.seed(
            COLLECTIONS.GROWTH_TAGS,
            tag.id,
            tag,
          );

          harness.seed(
            COLLECTIONS.GROWTH_TAGS,
            secondTag.id,
            secondTag,
          );

          await execute(harness, {
            title: "Learn Guitar",
            organization,
            tagIds: [tag.id, secondTag.id],
          });

          expect(harness.reads).toHaveLength(
            entry.expectedReads.length + 2,
          );

          expect(harness.writes).toHaveLength(1);

          expect(harness.events.at(-1)).toBe(
            `create:${harness.path(
              collection,
              PERSONAL_TEST_ENTITY_ID,
            )}`,
          );

          expect(harness.writes[0].document)
            .toMatchObject({
              organization,
              tagIds: [tag.id, secondTag.id],
            });
        });

        it("does not write when a tag fails after hierarchy validation", async () => {
          const harness =
            createPersonalExecutionHarness();

          seedOrganizationHierarchy(harness);

          await expect(
            execute(harness, {
              title: "Learn Guitar",
              organization,
              tagIds: ["missing-tag"],
            }),
          ).rejects.toMatchObject({
            code: "REFERENCE_NOT_FOUND",
          });

          expect(harness.writes).toEqual([]);
        });
      },
    );

    /* =====================================================
       Persisted ancestor integrity
    ===================================================== */

    const ancestorCases = [
      {
        name: "category domain",
        organization: {
          kind: "category",
          id: category.id,
        },
        collection: COLLECTIONS.GROWTH_DOMAINS,
        ancestor: domain,
      },
      {
        name: "subcategory category",
        organization: {
          kind: "subcategory",
          id: subcategory.id,
        },
        collection: COLLECTIONS.GROWTH_CATEGORIES,
        ancestor: category,
      },
      {
        name: "subcategory domain",
        organization: {
          kind: "subcategory",
          id: subcategory.id,
        },
        collection: COLLECTIONS.GROWTH_DOMAINS,
        ancestor: domain,
      },
    ] as const;

    describe.each(ancestorCases)(
      "$name ancestor",
      (entry) => {
        it("rejects a missing persisted ancestor", async () => {
          const harness =
            createPersonalExecutionHarness();

          seedOrganizationHierarchy(harness);

          harness.remove(
            entry.collection,
            entry.ancestor.id,
          );

          await expect(
            execute(harness, {
              title: "Learn Guitar",
              organization: entry.organization,
            }),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(harness.writes).toEqual([]);
        });

        it("rejects an archived ancestor", async () => {
          const harness =
            createPersonalExecutionHarness();

          seedOrganizationHierarchy(harness);

          harness.seed(
            entry.collection,
            entry.ancestor.id,
            {
              ...entry.ancestor,
              archivedAt: PERSONAL_TEST_TIMESTAMP,
            },
          );

          await expect(
            execute(harness, {
              title: "Learn Guitar",
              organization: entry.organization,
            }),
          ).rejects.toMatchObject({
            code: "REFERENCE_ARCHIVED",
          });

          expect(harness.writes).toEqual([]);
        });

        it.each([
          ["foreign ownership", {
            userId: "foreign-user",
          }],
          ["incorrect identifier", {
            id: "incorrect-id",
          }],
          ["invalid version", {
            version: 0,
          }],
          ["incorrect normalized name", {
            normalizedName: "incorrect",
          }],
          ["unknown field", {
            unexpected: true,
          }],
        ])(
          "rejects an ancestor with %s",
          async (_name, changes) => {
            const harness =
              createPersonalExecutionHarness();

            seedOrganizationHierarchy(harness);

            harness.seed(
              entry.collection,
              entry.ancestor.id,
              {
                ...entry.ancestor,
                ...changes,
              },
            );

            await expect(
              execute(harness, {
                title: "Learn Guitar",
                organization: entry.organization,
              }),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            expect(harness.writes).toEqual([]);
          },
        );
      },
    );

    /* =====================================================
       Organization kind isolation
    ===================================================== */

    it.each([
      {
        kind: "category",
        id: subcategory.id,
      },
      {
        kind: "subcategory",
        id: category.id,
      },
    ])(
      "rejects an incompatible organization kind: $kind",
      async (organization) => {
        const harness =
          createPersonalExecutionHarness();

        seedOrganizationHierarchy(harness);

        await expect(
          execute(harness, {
            title: "Learn Guitar",
            organization,
          }),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.writes).toEqual([]);
      },
    );

    it("does not resolve a domain from the category collection", async () => {
      const harness =
        createPersonalExecutionHarness();

      seedOrganizationHierarchy(harness);

      await expect(
        execute(harness, {
          title: "Learn Guitar",
          organization: {
            kind: "domain",
            id: category.id,
          },
        }),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(harness.writes).toEqual([]);
    });

    it("does not resolve a category from the domain collection", async () => {
      const harness =
        createPersonalExecutionHarness();

      seedOrganizationHierarchy(harness);

      await expect(
        execute(harness, {
          title: "Learn Guitar",
          organization: {
            kind: "category",
            id: domain.id,
          },
        }),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(harness.writes).toEqual([]);
    });

    it("preserves all authoritative association documents", async () => {
      const harness =
        createPersonalExecutionHarness();

      seedOrganizationHierarchy(harness);

      harness.seed(
        COLLECTIONS.GROWTH_TAGS,
        tag.id,
        tag,
      );

      const original = structuredClone(
        harness.documents,
      );

      await execute(harness, {
        title: "Learn Guitar",
        organization: {
          kind: "subcategory",
          id: subcategory.id,
        },
        tagIds: [tag.id],
      });

      expect(harness.documents).toStrictEqual(
        original,
      );

      expect(harness.writes).toHaveLength(1);
    });
  },
);

/* =========================================================
   Update execution fixtures
========================================================= */

const UPDATE_TIMESTAMP =
  "2026-12-18T12:00:00.000Z";

const storedPersonalEntity = {
  ...metadata,
  id: PERSONAL_TEST_ENTITY_ID,
  title: "Learn Guitar",
  normalizedTitle: "learn guitar",
  favorite: false,
  tagIds: [],
};

const updateCases = [
  {
    name: "interest",
    collection: COLLECTIONS.GROWTH_INTERESTS,
    schema: growthInterestSchema,

    execute(
      harness: PersonalExecutionHarness,
      payload: object,
    ) {
      const request =
        GROWTH_PERSONAL_REQUEST_SCHEMAS[
          "personal.updateInterest"
        ].parse({
          operationId: "update-operation-1",
          operationType: "personal.updateInterest",
          payload,
        });

      return executeGrowthUpdateInterest(
        harness.context,
        request,
      );
    },
  },
  {
    name: "development area",
    collection: COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    schema: growthDevelopmentAreaSchema,

    execute(
      harness: PersonalExecutionHarness,
      payload: object,
    ) {
      const request =
        GROWTH_PERSONAL_REQUEST_SCHEMAS[
          "personal.updateDevelopmentArea"
        ].parse({
          operationId: "update-operation-1",
          operationType:
            "personal.updateDevelopmentArea",
          payload,
        });

      return executeGrowthUpdateDevelopmentArea(
        harness.context,
        request,
      );
    },
  },
] as const;

function createUpdateHarness(
  collection: typeof updateCases[number]["collection"],
  changes: object = {},
  timestamp = UPDATE_TIMESTAMP,
) {
  const harness =
    createPersonalExecutionHarness({
      timestamp,
    });

  harness.seed(
    collection,
    PERSONAL_TEST_ENTITY_ID,
    {
      ...storedPersonalEntity,
      ...changes,
    },
  );

  return harness;
}

function updatePayload(
  changes: object,
  expectedVersion = 1,
  entityId = PERSONAL_TEST_ENTITY_ID,
) {
  return {
    entityId,
    expectedVersion,
    changes,
  };
}

/* =========================================================
   Shared update execution behavior
========================================================= */

describe.each(updateCases)(
  "$name update execution",
  ({ collection, schema, execute }) => {
    it("persists a changed canonical entity", async () => {
      const harness =
        createUpdateHarness(collection);

      const result = await execute(
        harness,
        updatePayload({
          title: "Advanced Guitar",
          favorite: true,
        }),
      );

      expect(result).toEqual({
        entityId: PERSONAL_TEST_ENTITY_ID,
        version: 2,
        changed: true,
      });

      expect(harness.writes).toEqual([
        {
          method: "set",
          path: harness.path(
            collection,
            PERSONAL_TEST_ENTITY_ID,
          ),
          document: {
            ...storedPersonalEntity,
            title: "Advanced Guitar",
            normalizedTitle: "advanced guitar",
            favorite: true,
            version: 2,
            updatedAt: UPDATE_TIMESTAMP,
          },
        },
      ]);

      expect(harness.create)
        .not.toHaveBeenCalled();

      expect(harness.set)
        .toHaveBeenCalledTimes(1);

      expect(
        schema.safeParse(
          harness.writes[0].document,
        ).success,
      ).toBe(true);
    });

    it("reads the authoritative target before writing", async () => {
      const harness =
        createUpdateHarness(collection);

      await execute(
        harness,
        updatePayload({
          favorite: true,
        }),
      );

      const path = harness.path(
        collection,
        PERSONAL_TEST_ENTITY_ID,
      );

      expect(harness.events).toEqual([
        `read:${path}`,
        `set:${path}`,
      ]);
    });

    it.each([
      { title: "Learn Guitar" },
      { title: "  Learn Guitar  " },
      { favorite: false },
      { tagIds: [] },
      { description: null },
      { motivation: null },
      { notes: null },
      { organization: null },
      {
        title: "Learn Guitar",
        favorite: false,
        tagIds: [],
      },
    ])(
      "preserves unchanged entities for %j",
      async (changes) => {
        const harness =
          createUpdateHarness(collection);

        const result = await execute(
          harness,
          updatePayload(changes),
        );

        expect(result).toEqual({
          entityId: PERSONAL_TEST_ENTITY_ID,
          version: 1,
          changed: false,
        });

        expect(harness.writes).toEqual([]);

        expect(harness.set)
          .not.toHaveBeenCalled();

        expect(
          harness.stored(
            collection,
            PERSONAL_TEST_ENTITY_ID,
          ),
        ).toEqual(storedPersonalEntity);
      },
    );

    it.each([
      ["description", "Updated description"],
      ["motivation", "Updated motivation"],
      ["notes", "Updated notes"],
    ])(
      "updates the %s field independently",
      async (field, value) => {
        const harness =
          createUpdateHarness(collection);

        const result = await execute(
          harness,
          updatePayload({
            [field]: value,
          }),
        );

        expect(result.changed).toBe(true);

        expect(harness.writes[0].document)
          .toEqual({
            ...storedPersonalEntity,
            [field]: value,
            version: 2,
            updatedAt: UPDATE_TIMESTAMP,
          });
      },
    );

    it.each([
      "description",
      "motivation",
      "notes",
    ])(
      "removes %s when explicitly cleared",
      async (field) => {
        const harness =
          createUpdateHarness(collection, {
            [field]: "Existing text",
          });

        const result = await execute(
          harness,
          updatePayload({
            [field]: null,
          }),
        );

        expect(result.changed).toBe(true);

        expect(harness.writes[0].document)
          .not.toHaveProperty(field);

        expect(harness.writes[0].document)
          .toEqual({
            ...storedPersonalEntity,
            version: 2,
            updatedAt: UPDATE_TIMESTAMP,
          });
      },
    );

    it.each([
      "description",
      "motivation",
      "notes",
    ])(
      "preserves an explicitly empty %s",
      async (field) => {
        const harness =
          createUpdateHarness(collection, {
            [field]: "Existing text",
          });

        await execute(
          harness,
          updatePayload({
            [field]: "",
          }),
        );

        expect(harness.writes[0].document)
          .toHaveProperty(field, "");
      },
    );

    it("preserves unrelated optional fields", async () => {
      const harness =
        createUpdateHarness(collection, {
          description: "Original description",
          motivation: "Original motivation",
          notes: "Original notes",
        });

      await execute(
        harness,
        updatePayload({
          favorite: true,
        }),
      );

      expect(harness.writes[0].document)
        .toMatchObject({
          description: "Original description",
          motivation: "Original motivation",
          notes: "Original notes",
          favorite: true,
        });
    });

    it("allows a favorite to be disabled", async () => {
      const harness =
        createUpdateHarness(collection, {
          favorite: true,
        });

      await execute(
        harness,
        updatePayload({
          favorite: false,
        }),
      );

      expect(harness.writes[0].document)
        .toMatchObject({
          favorite: false,
          version: 2,
        });
    });

    it("normalizes an updated title", async () => {
      const harness =
        createUpdateHarness(collection);

      await execute(
        harness,
        updatePayload({
          title: "  ADVANCED Guitar  ",
        }),
      );

      expect(harness.writes[0].document)
        .toMatchObject({
          title: "ADVANCED Guitar",
          normalizedTitle: "advanced guitar",
        });
    });

    it("increments the authoritative stored version", async () => {
      const harness =
        createUpdateHarness(collection, {
          version: 7,
        });

      const result = await execute(
        harness,
        updatePayload({
          favorite: true,
        }, 7),
      );

      expect(result).toEqual({
        entityId: PERSONAL_TEST_ENTITY_ID,
        version: 8,
        changed: true,
      });

      expect(harness.writes[0].document)
        .toMatchObject({
          version: 8,
          createdAt: PERSONAL_TEST_TIMESTAMP,
          updatedAt: UPDATE_TIMESTAMP,
        });
    });

    it("preserves a higher version for an unchanged update", async () => {
      const harness =
        createUpdateHarness(collection, {
          version: 7,
        });

      expect(
        await execute(
          harness,
          updatePayload({
            favorite: false,
          }, 7),
        ),
      ).toEqual({
        entityId: PERSONAL_TEST_ENTITY_ID,
        version: 7,
        changed: false,
      });

      expect(harness.writes).toEqual([]);
    });

    it.each([1, 2, 4, 10])(
      "rejects conflicting expected version %i",
      async (expectedVersion) => {
        const harness =
          createUpdateHarness(collection, {
            version: 3,
          });

        await expect(
          execute(
            harness,
            updatePayload({
              favorite: true,
            }, expectedVersion),
          ),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });

        expect(harness.writes).toEqual([]);
      },
    );

    it("rejects a stale unchanged update", async () => {
      const harness =
        createUpdateHarness(collection, {
          version: 2,
        });

      await expect(
        execute(
          harness,
          updatePayload({
            favorite: false,
          }),
        ),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(harness.writes).toEqual([]);
    });

    it("rejects a missing target", async () => {
      const harness =
        createPersonalExecutionHarness({
          timestamp: UPDATE_TIMESTAMP,
        });

      await expect(
        execute(
          harness,
          updatePayload({
            favorite: true,
          }),
        ),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(harness.writes).toEqual([]);
    });

    it("rejects an archived target", async () => {
      const harness =
        createUpdateHarness(collection, {
          archivedAt: PERSONAL_TEST_TIMESTAMP,
        });

      await expect(
        execute(
          harness,
          updatePayload({
            favorite: true,
          }),
        ),
      ).rejects.toMatchObject({
        code: "INVALID_TRANSITION",
      });

      expect(harness.writes).toEqual([]);
    });

    it("rejects an unchanged update on an archived target", async () => {
      const harness =
        createUpdateHarness(collection, {
          archivedAt: PERSONAL_TEST_TIMESTAMP,
        });

      await expect(
        execute(
          harness,
          updatePayload({
            favorite: false,
          }),
        ),
      ).rejects.toMatchObject({
        code: "INVALID_TRANSITION",
      });

      expect(harness.writes).toEqual([]);
    });

    it("checks the expected version before lifecycle eligibility", async () => {
      const harness =
        createUpdateHarness(collection, {
          version: 2,
          archivedAt: PERSONAL_TEST_TIMESTAMP,
        });

      await expect(
        execute(
          harness,
          updatePayload({
            favorite: true,
          }),
        ),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(harness.writes).toEqual([]);
    });

    it("does not resolve a foreign user's target", async () => {
      const harness =
        createPersonalExecutionHarness({
          timestamp: UPDATE_TIMESTAMP,
        });

      harness.seed(
        collection,
        PERSONAL_TEST_ENTITY_ID,
        {
          ...storedPersonalEntity,
          userId: "foreign-user",
        },
        "foreign-user",
      );

      await expect(
        execute(
          harness,
          updatePayload({
            favorite: true,
          }),
        ),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(harness.reads).toEqual([
        harness.path(
          collection,
          PERSONAL_TEST_ENTITY_ID,
        ),
      ]);

      expect(harness.writes).toEqual([]);
    });

    it.each([
      ["foreign ownership", {
        userId: "foreign-user",
      }],
      ["identifier mismatch", {
        id: "incorrect-id",
      }],
      ["invalid version", {
        version: 0,
      }],
      ["invalid schema version", {
        schemaVersion: 999,
      }],
      ["incorrect normalized title", {
        normalizedTitle: "incorrect",
      }],
      ["noncanonical title", {
        title: "  Learn Guitar  ",
      }],
      ["invalid favorite", {
        favorite: "true",
      }],
      ["duplicate tags", {
        tagIds: ["tag-1", "tag-1"],
      }],
      ["unknown field", {
        unexpected: true,
      }],
      ["undefined stored field", {
        description: undefined,
      }],
      ["invalid creation timestamp", {
        createdAt: "invalid",
      }],
      ["invalid update timestamp", {
        updatedAt: "invalid",
      }],
      ["reversed timestamps", {
        updatedAt: "2026-12-16T12:00:00.000Z",
      }],
      ["invalid archive timestamp", {
        archivedAt: "2026-12-19T12:00:00.000Z",
      }],
    ])(
      "rejects a stored entity with %s",
      async (_name, changes) => {
        const harness =
          createUpdateHarness(
            collection,
            changes,
          );

        await expect(
          execute(
            harness,
            updatePayload({
              favorite: true,
            }),
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.writes).toEqual([]);
      },
    );

    it("allows a changed update at the existing timestamp", async () => {
      const harness =
        createUpdateHarness(
          collection,
          {},
          PERSONAL_TEST_TIMESTAMP,
        );

      const result = await execute(
        harness,
        updatePayload({
          favorite: true,
        }),
      );

      expect(result).toMatchObject({
        version: 2,
        changed: true,
      });

      expect(harness.writes[0].document)
        .toMatchObject({
          updatedAt: PERSONAL_TEST_TIMESTAMP,
        });
    });

    it("propagates target read failures", async () => {
      const harness =
        createUpdateHarness(collection);

      const failure =
        new Error("Target read failed");

      harness.get.mockRejectedValueOnce(
        failure,
      );

      await expect(
        execute(
          harness,
          updatePayload({
            favorite: true,
          }),
        ),
      ).rejects.toBe(failure);

      expect(harness.writes).toEqual([]);
    });

    it("propagates staged update failures", async () => {
      const harness =
        createUpdateHarness(collection);

      const failure =
        new Error("Target update failed");

      harness.set.mockImplementationOnce(() => {
        throw failure;
      });

      await expect(
        execute(
          harness,
          updatePayload({
            favorite: true,
          }),
        ),
      ).rejects.toBe(failure);

      expect(harness.writes).toEqual([]);
    });

    it("does not mutate the supplied update payload", async () => {
      const harness =
        createUpdateHarness(collection);

      const payload = updatePayload({
        title: "Advanced Guitar",
        favorite: true,
        tagIds: [],
      });

      const original = structuredClone(payload);

      Object.freeze(payload.changes);
      Object.freeze(payload);

      await execute(harness, payload);

      expect(payload).toEqual(original);
    });

    it("does not mutate authoritative stored documents", async () => {
      const harness =
        createUpdateHarness(collection);

      const original = structuredClone(
        harness.documents,
      );

      await execute(
        harness,
        updatePayload({
          favorite: true,
        }),
      );

      expect(harness.documents)
        .toStrictEqual(original);

      expect(harness.writes).toHaveLength(1);
    });
  },
);

/* =========================================================
   Update collection isolation
========================================================= */

describe("Personal update collection isolation", () => {
  it.each([
    {
      target: updateCases[0],
      other: COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    },
    {
      target: updateCases[1],
      other: COLLECTIONS.GROWTH_INTERESTS,
    },
  ])(
    "does not update a target from the other collection",
    async ({ target, other }) => {
      const harness =
        createPersonalExecutionHarness({
          timestamp: UPDATE_TIMESTAMP,
        });

      harness.seed(
        other,
        PERSONAL_TEST_ENTITY_ID,
        storedPersonalEntity,
      );

      await expect(
        target.execute(
          harness,
          updatePayload({
            favorite: true,
          }),
        ),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(harness.writes).toEqual([]);
    },
  );

  it.each([
    {
      target: updateCases[0],
      other: COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    },
    {
      target: updateCases[1],
      other: COLLECTIONS.GROWTH_INTERESTS,
    },
  ])(
    "updates only the requested collection when identifiers overlap",
    async ({ target, other }) => {
      const harness =
        createUpdateHarness(target.collection);

      harness.seed(
        other,
        PERSONAL_TEST_ENTITY_ID,
        storedPersonalEntity,
      );

      await target.execute(
        harness,
        updatePayload({
          favorite: true,
        }),
      );

      expect(harness.writes).toHaveLength(1);

      expect(harness.writes[0].path).toBe(
        harness.path(
          target.collection,
          PERSONAL_TEST_ENTITY_ID,
        ),
      );

      expect(
        harness.stored(
          other,
          PERSONAL_TEST_ENTITY_ID,
        ),
      ).toEqual(storedPersonalEntity);
    },
  );
});

/* =========================================================
   Development area-specific updates
========================================================= */

describe("Development area outcome execution", () => {
  const entry = updateCases[1];

  it("adds a desired outcome", async () => {
    const harness =
      createUpdateHarness(entry.collection);

    await entry.execute(
      harness,
      updatePayload({
        desiredOutcome: "Improve confidence",
      }),
    );

    expect(harness.writes[0].document)
      .toMatchObject({
        desiredOutcome: "Improve confidence",
        version: 2,
      });
  });

  it("replaces an existing desired outcome", async () => {
    const harness =
      createUpdateHarness(entry.collection, {
        desiredOutcome: "Original outcome",
      });

    await entry.execute(
      harness,
      updatePayload({
        desiredOutcome: "Updated outcome",
      }),
    );

    expect(harness.writes[0].document)
      .toMatchObject({
        desiredOutcome: "Updated outcome",
        version: 2,
      });
  });

  it("clears an existing desired outcome", async () => {
    const harness =
      createUpdateHarness(entry.collection, {
        desiredOutcome: "Original outcome",
      });

    await entry.execute(
      harness,
      updatePayload({
        desiredOutcome: null,
      }),
    );

    expect(harness.writes[0].document)
      .not.toHaveProperty("desiredOutcome");
  });

  it("preserves an unchanged desired outcome", async () => {
    const harness =
      createUpdateHarness(entry.collection, {
        desiredOutcome: "Original outcome",
      });

    expect(
      await entry.execute(
        harness,
        updatePayload({
          desiredOutcome: "Original outcome",
        }),
      ),
    ).toMatchObject({
      version: 1,
      changed: false,
    });

    expect(harness.writes).toEqual([]);
  });

  it("preserves the outcome during unrelated changes", async () => {
    const harness =
      createUpdateHarness(entry.collection, {
        desiredOutcome: "Original outcome",
      });

    await entry.execute(
      harness,
      updatePayload({
        favorite: true,
      }),
    );

    expect(harness.writes[0].document)
      .toMatchObject({
        desiredOutcome: "Original outcome",
        favorite: true,
      });
  });

  it("treats clearing an absent outcome as unchanged", async () => {
    const harness =
      createUpdateHarness(entry.collection);

    expect(
      await entry.execute(
        harness,
        updatePayload({
          desiredOutcome: null,
        }),
      ),
    ).toMatchObject({
      version: 1,
      changed: false,
    });

    expect(harness.writes).toEqual([]);
  });
});

/* =========================================================
   Update association execution
========================================================= */

describe.each(updateCases)(
  "$name update association execution",
  ({ collection, execute }) => {
    describe.each(organizationCases)(
      "$kind organization updates",
      (entry) => {
        const organization = {
          kind: entry.kind,
          id: entry.document.id,
        };

        it("adds a valid organization association", async () => {
          const harness =
            createUpdateHarness(collection);

          seedOrganizationHierarchy(harness);

          const result = await execute(
            harness,
            updatePayload({ organization }),
          );

          expect(result).toEqual({
            entityId: PERSONAL_TEST_ENTITY_ID,
            version: 2,
            changed: true,
          });

          expect(harness.reads).toEqual([
            harness.path(
              collection,
              PERSONAL_TEST_ENTITY_ID,
            ),
            ...entry.expectedReads.map((reference) =>
              harness.path(
                reference.collection,
                reference.id,
              ),
            ),
          ]);

          expect(harness.writes).toHaveLength(1);

          expect(harness.writes[0].document)
            .toMatchObject({ organization });
        });

        it("retains an unchanged organization without reloading it", async () => {
          const harness =
            createUpdateHarness(collection, {
              organization,
            });

          const result = await execute(
            harness,
            updatePayload({ organization }),
          );

          expect(result.changed).toBe(false);

          expect(harness.reads).toEqual([
            harness.path(
              collection,
              PERSONAL_TEST_ENTITY_ID,
            ),
          ]);

          expect(harness.writes).toEqual([]);
        });

        it("preserves an existing archived organization", async () => {
          const harness =
            createUpdateHarness(collection, {
              organization,
            });

          seedOrganizationHierarchy(harness);

          harness.seed(
            entry.collection,
            entry.document.id,
            {
              ...entry.document,
              archivedAt: PERSONAL_TEST_TIMESTAMP,
            },
          );

          await execute(
            harness,
            updatePayload({ favorite: true }),
          );

          expect(harness.reads).toHaveLength(1);

          expect(harness.writes[0].document)
            .toMatchObject({
              organization,
              favorite: true,
            });
        });

        it("preserves an existing missing organization", async () => {
          const harness =
            createUpdateHarness(collection, {
              organization,
            });

          await execute(
            harness,
            updatePayload({ favorite: true }),
          );

          expect(harness.reads).toHaveLength(1);

          expect(harness.writes[0].document)
            .toMatchObject({ organization });
        });

        it("removes an existing organization without loading it", async () => {
          const harness =
            createUpdateHarness(collection, {
              organization,
            });

          const result = await execute(
            harness,
            updatePayload({
              organization: null,
            }),
          );

          expect(result.changed).toBe(true);

          expect(harness.reads).toHaveLength(1);

          expect(harness.writes[0].document)
            .not.toHaveProperty("organization");
        });

        it("replaces an existing organization with an active one", async () => {
          const harness =
            createUpdateHarness(collection, {
              organization: {
                kind: "domain",
                id: "previous-domain",
              },
            });

          seedOrganizationHierarchy(harness);

          await execute(
            harness,
            updatePayload({ organization }),
          );

          expect(harness.writes[0].document)
            .toMatchObject({ organization });

          expect(harness.reads).not.toContain(
            harness.path(
              COLLECTIONS.GROWTH_DOMAINS,
              "previous-domain",
            ),
          );
        });

        it("rejects a newly introduced missing organization", async () => {
          const harness =
            createUpdateHarness(collection);

          await expect(
            execute(
              harness,
              updatePayload({ organization }),
            ),
          ).rejects.toMatchObject({
            code: "REFERENCE_NOT_FOUND",
          });

          expect(harness.writes).toEqual([]);
        });

        it("rejects a newly introduced archived organization", async () => {
          const harness =
            createUpdateHarness(collection);

          seedOrganizationHierarchy(harness);

          harness.seed(
            entry.collection,
            entry.document.id,
            {
              ...entry.document,
              archivedAt: PERSONAL_TEST_TIMESTAMP,
            },
          );

          await expect(
            execute(
              harness,
              updatePayload({ organization }),
            ),
          ).rejects.toMatchObject({
            code: "REFERENCE_ARCHIVED",
          });

          expect(harness.writes).toEqual([]);
        });

        it.each([
          { userId: "foreign-user" },
          { id: "incorrect-id" },
          { version: 0 },
          { normalizedName: "incorrect" },
          { unexpected: true },
        ])(
          "rejects a newly introduced corrupt organization: %j",
          async (changes) => {
            const harness =
              createUpdateHarness(collection);

            seedOrganizationHierarchy(harness);

            harness.seed(
              entry.collection,
              entry.document.id,
              {
                ...entry.document,
                ...changes,
              },
            );

            await expect(
              execute(
                harness,
                updatePayload({ organization }),
              ),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            expect(harness.writes).toEqual([]);
          },
        );
      },
    );

    /* =====================================================
       Tag association updates
    ===================================================== */

    it("adds an active tag", async () => {
      const harness =
        createUpdateHarness(collection);

      harness.seed(
        COLLECTIONS.GROWTH_TAGS,
        tag.id,
        tag,
      );

      await execute(
        harness,
        updatePayload({
          tagIds: [tag.id],
        }),
      );

      expect(harness.reads).toEqual([
        harness.path(
          collection,
          PERSONAL_TEST_ENTITY_ID,
        ),
        harness.path(
          COLLECTIONS.GROWTH_TAGS,
          tag.id,
        ),
      ]);

      expect(harness.writes[0].document)
        .toMatchObject({
          tagIds: [tag.id],
        });
    });

    it("preserves existing archived tags", async () => {
      const harness =
        createUpdateHarness(collection, {
          tagIds: [tag.id],
        });

      harness.seed(
        COLLECTIONS.GROWTH_TAGS,
        tag.id,
        {
          ...tag,
          archivedAt: PERSONAL_TEST_TIMESTAMP,
        },
      );

      await execute(
        harness,
        updatePayload({ favorite: true }),
      );

      expect(harness.reads).toHaveLength(1);

      expect(harness.writes[0].document)
        .toMatchObject({
          tagIds: [tag.id],
          favorite: true,
        });
    });

    it("preserves existing missing tags", async () => {
      const harness =
        createUpdateHarness(collection, {
          tagIds: [tag.id],
        });

      await execute(
        harness,
        updatePayload({ favorite: true }),
      );

      expect(harness.reads).toHaveLength(1);

      expect(harness.writes[0].document)
        .toMatchObject({
          tagIds: [tag.id],
        });
    });

    it("validates only newly introduced tags", async () => {
      const harness =
        createUpdateHarness(collection, {
          tagIds: [tag.id],
        });

      harness.seed(
        COLLECTIONS.GROWTH_TAGS,
        secondTag.id,
        secondTag,
      );

      await execute(
        harness,
        updatePayload({
          tagIds: [tag.id, secondTag.id],
        }),
      );

      expect(harness.reads).toEqual([
        harness.path(
          collection,
          PERSONAL_TEST_ENTITY_ID,
        ),
        harness.path(
          COLLECTIONS.GROWTH_TAGS,
          secondTag.id,
        ),
      ]);

      expect(harness.writes[0].document)
        .toMatchObject({
          tagIds: [tag.id, secondTag.id],
        });
    });

    it("removes all tags without reloading them", async () => {
      const harness =
        createUpdateHarness(collection, {
          tagIds: [tag.id, secondTag.id],
        });

      await execute(
        harness,
        updatePayload({ tagIds: [] }),
      );

      expect(harness.reads).toHaveLength(1);

      expect(harness.writes[0].document)
        .toMatchObject({
          tagIds: [],
          version: 2,
        });
    });

    it("removes one tag while retaining another", async () => {
      const harness =
        createUpdateHarness(collection, {
          tagIds: [tag.id, secondTag.id],
        });

      await execute(
        harness,
        updatePayload({
          tagIds: [secondTag.id],
        }),
      );

      expect(harness.reads).toHaveLength(1);

      expect(harness.writes[0].document)
        .toMatchObject({
          tagIds: [secondTag.id],
        });
    });

    it("preserves an unchanged tag array", async () => {
      const harness =
        createUpdateHarness(collection, {
          tagIds: [tag.id, secondTag.id],
        });

      const result = await execute(
        harness,
        updatePayload({
          tagIds: [tag.id, secondTag.id],
        }),
      );

      expect(result.changed).toBe(false);

      expect(harness.reads).toHaveLength(1);

      expect(harness.writes).toEqual([]);
    });

    it("persists reordered tags without revalidating them", async () => {
      const harness =
        createUpdateHarness(collection, {
          tagIds: [tag.id, secondTag.id],
        });

      const result = await execute(
        harness,
        updatePayload({
          tagIds: [secondTag.id, tag.id],
        }),
      );

      expect(result.changed).toBe(true);

      expect(harness.reads).toHaveLength(1);

      expect(harness.writes[0].document)
        .toMatchObject({
          tagIds: [secondTag.id, tag.id],
        });
    });

    it("rejects a newly introduced missing tag", async () => {
      const harness =
        createUpdateHarness(collection, {
          tagIds: [tag.id],
        });

      await expect(
        execute(
          harness,
          updatePayload({
            tagIds: [tag.id, secondTag.id],
          }),
        ),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(harness.writes).toEqual([]);
    });

    it("rejects a newly introduced archived tag", async () => {
      const harness =
        createUpdateHarness(collection);

      harness.seed(
        COLLECTIONS.GROWTH_TAGS,
        tag.id,
        {
          ...tag,
          archivedAt: PERSONAL_TEST_TIMESTAMP,
        },
      );

      await expect(
        execute(
          harness,
          updatePayload({
            tagIds: [tag.id],
          }),
        ),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      expect(harness.writes).toEqual([]);
    });

    it("cannot introduce a foreign user's tag", async () => {
      const harness =
        createUpdateHarness(collection);

      harness.seed(
        COLLECTIONS.GROWTH_TAGS,
        tag.id,
        {
          ...tag,
          userId: "foreign-user",
        },
        "foreign-user",
      );

      await expect(
        execute(
          harness,
          updatePayload({
            tagIds: [tag.id],
          }),
        ),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(harness.writes).toEqual([]);
    });

    it.each([
      { userId: "foreign-user" },
      { id: "incorrect-id" },
      { version: 0 },
      { normalizedName: "incorrect" },
      { unexpected: true },
    ])(
      "rejects a newly introduced corrupt tag: %j",
      async (changes) => {
        const harness =
          createUpdateHarness(collection);

        harness.seed(
          COLLECTIONS.GROWTH_TAGS,
          tag.id,
          {
            ...tag,
            ...changes,
          },
        );

        await expect(
          execute(
            harness,
            updatePayload({
              tagIds: [tag.id],
            }),
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.writes).toEqual([]);
      },
    );

    /* =====================================================
       Combined association updates
    ===================================================== */

    it("validates all new associations before staging the update", async () => {
      const harness =
        createUpdateHarness(collection);

      seedOrganizationHierarchy(harness);

      harness.seed(
        COLLECTIONS.GROWTH_TAGS,
        tag.id,
        tag,
      );

      const organization = {
        kind: "subcategory",
        id: subcategory.id,
      };

      await execute(
        harness,
        updatePayload({
          organization,
          tagIds: [tag.id],
          favorite: true,
        }),
      );

      expect(harness.events).toEqual([
        `read:${harness.path(
          collection,
          PERSONAL_TEST_ENTITY_ID,
        )}`,
        `read:${harness.path(
          COLLECTIONS.GROWTH_CATEGORIES,
          subcategory.id,
        )}`,
        `read:${harness.path(
          COLLECTIONS.GROWTH_CATEGORIES,
          category.id,
        )}`,
        `read:${harness.path(
          COLLECTIONS.GROWTH_DOMAINS,
          domain.id,
        )}`,
        `read:${harness.path(
          COLLECTIONS.GROWTH_TAGS,
          tag.id,
        )}`,
        `set:${harness.path(
          collection,
          PERSONAL_TEST_ENTITY_ID,
        )}`,
      ]);

      expect(harness.writes).toHaveLength(1);

      expect(harness.writes[0].document)
        .toMatchObject({
          organization,
          tagIds: [tag.id],
          favorite: true,
        });
    });

    it("does not stage partial changes when a later association fails", async () => {
      const harness =
        createUpdateHarness(collection);

      seedOrganizationHierarchy(harness);

      harness.seed(
        COLLECTIONS.GROWTH_TAGS,
        tag.id,
        tag,
      );

      const original =
        structuredClone(harness.documents);

      await expect(
        execute(
          harness,
          updatePayload({
            title: "Updated title",
            favorite: true,
            organization: {
              kind: "subcategory",
              id: subcategory.id,
            },
            tagIds: [tag.id, "missing-tag"],
          }),
        ),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(harness.writes).toEqual([]);

      expect(harness.documents)
        .toStrictEqual(original);
    });

    it("rejects an association with an archived ancestor", async () => {
      const harness =
        createUpdateHarness(collection);

      seedOrganizationHierarchy(harness);

      harness.seed(
        COLLECTIONS.GROWTH_DOMAINS,
        domain.id,
        {
          ...domain,
          archivedAt: PERSONAL_TEST_TIMESTAMP,
        },
      );

      await expect(
        execute(
          harness,
          updatePayload({
            organization: {
              kind: "subcategory",
              id: subcategory.id,
            },
          }),
        ),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      expect(harness.writes).toEqual([]);
    });

    it("rejects an association with a missing persisted ancestor", async () => {
      const harness =
        createUpdateHarness(collection);

      seedOrganizationHierarchy(harness);

      harness.remove(
        COLLECTIONS.GROWTH_DOMAINS,
        domain.id,
      );

      await expect(
        execute(
          harness,
          updatePayload({
            organization: {
              kind: "subcategory",
              id: subcategory.id,
            },
          }),
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.writes).toEqual([]);
    });

    it("checks target version before resolving associations", async () => {
      const harness =
        createUpdateHarness(collection, {
          version: 2,
        });

      await expect(
        execute(
          harness,
          updatePayload({
            tagIds: ["missing-tag"],
          }),
        ),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(harness.reads).toHaveLength(1);

      expect(harness.writes).toEqual([]);
    });

    it("checks target lifecycle before resolving associations", async () => {
      const harness =
        createUpdateHarness(collection, {
          archivedAt: PERSONAL_TEST_TIMESTAMP,
        });

      await expect(
        execute(
          harness,
          updatePayload({
            tagIds: ["missing-tag"],
          }),
        ),
      ).rejects.toMatchObject({
        code: "INVALID_TRANSITION",
      });

      expect(harness.reads).toHaveLength(1);

      expect(harness.writes).toEqual([]);
    });
  },
);

/* =========================================================
   Update metadata boundaries
========================================================= */

describe.each(updateCases)(
  "$name update metadata boundaries",
  ({ collection, execute }) => {
    const maximumVersion =
      GROWTH_VALIDATION_LIMITS.maximumVersion;

    const earlierTimestamp =
      "2026-12-16T12:00:00.000Z";

    /* =====================================================
       Timestamp boundaries
    ===================================================== */

    it("rejects a changed update with a regressed timestamp", async () => {
      const harness =
        createUpdateHarness(
          collection,
          {},
          earlierTimestamp,
        );

      await expect(
        execute(
          harness,
          updatePayload({
            favorite: true,
          }),
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.writes).toEqual([]);

      expect(harness.set)
        .not.toHaveBeenCalled();
    });

    it("preserves unchanged metadata despite a regressed timestamp", async () => {
      const harness =
        createUpdateHarness(
          collection,
          {},
          earlierTimestamp,
        );

      const result = await execute(
        harness,
        updatePayload({
          favorite: false,
        }),
      );

      expect(result).toEqual({
        entityId: PERSONAL_TEST_ENTITY_ID,
        version: 1,
        changed: false,
      });

      expect(harness.writes).toEqual([]);

      expect(
        harness.stored(
          collection,
          PERSONAL_TEST_ENTITY_ID,
        ),
      ).toEqual(storedPersonalEntity);
    });

    it("compares the new timestamp against the previous update", async () => {
      const harness =
        createUpdateHarness(
          collection,
          {
            version: 3,
            updatedAt:
              "2026-12-19T12:00:00.000Z",
          },
          UPDATE_TIMESTAMP,
        );

      await expect(
        execute(
          harness,
          updatePayload({
            favorite: true,
          }, 3),
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.writes).toEqual([]);
    });

    it.each([
      "invalid",
      "2026-12-18T12:00:00Z",
      "2026-12-18T13:00:00.000+01:00",
      "2026-02-30T12:00:00.000Z",
    ])(
      "rejects a changed update with invalid timestamp %s",
      async (timestamp) => {
        const harness =
          createUpdateHarness(
            collection,
            {},
            timestamp,
          );

        await expect(
          execute(
            harness,
            updatePayload({
              favorite: true,
            }),
          ),
        ).rejects.toThrow();

        expect(harness.writes).toEqual([]);

        expect(harness.set)
          .not.toHaveBeenCalled();
      },
    );

    it.each([
      "invalid",
      "2026-12-18T12:00:00Z",
      "2026-12-18T13:00:00.000+01:00",
    ])(
      "preserves unchanged metadata without consuming timestamp %s",
      async (timestamp) => {
        const harness =
          createUpdateHarness(
            collection,
            {},
            timestamp,
          );

        expect(
          await execute(
            harness,
            updatePayload({
              favorite: false,
            }),
          ),
        ).toEqual({
          entityId: PERSONAL_TEST_ENTITY_ID,
          version: 1,
          changed: false,
        });

        expect(harness.writes).toEqual([]);
      },
    );

    /* =====================================================
       Version boundaries
    ===================================================== */

    it("advances a changed entity to the maximum version", async () => {
      const harness =
        createUpdateHarness(collection, {
          version: maximumVersion - 1,
        });

      const result = await execute(
        harness,
        updatePayload(
          { favorite: true },
          maximumVersion - 1,
        ),
      );

      expect(result).toEqual({
        entityId: PERSONAL_TEST_ENTITY_ID,
        version: maximumVersion,
        changed: true,
      });

      expect(harness.writes).toHaveLength(1);

      expect(harness.writes[0].document)
        .toMatchObject({
          version: maximumVersion,
          updatedAt: UPDATE_TIMESTAMP,
          favorite: true,
        });
    });

    it("rejects version exhaustion using the shared concurrency contract", async () => {
      const harness =
        createUpdateHarness(collection, {
          version: maximumVersion,
        });

      let expectedError: unknown;

      try {
        resolveGrowthMutationVersion(
          maximumVersion,
          maximumVersion,
          true,
        );
      } catch (error) {
        expectedError = error;
      }

      expect(expectedError)
        .toBeInstanceOf(Error);

      await expect(
        execute(
          harness,
          updatePayload(
            { favorite: true },
            maximumVersion,
          ),
        ),
      ).rejects.toMatchObject(
        expectedError as Error,
      );

      expect(harness.writes).toEqual([]);

      expect(harness.set)
        .not.toHaveBeenCalled();
    });

    it("permits unchanged updates at the maximum version", async () => {
      const harness =
        createUpdateHarness(collection, {
          version: maximumVersion,
        });

      const result = await execute(
        harness,
        updatePayload(
          { favorite: false },
          maximumVersion,
        ),
      );

      expect(result).toEqual({
        entityId: PERSONAL_TEST_ENTITY_ID,
        version: maximumVersion,
        changed: false,
      });

      expect(harness.writes).toEqual([]);

      expect(
        harness.stored(
          collection,
          PERSONAL_TEST_ENTITY_ID,
        ),
      ).toEqual({
        ...storedPersonalEntity,
        version: maximumVersion,
      });
    });

    it("rejects stale requests at the maximum version", async () => {
      const harness =
        createUpdateHarness(collection, {
          version: maximumVersion,
        });

      await expect(
        execute(
          harness,
          updatePayload(
            { favorite: false },
            maximumVersion - 1,
          ),
        ),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(harness.writes).toEqual([]);
    });

    it("rejects stored versions beyond the permitted maximum", async () => {
      const harness =
        createUpdateHarness(collection, {
          version: maximumVersion + 1,
        });

      await expect(
        execute(
          harness,
          updatePayload(
            { favorite: true },
            maximumVersion,
          ),
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.writes).toEqual([]);
    });

    /* =====================================================
       Combined metadata and association boundaries
    ===================================================== */

    it("does not stage association changes when version advancement fails", async () => {
      const harness =
        createUpdateHarness(collection, {
          version: maximumVersion,
        });

      harness.seed(
        COLLECTIONS.GROWTH_TAGS,
        tag.id,
        tag,
      );

      const original =
        structuredClone(harness.documents);

      await expect(
        execute(
          harness,
          updatePayload(
            { tagIds: [tag.id] },
            maximumVersion,
          ),
        ),
      ).rejects.toThrow();

      expect(harness.reads).toHaveLength(2);

      expect(harness.writes).toEqual([]);

      expect(harness.documents)
        .toStrictEqual(original);
    });

    it("does not stage association changes when timestamp advancement fails", async () => {
      const harness =
        createUpdateHarness(
          collection,
          {},
          earlierTimestamp,
        );

      harness.seed(
        COLLECTIONS.GROWTH_TAGS,
        tag.id,
        tag,
      );

      const original =
        structuredClone(harness.documents);

      await expect(
        execute(
          harness,
          updatePayload({
            tagIds: [tag.id],
          }),
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.reads).toHaveLength(2);

      expect(harness.writes).toEqual([]);

      expect(harness.documents)
        .toStrictEqual(original);
    });
  },
);

/* =========================================================
   Lifecycle execution fixtures
========================================================= */

const lifecycleCases = [
  {
    name: "interest",
    collection: COLLECTIONS.GROWTH_INTERESTS,
    schema: growthInterestSchema,

    archive(
      harness: PersonalExecutionHarness,
      payload: object,
    ) {
      const request =
        GROWTH_PERSONAL_REQUEST_SCHEMAS[
          "personal.archiveInterest"
        ].parse({
          operationId: "archive-operation-1",
          operationType: "personal.archiveInterest",
          payload,
        });

      return executeGrowthArchiveInterest(
        harness.context,
        request,
      );
    },

    restore(
      harness: PersonalExecutionHarness,
      payload: object,
    ) {
      const request =
        GROWTH_PERSONAL_REQUEST_SCHEMAS[
          "personal.restoreInterest"
        ].parse({
          operationId: "restore-operation-1",
          operationType: "personal.restoreInterest",
          payload,
        });

      return executeGrowthRestoreInterest(
        harness.context,
        request,
      );
    },
  },
  {
    name: "development area",
    collection: COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    schema: growthDevelopmentAreaSchema,

    archive(
      harness: PersonalExecutionHarness,
      payload: object,
    ) {
      const request =
        GROWTH_PERSONAL_REQUEST_SCHEMAS[
          "personal.archiveDevelopmentArea"
        ].parse({
          operationId: "archive-operation-1",
          operationType:
            "personal.archiveDevelopmentArea",
          payload,
        });

      return executeGrowthArchiveDevelopmentArea(
        harness.context,
        request,
      );
    },

    restore(
      harness: PersonalExecutionHarness,
      payload: object,
    ) {
      const request =
        GROWTH_PERSONAL_REQUEST_SCHEMAS[
          "personal.restoreDevelopmentArea"
        ].parse({
          operationId: "restore-operation-1",
          operationType:
            "personal.restoreDevelopmentArea",
          payload,
        });

      return executeGrowthRestoreDevelopmentArea(
        harness.context,
        request,
      );
    },
  },
] as const;

function lifecyclePayload(
  expectedVersion = 1,
  entityId = PERSONAL_TEST_ENTITY_ID,
) {
  return {
    entityId,
    expectedVersion,
  };
}

const archivedPersonalEntity = {
  ...storedPersonalEntity,
  archivedAt: PERSONAL_TEST_TIMESTAMP,
};

/* =========================================================
   Successful lifecycle transitions
========================================================= */

describe.each(lifecycleCases)(
  "$name lifecycle execution",
  ({ collection, schema, archive, restore }) => {
    it("archives an active entity", async () => {
      const harness =
        createUpdateHarness(collection);

      const result = await archive(
        harness,
        lifecyclePayload(),
      );

      expect(result).toEqual({
        entityId: PERSONAL_TEST_ENTITY_ID,
        version: 2,
        changed: true,
      });

      expect(harness.writes).toEqual([
        {
          method: "set",
          path: harness.path(
            collection,
            PERSONAL_TEST_ENTITY_ID,
          ),
          document: {
            ...storedPersonalEntity,
            archivedAt: UPDATE_TIMESTAMP,
            updatedAt: UPDATE_TIMESTAMP,
            version: 2,
          },
        },
      ]);

      expect(
        schema.safeParse(
          harness.writes[0].document,
        ).success,
      ).toBe(true);

      expect(harness.create)
        .not.toHaveBeenCalled();
    });

    it("restores an archived entity", async () => {
      const harness =
        createUpdateHarness(
          collection,
          archivedPersonalEntity,
        );

      const result = await restore(
        harness,
        lifecyclePayload(),
      );

      expect(result).toEqual({
        entityId: PERSONAL_TEST_ENTITY_ID,
        version: 2,
        changed: true,
      });

      expect(harness.writes).toEqual([
        {
          method: "set",
          path: harness.path(
            collection,
            PERSONAL_TEST_ENTITY_ID,
          ),
          document: {
            ...storedPersonalEntity,
            updatedAt: UPDATE_TIMESTAMP,
            version: 2,
          },
        },
      ]);

      expect(harness.writes[0].document)
        .not.toHaveProperty("archivedAt");

      expect(
        schema.safeParse(
          harness.writes[0].document,
        ).success,
      ).toBe(true);

      expect(harness.create)
        .not.toHaveBeenCalled();
    });

    it("rejects archival of an already archived entity", async () => {
      const harness =
        createUpdateHarness(
          collection,
          archivedPersonalEntity,
        );

      await expect(
        archive(
          harness,
          lifecyclePayload(),
        ),
      ).rejects.toMatchObject({
        code: "INVALID_TRANSITION",
      });

      expect(harness.writes).toEqual([]);
    });

    it("rejects restoration of an active entity", async () => {
      const harness =
        createUpdateHarness(collection);

      await expect(
        restore(
          harness,
          lifecyclePayload(),
        ),
      ).rejects.toMatchObject({
        code: "INVALID_TRANSITION",
      });

      expect(harness.writes).toEqual([]);
    });

    describe.each([
      {
        transition: "archive",
        execute: archive,
        stored: storedPersonalEntity,
        invalidState: archivedPersonalEntity,
      },
      {
        transition: "restore",
        execute: restore,
        stored: archivedPersonalEntity,
        invalidState: storedPersonalEntity,
      },
    ])(
      "$transition shared behavior",
      ({ execute, stored, invalidState }) => {
        it("reads the authoritative target before writing", async () => {
          const harness =
            createUpdateHarness(
              collection,
              stored,
            );

          await execute(
            harness,
            lifecyclePayload(),
          );

          const path = harness.path(
            collection,
            PERSONAL_TEST_ENTITY_ID,
          );

          expect(harness.events).toEqual([
            `read:${path}`,
            `set:${path}`,
          ]);
        });

        it("advances the authoritative entity version", async () => {
          const harness =
            createUpdateHarness(
              collection,
              {
                ...stored,
                version: 7,
              },
            );

          expect(
            await execute(
              harness,
              lifecyclePayload(7),
            ),
          ).toEqual({
            entityId: PERSONAL_TEST_ENTITY_ID,
            version: 8,
            changed: true,
          });

          expect(harness.writes[0].document)
            .toMatchObject({
              version: 8,
              createdAt: PERSONAL_TEST_TIMESTAMP,
              updatedAt: UPDATE_TIMESTAMP,
            });
        });

        it.each([1, 2, 4, 10])(
          "rejects conflicting version %i",
          async (expectedVersion) => {
            const harness =
              createUpdateHarness(
                collection,
                {
                  ...stored,
                  version: 3,
                },
              );

            await expect(
              execute(
                harness,
                lifecyclePayload(expectedVersion),
              ),
            ).rejects.toMatchObject({
              code: "VERSION_CONFLICT",
            });

            expect(harness.writes).toEqual([]);
          },
        );

        it("checks version before lifecycle eligibility", async () => {
          const harness =
            createUpdateHarness(
              collection,
              {
                ...invalidState,
                version: 2,
              },
            );

          await expect(
            execute(
              harness,
              lifecyclePayload(),
            ),
          ).rejects.toMatchObject({
            code: "VERSION_CONFLICT",
          });

          expect(harness.writes).toEqual([]);
        });

        it("rejects a missing target", async () => {
          const harness =
            createPersonalExecutionHarness({
              timestamp: UPDATE_TIMESTAMP,
            });

          await expect(
            execute(
              harness,
              lifecyclePayload(),
            ),
          ).rejects.toMatchObject({
            code: "NOT_FOUND",
          });

          expect(harness.writes).toEqual([]);
        });

        it("cannot resolve a foreign user's target", async () => {
          const harness =
            createPersonalExecutionHarness({
              timestamp: UPDATE_TIMESTAMP,
            });

          harness.seed(
            collection,
            PERSONAL_TEST_ENTITY_ID,
            {
              ...stored,
              userId: "foreign-user",
            },
            "foreign-user",
          );

          await expect(
            execute(
              harness,
              lifecyclePayload(),
            ),
          ).rejects.toMatchObject({
            code: "NOT_FOUND",
          });

          expect(harness.reads).toEqual([
            harness.path(
              collection,
              PERSONAL_TEST_ENTITY_ID,
            ),
          ]);

          expect(harness.writes).toEqual([]);
        });

        it.each([
          { userId: "foreign-user" },
          { id: "incorrect-id" },
          { version: 0 },
          { schemaVersion: 999 },
          { normalizedTitle: "incorrect" },
          { title: "  Learn Guitar  " },
          { favorite: "true" },
          { tagIds: ["tag-1", "tag-1"] },
          { unexpected: true },
          { description: undefined },
          { createdAt: "invalid" },
          { updatedAt: "invalid" },
          { archivedAt: "invalid" },
          {
            archivedAt:
              "2026-12-19T12:00:00.000Z",
          },
        ])(
          "rejects a corrupt stored document: %j",
          async (changes) => {
            const harness =
              createUpdateHarness(
                collection,
                {
                  ...stored,
                  ...changes,
                },
              );

            await expect(
              execute(
                harness,
                lifecyclePayload(),
              ),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            expect(harness.writes).toEqual([]);
          },
        );

        it("preserves all unrelated entity fields", async () => {
          const fields = {
            description: "Existing description",
            motivation: "Existing motivation",
            notes: "Existing notes",
            favorite: true,
            organization: {
              kind: "subcategory",
              id: subcategory.id,
            },
            tagIds: [tag.id, secondTag.id],
          };

          const harness =
            createUpdateHarness(
              collection,
              {
                ...stored,
                ...fields,
              },
            );

          await execute(
            harness,
            lifecyclePayload(),
          );

          expect(harness.writes[0].document)
            .toMatchObject({
              ...fields,
              id: PERSONAL_TEST_ENTITY_ID,
              userId: PERSONAL_TEST_USER_ID,
              schemaVersion: metadata.schemaVersion,
              title: storedPersonalEntity.title,
              normalizedTitle:
                storedPersonalEntity.normalizedTitle,
              createdAt: PERSONAL_TEST_TIMESTAMP,
            });

          expect(harness.reads).toHaveLength(1);
        });

        it("preserves missing associations without resolving them", async () => {
          const associations = {
            organization: {
              kind: "domain",
              id: "missing-domain",
            },
            tagIds: ["missing-tag"],
          };

          const harness =
            createUpdateHarness(
              collection,
              {
                ...stored,
                ...associations,
              },
            );

          await execute(
            harness,
            lifecyclePayload(),
          );

          expect(harness.reads).toHaveLength(1);

          expect(harness.writes[0].document)
            .toMatchObject(associations);
        });

        it("preserves archived associations without resolving them", async () => {
          const associations = {
            organization: {
              kind: "domain",
              id: domain.id,
            },
            tagIds: [tag.id],
          };

          const harness =
            createUpdateHarness(
              collection,
              {
                ...stored,
                ...associations,
              },
            );

          harness.seed(
            COLLECTIONS.GROWTH_DOMAINS,
            domain.id,
            {
              ...domain,
              archivedAt: PERSONAL_TEST_TIMESTAMP,
            },
          );

          harness.seed(
            COLLECTIONS.GROWTH_TAGS,
            tag.id,
            {
              ...tag,
              archivedAt: PERSONAL_TEST_TIMESTAMP,
            },
          );

          await execute(
            harness,
            lifecyclePayload(),
          );

          expect(harness.reads).toHaveLength(1);

          expect(harness.writes[0].document)
            .toMatchObject(associations);
        });

        it("does not mutate the supplied payload", async () => {
          const harness =
            createUpdateHarness(
              collection,
              stored,
            );

          const payload =
            lifecyclePayload();

          const original =
            structuredClone(payload);

          Object.freeze(payload);

          await execute(harness, payload);

          expect(payload).toEqual(original);
        });

        it("does not mutate authoritative stored documents", async () => {
          const harness =
            createUpdateHarness(
              collection,
              stored,
            );

          const original =
            structuredClone(harness.documents);

          await execute(
            harness,
            lifecyclePayload(),
          );

          expect(harness.documents)
            .toStrictEqual(original);

          expect(harness.writes).toHaveLength(1);
        });

        it("propagates target read failures", async () => {
          const harness =
            createUpdateHarness(
              collection,
              stored,
            );

          const failure =
            new Error("Lifecycle read failed");

          harness.get.mockRejectedValueOnce(
            failure,
          );

          await expect(
            execute(
              harness,
              lifecyclePayload(),
            ),
          ).rejects.toBe(failure);

          expect(harness.writes).toEqual([]);
        });

        it("propagates staged write failures", async () => {
          const harness =
            createUpdateHarness(
              collection,
              stored,
            );

          const failure =
            new Error("Lifecycle write failed");

          harness.set.mockImplementationOnce(() => {
            throw failure;
          });

          await expect(
            execute(
              harness,
              lifecyclePayload(),
            ),
          ).rejects.toBe(failure);

          expect(harness.writes).toEqual([]);
        });
      },
    );
  },
);

/* =========================================================
   Development area lifecycle field preservation
========================================================= */

describe("Development area lifecycle outcomes", () => {
  const entry = lifecycleCases[1];

  it("preserves the desired outcome during archival", async () => {
    const harness =
      createUpdateHarness(
        entry.collection,
        {
          desiredOutcome: "Improve confidence",
        },
      );

    await entry.archive(
      harness,
      lifecyclePayload(),
    );

    expect(harness.writes[0].document)
      .toMatchObject({
        desiredOutcome: "Improve confidence",
        archivedAt: UPDATE_TIMESTAMP,
      });
  });

  it("preserves the desired outcome during restoration", async () => {
    const harness =
      createUpdateHarness(
        entry.collection,
        {
          ...archivedPersonalEntity,
          desiredOutcome: "Improve confidence",
        },
      );

    await entry.restore(
      harness,
      lifecyclePayload(),
    );

    expect(harness.writes[0].document)
      .toMatchObject({
        desiredOutcome: "Improve confidence",
      });

    expect(harness.writes[0].document)
      .not.toHaveProperty("archivedAt");
  });
});

/* =========================================================
   Lifecycle metadata boundaries
========================================================= */

describe.each(lifecycleCases)(
  "$name lifecycle metadata boundaries",
  ({ collection, archive, restore }) => {
    const maximumVersion =
      GROWTH_VALIDATION_LIMITS.maximumVersion;

    describe.each([
      {
        transition: "archive",
        execute: archive,
        stored: storedPersonalEntity,
      },
      {
        transition: "restore",
        execute: restore,
        stored: archivedPersonalEntity,
      },
    ])(
      "$transition metadata boundaries",
      ({ execute, stored }) => {
        it("rejects a regressed transaction timestamp", async () => {
          const harness =
            createUpdateHarness(
              collection,
              stored,
              "2026-12-16T12:00:00.000Z",
            );

          await expect(
            execute(
              harness,
              lifecyclePayload(),
            ),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(harness.writes).toEqual([]);

          expect(harness.set)
            .not.toHaveBeenCalled();
        });

        it("rejects a timestamp preceding the previous update", async () => {
          const harness =
            createUpdateHarness(
              collection,
              {
                ...stored,
                updatedAt:
                  "2026-12-19T12:00:00.000Z",
              },
              UPDATE_TIMESTAMP,
            );

          await expect(
            execute(
              harness,
              lifecyclePayload(),
            ),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(harness.writes).toEqual([]);
        });

        it.each([
          "invalid",
          "2026-12-18T12:00:00Z",
          "2026-12-18T13:00:00.000+01:00",
          "2026-02-30T12:00:00.000Z",
        ])(
          "rejects invalid transaction timestamp %s",
          async (timestamp) => {
            const harness =
              createUpdateHarness(
                collection,
                stored,
                timestamp,
              );

            await expect(
              execute(
                harness,
                lifecyclePayload(),
              ),
            ).rejects.toThrow();

            expect(harness.writes).toEqual([]);

            expect(harness.set)
              .not.toHaveBeenCalled();
          },
        );

        it("permits a transition at the previous update timestamp", async () => {
          const harness =
            createUpdateHarness(
              collection,
              stored,
              PERSONAL_TEST_TIMESTAMP,
            );

          expect(
            await execute(
              harness,
              lifecyclePayload(),
            ),
          ).toEqual({
            entityId: PERSONAL_TEST_ENTITY_ID,
            version: 2,
            changed: true,
          });

          expect(harness.writes[0].document)
            .toMatchObject({
              updatedAt: PERSONAL_TEST_TIMESTAMP,
              version: 2,
            });
        });

        it("advances to the maximum entity version", async () => {
          const harness =
            createUpdateHarness(
              collection,
              {
                ...stored,
                version: maximumVersion - 1,
              },
            );

          expect(
            await execute(
              harness,
              lifecyclePayload(
                maximumVersion - 1,
              ),
            ),
          ).toEqual({
            entityId: PERSONAL_TEST_ENTITY_ID,
            version: maximumVersion,
            changed: true,
          });

          expect(harness.writes).toHaveLength(1);

          expect(harness.writes[0].document)
            .toMatchObject({
              version: maximumVersion,
              updatedAt: UPDATE_TIMESTAMP,
            });
        });

        it("rejects version exhaustion", async () => {
          const harness =
            createUpdateHarness(
              collection,
              {
                ...stored,
                version: maximumVersion,
              },
            );

          let expectedError: unknown;

          try {
            resolveGrowthMutationVersion(
              maximumVersion,
              maximumVersion,
              true,
            );
          } catch (error) {
            expectedError = error;
          }

          expect(expectedError)
            .toBeInstanceOf(Error);

          await expect(
            execute(
              harness,
              lifecyclePayload(maximumVersion),
            ),
          ).rejects.toMatchObject(
            expectedError as Error,
          );

          expect(harness.writes).toEqual([]);

          expect(harness.set)
            .not.toHaveBeenCalled();
        });

        it("rejects a stale request at the maximum version", async () => {
          const harness =
            createUpdateHarness(
              collection,
              {
                ...stored,
                version: maximumVersion,
              },
            );

          await expect(
            execute(
              harness,
              lifecyclePayload(
                maximumVersion - 1,
              ),
            ),
          ).rejects.toMatchObject({
            code: "VERSION_CONFLICT",
          });

          expect(harness.writes).toEqual([]);
        });

        it("rejects a stored version beyond the maximum", async () => {
          const harness =
            createUpdateHarness(
              collection,
              {
                ...stored,
                version: maximumVersion + 1,
              },
            );

          await expect(
            execute(
              harness,
              lifecyclePayload(maximumVersion),
            ),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(harness.writes).toEqual([]);
        });
      },
    );
  },
);

/* =========================================================
   Lifecycle collection isolation
========================================================= */

describe.each([
  {
    target: lifecycleCases[0],
    other: COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
  },
  {
    target: lifecycleCases[1],
    other: COLLECTIONS.GROWTH_INTERESTS,
  },
])(
  "$target.name lifecycle collection isolation",
  ({ target, other }) => {
    describe.each([
      {
        transition: "archive",
        execute: target.archive,
        stored: storedPersonalEntity,
      },
      {
        transition: "restore",
        execute: target.restore,
        stored: archivedPersonalEntity,
      },
    ])(
      "$transition collection isolation",
      ({ execute, stored }) => {
        it("does not resolve a target from the other collection", async () => {
          const harness =
            createPersonalExecutionHarness({
              timestamp: UPDATE_TIMESTAMP,
            });

          harness.seed(
            other,
            PERSONAL_TEST_ENTITY_ID,
            stored,
          );

          await expect(
            execute(
              harness,
              lifecyclePayload(),
            ),
          ).rejects.toMatchObject({
            code: "NOT_FOUND",
          });

          expect(harness.reads).toEqual([
            harness.path(
              target.collection,
              PERSONAL_TEST_ENTITY_ID,
            ),
          ]);

          expect(harness.writes).toEqual([]);
        });

        it("writes only to the requested collection when identifiers overlap", async () => {
          const harness =
            createUpdateHarness(
              target.collection,
              stored,
            );

          harness.seed(
            other,
            PERSONAL_TEST_ENTITY_ID,
            stored,
          );

          await execute(
            harness,
            lifecyclePayload(),
          );

          expect(harness.writes).toHaveLength(1);

          expect(harness.writes[0].path).toBe(
            harness.path(
              target.collection,
              PERSONAL_TEST_ENTITY_ID,
            ),
          );

          expect(
            harness.stored(
              other,
              PERSONAL_TEST_ENTITY_ID,
            ),
          ).toEqual(stored);
        });
      },
    );
  },
);

/* =========================================================
   Complete lifecycle round trips
========================================================= */

describe.each(lifecycleCases)(
  "$name lifecycle round trips",
  ({ collection, schema, archive, restore }) => {
    const restoreTimestamp =
      "2026-12-19T12:00:00.000Z";

    const rearchiveTimestamp =
      "2026-12-20T12:00:00.000Z";

    it("preserves entity identity across archive and restore", async () => {
      const original = {
        ...storedPersonalEntity,
        description: "Original description",
        motivation: "Original motivation",
        notes: "Original notes",
        favorite: true,
        organization: {
          kind: "domain",
          id: domain.id,
        },
        tagIds: [tag.id, secondTag.id],
      };

      const archiveHarness =
        createUpdateHarness(
          collection,
          original,
        );

      expect(
        await archive(
          archiveHarness,
          lifecyclePayload(),
        ),
      ).toEqual({
        entityId: PERSONAL_TEST_ENTITY_ID,
        version: 2,
        changed: true,
      });

      const archived = schema.parse(
        archiveHarness.writes[0].document,
      );

      expect(archived).toEqual({
        ...original,
        version: 2,
        archivedAt: UPDATE_TIMESTAMP,
        updatedAt: UPDATE_TIMESTAMP,
      });

      const restoreHarness =
        createUpdateHarness(
          collection,
          archived,
          restoreTimestamp,
        );

      expect(
        await restore(
          restoreHarness,
          lifecyclePayload(2),
        ),
      ).toEqual({
        entityId: PERSONAL_TEST_ENTITY_ID,
        version: 3,
        changed: true,
      });

      const restored = schema.parse(
        restoreHarness.writes[0].document,
      );

      expect(restored).toEqual({
        ...original,
        version: 3,
        updatedAt: restoreTimestamp,
      });

      expect(restored)
        .not.toHaveProperty("archivedAt");

      expect(archiveHarness.reads)
        .toHaveLength(1);

      expect(restoreHarness.reads)
        .toHaveLength(1);
    });

    it("supports rearchival after restoration", async () => {
      const archiveHarness =
        createUpdateHarness(collection);

      await archive(
        archiveHarness,
        lifecyclePayload(),
      );

      const archived = schema.parse(
        archiveHarness.writes[0].document,
      );

      const restoreHarness =
        createUpdateHarness(
          collection,
          archived,
          restoreTimestamp,
        );

      await restore(
        restoreHarness,
        lifecyclePayload(2),
      );

      const restored = schema.parse(
        restoreHarness.writes[0].document,
      );

      const rearchiveHarness =
        createUpdateHarness(
          collection,
          restored,
          rearchiveTimestamp,
        );

      expect(
        await archive(
          rearchiveHarness,
          lifecyclePayload(3),
        ),
      ).toEqual({
        entityId: PERSONAL_TEST_ENTITY_ID,
        version: 4,
        changed: true,
      });

      expect(
        schema.parse(
          rearchiveHarness.writes[0].document,
        ),
      ).toEqual({
        ...storedPersonalEntity,
        version: 4,
        archivedAt: rearchiveTimestamp,
        updatedAt: rearchiveTimestamp,
      });
    });

    it("rejects an outdated archive request after restoration", async () => {
      const harness =
        createUpdateHarness(
          collection,
          {
            version: 3,
            updatedAt: restoreTimestamp,
          },
          rearchiveTimestamp,
        );

      await expect(
        archive(
          harness,
          lifecyclePayload(1),
        ),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(harness.writes).toEqual([]);
    });

    it("rejects an outdated restore request after rearchival", async () => {
      const harness =
        createUpdateHarness(
          collection,
          {
            version: 4,
            archivedAt: rearchiveTimestamp,
            updatedAt: rearchiveTimestamp,
          },
          rearchiveTimestamp,
        );

      await expect(
        restore(
          harness,
          lifecyclePayload(2),
        ),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(harness.writes).toEqual([]);
    });
  },
);
