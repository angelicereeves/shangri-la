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
  ResourceDefinition,
  RelationshipResourceReference,
} from "@/types/relationship/resources";

import {
  GROWTH_SCHEMA_VERSION,
} from "@/config/growth";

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
  orderBy: vi.fn(),
  startAfter: vi.fn(),
  limit: vi.fn(),
  get: vi.fn(),
  transactionGet: vi.fn(),
}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore: vi.fn(() => ({})),
}));

vi.mock("@/lib/firebase/growthAdminReferences", () => ({
  growthAdminCollection: mocks.collection,
  growthAdminDocument: mocks.document,
}));

import {
  summarizeGrowthResource,
  discoverGrowthResources,
  readGrowthOwnedSummary,
} from "./growthResourceDiscovery";

const timestamp = "2026-12-28T12:00:00.000Z";

const ownerUserId = "owner-one";

const definition =
  GROWTH_RESOURCE_DEFINITIONS.interest;

const reference: RelationshipResourceReference = {
  module: "growth",
  resourceType: "interest",
  ownerUserId,
  resourceId: "interest-one",
};

const transaction = {
  get: mocks.transactionGet,
} as unknown as Transaction;

function makeResource(
  overrides: Record<string, unknown> = {},
) {
  return growthInterestSchema.parse({
    id: "interest-one",
    userId: ownerUserId,
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 3,

    createdAt: timestamp,
    updatedAt: timestamp,

    title: "Playing guitar",
    normalizedTitle:
      normalizeGrowthText("Playing guitar"),

    description: "Explore music",

    motivation: "private-motivation",
    notes: "private-notes",

    favorite: true,

    organization: {
      kind: "domain",
      id: "private-domain",
    },

    tagIds: ["private-tag"],

    ...overrides,
  });
}

function makeSnapshot(
  id: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    id,
    exists: true,
    data: () => makeResource({
      id,
      ...overrides,
    }),
  };
}

function missingSnapshot(id: string) {
  return {
    id,
    exists: false,
    data: vi.fn(),
  };
}

function discover(
  overrides: {
    ownerUserId?: string;
    categoryId?: string;
    afterId?: string;
    limit?: number;
  } = {},
  resourceDefinition: ResourceDefinition = definition,
) {
  return discoverGrowthResources(
    resourceDefinition,
    {
      ownerUserId,
      limit: 10,
      ...overrides,
    },
    growthInterestSchema,
  );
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

describe("Growth resource summary projections", () => {
  it.each(
    Object.values(GROWTH_RESOURCE_DEFINITIONS),
  )(
    "projects the common summary for $resourceType",
    (resourceDefinition) => {
      const resource = makeResource();

      expect(
        summarizeGrowthResource(
          resourceDefinition,
          resource,
        ),
      ).toEqual({
        reference: {
          module: "growth",
          resourceType:
            resourceDefinition.resourceType,
          ownerUserId,
          resourceId: resource.id,
        },

        title: "Playing guitar",
        description: "Explore music",

        categoryId: null,
        categoryLabel: null,

        archived: false,
        updatedAt: timestamp,
      });
    },
  );

  it("excludes private organization and writing", () => {
    const summary = summarizeGrowthResource(
      definition,
      makeResource(),
    );

    for (const field of [
      "notes",
      "motivation",
      "organization",
      "tagIds",
      "favorite",
      "normalizedTitle",
      "schemaVersion",
      "version",
      "createdAt",
    ]) {
      expect(summary).not.toHaveProperty(field);
    }

    expect(JSON.stringify(summary))
      .not.toContain("private-");
  });

  it("normalizes missing descriptions", () => {
    expect(
      summarizeGrowthResource(
        definition,
        makeResource({
          description: undefined,
        }),
      ).description,
    ).toBeNull();
  });

  it("preserves empty descriptions", () => {
    expect(
      summarizeGrowthResource(
        definition,
        makeResource({
          description: "",
        }),
      ).description,
    ).toBe("");
  });

  it("preserves archived state", () => {
    expect(
      summarizeGrowthResource(
        definition,
        makeResource({
          archivedAt: timestamp,
        }),
      ).archived,
    ).toBe(true);
  });

  it("preserves authoritative update timestamps", () => {
    const updatedAt =
      "2026-12-28T13:00:00.000Z";

    expect(
      summarizeGrowthResource(
        definition,
        makeResource({ updatedAt }),
      ).updatedAt,
    ).toBe(updatedAt);
  });

  it("rejects unsupported resource types", () => {
    expect(() =>
      summarizeGrowthResource(
        {
          ...definition,
          resourceType: "practice-session",
        },
        makeResource(),
      ),
    ).toThrow();
  });

  it("rejects cross-module definitions", () => {
    expect(() =>
      summarizeGrowthResource(
        {
          ...definition,
          module: "goals",
        },
        makeResource(),
      ),
    ).toThrow();
  });

  it("rejects malformed summary titles", () => {
    expect(() =>
      summarizeGrowthResource(
        definition,
        {
          ...makeResource(),
          title: "",
        },
      ),
    ).toThrow();
  });

  it("rejects malformed summary timestamps", () => {
    expect(() =>
      summarizeGrowthResource(
        definition,
        {
          ...makeResource(),
          updatedAt: "invalid-date",
        },
      ),
    ).toThrow();
  });

  it("does not mutate canonical resources", () => {
    const resource = Object.freeze(
      makeResource(),
    );

    const before = JSON.stringify(resource);

    summarizeGrowthResource(
      definition,
      resource,
    );

    expect(JSON.stringify(resource))
      .toBe(before);
  });
});

describe("Growth paginated resource discovery", () => {
  it("returns an empty page for an empty collection", async () => {
    expect(await discover()).toEqual({
      items: [],
      nextCursor: null,
    });
  });

  it("uses the owner-scoped Growth collection", async () => {
    await discover();

    expect(mocks.collection)
      .toHaveBeenCalledTimes(1);

    expect(mocks.collection)
      .toHaveBeenCalledWith(
        expect.anything(),
        ownerUserId,
        expect.any(String),
      );
  });

  it("uses bounded document ID queries", async () => {
    await discover({ limit: 5 });

    expect(mocks.orderBy)
      .toHaveBeenCalledTimes(1);

    expect(mocks.limit)
      .toHaveBeenCalledWith(6);

    expect(mocks.get)
      .toHaveBeenCalledTimes(1);
  });

  it("returns canonical resource summaries", async () => {
    mocks.get.mockResolvedValue({
      docs: [
        makeSnapshot("interest-a"),
        makeSnapshot("interest-b"),
      ],
    });

    const page = await discover();

    expect(
      page.items.map(
        (item) => item.reference.resourceId,
      ),
    ).toEqual([
      "interest-a",
      "interest-b",
    ]);

    expect(page.nextCursor).toBeNull();

    expect(JSON.stringify(page))
      .not.toContain("private-");
  });

  it("returns a cursor when additional resources exist", async () => {
    mocks.get.mockResolvedValue({
      docs: [
        makeSnapshot("interest-a"),
        makeSnapshot("interest-b"),
        makeSnapshot("interest-c"),
      ],
    });

    const page = await discover({
      limit: 2,
    });

    expect(page.items).toHaveLength(2);

    expect(page.nextCursor)
      .toBe("interest-b");
  });

  it("returns no cursor at the exact final page boundary", async () => {
    mocks.get.mockResolvedValue({
      docs: [
        makeSnapshot("interest-a"),
        makeSnapshot("interest-b"),
      ],
    });

    const page = await discover({
      limit: 2,
    });

    expect(page.items).toHaveLength(2);
    expect(page.nextCursor).toBeNull();
  });

  it("passes the requested cursor to Firestore", async () => {
    await discover({
      afterId: "interest-b",
    });

    expect(mocks.startAfter)
      .toHaveBeenCalledWith("interest-b");
  });

  it("does not apply a cursor to the initial page", async () => {
    await discover();

    expect(mocks.startAfter)
      .not.toHaveBeenCalled();
  });

  it("supports the maximum permitted page size", async () => {
    await discover({
      limit: 100,
    });

    expect(mocks.limit)
      .toHaveBeenCalledWith(101);
  });

  it("returns an empty page for category-filtered discovery", async () => {
    expect(
      await discover({
        categoryId: "private-domain",
      }),
    ).toEqual({
      items: [],
      nextCursor: null,
    });

    expect(mocks.collection)
      .not.toHaveBeenCalled();

    expect(mocks.get)
      .not.toHaveBeenCalled();
  });

  it("preserves archived resources in owner discovery", async () => {
    mocks.get.mockResolvedValue({
      docs: [
        makeSnapshot("interest-a", {
          archivedAt: timestamp,
        }),
      ],
    });

    const page = await discover();

    expect(page.items[0].archived)
      .toBe(true);
  });

  it("rejects cross-owner documents", async () => {
    mocks.get.mockResolvedValue({
      docs: [
        makeSnapshot("interest-a", {
          userId: "another-owner",
        }),
      ],
    });

    await expect(discover())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
  });

  it("rejects mismatched stored document IDs", async () => {
    mocks.get.mockResolvedValue({
      docs: [
        makeSnapshot("interest-a", {
          id: "interest-b",
        }),
      ],
    });

    await expect(discover())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
  });

  it("rejects malformed stored documents", async () => {
    mocks.get.mockResolvedValue({
      docs: [{
        id: "interest-a",
        exists: true,
        data: () => ({
          id: "interest-a",
        }),
      }],
    });

    await expect(discover())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
  });

  it("rejects missing snapshots in discovery results", async () => {
    mocks.get.mockResolvedValue({
      docs: [
        missingSnapshot("interest-a"),
      ],
    });

    await expect(discover())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
  });

  it("rejects duplicate discovery results", async () => {
    mocks.get.mockResolvedValue({
      docs: [
        makeSnapshot("interest-a"),
        makeSnapshot("interest-a"),
      ],
    });

    await expect(discover())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
  });

  it.each([
    0,
    -1,
    101,
    1.5,
    Number.NaN,
  ])(
    "rejects invalid discovery limit %s",
    async (limit) => {
      await expect(
        discover({ limit }),
      ).rejects.toThrow();

      expect(mocks.collection)
        .not.toHaveBeenCalled();
    },
  );

  it.each([
    "",
    " ",
    ".",
    "..",
    "owner/another",
    "__reserved__",
  ])(
    "rejects invalid owner %s before querying",
    async (ownerUserId) => {
      await expect(
        discover({ ownerUserId }),
      ).rejects.toThrow();

      expect(mocks.collection)
        .not.toHaveBeenCalled();
    },
  );

  it.each([
    "",
    " ",
    ".",
    "..",
    "resource/another",
    "__reserved__",
  ])(
    "rejects invalid cursor %s before querying",
    async (afterId) => {
      await expect(
        discover({ afterId }),
      ).rejects.toThrow();

      expect(mocks.collection)
        .not.toHaveBeenCalled();
    },
  );

  it("rejects unsupported resource types before querying", async () => {
    await expect(
      discover({}, {
        ...definition,
        resourceType: "practice-session",
      }),
    ).rejects.toThrow();

    expect(mocks.collection)
      .not.toHaveBeenCalled();
  });

  it("rejects cross-module definitions before querying", async () => {
    await expect(
      discover({}, {
        ...definition,
        module: "goals",
      }),
    ).rejects.toThrow();

    expect(mocks.collection)
      .not.toHaveBeenCalled();
  });
});

describe("transactional Growth owner summaries", () => {
  function read(
    input: RelationshipResourceReference = reference,
  ) {
    return readGrowthOwnedSummary(
      transaction,
      definition,
      input,
      growthInterestSchema,
    );
  }

  it("retrieves a canonical summary through the supplied transaction", async () => {
    mocks.transactionGet.mockResolvedValue(
      makeSnapshot(reference.resourceId),
    );

    expect(await read()).toEqual(
      summarizeGrowthResource(
        definition,
        makeResource(),
      ),
    );

    expect(mocks.transactionGet)
      .toHaveBeenCalledTimes(1);

    expect(mocks.get)
      .not.toHaveBeenCalled();
  });

  it("returns null for missing resources", async () => {
    mocks.transactionGet.mockResolvedValue(
      missingSnapshot(reference.resourceId),
    );

    expect(await read()).toBeNull();
  });

  it("preserves archived owner summaries", async () => {
    mocks.transactionGet.mockResolvedValue(
      makeSnapshot(reference.resourceId, {
        archivedAt: timestamp,
      }),
    );

    expect((await read())?.archived)
      .toBe(true);
  });

  it("rejects mismatched resource types before reading", async () => {
    await expect(
      read({
        ...reference,
        resourceType: "skill",
      }),
    ).rejects.toThrow();

    expect(mocks.transactionGet)
      .not.toHaveBeenCalled();
  });

  it("rejects cross-module references before reading", async () => {
    await expect(
      read({
        ...reference,
        module: "goals",
      }),
    ).rejects.toThrow();

    expect(mocks.transactionGet)
      .not.toHaveBeenCalled();
  });

  it("rejects mismatched stored ownership", async () => {
    mocks.transactionGet.mockResolvedValue(
      makeSnapshot(reference.resourceId, {
        userId: "another-owner",
      }),
    );

    await expect(read())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
  });

  it("rejects mismatched snapshot identifiers", async () => {
    mocks.transactionGet.mockResolvedValue(
      makeSnapshot("another-interest"),
    );

    await expect(read())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
  });

  it("excludes private fields from transactional summaries", async () => {
    mocks.transactionGet.mockResolvedValue(
      makeSnapshot(reference.resourceId),
    );

    expect(JSON.stringify(await read()))
      .not.toContain("private-");
  });
});
