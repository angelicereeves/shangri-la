import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  RelationshipResourceReference,
} from "@/types/relationship/resources";

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_ASSESSED_PROFICIENCY_LEVELS,
} from "@/config/growth";

import {
  COLLECTIONS,
} from "@/config/database";

import {
  growthInterestSchema,
} from "@/lib/validation/growth/personal";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import {
  GROWTH_RESOURCE_DEFINITIONS,
} from "../../../shared/resources/growthResourceDefinitions";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  collection: vi.fn(),
  document: vi.fn(),
  transactionGet: vi.fn(),
  orderBy: vi.fn(),
  startAfter: vi.fn(),
  limit: vi.fn(),
  get: vi.fn(),
}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore: () => ({}),
}));

vi.mock("@/lib/firebase/growthAdminReferences", () => ({
  growthAdminCollection: mocks.collection,
  growthAdminDocument: mocks.document,
}));

import {
  createGrowthResourceAdapter,
} from "./growthAdapterFactory";

import {
  growthSkillAdapter,
  growthInterestAdapter,
  growthDevelopmentAreaAdapter,
  growthCareerDirectionAdapter,
  growthCareerRoleAdapter,
  growthSimpleResourceAdapters,
} from "./growthAdapters";

const timestamp = "2026-12-28T12:00:00.000Z";

const ownerUserId = "owner-one";
const resourceId = "resource-one";

const assessedLevel =
  GROWTH_ASSESSED_PROFICIENCY_LEVELS[0];

const transaction = {
  get: mocks.transactionGet,
} as unknown as Transaction;

function commonDocument() {
  return {
    id: resourceId,
    userId: ownerUserId,
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 4,
    createdAt: timestamp,
    updatedAt: timestamp,

    title: "Shared resource",
    normalizedTitle:
      normalizeGrowthText("Shared resource"),

    description: "Shared description",

    favorite: true,

    organization: {
      kind: "domain",
      id: "private-domain",
    },

    tagIds: ["private-tag"],
  };
}

const cases = [
  {
    adapter: growthSkillAdapter,
    collection: COLLECTIONS.GROWTH_SKILLS,

    document: () => ({
      ...commonDocument(),

      currentProficiency: assessedLevel,
      targetProficiency: assessedLevel,

      currentAssessmentId:
        "private-assessment",

      dependencyIds: [
        "private-dependency",
      ],
    }),

    expectedContent: {
      currentProficiency: assessedLevel,
      targetProficiency: assessedLevel,
    },
  },

  {
    adapter: growthInterestAdapter,
    collection: COLLECTIONS.GROWTH_INTERESTS,

    document: () => ({
      ...commonDocument(),
      motivation: "private-motivation",
      notes: "private-notes",
    }),

    expectedContent: {},
  },

  {
    adapter: growthDevelopmentAreaAdapter,
    collection:
      COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,

    document: () => ({
      ...commonDocument(),
      motivation: "private-motivation",
      notes: "private-notes",
      desiredOutcome: "private-outcome",
    }),

    expectedContent: {},
  },

  {
    adapter: growthCareerDirectionAdapter,
    collection:
      COLLECTIONS.GROWTH_CAREER_DIRECTIONS,

    document: () => ({
      ...commonDocument(),

      notes: "private-notes",
      motivation: "private-motivation",
      desiredOutcome: "private-outcome",

      status: "pursuing",

      skillIds: ["private-skill"],
      pathIds: ["private-path"],

      targetDate: "2027-06-01",
    }),

    expectedContent: {
      status: "pursuing",
      targetDate: "2027-06-01",
    },
  },

  {
    adapter: growthCareerRoleAdapter,
    collection:
      COLLECTIONS.GROWTH_CAREER_ROLES,

    document: () => ({
      ...commonDocument(),

      notes: "private-notes",

      responsibilities:
        "private-responsibilities",

      qualifications:
        "private-qualifications",

      directionIds: [
        "private-direction",
      ],

      skillRequirements: [
        {
          skillId: "private-required-skill",
          requiredProficiency: assessedLevel,
          notes: "private-requirement-notes",
        },
      ],
    }),

    expectedContent: {},
  },
];

function makeReference(
  resourceType: string,
): RelationshipResourceReference {
  return {
    module: "growth",
    resourceType,
    ownerUserId,
    resourceId,
  };
}

function snapshot(
  data: unknown,
  id = resourceId,
) {
  return {
    id,
    exists: true,
    data: () => data,
  };
}

function missingSnapshot() {
  return {
    id: resourceId,
    exists: false,
    data: vi.fn(),
  };
}

beforeEach(() => {
  vi.resetAllMocks();

  const query = {
    orderBy: mocks.orderBy,
    startAfter: mocks.startAfter,
    limit: mocks.limit,
    get: mocks.get,
  };

  mocks.collection.mockReturnValue(query);
  mocks.orderBy.mockReturnValue(query);
  mocks.startAfter.mockReturnValue(query);
  mocks.limit.mockReturnValue(query);

  mocks.get.mockResolvedValue({
    docs: [],
  });

  mocks.document.mockReturnValue({
    path: "mock-growth-document",
  });
});

describe("Growth simple resource adapter registration", () => {
  it("exports exactly the five completed adapters", () => {
    expect(
      growthSimpleResourceAdapters.map(
        (adapter) =>
          adapter.definition.resourceType,
      ),
    ).toEqual([
      "skill",
      "interest",
      "development-area",
      "career-direction",
      "career-role",
    ]);
  });

  it("does not register child or private resource types", () => {
    const resourceTypes =
      growthSimpleResourceAdapters.map(
        (adapter) =>
          adapter.definition.resourceType,
      );

    for (const resourceType of [
      "learning-item",
      "learning-unit",
      "path",
      "path-step",
      "skill-assessment",
      "practice-session",
      "practice-timer",
      "career-history",
      "domain",
      "category",
      "tag",
      "journal-entry",
    ]) {
      expect(resourceTypes)
        .not.toContain(resourceType);
    }
  });
});

for (const entry of cases) {
  const {
    adapter,
    collection,
    document,
    expectedContent,
  } = entry;

  const resourceType =
    adapter.definition.resourceType;

  const reference =
    makeReference(resourceType);

  describe(`Growth ${resourceType} adapter`, () => {
    it("uses the correct owner-scoped collection", async () => {
      mocks.transactionGet.mockResolvedValue(
        snapshot(document()),
      );

      await adapter.readOwnedSummary(
        transaction,
        reference,
      );

      expect(mocks.document)
        .toHaveBeenCalledWith(
          expect.anything(),
          ownerUserId,
          collection,
          resourceId,
        );
    });

    it("returns the exact permitted owner summary", async () => {
      mocks.transactionGet.mockResolvedValue(
        snapshot(document()),
      );

      expect(
        await adapter.readOwnedSummary(
          transaction,
          reference,
        ),
      ).toEqual({
        reference,
        title: "Shared resource",
        description: "Shared description",
        categoryId: null,
        categoryLabel: null,
        archived: false,
        updatedAt: timestamp,
      });
    });

    it("returns the exact permitted shared content", async () => {
      mocks.transactionGet.mockResolvedValue(
        snapshot(document()),
      );

      const result =
        await adapter.readSharedContent(
          transaction,
          reference,
        );

      expect(result?.content).toEqual({
        title: "Shared resource",
        description: "Shared description",
        version: 4,
        ...expectedContent,
      });

      expect(result?.summary.reference)
        .toEqual(reference);

      expect(JSON.stringify(result))
        .not.toContain("private-");

      expect(mocks.transactionGet)
        .toHaveBeenCalledTimes(1);

      expect(mocks.get)
        .not.toHaveBeenCalled();
    });

    it("discovers canonical resources", async () => {
      mocks.get.mockResolvedValue({
        docs: [
          snapshot(document()),
        ],
      });

      const page =
        await adapter.discoverOwnedResources({
          ownerUserId,
          limit: 10,
        });

      expect(page.items).toHaveLength(1);

      expect(page.items[0].reference)
        .toEqual(reference);

      expect(page.nextCursor).toBeNull();

      expect(mocks.collection)
        .toHaveBeenCalledWith(
          expect.anything(),
          ownerUserId,
          collection,
        );

      expect(JSON.stringify(page))
        .not.toContain("private-");
    });

    it("returns null for missing owner summaries", async () => {
      mocks.transactionGet.mockResolvedValue(
        missingSnapshot(),
      );

      expect(
        await adapter.readOwnedSummary(
          transaction,
          reference,
        ),
      ).toBeNull();
    });

    it("returns null for missing shared resources", async () => {
      mocks.transactionGet.mockResolvedValue(
        missingSnapshot(),
      );

      expect(
        await adapter.readSharedContent(
          transaction,
          reference,
        ),
      ).toBeNull();
    });

    it("preserves archived owner summaries", async () => {
      mocks.transactionGet.mockResolvedValue(
        snapshot({
          ...document(),
          archivedAt: timestamp,
        }),
      );

      const result =
        await adapter.readOwnedSummary(
          transaction,
          reference,
        );

      expect(result?.archived).toBe(true);
    });

    it("never returns archived shared content", async () => {
      mocks.transactionGet.mockResolvedValue(
        snapshot({
          ...document(),
          archivedAt: timestamp,
        }),
      );

      expect(
        await adapter.readSharedContent(
          transaction,
          reference,
        ),
      ).toBeNull();
    });

    it("rejects cross-owner stored documents", async () => {
      mocks.transactionGet.mockResolvedValue(
        snapshot({
          ...document(),
          userId: "another-owner",
        }),
      );

      await expect(
        adapter.readSharedContent(
          transaction,
          reference,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    });

    it("rejects mismatched stored document IDs", async () => {
      mocks.transactionGet.mockResolvedValue(
        snapshot({
          ...document(),
          id: "another-resource",
        }),
      );

      await expect(
        adapter.readSharedContent(
          transaction,
          reference,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    });

    it("rejects malformed canonical documents", async () => {
      mocks.transactionGet.mockResolvedValue(
        snapshot({
          id: resourceId,
          userId: ownerUserId,
        }),
      );

      await expect(
        adapter.readSharedContent(
          transaction,
          reference,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    });

    it("rejects unexpected stored fields", async () => {
      mocks.transactionGet.mockResolvedValue(
        snapshot({
          ...document(),
          unexpectedField: "invalid",
        }),
      );

      await expect(
        adapter.readSharedContent(
          transaction,
          reference,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    });

    it("rejects cross-module references before reading", async () => {
      await expect(
        adapter.readSharedContent(
          transaction,
          {
            ...reference,
            module: "goals",
          },
        ),
      ).rejects.toThrow();

      expect(mocks.transactionGet)
        .not.toHaveBeenCalled();
    });

    it("rejects mismatched resource types before reading", async () => {
      await expect(
        adapter.readSharedContent(
          transaction,
          {
            ...reference,
            resourceType: "practice-session",
          },
        ),
      ).rejects.toThrow();

      expect(mocks.transactionGet)
        .not.toHaveBeenCalled();
    });

    it("rejects invalid resource identifiers before reading", async () => {
      await expect(
        adapter.readSharedContent(
          transaction,
          {
            ...reference,
            resourceId: "invalid/resource",
          },
        ),
      ).rejects.toThrow();

      expect(mocks.transactionGet)
        .not.toHaveBeenCalled();
    });
  });
}

describe("Growth adapter factory integrity", () => {
  const definition =
    GROWTH_RESOURCE_DEFINITIONS.interest;

  const reference =
    makeReference("interest");

  function interestDocument() {
    return {
      ...commonDocument(),
      motivation: "private-motivation",
      notes: "private-notes",
    };
  }

  it("rejects non-Growth definitions", () => {
    expect(() =>
      createGrowthResourceAdapter({
        definition: {
          ...definition,
          module: "goals",
        },
        schema: growthInterestSchema,
        project: () => ({}),
      }),
    ).toThrow();
  });

  it("rejects private resource types", () => {
    expect(() =>
      createGrowthResourceAdapter({
        definition: {
          ...definition,
          resourceType: "practice-session",
        },
        schema: growthInterestSchema,
        project: () => ({}),
      }),
    ).toThrow();
  });

  it("supports asynchronous transactional projections", async () => {
    const project = vi.fn(
      async () => ({
        title: "Shared resource",
      }),
    );

    const adapter =
      createGrowthResourceAdapter({
        definition,
        schema: growthInterestSchema,
        project,
      });

    mocks.transactionGet.mockResolvedValue(
      snapshot(interestDocument()),
    );

    const result =
      await adapter.readSharedContent(
        transaction,
        reference,
      );

    expect(result?.content).toEqual({
      title: "Shared resource",
    });

    expect(project).toHaveBeenCalledWith(
      expect.objectContaining({
        id: resourceId,
        userId: ownerUserId,
      }),
      transaction,
    );
  });

  it("does not project missing resources", async () => {
    const project = vi.fn(() => ({}));

    const adapter =
      createGrowthResourceAdapter({
        definition,
        schema: growthInterestSchema,
        project,
      });

    mocks.transactionGet.mockResolvedValue(
      missingSnapshot(),
    );

    expect(
      await adapter.readSharedContent(
        transaction,
        reference,
      ),
    ).toBeNull();

    expect(project)
      .not.toHaveBeenCalled();
  });

  it("does not project archived resources", async () => {
    const project = vi.fn(() => ({}));

    const adapter =
      createGrowthResourceAdapter({
        definition,
        schema: growthInterestSchema,
        project,
      });

    mocks.transactionGet.mockResolvedValue(
      snapshot({
        ...interestDocument(),
        archivedAt: timestamp,
      }),
    );

    expect(
      await adapter.readSharedContent(
        transaction,
        reference,
      ),
    ).toBeNull();

    expect(project)
      .not.toHaveBeenCalled();
  });

  it("rejects non-finite projected numbers", async () => {
    const adapter =
      createGrowthResourceAdapter({
        definition,
        schema: growthInterestSchema,
        project: () => ({
          invalid: Number.NaN,
        }),
      });

    mocks.transactionGet.mockResolvedValue(
      snapshot(interestDocument()),
    );

    await expect(
      adapter.readSharedContent(
        transaction,
        reference,
      ),
    ).rejects.toThrow();
  });

  it("propagates failed projections without returning content", async () => {
    const adapter =
      createGrowthResourceAdapter({
        definition,
        schema: growthInterestSchema,

        project: async () => {
          throw new Error(
            "Projection integrity failure",
          );
        },
      });

    mocks.transactionGet.mockResolvedValue(
      snapshot(interestDocument()),
    );

    await expect(
      adapter.readSharedContent(
        transaction,
        reference,
      ),
    ).rejects.toThrow(
      "Projection integrity failure",
    );
  });
});
