import { describe, expect, it } from "vitest";

import {
  createGoalFixture,
} from "@/features/relationship/testing/projectionFixtures";


import {
  sharedResourcePermissionsSchema,
  sharedResourceAccessSchema,
  sharedResourceListItemSchema,
  sharedResourceViewSchema,
  sharedResourcePageSchema,
  MAX_SHARED_RESOURCE_PAGE_ITEMS,
  createGetSharedResourceResponseSchema,
  createListSharedResourcesResponseSchema,
} from "./sharedResourceResponses";

function identifier(index = 1): string {
  return index.toString(16).padStart(64, "0");
}

function reference() {
  return {
    module: "goals",
    resourceType: "goal",
    resourceId: "goal-a",
    ownerUserId: "user-a",
  };
}

function permissions() {
  return {
    canView: true,
    canCollaborate: false,
    canManageSharing: false,
    capabilities: [],
  };
}

function access() {
  return {
    grantId: identifier(),
    connectionId: "connection-a",
    resource: reference(),
    grantRevision: 1,
    permissions: permissions(),
  };
}

function summary() {
  return {
    reference: reference(),
    title: "Learn geography",
    description: null,
    categoryId: null,
    categoryLabel: null,
    archived: false,
    updatedAt: "2026-12-29T12:00:00.000Z",
  };
}

function listItem() {
  return {
    ...access(),
    summary: summary(),
  };
}

function view() {
  return {
    ...listItem(),
    content: createGoalFixture(),
  };
}

describe("shared resource permissions", () => {
  it("accepts read-only access", () => {
    expect(
      sharedResourcePermissionsSchema.safeParse(
        permissions(),
      ).success,
    ).toBe(true);
  });

  it("accepts collaborative access", () => {
    expect(
      sharedResourcePermissionsSchema.safeParse({
        ...permissions(),
        canCollaborate: true,
        capabilities: ["progress.add"],
      }).success,
    ).toBe(true);
  });

  it("accepts multiple collaborative capabilities", () => {
    expect(
      sharedResourcePermissionsSchema.safeParse({
        ...permissions(),
        canCollaborate: true,
        capabilities: [
          "configuration.edit",
          "progress.add",
          "history.edit",
        ],
      }).success,
    ).toBe(true);
  });

  it.each([
    { canView: false },
    { canManageSharing: true },
    { canCollaborate: true },
    { capabilities: ["progress.add"] },
    { canView: "true" },
    { canCollaborate: 1 },
    { canManageSharing: null },
    { capabilities: null },
    { capabilities: undefined },
    { canDelete: true },
  ])("rejects invalid permissions: %j", (patch) => {
    expect(
      sharedResourcePermissionsSchema.safeParse({
        ...permissions(),
        ...patch,
      }).success,
    ).toBe(false);
  });

  it.each([
    ["progress.add", "progress.add"],
    [""],
    ["INVALID"],
    ["progress add"],
    ["progress/add"],
    [" progress.add"],
    ["progress.add "],
    ["a".repeat(101)],
    Array.from(
      { length: 51 },
      (_, index) => `capability-${index}`,
    ),
  ].map((capabilities) => ({ capabilities })))(
    "rejects invalid capability collections",
    ({ capabilities }) => {
      expect(
        sharedResourcePermissionsSchema.safeParse({
          ...permissions(),
          canCollaborate: true,
          capabilities,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "canView",
    "canCollaborate",
    "canManageSharing",
    "capabilities",
  ])("requires permission field %s", (field) => {
    const input = permissions();

    Reflect.deleteProperty(input, field);

    expect(
      sharedResourcePermissionsSchema.safeParse(input)
        .success,
    ).toBe(false);
  });
});

describe("shared resource access structure", () => {
  it("accepts valid access metadata", () => {
    expect(
      sharedResourceAccessSchema.safeParse(access())
        .success,
    ).toBe(true);
  });

  it("accepts the maximum safe grant revision", () => {
    expect(
      sharedResourceAccessSchema.safeParse({
        ...access(),
        grantRevision: Number.MAX_SAFE_INTEGER,
      }).success,
    ).toBe(true);
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    "1",
    null,
    undefined,
  ].map((grantRevision) => ({ grantRevision })))(
    "rejects invalid grant revisions",
    ({ grantRevision }) => {
      expect(
        sharedResourceAccessSchema.safeParse({
          ...access(),
          grantRevision,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "",
    "grant-a",
    "a".repeat(63),
    "a".repeat(65),
    "A".repeat(64),
    "g".repeat(64),
    null,
    undefined,
  ].map((grantId) => ({ grantId })))(
    "rejects invalid grant identifiers",
    ({ grantId }) => {
      expect(
        sharedResourceAccessSchema.safeParse({
          ...access(),
          grantId,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "",
    "/connection",
    ".",
    "..",
    null,
    undefined,
  ].map((connectionId) => ({ connectionId })))(
    "rejects invalid connection identifiers",
    ({ connectionId }) => {
      expect(
        sharedResourceAccessSchema.safeParse({
          ...access(),
          connectionId,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "grantId",
    "connectionId",
    "resource",
    "grantRevision",
    "permissions",
  ])("requires access field %s", (field) => {
    const input = access();

    Reflect.deleteProperty(input, field);

    expect(
      sharedResourceAccessSchema.safeParse(input)
        .success,
    ).toBe(false);
  });

  it("rejects unexpected access metadata", () => {
    expect(
      sharedResourceAccessSchema.safeParse({
        ...access(),
        ownerPrivateNotes: "Private",
      }).success,
    ).toBe(false);
  });

  it("rejects Journal resource references", () => {
    expect(
      sharedResourceAccessSchema.safeParse({
        ...access(),
        resource: {
          ...reference(),
          module: "journal",
          resourceType: "entry",
        },
      }).success,
    ).toBe(false);
  });
});

describe("shared resource summary consistency", () => {
  it("accepts a matching resource summary", () => {
    expect(
      sharedResourceListItemSchema.safeParse(
        listItem(),
      ).success,
    ).toBe(true);
  });

  it.each([
    { module: "growth" },
    { resourceType: "milestone" },
    { resourceId: "goal-b" },
    { ownerUserId: "user-b" },
  ])("rejects mismatched summary reference: %j", (patch) => {
    const input = {
      ...listItem(),
      summary: {
        ...summary(),
        reference: {
          ...reference(),
          ...patch,
        },
      },
    };

    expect(
      sharedResourceListItemSchema.safeParse(input)
        .success,
    ).toBe(false);

    expect(
      sharedResourceViewSchema.safeParse({
        ...input,
        content: createGoalFixture(),
      }).success,
    ).toBe(false);
  });

  it("rejects archived list resources", () => {
    expect(
      sharedResourceListItemSchema.safeParse({
        ...listItem(),
        summary: {
          ...summary(),
          archived: true,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects archived individual resources", () => {
    expect(
      sharedResourceViewSchema.safeParse({
        ...view(),
        summary: {
          ...summary(),
          archived: true,
        },
      }).success,
    ).toBe(false);
  });

  it("accepts nullable summary metadata", () => {
    expect(
      sharedResourceListItemSchema.safeParse({
        ...listItem(),
        summary: {
          ...summary(),
          updatedAt: null,
        },
      }).success,
    ).toBe(true);
  });

  it("rejects missing summaries", () => {
    expect(
      sharedResourceListItemSchema.safeParse(access())
        .success,
    ).toBe(false);
  });

  it("rejects unexpected summary fields", () => {
    expect(
      sharedResourceListItemSchema.safeParse({
        ...listItem(),
        summary: {
          ...summary(),
          privateNotes: "Private",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects content inside list items", () => {
    expect(
      sharedResourceListItemSchema.safeParse(view())
        .success,
    ).toBe(false);
  });
});

describe("individual shared resource responses", () => {
  it("accepts valid individual content", () => {
    expect(
      sharedResourceViewSchema.safeParse(view())
        .success,
    ).toBe(true);
  });

  it("rejects empty resource projections", () => {
    expect(
      sharedResourceViewSchema.safeParse({
        ...view(),
        content: {},
      }).success,
    ).toBe(false);
  });

  it("requires individual content", () => {
    expect(
      sharedResourceViewSchema.safeParse(listItem())
        .success,
    ).toBe(false);
  });

  it.each([
    null,
    undefined,
    [],
    "content",
    42,
    { value: undefined },
    { value: Infinity },
  ].map((content) => ({ content })))(
    "rejects invalid individual content",
    ({ content }) => {
      expect(
        sharedResourceViewSchema.safeParse({
          ...view(),
          content,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects unsafe nested content", () => {
    expect(
      sharedResourceViewSchema.safeParse({
        ...view(),
        content: JSON.parse(
          '{"nested":{"__proto__":true}}',
        ),
      }).success,
    ).toBe(false);
  });

  it("rejects circular content safely", () => {
    const content: Record<string, unknown> = {};

    content.self = content;

    expect(
      sharedResourceViewSchema.safeParse({
        ...view(),
        content,
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected response metadata", () => {
    expect(
      sharedResourceViewSchema.safeParse({
        ...view(),
        rawDocument: {},
      }).success,
    ).toBe(false);
  });

  it("enforces permission consistency", () => {
    expect(
      sharedResourceViewSchema.safeParse({
        ...view(),
        permissions: {
          ...permissions(),
          canCollaborate: true,
        },
      }).success,
    ).toBe(false);
  });
});

describe("shared resource page structure", () => {
  it("accepts a terminal page", () => {
    expect(
      sharedResourcePageSchema.safeParse({
        items: [listItem()],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("accepts an empty terminal page", () => {
    expect(
      sharedResourcePageSchema.safeParse({
        items: [],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("accepts an empty nonterminal page", () => {
    expect(
      sharedResourcePageSchema.safeParse({
        items: [],
        nextCursor: identifier(10),
      }).success,
    ).toBe(true);
  });

  it("accepts a partial nonterminal page", () => {
    expect(
      sharedResourcePageSchema.safeParse({
        items: [listItem()],
        nextCursor: identifier(10),
      }).success,
    ).toBe(true);
  });

  it("accepts the maximum page size", () => {
    expect(
      sharedResourcePageSchema.safeParse({
        items: Array.from(
          { length: MAX_SHARED_RESOURCE_PAGE_ITEMS },
          (_, index) => ({
            ...listItem(),
            grantId: identifier(index + 1),
          }),
        ),
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("rejects oversized pages", () => {
    expect(
      sharedResourcePageSchema.safeParse({
        items: Array.from(
          { length: MAX_SHARED_RESOURCE_PAGE_ITEMS + 1 },
          (_, index) => ({
            ...listItem(),
            grantId: identifier(index + 1),
          }),
        ),
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects malformed pagination cursors", () => {
    expect(
      sharedResourcePageSchema.safeParse({
        items: [],
        nextCursor: "invalid-cursor",
      }).success,
    ).toBe(false);
  });

  it("requires pagination cursor metadata", () => {
    expect(
      sharedResourcePageSchema.safeParse({
        items: [],
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected page fields", () => {
    expect(
      sharedResourcePageSchema.safeParse({
        items: [],
        nextCursor: null,
        totalPrivateResources: 100,
      }).success,
    ).toBe(false);
  });

  it("rejects pages containing individual content", () => {
    expect(
      sharedResourcePageSchema.safeParse({
        items: [view()],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects pages containing archived resources", () => {
    expect(
      sharedResourcePageSchema.safeParse({
        items: [
          {
            ...listItem(),
            summary: {
              ...summary(),
              archived: true,
            },
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });
});

describe("request-aware individual shared resources", () => {
  it("accepts the requested shared resource", () => {
    const schema =
      createGetSharedResourceResponseSchema(
        { grantId: identifier() },
        "user-b",
      );

    expect(schema.safeParse(view()).success)
      .toBe(true);
  });

  it("rejects a different grant identifier", () => {
    const schema =
      createGetSharedResourceResponseSchema(
        { grantId: identifier(2) },
        "user-b",
      );

    expect(schema.safeParse(view()).success)
      .toBe(false);
  });

  it("rejects resources owned by the recipient", () => {
    const schema =
      createGetSharedResourceResponseSchema(
        { grantId: identifier() },
        "user-a",
      );

    expect(schema.safeParse(view()).success)
      .toBe(false);
  });

  it("accepts valid collaborative retrieval", () => {
    const schema =
      createGetSharedResourceResponseSchema(
        { grantId: identifier() },
        "user-b",
      );

    expect(
      schema.safeParse({
        ...view(),
        permissions: {
          ...permissions(),
          canCollaborate: true,
          capabilities: ["progress.add"],
        },
      }).success,
    ).toBe(true);
  });

  it("retains structural validation", () => {
    const schema =
      createGetSharedResourceResponseSchema(
        { grantId: identifier() },
        "user-b",
      );

    expect(
      schema.safeParse({
        ...view(),
        grantRevision: 0,
      }).success,
    ).toBe(false);
  });

  it("retains content integrity validation", () => {
    const schema =
      createGetSharedResourceResponseSchema(
        { grantId: identifier() },
        "user-b",
      );

    expect(
      schema.safeParse({
        ...view(),
        content: { invalid: undefined },
      }).success,
    ).toBe(false);
  });

  it("retains summary reference validation", () => {
    const schema =
      createGetSharedResourceResponseSchema(
        { grantId: identifier() },
        "user-b",
      );

    expect(
      schema.safeParse({
        ...view(),
        summary: {
          ...summary(),
          reference: {
            ...reference(),
            ownerUserId: "user-c",
          },
        },
      }).success,
    ).toBe(false);
  });

  it("retains archived resource protection", () => {
    const schema =
      createGetSharedResourceResponseSchema(
        { grantId: identifier() },
        "user-b",
      );

    expect(
      schema.safeParse({
        ...view(),
        summary: {
          ...summary(),
          archived: true,
        },
      }).success,
    ).toBe(false);
  });

  it.each([
    "",
    ".",
    "..",
    "/user-b",
  ])("rejects invalid recipient identifier %s", (recipient) => {
    expect(() =>
      createGetSharedResourceResponseSchema(
        { grantId: identifier() },
        recipient,
      ),
    ).toThrow();
  });

  it("rejects invalid retrieval requests", () => {
    expect(() =>
      createGetSharedResourceResponseSchema(
        { grantId: "" },
        "user-b",
      ),
    ).toThrow();
  });
});

describe("request-aware shared resource listings", () => {
  function page(items = [listItem()]) {
    return {
      items,
      nextCursor: null,
    };
  }

  it("accepts an unfiltered listing", () => {
    const schema =
      createListSharedResourcesResponseSchema(
        {},
        "user-b",
      );

    expect(schema.safeParse(page()).success)
      .toBe(true);
  });

  it("accepts matching connection filters", () => {
    const schema =
      createListSharedResourcesResponseSchema(
        { connectionId: "connection-a" },
        "user-b",
      );

    expect(schema.safeParse(page()).success)
      .toBe(true);
  });

  it("rejects mismatched connection filters", () => {
    const schema =
      createListSharedResourcesResponseSchema(
        { connectionId: "connection-b" },
        "user-b",
      );

    expect(schema.safeParse(page()).success)
      .toBe(false);
  });

  it("accepts matching module filters", () => {
    const schema =
      createListSharedResourcesResponseSchema(
        { module: "goals" },
        "user-b",
      );

    expect(schema.safeParse(page()).success)
      .toBe(true);
  });

  it("rejects mismatched module filters", () => {
    const schema =
      createListSharedResourcesResponseSchema(
        { module: "growth" },
        "user-b",
      );

    expect(schema.safeParse(page()).success)
      .toBe(false);
  });

  it("accepts matching resource type filters", () => {
    const schema =
      createListSharedResourcesResponseSchema(
        {
          module: "goals",
          resourceType: "goal",
        },
        "user-b",
      );

    expect(schema.safeParse(page()).success)
      .toBe(true);
  });

  it("rejects mismatched resource type filters", () => {
    const schema =
      createListSharedResourcesResponseSchema(
        {
          module: "goals",
          resourceType: "milestone",
        },
        "user-b",
      );

    expect(schema.safeParse(page()).success)
      .toBe(false);
  });

  it("accepts combined matching filters", () => {
    const schema =
      createListSharedResourcesResponseSchema(
        {
          connectionId: "connection-a",
          module: "goals",
          resourceType: "goal",
          limit: 1,
        },
        "user-b",
      );

    expect(schema.safeParse(page()).success)
      .toBe(true);
  });

  it("rejects resources owned by the recipient", () => {
    const schema =
      createListSharedResourcesResponseSchema(
        {},
        "user-a",
      );

    expect(schema.safeParse(page()).success)
      .toBe(false);
  });

  it("accepts resources from different owners", () => {
    const secondReference = {
      ...reference(),
      ownerUserId: "user-c",
    };

    const schema =
      createListSharedResourcesResponseSchema(
        {},
        "user-b",
      );

    expect(
      schema.safeParse(
        page([
          listItem(),
          {
            ...listItem(),
            grantId: identifier(2),
            connectionId: "connection-b",
            resource: secondReference,
            summary: {
              ...summary(),
              reference: secondReference,
            },
          },
        ]),
      ).success,
    ).toBe(true);
  });

  it("accepts resources from different modules", () => {
    const secondReference = {
      ...reference(),
      module: "growth",
      resourceType: "skill",
      resourceId: "skill-a",
    };

    const schema =
      createListSharedResourcesResponseSchema(
        {},
        "user-b",
      );

    expect(
      schema.safeParse(
        page([
          listItem(),
          {
            ...listItem(),
            grantId: identifier(2),
            resource: secondReference,
            summary: {
              ...summary(),
              reference: secondReference,
            },
          },
        ]),
      ).success,
    ).toBe(true);
  });

  it("rejects one self-owned resource in a mixed page", () => {
    const secondReference = {
      ...reference(),
      ownerUserId: "user-b",
    };

    const schema =
      createListSharedResourcesResponseSchema(
        {},
        "user-b",
      );

    expect(
      schema.safeParse(
        page([
          listItem(),
          {
            ...listItem(),
            grantId: identifier(2),
            resource: secondReference,
            summary: {
              ...summary(),
              reference: secondReference,
            },
          },
        ]),
      ).success,
    ).toBe(false);
  });

  it("accepts the requested page limit", () => {
    const schema =
      createListSharedResourcesResponseSchema(
        { limit: 2 },
        "user-b",
      );

    expect(
      schema.safeParse(
        page([
          listItem(),
          {
            ...listItem(),
            grantId: identifier(2),
          },
        ]),
      ).success,
    ).toBe(true);
  });

  it("rejects pages exceeding the requested limit", () => {
    const schema =
      createListSharedResourcesResponseSchema(
        { limit: 1 },
        "user-b",
      );

    expect(
      schema.safeParse(
        page([
          listItem(),
          {
            ...listItem(),
            grantId: identifier(2),
          },
        ]),
      ).success,
    ).toBe(false);
  });

  it("enforces the default page limit of 25", () => {
    const schema =
      createListSharedResourcesResponseSchema(
        {},
        "user-b",
      );

    const items = Array.from(
      { length: 26 },
      (_, index) => ({
        ...listItem(),
        grantId: identifier(index + 1),
      }),
    );

    expect(
      schema.safeParse(page(items.slice(0, 25)))
        .success,
    ).toBe(true);

    expect(
      schema.safeParse(page(items)).success,
    ).toBe(false);
  });

  it("accepts an empty terminal page", () => {
    const schema =
      createListSharedResourcesResponseSchema(
        {},
        "user-b",
      );

    expect(
      schema.safeParse(page([])).success,
    ).toBe(true);
  });

  it("accepts an empty nonterminal page", () => {
    const schema =
      createListSharedResourcesResponseSchema(
        { limit: 10 },
        "user-b",
      );

    expect(
      schema.safeParse({
        items: [],
        nextCursor: identifier(10),
      }).success,
    ).toBe(true);
  });

  it("accepts a partial nonterminal page", () => {
    const schema =
      createListSharedResourcesResponseSchema(
        { limit: 10 },
        "user-b",
      );

    expect(
      schema.safeParse({
        items: [listItem()],
        nextCursor: identifier(10),
      }).success,
    ).toBe(true);
  });

  it("retains strict list item validation", () => {
    const schema =
      createListSharedResourcesResponseSchema(
        {},
        "user-b",
      );

    expect(
      schema.safeParse({
        items: [view()],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it.each([
    0,
    -1,
    51,
    1.5,
  ])("rejects invalid request limit %s", (limit) => {
    expect(() =>
      createListSharedResourcesResponseSchema(
        { limit },
        "user-b",
      ),
    ).toThrow();
  });

  it("rejects resource type filters without a module", () => {
    expect(() =>
      createListSharedResourcesResponseSchema(
        { resourceType: "goal" },
        "user-b",
      ),
    ).toThrow();
  });

  it("rejects invalid recipient identifiers", () => {
    expect(() =>
      createListSharedResourcesResponseSchema(
        {},
        "",
      ),
    ).toThrow();
  });
});

describe("shared resource pagination integrity", () => {
  function item(index: number) {
    return {
      ...listItem(),
      grantId: identifier(index),
    };
  }

  function page(
    identifiers: number[],
    cursor: number | null = null,
  ) {
    return {
      items: identifiers.map(item),
      nextCursor:
        cursor === null
          ? null
          : identifier(cursor),
    };
  }

  describe("grant ordering and uniqueness", () => {
    it("accepts ascending grant identifiers", () => {
      expect(
        sharedResourcePageSchema.safeParse(
          page([1, 2, 3]),
        ).success,
      ).toBe(true);
    });

    it("accepts nonconsecutive grant identifiers", () => {
      expect(
        sharedResourcePageSchema.safeParse(
          page([1, 10, 100]),
        ).success,
      ).toBe(true);
    });

    it("rejects duplicate grant identifiers", () => {
      expect(
        sharedResourcePageSchema.safeParse(
          page([1, 1]),
        ).success,
      ).toBe(false);
    });

    it("rejects nonadjacent duplicate identifiers", () => {
      expect(
        sharedResourcePageSchema.safeParse(
          page([1, 2, 1]),
        ).success,
      ).toBe(false);
    });

    it("rejects descending grant identifiers", () => {
      expect(
        sharedResourcePageSchema.safeParse(
          page([3, 2, 1]),
        ).success,
      ).toBe(false);
    });

    it("rejects partially unordered pages", () => {
      expect(
        sharedResourcePageSchema.safeParse(
          page([1, 3, 2]),
        ).success,
      ).toBe(false);
    });

    it("accepts hexadecimal identifier ordering", () => {
      expect(
        sharedResourcePageSchema.safeParse(
          page([9, 10, 15, 16, 255, 256]),
        ).success,
      ).toBe(true);
    });

    it("accepts the same resource under distinct grants", () => {
      expect(
        sharedResourcePageSchema.safeParse({
          items: [
            item(1),
            {
              ...item(2),
              connectionId: "connection-b",
            },
          ],
          nextCursor: null,
        }).success,
      ).toBe(true);
    });

    it("rejects duplicate grants across connections", () => {
      expect(
        sharedResourcePageSchema.safeParse({
          items: [
            item(1),
            {
              ...item(1),
              connectionId: "connection-b",
            },
          ],
          nextCursor: null,
        }).success,
      ).toBe(false);
    });
  });

  describe("response cursor consistency", () => {
    it("accepts a cursor matching the last grant", () => {
      expect(
        sharedResourcePageSchema.safeParse(
          page([1, 2, 3], 3),
        ).success,
      ).toBe(true);
    });

    it("accepts a cursor beyond the last grant", () => {
      expect(
        sharedResourcePageSchema.safeParse(
          page([1, 2, 3], 10),
        ).success,
      ).toBe(true);
    });

    it("rejects a cursor preceding the last grant", () => {
      expect(
        sharedResourcePageSchema.safeParse(
          page([1, 2, 3], 2),
        ).success,
      ).toBe(false);
    });

    it("rejects a cursor preceding every returned grant", () => {
      expect(
        sharedResourcePageSchema.safeParse(
          page([5, 6, 7], 1),
        ).success,
      ).toBe(false);
    });

    it("accepts an empty page with a scan cursor", () => {
      expect(
        sharedResourcePageSchema.safeParse(
          page([], 10),
        ).success,
      ).toBe(true);
    });

    it("accepts an empty terminal page", () => {
      expect(
        sharedResourcePageSchema.safeParse(
          page([]),
        ).success,
      ).toBe(true);
    });

    it("accepts a populated terminal page", () => {
      expect(
        sharedResourcePageSchema.safeParse(
          page([1, 2, 3]),
        ).success,
      ).toBe(true);
    });
  });

  describe("request-relative pagination", () => {
    function schema(
      after: number,
      limit = 10,
    ) {
      return createListSharedResourcesResponseSchema(
        {
          afterId: identifier(after),
          limit,
        },
        "user-b",
      );
    }

    it("accepts grants beyond the requested cursor", () => {
      expect(
        schema(5).safeParse(
          page([6, 7, 8]),
        ).success,
      ).toBe(true);
    });

    it("rejects a grant equal to the requested cursor", () => {
      expect(
        schema(5).safeParse(
          page([5, 6, 7]),
        ).success,
      ).toBe(false);
    });

    it("rejects a grant before the requested cursor", () => {
      expect(
        schema(5).safeParse(
          page([4, 6, 7]),
        ).success,
      ).toBe(false);
    });

    it("rejects entirely stale pages", () => {
      expect(
        schema(5).safeParse(
          page([1, 2, 3]),
        ).success,
      ).toBe(false);
    });

    it("accepts an advancing empty page", () => {
      expect(
        schema(5).safeParse(
          page([], 10),
        ).success,
      ).toBe(true);
    });

    it("rejects a repeated empty page cursor", () => {
      expect(
        schema(5).safeParse(
          page([], 5),
        ).success,
      ).toBe(false);
    });

    it("rejects a backwards empty page cursor", () => {
      expect(
        schema(5).safeParse(
          page([], 4),
        ).success,
      ).toBe(false);
    });

    it("accepts an empty terminal page after a cursor", () => {
      expect(
        schema(5).safeParse(
          page([]),
        ).success,
      ).toBe(true);
    });

    it("accepts a partial page with an advanced scan cursor", () => {
      expect(
        schema(5).safeParse(
          page([6, 7], 20),
        ).success,
      ).toBe(true);
    });

    it("accepts a partial page ending at its last grant", () => {
      expect(
        schema(5).safeParse(
          page([6, 7], 7),
        ).success,
      ).toBe(true);
    });

    it("rejects a partial page cursor behind its last grant", () => {
      expect(
        schema(5).safeParse(
          page([6, 7], 6),
        ).success,
      ).toBe(false);
    });

    it("accepts a full nonterminal page ending at its last grant", () => {
      expect(
        schema(5, 2).safeParse(
          page([6, 7], 7),
        ).success,
      ).toBe(true);
    });

    it("rejects a full page cursor beyond its last grant", () => {
      expect(
        schema(5, 2).safeParse(
          page([6, 7], 10),
        ).success,
      ).toBe(false);
    });

    it("rejects a full page cursor before its last grant", () => {
      expect(
        schema(5, 2).safeParse(
          page([6, 7], 6),
        ).success,
      ).toBe(false);
    });

    it("accepts a full terminal page", () => {
      expect(
        schema(5, 2).safeParse(
          page([6, 7]),
        ).success,
      ).toBe(true);
    });

    it("rejects a page exceeding the requested limit", () => {
      expect(
        schema(5, 2).safeParse(
          page([6, 7, 8]),
        ).success,
      ).toBe(false);
    });

    it("enforces pagination integrity without an initial cursor", () => {
      const firstPageSchema =
        createListSharedResourcesResponseSchema(
          { limit: 2 },
          "user-b",
        );

      expect(
        firstPageSchema.safeParse(
          page([1, 2], 2),
        ).success,
      ).toBe(true);

      expect(
        firstPageSchema.safeParse(
          page([1, 2], 3),
        ).success,
      ).toBe(false);
    });

    it("supports generic valid request cursors", () => {
      const requestSchema =
        createListSharedResourcesResponseSchema(
          {
            afterId: "0",
            limit: 10,
          },
          "user-b",
        );

      expect(
        requestSchema.safeParse(
          page([1, 2], 10),
        ).success,
      ).toBe(true);
    });

    it("rejects invalid request cursor identifiers", () => {
      expect(() =>
        createListSharedResourcesResponseSchema(
          { afterId: "/invalid" },
          "user-b",
        ),
      ).toThrow();
    });
  });

  describe("multi-page scan progression", () => {
    it("supports consecutive empty and partial pages", () => {
      const firstSchema =
        createListSharedResourcesResponseSchema(
          { limit: 3 },
          "user-b",
        );

      const first = firstSchema.parse(
        page([1], 10),
      );

      expect(first.nextCursor).toBe(identifier(10));

      const secondSchema =
        createListSharedResourcesResponseSchema(
          {
            limit: 3,
            afterId: first.nextCursor!,
          },
          "user-b",
        );

      const second = secondSchema.parse(
        page([], 20),
      );

      expect(second.nextCursor).toBe(identifier(20));

      const thirdSchema =
        createListSharedResourcesResponseSchema(
          {
            limit: 3,
            afterId: second.nextCursor!,
          },
          "user-b",
        );

      const third = thirdSchema.parse(
        page([21, 22, 23], 23),
      );

      const finalSchema =
        createListSharedResourcesResponseSchema(
          {
            limit: 3,
            afterId: third.nextCursor!,
          },
          "user-b",
        );

      const final = finalSchema.parse(
        page([24]),
      );

      expect(final.nextCursor).toBeNull();

      const grants = [
        ...first.items,
        ...second.items,
        ...third.items,
        ...final.items,
      ].map((entry) => entry.grantId);

      expect(grants).toEqual(
        [1, 21, 22, 23, 24].map(identifier),
      );
    });

    it("rejects overlapping grants on subsequent pages", () => {
      const firstSchema =
        createListSharedResourcesResponseSchema(
          { limit: 2 },
          "user-b",
        );

      const first = firstSchema.parse(
        page([1, 2], 2),
      );

      const secondSchema =
        createListSharedResourcesResponseSchema(
          {
            limit: 2,
            afterId: first.nextCursor!,
          },
          "user-b",
        );

      expect(
        secondSchema.safeParse(
          page([2, 3], 3),
        ).success,
      ).toBe(false);
    });
  });
});
