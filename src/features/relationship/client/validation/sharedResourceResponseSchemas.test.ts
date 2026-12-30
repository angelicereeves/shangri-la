import { describe, expect, it } from "vitest";

import {
  createGoalFixture,
} from "@/features/relationship/testing/projectionFixtures";


import {
  relationshipApiRequestSchema,
} from "@/lib/validation/relationship/api";

import {
  getRelationshipContextualResponseSchema,
} from "../relationshipContextualResponseRegistry";

import type {
  RelationshipOperationInput,
  RelationshipParsedOperationInput,
} from "../relationshipResponseRegistry";

type SharedResourceOperation =
  | "sharedResource.get"
  | "sharedResource.list";

const owner = "user-a";
const recipient = "user-b";

function identifier(index = 1): string {
  return index.toString(16).padStart(64, "0");
}

function reference() {
  return {
    module: "goals",
    resourceType: "goal",
    resourceId: "goal-a",
    ownerUserId: owner,
  };
}

function permissions() {
  return {
    canView: true,
    canCollaborate: false,
    canManageSharing: false,
    capabilities: [] as string[],
  };
}

function item(index = 1) {
  return {
    grantId: identifier(index),
    connectionId: "connection-a",
    resource: reference(),
    grantRevision: 1,
    permissions: permissions(),
    summary: {
      reference: reference(),
      title: "Learn geography",
      description: null,
      categoryId: null,
      categoryLabel: null,
      archived: false,
      updatedAt: "2026-12-29T12:00:00.000Z",
    },
  };
}

function view(index = 1) {
  return {
    ...item(index),
    content: createGoalFixture(),
  };
}

function page(
  identifiers: number[] = [],
  cursor: number | null = null,
) {
  return {
    items: identifiers.map(item),
    nextCursor:
      cursor === null ? null : identifier(cursor),
  };
}

function responseSchema<
  Operation extends SharedResourceOperation,
>(
  operation: Operation,
  input: RelationshipOperationInput<Operation>,
  actorUserId = recipient,
) {
  const request = relationshipApiRequestSchema.parse({
    operation,
    input,
  });

  return getRelationshipContextualResponseSchema(
    operation,
    request.input as RelationshipParsedOperationInput<Operation>,
    actorUserId,
  );
}

function retrievalSchema(
  grantId = identifier(),
  actorUserId = recipient,
) {
  return responseSchema(
    "sharedResource.get",
    { grantId },
    actorUserId,
  );
}

describe("contextual shared resource retrieval", () => {
  it("accepts the requested shared resource", () => {
    expect(
      retrievalSchema().parse(view()),
    ).toEqual(view());
  });

  it("rejects a different grant", () => {
    expect(
      retrievalSchema().safeParse(view(2)).success,
    ).toBe(false);
  });

  it("rejects a self-owned resource", () => {
    expect(
      retrievalSchema(
        identifier(),
        owner,
      ).safeParse(view()).success,
    ).toBe(false);
  });

  it("accepts collaborative access", () => {
    expect(
      retrievalSchema().safeParse({
        ...view(),
        permissions: {
          ...permissions(),
          canCollaborate: true,
          capabilities: ["progress.add"],
        },
      }).success,
    ).toBe(true);
  });

  it("accepts a historical grant revision", () => {
    expect(
      retrievalSchema().safeParse({
        ...view(),
        grantRevision: 20,
      }).success,
    ).toBe(true);
  });

  it("rejects invalid grant revisions", () => {
    expect(
      retrievalSchema().safeParse({
        ...view(),
        grantRevision: 0,
      }).success,
    ).toBe(false);
  });

  it.each([
    { canView: false },
    { canManageSharing: true },
    { canCollaborate: true },
    { capabilities: ["progress.add"] },
    {
      canCollaborate: true,
      capabilities: ["progress.add", "progress.add"],
    },
    { canDelete: true },
  ])("rejects invalid permissions: %j", (patch) => {
    expect(
      retrievalSchema().safeParse({
        ...view(),
        permissions: {
          ...permissions(),
          ...patch,
        },
      }).success,
    ).toBe(false);
  });

  it.each([
    { module: "growth" },
    { resourceType: "milestone" },
    { resourceId: "goal-b" },
    { ownerUserId: "user-c" },
  ])("rejects mismatched summary references: %j", (patch) => {
    expect(
      retrievalSchema().safeParse({
        ...view(),
        summary: {
          ...view().summary,
          reference: {
            ...reference(),
            ...patch,
          },
        },
      }).success,
    ).toBe(false);
  });

  it("rejects archived resources", () => {
    expect(
      retrievalSchema().safeParse({
        ...view(),
        summary: {
          ...view().summary,
          archived: true,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects Journal references", () => {
    const journalReference = {
      ...reference(),
      module: "journal",
      resourceType: "entry",
    };

    expect(
      retrievalSchema().safeParse({
        ...view(),
        resource: journalReference,
        summary: {
          ...view().summary,
          reference: journalReference,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected access metadata", () => {
    expect(
      retrievalSchema().safeParse({
        ...view(),
        rawDocument: {},
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected summary metadata", () => {
    expect(
      retrievalSchema().safeParse({
        ...view(),
        summary: {
          ...view().summary,
          privateNotes: "Private",
        },
      }).success,
    ).toBe(false);
  });

  it("requires content for individual retrieval", () => {
    expect(
      retrievalSchema().safeParse(item()).success,
    ).toBe(false);
  });

  it.each([
    null,
    undefined,
    [],
    "invalid",
    { value: undefined },
    { value: Infinity },
    { value: NaN },
  ].map((content) => ({ content })))(
    "rejects invalid serialized content",
    ({ content }) => {
      expect(
        retrievalSchema().safeParse({
          ...view(),
          content,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "__proto__",
    "prototype",
    "constructor",
  ])("rejects unsafe nested key %s", (key) => {
    expect(
      retrievalSchema().safeParse({
        ...view(),
        content: JSON.parse(
          `{"nested":{"${key}":true}}`,
        ),
      }).success,
    ).toBe(false);
  });

  it("rejects circular content safely", () => {
    const content: Record<string, unknown> = {};
    content.self = content;

    expect(
      retrievalSchema().safeParse({
        ...view(),
        content,
      }).success,
    ).toBe(false);
  });

  it("returns an independent validated content copy", () => {
    const input = view();
    const result = retrievalSchema().parse(input);

    expect(result.content).toEqual(input.content);
    expect(result.content).not.toBe(input.content);
  });

  it("does not retain validation state between requests", () => {
    expect(
      retrievalSchema().safeParse(view(2)).success,
    ).toBe(false);

    expect(
      retrievalSchema(identifier(2))
        .safeParse(view(2)).success,
    ).toBe(true);

    expect(
      retrievalSchema().safeParse(view()).success,
    ).toBe(true);
  });
});

describe("contextual shared resource listings", () => {
  it("accepts an unfiltered listing", () => {
    expect(
      responseSchema(
        "sharedResource.list",
        {},
      ).parse(page([1, 2])),
    ).toEqual(page([1, 2]));
  });

  it("accepts matching combined filters", () => {
    expect(
      responseSchema("sharedResource.list", {
        connectionId: "connection-a",
        module: "goals",
        resourceType: "goal",
        limit: 2,
      }).safeParse(page([1, 2])).success,
    ).toBe(true);
  });

  it("rejects mismatched connection filters", () => {
    expect(
      responseSchema("sharedResource.list", {
        connectionId: "connection-b",
      }).safeParse(page([1])).success,
    ).toBe(false);
  });

  it("rejects mismatched module filters", () => {
    expect(
      responseSchema("sharedResource.list", {
        module: "growth",
      }).safeParse(page([1])).success,
    ).toBe(false);
  });

  it("rejects mismatched resource type filters", () => {
    expect(
      responseSchema("sharedResource.list", {
        module: "goals",
        resourceType: "milestone",
      }).safeParse(page([1])).success,
    ).toBe(false);
  });

  it("rejects self-owned resources", () => {
    expect(
      responseSchema(
        "sharedResource.list",
        {},
        owner,
      ).safeParse(page([1])).success,
    ).toBe(false);
  });

  it("rejects one self-owned resource in a mixed page", () => {
    const selfReference = {
      ...reference(),
      ownerUserId: recipient,
    };

    expect(
      responseSchema(
        "sharedResource.list",
        {},
      ).safeParse({
        items: [
          item(1),
          {
            ...item(2),
            resource: selfReference,
            summary: {
              ...item(2).summary,
              reference: selfReference,
            },
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("accepts resources from different owners", () => {
    const otherReference = {
      ...reference(),
      ownerUserId: "user-c",
    };

    expect(
      responseSchema(
        "sharedResource.list",
        {},
      ).safeParse({
        items: [
          item(1),
          {
            ...item(2),
            connectionId: "connection-b",
            resource: otherReference,
            summary: {
              ...item(2).summary,
              reference: otherReference,
            },
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("accepts resources from different modules", () => {
    const skillReference = {
      ...reference(),
      module: "growth",
      resourceType: "skill",
      resourceId: "skill-a",
    };

    expect(
      responseSchema(
        "sharedResource.list",
        {},
      ).safeParse({
        items: [
          item(1),
          {
            ...item(2),
            resource: skillReference,
            summary: {
              ...item(2).summary,
              reference: skillReference,
            },
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("enforces the default limit of 25", () => {
    const schema = responseSchema(
      "sharedResource.list",
      {},
    );

    const identifiers = Array.from(
      { length: 26 },
      (_, index) => index + 1,
    );

    expect(
      schema.safeParse(
        page(identifiers.slice(0, 25)),
      ).success,
    ).toBe(true);

    expect(
      schema.safeParse(page(identifiers)).success,
    ).toBe(false);
  });

  it("rejects exceeding an explicit limit", () => {
    expect(
      responseSchema("sharedResource.list", {
        limit: 1,
      }).safeParse(page([1, 2])).success,
    ).toBe(false);
  });

  it("rejects content in summary-only list items", () => {
    expect(
      responseSchema(
        "sharedResource.list",
        {},
      ).safeParse({
        items: [view()],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected page metadata", () => {
    expect(
      responseSchema(
        "sharedResource.list",
        {},
      ).safeParse({
        ...page([1]),
        totalPrivateResources: 100,
      }).success,
    ).toBe(false);
  });

  it("rejects archived resources in listings", () => {
    expect(
      responseSchema(
        "sharedResource.list",
        {},
      ).safeParse({
        items: [{
          ...item(),
          summary: {
            ...item().summary,
            archived: true,
          },
        }],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });
});

describe("contextual shared resource pagination", () => {
  function schema(afterId = 5, limit = 3) {
    return responseSchema("sharedResource.list", {
      afterId: identifier(afterId),
      limit,
    });
  }

  it.each([
    { identifiers: [], cursor: null },
    { identifiers: [], cursor: 10 },
    { identifiers: [6], cursor: 10 },
    { identifiers: [6, 7], cursor: 20 },
    { identifiers: [6, 7], cursor: 7 },
    { identifiers: [6, 7, 8], cursor: 8 },
    { identifiers: [6, 7, 8], cursor: null },
  ])("accepts legitimate page: %j", ({
    identifiers,
    cursor,
  }) => {
    expect(
      schema().safeParse(
        page(identifiers, cursor),
      ).success,
    ).toBe(true);
  });

  it.each([
    { identifiers: [], cursor: 5 },
    { identifiers: [], cursor: 4 },
    { identifiers: [5], cursor: null },
    { identifiers: [4, 6], cursor: null },
    { identifiers: [6, 6], cursor: null },
    { identifiers: [7, 6], cursor: null },
    { identifiers: [6, 7], cursor: 6 },
    { identifiers: [6, 7, 8], cursor: 10 },
    { identifiers: [6, 7, 8, 9], cursor: null },
  ])("rejects invalid page: %j", ({
    identifiers,
    cursor,
  }) => {
    expect(
      schema().safeParse(
        page(identifiers, cursor),
      ).success,
    ).toBe(false);
  });

  it("accepts the same resource under distinct grants", () => {
    expect(
      schema().safeParse({
        items: [
          item(6),
          {
            ...item(7),
            connectionId: "connection-b",
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("rejects duplicate grants across connections", () => {
    expect(
      schema().safeParse({
        items: [
          item(6),
          {
            ...item(6),
            connectionId: "connection-b",
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("supports consecutive sparse and empty pages", () => {
    const first = responseSchema(
      "sharedResource.list",
      { limit: 3 },
    ).parse(page([1], 10));

    const second = responseSchema(
      "sharedResource.list",
      {
        limit: 3,
        afterId: first.nextCursor!,
      },
    ).parse(page([], 20));

    const third = responseSchema(
      "sharedResource.list",
      {
        limit: 3,
        afterId: second.nextCursor!,
      },
    ).parse(page([21, 22, 23], 23));

    const final = responseSchema(
      "sharedResource.list",
      {
        limit: 3,
        afterId: third.nextCursor!,
      },
    ).parse(page([24]));

    expect(final.nextCursor).toBeNull();

    expect([
      ...first.items,
      ...second.items,
      ...third.items,
      ...final.items,
    ].map((entry) => entry.grantId)).toEqual(
      [1, 21, 22, 23, 24].map(identifier),
    );
  });

  it("rejects overlapping subsequent pages", () => {
    const first = responseSchema(
      "sharedResource.list",
      { limit: 2 },
    ).parse(page([1, 2], 2));

    expect(
      responseSchema("sharedResource.list", {
        limit: 2,
        afterId: first.nextCursor!,
      }).safeParse(page([2, 3], 3)).success,
    ).toBe(false);
  });
});
