import {
  describe,
  expect,
  it,
} from "vitest";

import {
  relationshipApiRequestSchema,
} from "@/lib/validation/relationship/api";

import {
  RELATIONSHIP_RESOURCE_MODULES,
} from "@/types/relationship/resources";

import type {
  RelationshipOperationInput,
  RelationshipParsedOperationInput,
} from "../relationshipResponseRegistry";

import {
  getRelationshipContextualResponseSchema,
} from "../relationshipContextualResponseRegistry";

const actorUserId = "user-a";

type DiscoveryOperation =
  | "resource.definitions"
  | "resource.listOwned";

function responseSchema<
  Operation extends DiscoveryOperation,
>(
  operation: Operation,
  input: RelationshipOperationInput<Operation>,
  ownerUserId = actorUserId,
) {
  const request = relationshipApiRequestSchema.parse({
    operation,
    input,
  });

  return getRelationshipContextualResponseSchema(
    operation,
    request.input as RelationshipParsedOperationInput<Operation>,
    ownerUserId,
  );
}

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

const skillDefinition = {
  ...goalDefinition,
  module: "growth",
  resourceType: "skill",
  singularLabel: "Skill",
  pluralLabel: "Skills",
};

const wellnessDefinition = {
  module: "wellness",
  resourceType: "check-in",
  singularLabel: "Wellness check-in",
  pluralLabel: "Wellness check-ins",
  supportedModes: ["associated", "shared"],
  collaborativeCapabilities: [],
};

const discoveryInput = {
  module: "goals",
  resourceType: "goal",
} as const;

function summary(resourceId = "goal-a") {
  return {
    reference: {
      module: "goals",
      resourceType: "goal",
      resourceId,
      ownerUserId: actorUserId,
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
  items: unknown[] = [summary()],
  nextCursor: string | null = null,
) {
  return {
    items,
    nextCursor,
  };
}

describe("Contextual resource definition discovery", () => {
  const schema = responseSchema(
    "resource.definitions",
    {},
  );

  it("accepts an empty catalog", () => {
    expect(schema.parse([])).toEqual([]);
  });

  it("accepts definitions from multiple modules", () => {
    const definitions = [
      goalDefinition,
      skillDefinition,
      wellnessDefinition,
    ];

    expect(
      schema.parse(definitions),
    ).toEqual(definitions);
  });

  it.each(RELATIONSHIP_RESOURCE_MODULES)(
    "accepts an empty filtered catalog for %s",
    (module) => {
      const filteredSchema = responseSchema(
        "resource.definitions",
        { module },
      );

      expect(
        filteredSchema.parse([]),
      ).toEqual([]);
    },
  );

  it("accepts definitions matching the requested module", () => {
    const filteredSchema = responseSchema(
      "resource.definitions",
      { module: "goals" },
    );

    expect(
      filteredSchema.parse([goalDefinition]),
    ).toEqual([goalDefinition]);
  });

  it("rejects a structurally valid definition from another module", () => {
    const filteredSchema = responseSchema(
      "resource.definitions",
      { module: "goals" },
    );

    expect(
      schema.safeParse([skillDefinition]).success,
    ).toBe(true);

    expect(
      filteredSchema.safeParse(
        [skillDefinition],
      ).success,
    ).toBe(false);
  });

  it("rejects mixed modules in a filtered catalog", () => {
    const filteredSchema = responseSchema(
      "resource.definitions",
      { module: "goals" },
    );

    expect(
      filteredSchema.safeParse([
        goalDefinition,
        skillDefinition,
      ]).success,
    ).toBe(false);
  });

  it("accepts identical type identifiers in different modules", () => {
    expect(
      schema.safeParse([
        goalDefinition,
        {
          ...skillDefinition,
          resourceType: "goal",
        },
      ]).success,
    ).toBe(true);
  });

  it("rejects duplicate module and type pairs", () => {
    expect(
      schema.safeParse([
        goalDefinition,
        {
          ...goalDefinition,
          singularLabel: "Another goal",
        },
      ]).success,
    ).toBe(false);
  });

  it("supports extensible resource type identifiers", () => {
    expect(
      schema.safeParse([
        {
          ...goalDefinition,
          resourceType: "future-resource",
        },
      ]).success,
    ).toBe(true);
  });

  it.each([
    "journal",
    "unknown",
  ])("rejects unsupported module %s", (module) => {
    expect(
      schema.safeParse([
        {
          ...goalDefinition,
          module,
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
  ])("rejects malformed resource type %s", (resourceType) => {
    expect(
      schema.safeParse([
        {
          ...goalDefinition,
          resourceType,
        },
      ]).success,
    ).toBe(false);
  });

  it.each([
    ["associated"],
    ["shared"],
    ["associated", "shared"],
  ])(
    "accepts non-collaborative sharing modes %j",
    (...supportedModes) => {
      expect(
        schema.safeParse([
          {
            ...goalDefinition,
            supportedModes,
            collaborativeCapabilities: [],
          },
        ]).success,
      ).toBe(true);
    },
  );

  it.each([
    [[]],
    [["shared", "shared"]],
    [["unknown"]],
    [["collaborative"]],
    [["associated", "collaborative"]],
  ])(
    "rejects invalid sharing modes %j",
    (supportedModes) => {
      expect(
        schema.safeParse([
          {
            ...goalDefinition,
            supportedModes,
          },
        ]).success,
      ).toBe(false);
    },
  );

  it("rejects collaboration without capabilities", () => {
    expect(
      schema.safeParse([
        {
          ...goalDefinition,
          collaborativeCapabilities: [],
        },
      ]).success,
    ).toBe(false);
  });

  it("rejects capabilities without collaborative mode", () => {
    expect(
      schema.safeParse([
        {
          ...goalDefinition,
          supportedModes: ["shared"],
        },
      ]).success,
    ).toBe(false);
  });

  it("rejects duplicate capabilities", () => {
    const capability =
      goalDefinition.collaborativeCapabilities[0];

    expect(
      schema.safeParse([
        {
          ...goalDefinition,
          collaborativeCapabilities: [
            capability,
            capability,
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
  ])(
    "rejects malformed capability identifier %s",
    (id) => {
      expect(
        schema.safeParse([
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
    },
  );

  it.each([
    "ownerUserId",
    "permissions",
    "internalMetadata",
    "adapter",
    "collectionPath",
  ])(
    "rejects unexpected definition field %s",
    (field) => {
      expect(
        schema.safeParse([
          {
            ...goalDefinition,
            [field]: "private-value",
          },
        ]).success,
      ).toBe(false);
    },
  );

  it("rejects unexpected capability metadata", () => {
    expect(
      schema.safeParse([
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
    "rejects malformed catalogs %j",
    (value) => {
      expect(
        schema.safeParse(value).success,
      ).toBe(false);
    },
  );
});

describe("Contextual owned resource identity", () => {
  const schema = responseSchema(
    "resource.listOwned",
    discoveryInput,
  );

  it("accepts a matching resource summary", () => {
    expect(
      schema.parse(page()),
    ).toEqual(page());
  });

  it("accepts multiple matching resources", () => {
    const value = page([
      summary("goal-a"),
      summary("goal-b"),
    ]);

    expect(schema.parse(value)).toEqual(value);
  });

  it.each([
    ["module", "habits"],
    ["resourceType", "milestone"],
    ["ownerUserId", "another-user"],
  ])(
    "rejects a request reference mismatch in %s",
    (field, value) => {
      const item = summary();

      expect(
        schema.safeParse(page([
          {
            ...item,
            reference: {
              ...item.reference,
              [field]: value,
            },
          },
        ])).success,
      ).toBe(false);
    },
  );

  it.each([
    ["module", "growth"],
    ["resourceType", "milestone"],
    ["ownerUserId", "another-user"],
  ])(
    "rejects inconsistent page references in %s",
    (field, value) => {
      const second = summary("goal-b");

      expect(
        schema.safeParse(page([
          summary(),
          {
            ...second,
            reference: {
              ...second.reference,
              [field]: value,
            },
          },
        ])).success,
      ).toBe(false);
    },
  );

  it("binds ownership to the supplied authenticated account", () => {
    const otherOwner = "user-b";

    const otherSchema = responseSchema(
      "resource.listOwned",
      discoveryInput,
      otherOwner,
    );

    const item = summary();

    expect(
      otherSchema.safeParse(page([item])).success,
    ).toBe(false);

    expect(
      otherSchema.safeParse(page([
        {
          ...item,
          reference: {
            ...item.reference,
            ownerUserId: otherOwner,
          },
        },
      ])).success,
    ).toBe(true);
  });

  it("rejects Journal resource summaries", () => {
    const item = summary();

    expect(
      schema.safeParse(page([
        {
          ...item,
          reference: {
            ...item.reference,
            module: "journal",
            resourceType: "entry",
          },
        },
      ])).success,
    ).toBe(false);
  });

  it("preserves archived resources", () => {
    const value = page([
      {
        ...summary(),
        archived: true,
      },
    ]);

    expect(schema.parse(value)).toEqual(value);
  });

  it("preserves nullable summary metadata", () => {
    const value = page([
      {
        ...summary(),
        description: null,
        categoryId: null,
        categoryLabel: null,
        updatedAt: null,
      },
    ]);

    expect(schema.parse(value)).toEqual(value);
  });

  it("preserves empty descriptions", () => {
    const value = page([
      {
        ...summary(),
        description: "",
      },
    ]);

    expect(schema.parse(value)).toEqual(value);
  });

  it("rejects malformed timestamps", () => {
    expect(
      schema.safeParse(page([
        {
          ...summary(),
          updatedAt: "invalid",
        },
      ])).success,
    ).toBe(false);
  });

  it("rejects empty titles", () => {
    expect(
      schema.safeParse(page([
        {
          ...summary(),
          title: "",
        },
      ])).success,
    ).toBe(false);
  });
});

describe("Contextual resource category filtering", () => {
  const filteredSchema = responseSchema(
    "resource.listOwned",
    {
      ...discoveryInput,
      categoryId: "category-a",
    },
  );

  it("accepts resources in the requested category", () => {
    expect(
      filteredSchema.safeParse(page()).success,
    ).toBe(true);
  });

  it("accepts an empty filtered result", () => {
    expect(
      filteredSchema.parse(page([])),
    ).toEqual(page([]));
  });

  it("rejects a different category", () => {
    expect(
      filteredSchema.safeParse(page([
        {
          ...summary(),
          categoryId: "category-b",
        },
      ])).success,
    ).toBe(false);
  });

  it("rejects uncategorized resources under a filter", () => {
    expect(
      filteredSchema.safeParse(page([
        {
          ...summary(),
          categoryId: null,
          categoryLabel: null,
        },
      ])).success,
    ).toBe(false);
  });

  it("rejects a mismatched category anywhere in the page", () => {
    expect(
      filteredSchema.safeParse(page([
        summary(),
        {
          ...summary("goal-b"),
          categoryId: "category-b",
        },
      ])).success,
    ).toBe(false);
  });

  it("accepts different categories without filtering", () => {
    const schema = responseSchema(
      "resource.listOwned",
      discoveryInput,
    );

    expect(
      schema.safeParse(page([
        summary(),
        {
          ...summary("goal-b"),
          categoryId: "category-b",
        },
      ])).success,
    ).toBe(true);
  });
});

describe("Contextual owned resource pagination", () => {
  const schema = responseSchema(
    "resource.listOwned",
    {
      ...discoveryInput,
      limit: 2,
    },
  );

  it("accepts an empty terminal page", () => {
    expect(
      schema.parse(page([])),
    ).toEqual(page([]));
  });

  it("accepts a partial terminal page", () => {
    expect(
      schema.safeParse(page()).success,
    ).toBe(true);
  });

  it("accepts a full terminal page", () => {
    expect(
      schema.safeParse(page([
        summary(),
        summary("goal-b"),
      ])).success,
    ).toBe(true);
  });

  it("accepts a valid continuation page", () => {
    expect(
      schema.safeParse(page([
        summary(),
        summary("goal-b"),
      ], "goal-b")).success,
    ).toBe(true);
  });

  it("rejects duplicate resource identifiers", () => {
    expect(
      schema.safeParse(page([
        summary(),
        summary(),
      ])).success,
    ).toBe(false);
  });

  it("rejects a page exceeding the requested limit", () => {
    expect(
      schema.safeParse(page([
        summary(),
        summary("goal-b"),
        summary("goal-c"),
      ])).success,
    ).toBe(false);
  });

  it("rejects a continuation cursor on an empty page", () => {
    expect(
      schema.safeParse(
        page([], "goal-a"),
      ).success,
    ).toBe(false);
  });

  it("rejects a cursor pointing to an earlier item", () => {
    expect(
      schema.safeParse(page([
        summary(),
        summary("goal-b"),
      ], "goal-a")).success,
    ).toBe(false);
  });

  it("rejects an unrelated continuation cursor", () => {
    expect(
      schema.safeParse(
        page([summary()], "unrelated"),
      ).success,
    ).toBe(false);
  });

  it("rejects a continuation cursor that does not advance", () => {
    const nextSchema = responseSchema(
      "resource.listOwned",
      {
        ...discoveryInput,
        afterId: "goal-a",
      },
    );

    expect(
      nextSchema.safeParse(
        page([summary()], "goal-a"),
      ).success,
    ).toBe(false);
  });

  it("accepts an advancing continuation cursor", () => {
    const nextSchema = responseSchema(
      "resource.listOwned",
      {
        ...discoveryInput,
        limit: 1,
        afterId: "goal-a",
      },
    );

    expect(
      nextSchema.safeParse(
        page([summary("goal-b")], "goal-b"),
      ).success,
    ).toBe(true);
  });

  it("accepts an empty terminal page after pagination", () => {
    const nextSchema = responseSchema(
      "resource.listOwned",
      {
        ...discoveryInput,
        afterId: "goal-a",
      },
    );

    expect(
      nextSchema.safeParse(page([])).success,
    ).toBe(true);
  });

  it("enforces the normalized default limit of 25", () => {
    const defaultSchema = responseSchema(
      "resource.listOwned",
      discoveryInput,
    );

    const items = Array.from(
      { length: 26 },
      (_, index) => summary(
        `goal-${String(index).padStart(3, "0")}`,
      ),
    );

    expect(
      defaultSchema.safeParse(
        page(items.slice(0, 25)),
      ).success,
    ).toBe(true);

    expect(
      defaultSchema.safeParse(page(items)).success,
    ).toBe(false);
  });

  it.each([1, 10, 25, 50, 99, 100])(
    "enforces explicit page limit %s",
    (limit) => {
      const limitedSchema = responseSchema(
        "resource.listOwned",
        {
          ...discoveryInput,
          limit,
        },
      );

      const items = Array.from(
        { length: limit + 1 },
        (_, index) => summary(
          `goal-${String(index).padStart(3, "0")}`,
        ),
      );

      expect(
        limitedSchema.safeParse(
          page(items.slice(0, limit)),
        ).success,
      ).toBe(true);

      expect(
        limitedSchema.safeParse(page(items)).success,
      ).toBe(false);
    },
  );
});

describe("Contextual resource discovery privacy", () => {
  const schema = responseSchema(
    "resource.listOwned",
    discoveryInput,
  );

  it.each([
    "content",
    "privateNotes",
    "journalEntries",
    "progressHistory",
    "rawDocument",
    "permissions",
    "sharingGrants",
    "internalMetadata",
  ])(
    "rejects unexpected summary field %s",
    (field) => {
      expect(
        schema.safeParse(page([
          {
            ...summary(),
            [field]: "private-value",
          },
        ])).success,
      ).toBe(false);
    },
  );

  it.each([
    "collectionPath",
    "documentPath",
    "accessToken",
    "privateMetadata",
  ])(
    "rejects unexpected reference field %s",
    (field) => {
      const item = summary();

      expect(
        schema.safeParse(page([
          {
            ...item,
            reference: {
              ...item.reference,
              [field]: "private-value",
            },
          },
        ])).success,
      ).toBe(false);
    },
  );

  it.each([
    "totalCount",
    "ownerUserId",
    "rawDocuments",
    "hasMore",
  ])(
    "rejects unexpected page field %s",
    (field) => {
      expect(
        schema.safeParse({
          ...page(),
          [field]: true,
        }).success,
      ).toBe(false);
    },
  );

  it.each(Object.keys(summary()))(
    "requires summary field %s",
    (field) => {
      expect(
        schema.safeParse(page([
          {
            ...summary(),
            [field]: undefined,
          },
        ])).success,
      ).toBe(false);
    },
  );

  it.each(Object.keys(summary().reference))(
    "requires reference field %s",
    (field) => {
      const item = summary();

      expect(
        schema.safeParse(page([
          {
            ...item,
            reference: {
              ...item.reference,
              [field]: undefined,
            },
          },
        ])).success,
      ).toBe(false);
    },
  );

  it.each([null, [], "page", {}, true])(
    "rejects malformed discovery pages %j",
    (value) => {
      expect(
        schema.safeParse(value).success,
      ).toBe(false);
    },
  );
});

describe("Resource discovery request boundaries", () => {
  it.each([
    "resource.definitions",
    "resource.listOwned",
  ])(
    "rejects Journal requests for %s",
    (operation) => {
      const input =
        operation === "resource.definitions"
          ? { module: "journal" }
          : {
              module: "journal",
              resourceType: "entry",
            };

      expect(
        relationshipApiRequestSchema.safeParse({
          operation,
          input,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "ownerUserId",
    "actorUserId",
    "userId",
    "registry",
  ])(
    "rejects injected request field %s",
    (field) => {
      expect(
        relationshipApiRequestSchema.safeParse({
          operation: "resource.listOwned",
          input: {
            ...discoveryInput,
            [field]: "untrusted-value",
          },
        }).success,
      ).toBe(false);
    },
  );

  it.each([0, -1, 101, 1.5])(
    "rejects invalid discovery limit %s",
    (limit) => {
      expect(
        relationshipApiRequestSchema.safeParse({
          operation: "resource.listOwned",
          input: {
            ...discoveryInput,
            limit,
          },
        }).success,
      ).toBe(false);
    },
  );
});
