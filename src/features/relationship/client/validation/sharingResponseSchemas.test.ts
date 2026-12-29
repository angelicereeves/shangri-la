import { describe, expect, it } from "vitest";

import { relationshipApiRequestSchema } from "@/lib/validation/relationship/api";

import type {
  RelationshipSharingGrant,
} from "@/types/relationship/sharing";

import {
  getRelationshipContextualResponseSchema,
} from "../relationshipContextualResponseRegistry";

import type {
  RelationshipOperationInput,
  RelationshipParsedOperationInput,
} from "../relationshipResponseRegistry";

type SharingOperation =
  | "sharing.create"
  | "sharing.update"
  | "sharing.revoke"
  | "sharing.reshare"
  | "sharing.get"
  | "sharing.list"
  | "sharing.bulkCreate";

const owner = "user-a";
const recipient = "user-b";

const now = "2026-12-29T10:00:00.000Z";
const later = "2026-12-29T11:00:00.000Z";

function identifier(index = 1): string {
  return index.toString(16).padStart(64, "0");
}

function grant(
  overrides: Partial<RelationshipSharingGrant> = {},
): RelationshipSharingGrant {
  return {
    id: identifier(),
    ownerUserId: owner,
    relationshipId: "relationship-a",
    connectionId: "connection-a",
    recipientUserId: recipient,

    resource: {
      module: "goals",
      resourceType: "goal",
      resourceId: "goal-a",
      ownerUserId: owner,
    },

    mode: "shared",
    capabilities: [],
    status: "active",
    revision: 1,

    createdAt: now,
    updatedAt: now,
    revokedAt: null,
    revokedByUserId: null,

    ...overrides,
  };
}

function associatedGrant(
  overrides: Partial<RelationshipSharingGrant> = {},
): RelationshipSharingGrant {
  return grant({
    mode: "associated",
    connectionId: null,
    recipientUserId: null,
    ...overrides,
  });
}

function collaborativeGrant(
  overrides: Partial<RelationshipSharingGrant> = {},
): RelationshipSharingGrant {
  return grant({
    mode: "collaborative",
    capabilities: ["details.edit", "progress.add"],
    ...overrides,
  });
}

function revokedGrant(
  overrides: Partial<RelationshipSharingGrant> = {},
): RelationshipSharingGrant {
  return grant({
    status: "revoked",
    revision: 2,
    updatedAt: later,
    revokedAt: later,
    revokedByUserId: owner,
    ...overrides,
  });
}

function distinctGrant(
  index: number,
  overrides: Partial<RelationshipSharingGrant> = {},
): RelationshipSharingGrant {
  return grant({
    id: identifier(index),
    resource: {
      ...grant().resource,
      resourceId: `goal-${index}`,
    },
    ...overrides,
  });
}

function foreignGrant(): RelationshipSharingGrant {
  return grant({
    ownerUserId: "foreign-owner",
    resource: {
      ...grant().resource,
      ownerUserId: "foreign-owner",
    },
  });
}

function selection(value = grant()) {
  return {
    relationshipId: value.relationshipId,
    resource: value.resource,
    mode: value.mode,
    capabilities: [...value.capabilities],
  };
}

function updateRequest(
  value = grant(),
  expectedRevision = 1,
) {
  return {
    grantId: value.id,
    expectedRevision,
    mode: value.mode,
    capabilities: [...value.capabilities],
  };
}

function page(
  items: RelationshipSharingGrant[] = [],
  nextCursor: string | null = null,
) {
  return { items, nextCursor };
}

function bulk(
  grants: RelationshipSharingGrant[],
  createdCount = grants.length,
  unchangedCount = 0,
) {
  return {
    grants,
    createdCount,
    unchangedCount,
  };
}

function responseSchema<Operation extends SharingOperation>(
  operation: Operation,
  input: RelationshipOperationInput<Operation>,
  actorUserId = owner,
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

describe("contextual sharing creation responses", () => {
  it("accepts the requested shared grant", () => {
    expect(
      responseSchema(
        "sharing.create",
        selection(),
      ).parse(grant()),
    ).toEqual(grant());
  });

  it("accepts private associations", () => {
    const value = associatedGrant();

    expect(
      responseSchema(
        "sharing.create",
        selection(value),
      ).safeParse(value).success,
    ).toBe(true);
  });

  it("accepts collaborative grants", () => {
    const value = collaborativeGrant();

    expect(
      responseSchema(
        "sharing.create",
        selection(value),
      ).safeParse(value).success,
    ).toBe(true);
  });

  it("accepts normalized capability ordering", () => {
    const value = collaborativeGrant();

    expect(
      responseSchema("sharing.create", {
        ...selection(value),
        capabilities: ["progress.add", "details.edit"],
      }).safeParse(value).success,
    ).toBe(true);
  });

  it("supports default capabilities", () => {
    expect(
      responseSchema("sharing.create", {
        relationshipId: grant().relationshipId,
        resource: grant().resource,
        mode: "shared",
      }).safeParse(grant()).success,
    ).toBe(true);
  });

  it("accepts an existing active grant", () => {
    expect(
      responseSchema(
        "sharing.create",
        selection(),
      ).safeParse(
        grant({
          revision: 8,
          updatedAt: later,
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    ["foreign owner", foreignGrant()],
    [
      "different relationship",
      grant({ relationshipId: "relationship-b" }),
    ],
    [
      "different resource",
      grant({
        resource: {
          ...grant().resource,
          resourceId: "goal-b",
        },
      }),
    ],
    ["different mode", associatedGrant()],
    ["collaborative substitution", collaborativeGrant()],
    ["revoked grant", revokedGrant()],
    [
      "unexpected field",
      { ...grant(), privateNotes: "private" },
    ],
  ])("rejects %s", (_, value) => {
    expect(
      responseSchema(
        "sharing.create",
        selection(),
      ).safeParse(value).success,
    ).toBe(false);
  });

  it("rejects an association exposing a recipient", () => {
    const value = associatedGrant();

    expect(
      responseSchema(
        "sharing.create",
        selection(value),
      ).safeParse({
        ...value,
        recipientUserId: recipient,
      }).success,
    ).toBe(false);
  });

  it("rejects unrequested collaborative capabilities", () => {
    const value = collaborativeGrant();

    expect(
      responseSchema(
        "sharing.create",
        selection(value),
      ).safeParse({
        ...value,
        capabilities: ["details.edit"],
      }).success,
    ).toBe(false);
  });
});

describe("contextual sharing update responses", () => {
  it.each([1, 2])(
    "accepts revision %i for expected revision 1",
    (revision) => {
      expect(
        responseSchema(
          "sharing.update",
          updateRequest(),
        ).safeParse(
          grant({ revision }),
        ).success,
      ).toBe(true);
    },
  );

  it.each([2, 3, 6, 100])(
    "rejects revision %i for expected revision 4",
    (revision) => {
      expect(
        responseSchema(
          "sharing.update",
          updateRequest(grant(), 4),
        ).safeParse(
          grant({ revision }),
        ).success,
      ).toBe(false);
    },
  );

  it("accepts a requested collaborative configuration", () => {
    const value = collaborativeGrant({
      revision: 2,
      updatedAt: later,
    });

    expect(
      responseSchema(
        "sharing.update",
        updateRequest(value),
      ).safeParse(value).success,
    ).toBe(true);
  });

  it("accepts an unchanged historical revision", () => {
    const value = grant({
      revision: 20,
      updatedAt: later,
    });

    expect(
      responseSchema(
        "sharing.update",
        updateRequest(value, 20),
      ).safeParse(value).success,
    ).toBe(true);
  });

  it.each([
    ["different identifier", grant({ id: identifier(2) })],
    ["foreign owner", foreignGrant()],
    ["different mode", associatedGrant()],
    ["different capabilities", collaborativeGrant()],
    ["revoked grant", revokedGrant()],
    [
      "unexpected field",
      { ...grant(), internalMetadata: true },
    ],
  ])("rejects %s", (_, value) => {
    expect(
      responseSchema(
        "sharing.update",
        updateRequest(),
      ).safeParse(value).success,
    ).toBe(false);
  });
});

describe("contextual sharing revocation responses", () => {
  it.each([1, 2, 3, 10, 100])(
    "accepts idempotent revocation at expected revision %i",
    (expectedRevision) => {
      expect(
        responseSchema("sharing.revoke", {
          grantId: identifier(),
          expectedRevision,
        }).safeParse(revokedGrant()).success,
      ).toBe(true);
    },
  );

  it("accepts historical revoked grants", () => {
    expect(
      responseSchema("sharing.revoke", {
        grantId: identifier(),
        expectedRevision: 1,
      }).safeParse(
        revokedGrant({ revision: 15 }),
      ).success,
    ).toBe(true);
  });

  it.each([
    ["active grant", grant()],
    [
      "different identifier",
      revokedGrant({ id: identifier(2) }),
    ],
    [
      "foreign owner",
      {
        ...revokedGrant(),
        ownerUserId: "foreign-owner",
        resource: foreignGrant().resource,
        revokedByUserId: "foreign-owner",
      },
    ],
    [
      "missing revocation timestamp",
      revokedGrant({ revokedAt: null }),
    ],
    [
      "missing revocation actor",
      revokedGrant({ revokedByUserId: null }),
    ],
    [
      "unexpected field",
      { ...revokedGrant(), internalMetadata: true },
    ],
  ])("rejects %s", (_, value) => {
    expect(
      responseSchema("sharing.revoke", {
        grantId: identifier(),
        expectedRevision: 1,
      }).safeParse(value).success,
    ).toBe(false);
  });
});

describe("contextual sharing reshare responses", () => {
  it("accepts exactly one revision increment", () => {
    const value = collaborativeGrant({
      revision: 3,
      updatedAt: later,
    });

    expect(
      responseSchema(
        "sharing.reshare",
        updateRequest(value, 2),
      ).safeParse(value).success,
    ).toBe(true);
  });

  it.each([1, 2, 4, 5, 100])(
    "rejects incorrect revision %i",
    (revision) => {
      expect(
        responseSchema(
          "sharing.reshare",
          updateRequest(grant(), 2),
        ).safeParse(
          grant({ revision }),
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    ["revoked grant", revokedGrant({ revision: 3 })],
    [
      "different identifier",
      grant({ id: identifier(2), revision: 3 }),
    ],
    [
      "foreign owner",
      { ...foreignGrant(), revision: 3 },
    ],
    [
      "different mode",
      associatedGrant({ revision: 3 }),
    ],
    [
      "different capabilities",
      collaborativeGrant({ revision: 3 }),
    ],
  ])("rejects %s", (_, value) => {
    expect(
      responseSchema(
        "sharing.reshare",
        updateRequest(grant(), 2),
      ).safeParse(value).success,
    ).toBe(false);
  });
});

describe("contextual sharing retrieval responses", () => {
  it.each([
    ["active", grant()],
    ["associated", associatedGrant()],
    ["collaborative", collaborativeGrant()],
    ["revoked", revokedGrant()],
  ])("accepts a matching %s grant", (_, value) => {
    expect(
      responseSchema("sharing.get", {
        grantId: identifier(),
      }).safeParse(value).success,
    ).toBe(true);
  });

  it.each([
    ["different identifier", distinctGrant(2)],
    ["foreign owner", foreignGrant()],
    [
      "unexpected field",
      { ...grant(), internalMetadata: true },
    ],
  ])("rejects %s", (_, value) => {
    expect(
      responseSchema("sharing.get", {
        grantId: identifier(),
      }).safeParse(value).success,
    ).toBe(false);
  });

  it("rejects an otherwise valid grant for another actor", () => {
    expect(
      responseSchema(
        "sharing.get",
        { grantId: identifier() },
        "different-actor",
      ).safeParse(grant()).success,
    ).toBe(false);
  });
});

describe("contextual sharing pagination responses", () => {
  it("accepts an empty page", () => {
    expect(
      responseSchema(
        "sharing.list",
        {},
      ).safeParse(page()).success,
    ).toBe(true);
  });

  it("accepts a full default page", () => {
    const items = Array.from(
      { length: 50 },
      (_, index) => distinctGrant(index + 1),
    );

    expect(
      responseSchema(
        "sharing.list",
        {},
      ).safeParse(
        page(items, identifier(50)),
      ).success,
    ).toBe(true);
  });

  it("rejects exceeding the default limit", () => {
    const items = Array.from(
      { length: 51 },
      (_, index) => distinctGrant(index + 1),
    );

    expect(
      responseSchema(
        "sharing.list",
        {},
      ).safeParse(page(items)).success,
    ).toBe(false);
  });

  it("accepts a page matching an explicit limit", () => {
    expect(
      responseSchema("sharing.list", {
        limit: 2,
      }).safeParse(
        page(
          [distinctGrant(1), distinctGrant(2)],
          identifier(2),
        ),
      ).success,
    ).toBe(true);
  });

  it("rejects exceeding an explicit limit", () => {
    expect(
      responseSchema("sharing.list", {
        limit: 1,
      }).safeParse(
        page([distinctGrant(1), distinctGrant(2)]),
      ).success,
    ).toBe(false);
  });

  it("accepts advancing beyond the requested cursor", () => {
    expect(
      responseSchema("sharing.list", {
        afterId: identifier(1),
      }).safeParse(
        page([distinctGrant(2)]),
      ).success,
    ).toBe(true);
  });

  it.each([1, 2])(
    "rejects identifier %i at or before the starting cursor",
    (index) => {
      expect(
        responseSchema("sharing.list", {
          afterId: identifier(2),
        }).safeParse(
          page([distinctGrant(index)]),
        ).success,
      ).toBe(false);
    },
  );

  it("rejects duplicate grants", () => {
    expect(
      responseSchema(
        "sharing.list",
        {},
      ).safeParse(
        page([grant(), grant()]),
      ).success,
    ).toBe(false);
  });

  it("rejects unordered grants", () => {
    expect(
      responseSchema(
        "sharing.list",
        {},
      ).safeParse(
        page([distinctGrant(2), distinctGrant(1)]),
      ).success,
    ).toBe(false);
  });

  it("rejects an unrelated continuation cursor", () => {
    expect(
      responseSchema(
        "sharing.list",
        {},
      ).safeParse(
        page([distinctGrant(1)], identifier(2)),
      ).success,
    ).toBe(false);
  });

  it("rejects another owner's grants", () => {
    expect(
      responseSchema(
        "sharing.list",
        {},
      ).safeParse(page([foreignGrant()])).success,
    ).toBe(false);
  });

  it("accepts matching relationship filters", () => {
    expect(
      responseSchema("sharing.list", {
        relationshipId: "relationship-a",
      }).safeParse(page([grant()])).success,
    ).toBe(true);
  });

  it("rejects unrelated relationship filters", () => {
    expect(
      responseSchema("sharing.list", {
        relationshipId: "relationship-b",
      }).safeParse(page([grant()])).success,
    ).toBe(false);
  });

  it("accepts matching active status filters", () => {
    expect(
      responseSchema("sharing.list", {
        status: "active",
      }).safeParse(page([grant()])).success,
    ).toBe(true);
  });

  it("rejects mismatched status filters", () => {
    expect(
      responseSchema("sharing.list", {
        status: "active",
      }).safeParse(page([revokedGrant()])).success,
    ).toBe(false);
  });

  it("accepts matching revoked status filters", () => {
    expect(
      responseSchema("sharing.list", {
        status: "revoked",
      }).safeParse(page([revokedGrant()])).success,
    ).toBe(true);
  });

  it("rejects unexpected page metadata", () => {
    expect(
      responseSchema(
        "sharing.list",
        {},
      ).safeParse({
        ...page(),
        internalMetadata: true,
      }).success,
    ).toBe(false);
  });
});

describe("contextual bulk sharing responses", () => {
  const first = distinctGrant(1);
  const second = distinctGrant(2);

  const request = {
    selections: [
      selection(first),
      selection(second),
    ],
  };

  it("accepts matching ordered results", () => {
    expect(
      responseSchema(
        "sharing.bulkCreate",
        request,
      ).safeParse(
        bulk([first, second]),
      ).success,
    ).toBe(true);
  });

  it.each([
    [2, 0],
    [1, 1],
    [0, 2],
  ])(
    "accepts %i created and %i unchanged grants",
    (createdCount, unchangedCount) => {
      expect(
        responseSchema(
          "sharing.bulkCreate",
          request,
        ).safeParse(
          bulk(
            [first, second],
            createdCount,
            unchangedCount,
          ),
        ).success,
      ).toBe(true);
    },
  );

  it.each([
    ["reordered results", bulk([second, first])],
    ["missing result", bulk([first])],
    [
      "additional result",
      bulk([first, second, distinctGrant(3)]),
    ],
    [
      "substituted resource",
      bulk([first, distinctGrant(3)]),
    ],
    ["duplicate result", bulk([first, first])],
    [
      "substituted relationship",
      bulk([
        first,
        {
          ...second,
          relationshipId: "relationship-b",
        },
      ]),
    ],
    [
      "substituted mode",
      bulk([
        first,
        {
          ...second,
          mode: "associated",
          connectionId: null,
          recipientUserId: null,
        },
      ]),
    ],
    [
      "foreign owner",
      bulk([
        first,
        {
          ...second,
          ownerUserId: "foreign-owner",
          resource: {
            ...second.resource,
            ownerUserId: "foreign-owner",
          },
        },
      ]),
    ],
    [
      "revoked result",
      bulk([
        first,
        {
          ...second,
          status: "revoked",
          revision: 2,
          updatedAt: later,
          revokedAt: later,
          revokedByUserId: owner,
        },
      ]),
    ],
    ["incorrect counts", bulk([first, second], 1, 0)],
    ["excessive counts", bulk([first, second], 2, 2)],
    ["negative counts", bulk([first, second], -1, 3)],
    [
      "fractional counts",
      bulk([first, second], 0.5, 1.5),
    ],
    [
      "unexpected metadata",
      {
        ...bulk([first, second]),
        internalMetadata: true,
      },
    ],
  ])("rejects %s", (_, value) => {
    expect(
      responseSchema(
        "sharing.bulkCreate",
        request,
      ).safeParse(value).success,
    ).toBe(false);
  });
});
