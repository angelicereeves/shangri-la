import {
  describe,
  expect,
  it,
} from "vitest";

import {
  resourceDefinitionsResultSchema,
  ownedResourcesResultSchema,
  createResourceDefinitionsResponseSchema,
  createOwnedResourcesResponseSchema,
} from "./resourceDiscovery";

const owner = "user-a";

const goalDefinition = {
  module: "goals",
  resourceType: "goal",
  singularLabel: "Goal",
  pluralLabel: "Goals",
  supportedModes: [
    "associated",
    "shared",
    "collaborative",
  ],
  collaborativeCapabilities: [
    {
      id: "progress.add",
      label: "Add progress",
      description: "Record goal progress.",
    },
    {
      id: "details.edit",
      label: "Edit details",
      description: "Edit goal details.",
    },
  ],
};

const wellnessDefinition = {
  module: "wellness",
  resourceType: "check-in",
  singularLabel: "Wellness check-in",
  pluralLabel: "Wellness check-ins",
  supportedModes: ["associated", "shared"],
  collaborativeCapabilities: [],
};

const skillDefinition = {
  ...goalDefinition,
  module: "growth",
  resourceType: "skill",
  singularLabel: "Skill",
  pluralLabel: "Skills",
};

const request = {
  module: "goals",
  resourceType: "goal",
} as const;

function summary(resourceId = "goal-a") {
  return {
    reference: {
      module: "goals",
      resourceType: "goal",
      resourceId,
      ownerUserId: owner,
    },
    title: "Example goal",
    description: "Example description",
    categoryId: "category-a",
    categoryLabel: "Personal",
    archived: false,
    updatedAt: "2026-12-29T12:00:00.000Z",
  };
}

function page(
  items = [summary()],
  nextCursor: string | null = null,
) {
  return {
    items,
    nextCursor,
  };
}

describe("resource definition response contracts", () => {
  it("accepts an empty definition catalog", () => {
    expect(
      resourceDefinitionsResultSchema.parse([]),
    ).toEqual([]);
  });

  it("accepts multiple resource definitions", () => {
    const definitions = [
      goalDefinition,
      skillDefinition,
      wellnessDefinition,
    ];

    expect(
      resourceDefinitionsResultSchema.parse(definitions),
    ).toEqual(definitions);
  });

  it("rejects duplicate module and resource type pairs", () => {
    expect(
      resourceDefinitionsResultSchema.safeParse([
        goalDefinition,
        {
          ...goalDefinition,
          singularLabel: "Another goal",
        },
      ]).success,
    ).toBe(false);
  });

  it("allows identical type identifiers in different modules", () => {
    expect(
      resourceDefinitionsResultSchema.safeParse([
        goalDefinition,
        {
          ...skillDefinition,
          resourceType: "goal",
        },
      ]).success,
    ).toBe(true);
  });

  it("rejects Journal definitions", () => {
    expect(
      resourceDefinitionsResultSchema.safeParse([
        {
          ...goalDefinition,
          module: "journal",
          resourceType: "entry",
        },
      ]).success,
    ).toBe(false);
  });

  it("rejects unknown modules", () => {
    expect(
      resourceDefinitionsResultSchema.safeParse([
        {
          ...goalDefinition,
          module: "unknown",
        },
      ]).success,
    ).toBe(false);
  });

  it.each([
    "",
    "Goal",
    "goal/type",
    "goal type",
    "../goal",
    "1goal",
    "a".repeat(81),
  ])("rejects invalid resource type %s", (resourceType) => {
    expect(
      resourceDefinitionsResultSchema.safeParse([
        {
          ...goalDefinition,
          resourceType,
        },
      ]).success,
    ).toBe(false);
  });

  it.each([
    [[]],
    [["shared", "shared"]],
    [["unknown"]],
    [["collaborative"]],
    [["associated", "collaborative"]],
  ])("rejects invalid sharing modes %j", (supportedModes) => {
    expect(
      resourceDefinitionsResultSchema.safeParse([
        {
          ...goalDefinition,
          supportedModes,
        },
      ]).success,
    ).toBe(false);
  });

  it("rejects collaboration without capabilities", () => {
    expect(
      resourceDefinitionsResultSchema.safeParse([
        {
          ...goalDefinition,
          collaborativeCapabilities: [],
        },
      ]).success,
    ).toBe(false);
  });

  it("rejects capabilities without collaborative mode", () => {
    expect(
      resourceDefinitionsResultSchema.safeParse([
        {
          ...goalDefinition,
          supportedModes: ["shared"],
        },
      ]).success,
    ).toBe(false);
  });

  it("rejects duplicate capability identifiers", () => {
    expect(
      resourceDefinitionsResultSchema.safeParse([
        {
          ...goalDefinition,
          collaborativeCapabilities: [
            goalDefinition.collaborativeCapabilities[0],
            goalDefinition.collaborativeCapabilities[0],
          ],
        },
      ]).success,
    ).toBe(false);
  });

  it.each([
    "",
    "Progress.Add",
    "progress..add",
    "progress/add",
    "progress add",
    "a".repeat(101),
  ])("rejects invalid capability identifier %s", (id) => {
    expect(
      resourceDefinitionsResultSchema.safeParse([
        {
          ...goalDefinition,
          collaborativeCapabilities: [
            {
              ...goalDefinition.collaborativeCapabilities[0],
              id,
            },
          ],
        },
      ]).success,
    ).toBe(false);
  });

  it.each([
    "ownerUserId",
    "permissions",
    "internalMetadata",
    "adapter",
    "collectionPath",
  ])("rejects unexpected definition field %s", (field) => {
    expect(
      resourceDefinitionsResultSchema.safeParse([
        {
          ...goalDefinition,
          [field]: "unexpected",
        },
      ]).success,
    ).toBe(false);
  });

  it("rejects unexpected capability fields", () => {
    expect(
      resourceDefinitionsResultSchema.safeParse([
        {
          ...goalDefinition,
          collaborativeCapabilities: [
            {
              ...goalDefinition.collaborativeCapabilities[0],
              internalPermission: "admin",
            },
          ],
        },
      ]).success,
    ).toBe(false);
  });

  it.each([null, {}, "definitions", 1, true])(
    "rejects invalid definition catalog %j",
    (value) => {
      expect(
        resourceDefinitionsResultSchema.safeParse(value)
          .success,
      ).toBe(false);
    },
  );
});

describe("request-aware resource definition responses", () => {
  it("accepts definitions from multiple modules without filtering", () => {
    const schema =
      createResourceDefinitionsResponseSchema({});

    expect(
      schema.safeParse([
        goalDefinition,
        skillDefinition,
      ]).success,
    ).toBe(true);
  });

  it("accepts definitions matching the requested module", () => {
    const schema =
      createResourceDefinitionsResponseSchema({
        module: "goals",
      });

    expect(
      schema.parse([goalDefinition]),
    ).toEqual([goalDefinition]);
  });

  it("rejects definitions outside the requested module", () => {
    const schema =
      createResourceDefinitionsResponseSchema({
        module: "goals",
      });

    expect(
      schema.safeParse([
        goalDefinition,
        skillDefinition,
      ]).success,
    ).toBe(false);
  });

  it("accepts an empty catalog for an unimplemented module", () => {
    const schema =
      createResourceDefinitionsResponseSchema({
        module: "wellness",
      });

    expect(schema.parse([])).toEqual([]);
  });

  it("rejects invalid definition requests", () => {
    expect(() =>
      createResourceDefinitionsResponseSchema({
        module: "journal",
      } as never),
    ).toThrow();
  });
});

describe("owned resource discovery response contracts", () => {
  it("accepts an empty terminal page", () => {
    expect(
      ownedResourcesResultSchema.parse(page([])),
    ).toEqual(page([]));
  });

  it("accepts a populated terminal page", () => {
    const value = page([
      summary("goal-a"),
      summary("goal-b"),
    ]);

    expect(
      ownedResourcesResultSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts a valid continuation cursor", () => {
    const value = page([
      summary("goal-a"),
      summary("goal-b"),
    ], "goal-b");

    expect(
      ownedResourcesResultSchema.parse(value),
    ).toEqual(value);
  });

  it("rejects duplicate resource identifiers", () => {
    expect(
      ownedResourcesResultSchema.safeParse(
        page([summary(), summary()]),
      ).success,
    ).toBe(false);
  });

  it.each([
    ["module", "habits"],
    ["resourceType", "milestone"],
    ["ownerUserId", "user-b"],
  ])("rejects mixed page references: %s", (field, value) => {
    const second = summary("goal-b");

    expect(
      ownedResourcesResultSchema.safeParse(
        page([
          summary(),
          {
            ...second,
            reference: {
              ...second.reference,
              [field]: value,
            },
          },
        ]),
      ).success,
    ).toBe(false);
  });

  it("rejects a continuation cursor on an empty page", () => {
    expect(
      ownedResourcesResultSchema.safeParse(
        page([], "goal-a"),
      ).success,
    ).toBe(false);
  });

  it("rejects a cursor pointing to an earlier item", () => {
    expect(
      ownedResourcesResultSchema.safeParse(
        page([
          summary("goal-a"),
          summary("goal-b"),
        ], "goal-a"),
      ).success,
    ).toBe(false);
  });

  it("rejects an unrelated continuation cursor", () => {
    expect(
      ownedResourcesResultSchema.safeParse(
        page([summary()], "unrelated"),
      ).success,
    ).toBe(false);
  });

  it("accepts the maximum page size", () => {
    const items = Array.from(
      { length: 100 },
      (_, index) => summary(`goal-${index}`),
    );

    expect(
      ownedResourcesResultSchema.safeParse(
        page(items, "goal-99"),
      ).success,
    ).toBe(true);
  });

  it("rejects oversized pages", () => {
    const items = Array.from(
      { length: 101 },
      (_, index) => summary(`goal-${index}`),
    );

    expect(
      ownedResourcesResultSchema.safeParse(
        page(items),
      ).success,
    ).toBe(false);
  });

  it("preserves archived resource summaries", () => {
    const value = {
      items: [
        {
          ...summary(),
          archived: true,
        },
      ],
      nextCursor: null,
    };

    expect(
      ownedResourcesResultSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts nullable summary metadata", () => {
    const value = {
      items: [
        {
          ...summary(),
          description: null,
          categoryId: null,
          categoryLabel: null,
          updatedAt: null,
        },
      ],
      nextCursor: null,
    };

    expect(
      ownedResourcesResultSchema.parse(value),
    ).toEqual(value);
  });

  it("rejects Journal resource summaries", () => {
    const item = summary();

    expect(
      ownedResourcesResultSchema.safeParse({
        items: [
          {
            ...item,
            reference: {
              ...item.reference,
              module: "journal",
              resourceType: "entry",
            },
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it.each([
    "content",
    "privateNotes",
    "journalEntries",
    "progressHistory",
    "rawDocument",
    "permissions",
    "sharingGrants",
    "internalMetadata",
  ])("rejects unexpected summary field %s", (field) => {
    expect(
      ownedResourcesResultSchema.safeParse({
        items: [
          {
            ...summary(),
            [field]: "private-value",
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it.each([
    "collectionPath",
    "documentPath",
    "accessToken",
    "privateMetadata",
  ])("rejects unexpected reference field %s", (field) => {
    const item = summary();

    expect(
      ownedResourcesResultSchema.safeParse({
        items: [
          {
            ...item,
            reference: {
              ...item.reference,
              [field]: "private-value",
            },
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it.each([
    "totalCount",
    "ownerUserId",
    "rawDocuments",
    "hasMore",
  ])("rejects unexpected page field %s", (field) => {
    expect(
      ownedResourcesResultSchema.safeParse({
        ...page(),
        [field]: true,
      }).success,
    ).toBe(false);
  });

  it.each(Object.keys(summary()))(
    "requires summary field %s",
    (field) => {
      expect(
        ownedResourcesResultSchema.safeParse({
          items: [
            {
              ...summary(),
              [field]: undefined,
            },
          ],
          nextCursor: null,
        }).success,
      ).toBe(false);
    },
  );

  it.each(Object.keys(summary().reference))(
    "requires reference field %s",
    (field) => {
      const item = summary();

      expect(
        ownedResourcesResultSchema.safeParse({
          items: [
            {
              ...item,
              reference: {
                ...item.reference,
                [field]: undefined,
              },
            },
          ],
          nextCursor: null,
        }).success,
      ).toBe(false);
    },
  );

  it.each([null, [], "page", {}, true])(
    "rejects malformed page %j",
    (value) => {
      expect(
        ownedResourcesResultSchema.safeParse(value)
          .success,
      ).toBe(false);
    },
  );
});

describe("request-aware owned resource discovery", () => {
  it("accepts resources matching the request and owner", () => {
    const schema =
      createOwnedResourcesResponseSchema(
        request,
        owner,
      );

    expect(schema.parse(page())).toEqual(page());
  });

  it("accepts an empty terminal response", () => {
    const schema =
      createOwnedResourcesResponseSchema(
        request,
        owner,
      );

    expect(
      schema.parse(page([])),
    ).toEqual(page([]));
  });

  it.each([
    ["module", "habits"],
    ["resourceType", "milestone"],
    ["ownerUserId", "another-user"],
  ])("rejects request reference mismatch: %s", (field, value) => {
    const schema =
      createOwnedResourcesResponseSchema(
        request,
        owner,
      );

    const item = summary();

    expect(
      schema.safeParse({
        items: [
          {
            ...item,
            reference: {
              ...item.reference,
              [field]: value,
            },
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("accepts matching category filters", () => {
    const schema =
      createOwnedResourcesResponseSchema(
        {
          ...request,
          categoryId: "category-a",
        },
        owner,
      );

    expect(
      schema.safeParse(page()).success,
    ).toBe(true);
  });

  it("rejects mismatched category filters", () => {
    const schema =
      createOwnedResourcesResponseSchema(
        {
          ...request,
          categoryId: "category-b",
        },
        owner,
      );

    expect(
      schema.safeParse(page()).success,
    ).toBe(false);
  });

  it("rejects uncategorized resources under a category filter", () => {
    const schema =
      createOwnedResourcesResponseSchema(
        {
          ...request,
          categoryId: "category-a",
        },
        owner,
      );

    expect(
      schema.safeParse({
        items: [
          {
            ...summary(),
            categoryId: null,
            categoryLabel: null,
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("accepts different categories without filtering", () => {
    const schema =
      createOwnedResourcesResponseSchema(
        request,
        owner,
      );

    expect(
      schema.safeParse(
        page([
          summary("goal-a"),
          {
            ...summary("goal-b"),
            categoryId: "category-b",
          },
        ]),
      ).success,
    ).toBe(true);
  });

  it("enforces the default limit of 25", () => {
    const schema =
      createOwnedResourcesResponseSchema(
        request,
        owner,
      );

    const items = Array.from(
      { length: 26 },
      (_, index) => summary(`goal-${index}`),
    );

    expect(
      schema.safeParse(
        page(items.slice(0, 25)),
      ).success,
    ).toBe(true);

    expect(
      schema.safeParse(page(items)).success,
    ).toBe(false);
  });

  it.each([1, 10, 25, 50, 99, 100])(
    "enforces explicit page limit %s",
    (limit) => {
      const schema =
        createOwnedResourcesResponseSchema(
          {
            ...request,
            limit,
          },
          owner,
        );

      const items = Array.from(
        { length: limit + 1 },
        (_, index) => summary(`goal-${index}`),
      );

      expect(
        schema.safeParse(
          page(items.slice(0, limit)),
        ).success,
      ).toBe(true);

      expect(
        schema.safeParse(page(items)).success,
      ).toBe(false);
    },
  );

  it("rejects a continuation cursor that does not advance", () => {
    const schema =
      createOwnedResourcesResponseSchema(
        {
          ...request,
          afterId: "goal-a",
        },
        owner,
      );

    expect(
      schema.safeParse(
        page([summary("goal-a")], "goal-a"),
      ).success,
    ).toBe(false);
  });

  it("accepts an advancing continuation cursor", () => {
    const schema =
      createOwnedResourcesResponseSchema(
        {
          ...request,
          afterId: "goal-a",
        },
        owner,
      );

    expect(
      schema.safeParse(
        page([summary("goal-b")], "goal-b"),
      ).success,
    ).toBe(true);
  });

  it("accepts an empty terminal page after pagination", () => {
    const schema =
      createOwnedResourcesResponseSchema(
        {
          ...request,
          afterId: "goal-a",
        },
        owner,
      );

    expect(
      schema.safeParse(page([])).success,
    ).toBe(true);
  });

  it.each([0, -1, 101, 1.5])(
    "rejects invalid request limit %s",
    (limit) => {
      expect(() =>
        createOwnedResourcesResponseSchema(
          {
            ...request,
            limit,
          },
          owner,
        ),
      ).toThrow();
    },
  );

  it.each(["", "../user", "user/a"])(
    "rejects invalid authenticated owner %s",
    (ownerUserId) => {
      expect(() =>
        createOwnedResourcesResponseSchema(
          request,
          ownerUserId,
        ),
      ).toThrow();
    },
  );
});
