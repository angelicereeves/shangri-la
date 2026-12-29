import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  RelationshipSharingGrant,
} from "@/types/relationship/sharing";

import {
  sharingGrantIdentifierSchema,
  sharingGrantResultSchema,
  activeSharingGrantResultSchema,
  revokedSharingGrantResultSchema,
  createdSharingGrantResultSchema,
  updatedSharingGrantResultSchema,
  resharedSharingGrantResultSchema,
  sharingGrantListResultSchema,
  bulkSharingResultSchema,
  createSharingGrantResponseSchema,
  createUpdateSharingGrantResponseSchema,
  createRevokeSharingGrantResponseSchema,
  createReshareGrantResponseSchema,
  createGetSharingGrantResponseSchema,
  createListOwnedSharingGrantsResponseSchema,
  createBulkSharingResponseSchema,
  createSharingGrantTransitionSchema,
  type SharingGrantTransition,
} from "./sharingResponses";

const owner = "user-a";
const recipient = "user-b";

const now = "2026-12-29T10:00:00.000Z";
const later = "2026-12-29T11:00:00.000Z";
const latest = "2026-12-29T12:00:00.000Z";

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
    capabilities: [
      "details.edit",
      "progress.add",
    ],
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

function page(
  items: RelationshipSharingGrant[] = [],
  nextCursor: string | null = null,
) {
  return {
    items,
    nextCursor,
  };
}

function bulk(
  grants: RelationshipSharingGrant[] = [grant()],
  createdCount = grants.length,
  unchangedCount = 0,
) {
  return {
    grants,
    createdCount,
    unchangedCount,
  };
}

describe("sharing grant identifier contracts", () => {
  it("accepts canonical hexadecimal identifiers", () => {
    expect(
      sharingGrantIdentifierSchema.safeParse(
        identifier(),
      ).success,
    ).toBe(true);
  });

  it.each([
    "",
    "grant-a",
    "a".repeat(63),
    "a".repeat(65),
    "A".repeat(64),
    "g".repeat(64),
    ` ${identifier()}`,
    `${identifier()} `,
    `${identifier()}/`,
  ])("rejects invalid identifier %j", (value) => {
    expect(
      sharingGrantIdentifierSchema.safeParse(
        value,
      ).success,
    ).toBe(false);
  });
});

describe("sharing grant structural contracts", () => {
  it("accepts active shared grants", () => {
    expect(
      sharingGrantResultSchema.parse(grant()),
    ).toEqual(grant());
  });

  it("accepts private associations", () => {
    expect(
      sharingGrantResultSchema.safeParse(
        associatedGrant(),
      ).success,
    ).toBe(true);
  });

  it("accepts collaborative grants", () => {
    expect(
      sharingGrantResultSchema.safeParse(
        collaborativeGrant(),
      ).success,
    ).toBe(true);
  });

  it("accepts revoked grants", () => {
    expect(
      sharingGrantResultSchema.safeParse(
        revokedGrant(),
      ).success,
    ).toBe(true);
  });

  it("accepts revoked private associations", () => {
    expect(
      sharingGrantResultSchema.safeParse(
        revokedGrant({
          mode: "associated",
          connectionId: null,
          recipientUserId: null,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts historical grants", () => {
    expect(
      sharingGrantResultSchema.safeParse(
        grant({
          revision: 25,
          updatedAt: latest,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts the maximum safe revision", () => {
    expect(
      sharingGrantResultSchema.safeParse(
        grant({
          revision: Number.MAX_SAFE_INTEGER,
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    { id: "grant-a" },
    { ownerUserId: "" },
    { relationshipId: "" },
    { connectionId: null },
    { recipientUserId: null },
    { recipientUserId: owner },
    { mode: "unknown" },
    { status: "unknown" },
    { revision: 0 },
    { revision: -1 },
    { revision: 1.5 },
    { revision: Number.MAX_SAFE_INTEGER + 1 },
    { revision: Infinity },
    { revision: NaN },
    { createdAt: "invalid" },
    { updatedAt: "invalid" },
    { updatedAt: "2026-12-28T10:00:00.000Z" },
    { revokedAt: later },
    { revokedByUserId: owner },
    { capabilities: ["progress.add"] },
    { unexpected: true },
  ])("rejects malformed grant patch %j", (patch) => {
    expect(
      sharingGrantResultSchema.safeParse({
        ...grant(),
        ...patch,
      }).success,
    ).toBe(false);
  });

  it.each([
    { ownerUserId: "user-c" },
    { module: "journal" },
    { module: "unknown" },
    { resourceType: "" },
    { resourceId: "" },
    { resourceId: "invalid/path" },
    { unexpected: true },
  ])("rejects invalid resource patch %j", (patch) => {
    expect(
      sharingGrantResultSchema.safeParse({
        ...grant(),
        resource: {
          ...grant().resource,
          ...patch,
        },
      }).success,
    ).toBe(false);
  });

  it.each([
    { connectionId: "connection-a" },
    { recipientUserId: recipient },
    { capabilities: ["progress.add"] },
  ])("protects private association scope %j", (patch) => {
    expect(
      sharingGrantResultSchema.safeParse({
        ...associatedGrant(),
        ...patch,
      }).success,
    ).toBe(false);
  });

  it.each([
    { capabilities: [] },
    { capabilities: ["progress.add", "progress.add"] },
    { capabilities: [""] },
    { capabilities: ["INVALID"] },
    { capabilities: ["invalid capability"] },
    {
      capabilities: Array.from(
        { length: 51 },
        (_, index) => `capability.${index}`,
      ),
    },
  ])("rejects invalid collaborative capabilities %j", (patch) => {
    expect(
      sharingGrantResultSchema.safeParse({
        ...collaborativeGrant(),
        ...patch,
      }).success,
    ).toBe(false);
  });

  it.each([
    { revokedAt: null },
    { revokedByUserId: null },
    { revokedByUserId: recipient },
    { revokedAt: latest },
    { revokedAt: "2026-12-28T10:00:00.000Z" },
  ])("rejects invalid revocation metadata %j", (patch) => {
    expect(
      sharingGrantResultSchema.safeParse({
        ...revokedGrant(),
        ...patch,
      }).success,
    ).toBe(false);
  });

  it.each([
    "id",
    "ownerUserId",
    "relationshipId",
    "connectionId",
    "recipientUserId",
    "resource",
    "mode",
    "capabilities",
    "status",
    "revision",
    "createdAt",
    "updatedAt",
    "revokedAt",
    "revokedByUserId",
  ])("requires the %s field", (field) => {
    const value: Record<string, unknown> = {
      ...grant(),
    };

    delete value[field];

    expect(
      sharingGrantResultSchema.safeParse(
        value,
      ).success,
    ).toBe(false);
  });

  it.each([
    null,
    undefined,
    [],
    "grant",
    123,
    {},
  ])("rejects invalid grant value %j", (value) => {
    expect(
      sharingGrantResultSchema.safeParse(
        value,
      ).success,
    ).toBe(false);
  });
});

describe("operation-specific sharing grant contracts", () => {
  it("accepts active grants in active responses", () => {
    expect(
      activeSharingGrantResultSchema.safeParse(
        grant(),
      ).success,
    ).toBe(true);
  });

  it("rejects revoked grants in active responses", () => {
    expect(
      activeSharingGrantResultSchema.safeParse(
        revokedGrant(),
      ).success,
    ).toBe(false);
  });

  it("accepts newly created grants", () => {
    expect(
      createdSharingGrantResultSchema.safeParse(
        grant(),
      ).success,
    ).toBe(true);
  });

  it("accepts existing grants after idempotent creation", () => {
    expect(
      createdSharingGrantResultSchema.safeParse(
        grant({
          revision: 5,
          updatedAt: latest,
        }),
      ).success,
    ).toBe(true);
  });

  it("rejects revoked creation responses", () => {
    expect(
      createdSharingGrantResultSchema.safeParse(
        revokedGrant(),
      ).success,
    ).toBe(false);
  });

  it("accepts active update responses", () => {
    expect(
      updatedSharingGrantResultSchema.safeParse(
        collaborativeGrant({
          revision: 2,
          updatedAt: later,
        }),
      ).success,
    ).toBe(true);
  });

  it("rejects revoked update responses", () => {
    expect(
      updatedSharingGrantResultSchema.safeParse(
        revokedGrant(),
      ).success,
    ).toBe(false);
  });

  it("accepts revoked mutation responses", () => {
    expect(
      revokedSharingGrantResultSchema.safeParse(
        revokedGrant(),
      ).success,
    ).toBe(true);
  });

  it("rejects active revocation responses", () => {
    expect(
      revokedSharingGrantResultSchema.safeParse(
        grant(),
      ).success,
    ).toBe(false);
  });

  it("accepts reshared grants", () => {
    expect(
      resharedSharingGrantResultSchema.safeParse(
        grant({
          revision: 3,
          updatedAt: latest,
        }),
      ).success,
    ).toBe(true);
  });

  it("rejects revision-one reshare responses", () => {
    expect(
      resharedSharingGrantResultSchema.safeParse(
        grant(),
      ).success,
    ).toBe(false);
  });

  it("rejects revoked reshare responses", () => {
    expect(
      resharedSharingGrantResultSchema.safeParse(
        revokedGrant(),
      ).success,
    ).toBe(false);
  });
});

describe("sharing grant pagination contracts", () => {
  it("accepts empty terminal pages", () => {
    expect(
      sharingGrantListResultSchema.safeParse(
        page(),
      ).success,
    ).toBe(true);
  });

  it("accepts populated terminal pages", () => {
    expect(
      sharingGrantListResultSchema.safeParse(
        page([
          distinctGrant(1),
          distinctGrant(2),
        ]),
      ).success,
    ).toBe(true);
  });

  it("accepts active and revoked grants together", () => {
    expect(
      sharingGrantListResultSchema.safeParse(
        page([
          distinctGrant(1),
          revokedGrant({
            id: identifier(2),
          }),
        ]),
      ).success,
    ).toBe(true);
  });

  it("accepts the last identifier as a cursor", () => {
    expect(
      sharingGrantListResultSchema.safeParse(
        page(
          [
            distinctGrant(1),
            distinctGrant(2),
          ],
          identifier(2),
        ),
      ).success,
    ).toBe(true);
  });

  it("rejects duplicate grant identifiers", () => {
    expect(
      sharingGrantListResultSchema.safeParse(
        page([grant(), grant()]),
      ).success,
    ).toBe(false);
  });

  it("rejects unordered grants", () => {
    expect(
      sharingGrantListResultSchema.safeParse(
        page([
          distinctGrant(2),
          distinctGrant(1),
        ]),
      ).success,
    ).toBe(false);
  });

  it("rejects mixed grant ownership", () => {
    expect(
      sharingGrantListResultSchema.safeParse(
        page([
          grant(),
          distinctGrant(2, {
            ownerUserId: "user-c",
            resource: {
              ...grant().resource,
              ownerUserId: "user-c",
            },
          }),
        ]),
      ).success,
    ).toBe(false);
  });

  it("rejects cursors on empty pages", () => {
    expect(
      sharingGrantListResultSchema.safeParse(
        page([], identifier()),
      ).success,
    ).toBe(false);
  });

  it("rejects earlier grant identifiers as cursors", () => {
    expect(
      sharingGrantListResultSchema.safeParse(
        page(
          [
            distinctGrant(1),
            distinctGrant(2),
          ],
          identifier(1),
        ),
      ).success,
    ).toBe(false);
  });

  it("rejects unrelated cursors", () => {
    expect(
      sharingGrantListResultSchema.safeParse(
        page([grant()], identifier(99)),
      ).success,
    ).toBe(false);
  });

  it("rejects malformed cursors", () => {
    expect(
      sharingGrantListResultSchema.safeParse(
        page([grant()], "grant-a"),
      ).success,
    ).toBe(false);
  });

  it("accepts 100 grants", () => {
    expect(
      sharingGrantListResultSchema.safeParse(
        page(
          Array.from(
            { length: 100 },
            (_, index) => distinctGrant(index + 1),
          ),
        ),
      ).success,
    ).toBe(true);
  });

  it("rejects more than 100 grants", () => {
    expect(
      sharingGrantListResultSchema.safeParse(
        page(
          Array.from(
            { length: 101 },
            (_, index) => distinctGrant(index + 1),
          ),
        ),
      ).success,
    ).toBe(false);
  });

  it("rejects unexpected page fields", () => {
    expect(
      sharingGrantListResultSchema.safeParse({
        ...page(),
        totalCount: 100,
      }).success,
    ).toBe(false);
  });

  it.each([
    null,
    [],
    {},
    { items: [] },
    { nextCursor: null },
    { items: null, nextCursor: null },
  ])("rejects malformed page %j", (value) => {
    expect(
      sharingGrantListResultSchema.safeParse(
        value,
      ).success,
    ).toBe(false);
  });
});

describe("bulk sharing structural contracts", () => {
  it("accepts a single created grant", () => {
    expect(
      bulkSharingResultSchema.safeParse(
        bulk(),
      ).success,
    ).toBe(true);
  });

  it("accepts entirely unchanged results", () => {
    expect(
      bulkSharingResultSchema.safeParse(
        bulk(
          [
            distinctGrant(1, {
              revision: 3,
              updatedAt: later,
            }),
            distinctGrant(2, {
              revision: 5,
              updatedAt: latest,
            }),
          ],
          0,
          2,
        ),
      ).success,
    ).toBe(true);
  });

  it("accepts mixed created and unchanged grants", () => {
    expect(
      bulkSharingResultSchema.safeParse(
        bulk(
          [
            distinctGrant(1),
            distinctGrant(2, {
              revision: 4,
              updatedAt: later,
            }),
          ],
          1,
          1,
        ),
      ).success,
    ).toBe(true);
  });

  it("preserves request order instead of sorting", () => {
    const result = bulk([
      distinctGrant(2),
      distinctGrant(1),
    ]);

    expect(
      bulkSharingResultSchema.parse(result),
    ).toEqual(result);
  });

  it("accepts separate private and connected grants", () => {
    expect(
      bulkSharingResultSchema.safeParse(
        bulk([
          grant(),
          associatedGrant({
            id: identifier(2),
          }),
        ]),
      ).success,
    ).toBe(true);
  });

  it("accepts the maximum batch size", () => {
    expect(
      bulkSharingResultSchema.safeParse(
        bulk(
          Array.from(
            { length: 25 },
            (_, index) => distinctGrant(index + 1),
          ),
        ),
      ).success,
    ).toBe(true);
  });

  it("rejects empty bulk responses", () => {
    expect(
      bulkSharingResultSchema.safeParse(
        bulk([]),
      ).success,
    ).toBe(false);
  });

  it("rejects oversized bulk responses", () => {
    expect(
      bulkSharingResultSchema.safeParse(
        bulk(
          Array.from(
            { length: 26 },
            (_, index) => distinctGrant(index + 1),
          ),
        ),
      ).success,
    ).toBe(false);
  });

  it("rejects revoked bulk grants", () => {
    expect(
      bulkSharingResultSchema.safeParse(
        bulk([revokedGrant()], 0, 1),
      ).success,
    ).toBe(false);
  });

  it("rejects duplicate bulk grants", () => {
    expect(
      bulkSharingResultSchema.safeParse(
        bulk([grant(), grant()]),
      ).success,
    ).toBe(false);
  });

  it("rejects mixed bulk ownership", () => {
    expect(
      bulkSharingResultSchema.safeParse(
        bulk([
          grant(),
          distinctGrant(2, {
            ownerUserId: "user-c",
            resource: {
              ...grant().resource,
              ownerUserId: "user-c",
            },
          }),
        ]),
      ).success,
    ).toBe(false);
  });

  it.each([
    { createdCount: -1 },
    { unchangedCount: -1 },
    { createdCount: 1.5 },
    { unchangedCount: 0.5 },
    { createdCount: 26 },
    { unchangedCount: 26 },
    { createdCount: Infinity },
    { unchangedCount: NaN },
    { createdCount: 0, unchangedCount: 0 },
    { createdCount: 1, unchangedCount: 1 },
    { unexpected: true },
  ])("rejects malformed bulk result %j", (patch) => {
    expect(
      bulkSharingResultSchema.safeParse({
        ...bulk(),
        ...patch,
      }).success,
    ).toBe(false);
  });

  it("rejects impossible creation counts", () => {
    expect(
      bulkSharingResultSchema.safeParse(
        bulk([
          grant({
            revision: 2,
            updatedAt: later,
          }),
        ]),
      ).success,
    ).toBe(false);
  });

  it("rejects newly created grants with modified timestamps", () => {
    expect(
      bulkSharingResultSchema.safeParse(
        bulk([
          grant({
            updatedAt: later,
          }),
        ]),
      ).success,
    ).toBe(false);
  });

  it("allows unchanged revision-one grants", () => {
    expect(
      bulkSharingResultSchema.safeParse(
        bulk([grant()], 0, 1),
      ).success,
    ).toBe(true);
  });

  it.each([
    null,
    [],
    {},
    { grants: [] },
    { createdCount: 1, unchangedCount: 0 },
  ])("rejects malformed bulk response %j", (value) => {
    expect(
      bulkSharingResultSchema.safeParse(
        value,
      ).success,
    ).toBe(false);
  });
});

function selection(
  value: RelationshipSharingGrant = grant(),
) {
  return {
    relationshipId: value.relationshipId,
    resource: value.resource,
    mode: value.mode,
    capabilities: [...value.capabilities],
  };
}

function updateRequest(
  value: RelationshipSharingGrant = grant(),
  expectedRevision = 1,
) {
  return {
    grantId: value.id,
    expectedRevision,
    mode: value.mode,
    capabilities: [...value.capabilities],
  };
}

function revokeRequest(expectedRevision = 1) {
  return {
    grantId: identifier(),
    expectedRevision,
  };
}

function foreignGrant() {
  return grant({
    ownerUserId: "user-c",
    resource: {
      ...grant().resource,
      ownerUserId: "user-c",
    },
  });
}

describe("request-aware sharing creation", () => {
  it("accepts the requested shared grant", () => {
    const schema = createSharingGrantResponseSchema(
      selection(),
      owner,
    );

    expect(schema.parse(grant())).toEqual(grant());
  });

  it("accepts private associations", () => {
    const value = associatedGrant();

    expect(
      createSharingGrantResponseSchema(
        selection(value),
        owner,
      ).safeParse(value).success,
    ).toBe(true);
  });

  it("accepts sorted collaborative capabilities", () => {
    const value = collaborativeGrant();

    const request = {
      ...selection(value),
      capabilities: [
        "progress.add",
        "details.edit",
      ],
    };

    const schema = createSharingGrantResponseSchema(
      request,
      owner,
    );

    expect(schema.safeParse(value).success).toBe(true);

    expect(request.capabilities).toEqual([
      "progress.add",
      "details.edit",
    ]);
  });

  it("supports default empty capabilities", () => {
    const schema = createSharingGrantResponseSchema(
      {
        relationshipId: "relationship-a",
        resource: grant().resource,
        mode: "shared",
      },
      owner,
    );

    expect(schema.safeParse(grant()).success).toBe(true);
  });

  it("accepts idempotent creation responses", () => {
    expect(
      createSharingGrantResponseSchema(
        selection(),
        owner,
      ).safeParse(
        grant({
          revision: 8,
          updatedAt: latest,
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    { relationshipId: "relationship-b" },
    {
      resource: {
        ...grant().resource,
        resourceId: "goal-b",
      },
    },
    {
      resource: {
        ...grant().resource,
        resourceType: "milestone",
      },
    },
    {
      resource: {
        ...grant().resource,
        module: "growth",
      },
    },
  ])("rejects mismatched selections %j", (patch) => {
    expect(
      createSharingGrantResponseSchema(
        selection(),
        owner,
      ).safeParse({
        ...grant(),
        ...patch,
      }).success,
    ).toBe(false);
  });

  it("rejects another owner's grant", () => {
    expect(
      createSharingGrantResponseSchema(
        selection(),
        owner,
      ).safeParse(foreignGrant()).success,
    ).toBe(false);
  });

  it("rejects private scope substitution", () => {
    expect(
      createSharingGrantResponseSchema(
        selection(),
        owner,
      ).safeParse(associatedGrant()).success,
    ).toBe(false);
  });

  it("rejects unauthorized collaborative escalation", () => {
    expect(
      createSharingGrantResponseSchema(
        selection(),
        owner,
      ).safeParse(collaborativeGrant()).success,
    ).toBe(false);
  });

  it.each([
    { capabilities: ["details.edit"] },
    { capabilities: ["progress.add"] },
    {
      capabilities: [
        "details.edit",
        "progress.add",
        "resource.delete",
      ],
    },
    {
      capabilities: [
        "progress.add",
        "details.edit",
      ],
    },
  ])("rejects mismatched capabilities %j", (patch) => {
    const value = collaborativeGrant();

    expect(
      createSharingGrantResponseSchema(
        selection(value),
        owner,
      ).safeParse({
        ...value,
        ...patch,
      }).success,
    ).toBe(false);
  });

  it("rejects revoked creation responses", () => {
    expect(
      createSharingGrantResponseSchema(
        selection(),
        owner,
      ).safeParse(revokedGrant()).success,
    ).toBe(false);
  });
});

describe("request-aware sharing updates", () => {
  it("accepts unchanged revisions", () => {
    expect(
      createUpdateSharingGrantResponseSchema(
        updateRequest(),
        owner,
      ).safeParse(grant()).success,
    ).toBe(true);
  });

  it("accepts exactly one revision increment", () => {
    const value = collaborativeGrant({
      revision: 2,
      updatedAt: later,
    });

    expect(
      createUpdateSharingGrantResponseSchema(
        updateRequest(value),
        owner,
      ).safeParse(value).success,
    ).toBe(true);
  });

  it("accepts unchanged historical revisions", () => {
    const value = grant({
      revision: 20,
      updatedAt: latest,
    });

    expect(
      createUpdateSharingGrantResponseSchema(
        updateRequest(value, 20),
        owner,
      ).safeParse(value).success,
    ).toBe(true);
  });

  it.each([1, 2, 5, 6, 100])(
    "rejects invalid revision %i when expecting 3 or 4",
    (revision) => {
      expect(
        createUpdateSharingGrantResponseSchema(
          updateRequest(grant(), 3),
          owner,
        ).safeParse(
          grant({ revision }),
        ).success,
      ).toBe(false);
    },
  );

  it("rejects a different grant identifier", () => {
    expect(
      createUpdateSharingGrantResponseSchema(
        updateRequest(),
        owner,
      ).safeParse(
        grant({ id: identifier(2) }),
      ).success,
    ).toBe(false);
  });

  it("rejects foreign ownership", () => {
    expect(
      createUpdateSharingGrantResponseSchema(
        updateRequest(),
        owner,
      ).safeParse(foreignGrant()).success,
    ).toBe(false);
  });

  it("rejects unexpected modes", () => {
    expect(
      createUpdateSharingGrantResponseSchema(
        updateRequest(),
        owner,
      ).safeParse(collaborativeGrant()).success,
    ).toBe(false);
  });

  it("rejects unexpected capabilities", () => {
    const value = collaborativeGrant();

    expect(
      createUpdateSharingGrantResponseSchema(
        updateRequest(value),
        owner,
      ).safeParse(
        collaborativeGrant({
          capabilities: ["resource.delete"],
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects revoked update responses", () => {
    expect(
      createUpdateSharingGrantResponseSchema(
        updateRequest(),
        owner,
      ).safeParse(revokedGrant()).success,
    ).toBe(false);
  });
});

describe("request-aware sharing revocation", () => {
  it("accepts initial revocation", () => {
    expect(
      createRevokeSharingGrantResponseSchema(
        revokeRequest(),
        owner,
      ).safeParse(revokedGrant()).success,
    ).toBe(true);
  });

  it.each([1, 2, 3, 10, 100])(
    "supports repeated revocation with expected revision %i",
    (expectedRevision) => {
      expect(
        createRevokeSharingGrantResponseSchema(
          revokeRequest(expectedRevision),
          owner,
        ).safeParse(revokedGrant()).success,
      ).toBe(true);
    },
  );

  it("accepts historical revoked grants", () => {
    expect(
      createRevokeSharingGrantResponseSchema(
        revokeRequest(),
        owner,
      ).safeParse(
        revokedGrant({ revision: 15 }),
      ).success,
    ).toBe(true);
  });

  it("rejects active revocation responses", () => {
    expect(
      createRevokeSharingGrantResponseSchema(
        revokeRequest(),
        owner,
      ).safeParse(grant()).success,
    ).toBe(false);
  });

  it("rejects unrelated revoked grants", () => {
    expect(
      createRevokeSharingGrantResponseSchema(
        revokeRequest(),
        owner,
      ).safeParse(
        revokedGrant({ id: identifier(2) }),
      ).success,
    ).toBe(false);
  });

  it("rejects revoked grants belonging to another owner", () => {
    const value = revokedGrant({
      ownerUserId: "user-c",
      revokedByUserId: "user-c",
      resource: {
        ...grant().resource,
        ownerUserId: "user-c",
      },
    });

    expect(
      createRevokeSharingGrantResponseSchema(
        revokeRequest(),
        owner,
      ).safeParse(value).success,
    ).toBe(false);
  });
});

describe("request-aware resharing", () => {
  it("accepts exactly one revision increment", () => {
    const value = collaborativeGrant({
      revision: 3,
      updatedAt: latest,
    });

    expect(
      createReshareGrantResponseSchema(
        updateRequest(value, 2),
        owner,
      ).safeParse(value).success,
    ).toBe(true);
  });

  it.each([1, 2, 4, 5, 100])(
    "rejects incorrect reshare revision %i",
    (revision) => {
      expect(
        createReshareGrantResponseSchema(
          updateRequest(grant(), 2),
          owner,
        ).safeParse(
          grant({ revision }),
        ).success,
      ).toBe(false);
    },
  );

  it("rejects revoked reshare responses", () => {
    expect(
      createReshareGrantResponseSchema(
        updateRequest(),
        owner,
      ).safeParse(revokedGrant()).success,
    ).toBe(false);
  });

  it("rejects unrelated grant identifiers", () => {
    expect(
      createReshareGrantResponseSchema(
        updateRequest(grant(), 2),
        owner,
      ).safeParse(
        grant({
          id: identifier(2),
          revision: 3,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects foreign ownership", () => {
    expect(
      createReshareGrantResponseSchema(
        updateRequest(grant(), 2),
        owner,
      ).safeParse({
        ...foreignGrant(),
        revision: 3,
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected permission modes", () => {
    expect(
      createReshareGrantResponseSchema(
        updateRequest(grant(), 2),
        owner,
      ).safeParse(
        collaborativeGrant({ revision: 3 }),
      ).success,
    ).toBe(false);
  });

  it("rejects unexpected capabilities", () => {
    expect(
      createReshareGrantResponseSchema(
        updateRequest(collaborativeGrant(), 2),
        owner,
      ).safeParse(
        collaborativeGrant({
          revision: 3,
          capabilities: ["resource.delete"],
        }),
      ).success,
    ).toBe(false);
  });
});

describe("request-aware individual grant retrieval", () => {
  it("accepts the requested active grant", () => {
    expect(
      createGetSharingGrantResponseSchema(
        { grantId: identifier() },
        owner,
      ).safeParse(grant()).success,
    ).toBe(true);
  });

  it("accepts the requested revoked grant", () => {
    expect(
      createGetSharingGrantResponseSchema(
        { grantId: identifier() },
        owner,
      ).safeParse(revokedGrant()).success,
    ).toBe(true);
  });

  it("rejects a different grant", () => {
    expect(
      createGetSharingGrantResponseSchema(
        { grantId: identifier() },
        owner,
      ).safeParse(distinctGrant(2)).success,
    ).toBe(false);
  });

  it("rejects another owner's grant", () => {
    expect(
      createGetSharingGrantResponseSchema(
        { grantId: identifier() },
        owner,
      ).safeParse(foreignGrant()).success,
    ).toBe(false);
  });
});

describe("request-aware sharing grant pagination", () => {
  it("accepts empty pages", () => {
    expect(
      createListOwnedSharingGrantsResponseSchema(
        {},
        owner,
      ).safeParse(page()).success,
    ).toBe(true);
  });

  it("accepts the default page limit of 50", () => {
    const items = Array.from(
      { length: 50 },
      (_, index) => distinctGrant(index + 1),
    );

    expect(
      createListOwnedSharingGrantsResponseSchema(
        {},
        owner,
      ).safeParse(
        page(items, identifier(50)),
      ).success,
    ).toBe(true);
  });

  it("rejects exceeding the default page limit", () => {
    const items = Array.from(
      { length: 51 },
      (_, index) => distinctGrant(index + 1),
    );

    expect(
      createListOwnedSharingGrantsResponseSchema(
        {},
        owner,
      ).safeParse(page(items)).success,
    ).toBe(false);
  });

  it.each([1, 10, 25, 50, 99, 100])(
    "supports explicit page limit %i",
    (limit) => {
      const items = Array.from(
        { length: limit },
        (_, index) => distinctGrant(index + 1),
      );

      expect(
        createListOwnedSharingGrantsResponseSchema(
          { limit },
          owner,
        ).safeParse(
          page(items, identifier(limit)),
        ).success,
      ).toBe(true);
    },
  );

  it("rejects exceeding an explicit limit", () => {
    expect(
      createListOwnedSharingGrantsResponseSchema(
        { limit: 1 },
        owner,
      ).safeParse(
        page([
          distinctGrant(1),
          distinctGrant(2),
        ]),
      ).success,
    ).toBe(false);
  });

  it("accepts matching relationship filters", () => {
    expect(
      createListOwnedSharingGrantsResponseSchema(
        { relationshipId: "relationship-a" },
        owner,
      ).safeParse(page([grant()])).success,
    ).toBe(true);
  });

  it("rejects mismatched relationship filters", () => {
    expect(
      createListOwnedSharingGrantsResponseSchema(
        { relationshipId: "relationship-b" },
        owner,
      ).safeParse(page([grant()])).success,
    ).toBe(false);
  });

  it("accepts matching active status filters", () => {
    expect(
      createListOwnedSharingGrantsResponseSchema(
        { status: "active" },
        owner,
      ).safeParse(page([grant()])).success,
    ).toBe(true);
  });

  it("accepts matching revoked status filters", () => {
    expect(
      createListOwnedSharingGrantsResponseSchema(
        { status: "revoked" },
        owner,
      ).safeParse(page([revokedGrant()])).success,
    ).toBe(true);
  });

  it("rejects mismatched status filters", () => {
    expect(
      createListOwnedSharingGrantsResponseSchema(
        { status: "active" },
        owner,
      ).safeParse(page([revokedGrant()])).success,
    ).toBe(false);
  });

  it("rejects pages belonging to another owner", () => {
    expect(
      createListOwnedSharingGrantsResponseSchema(
        {},
        owner,
      ).safeParse(page([foreignGrant()])).success,
    ).toBe(false);
  });

  it("accepts advancing cursors", () => {
    expect(
      createListOwnedSharingGrantsResponseSchema(
        {
          afterId: identifier(1),
          limit: 2,
        },
        owner,
      ).safeParse(
        page(
          [
            distinctGrant(2),
            distinctGrant(3),
          ],
          identifier(3),
        ),
      ).success,
    ).toBe(true);
  });

  it("rejects repeated cursor items", () => {
    expect(
      createListOwnedSharingGrantsResponseSchema(
        { afterId: identifier(2) },
        owner,
      ).safeParse(
        page([distinctGrant(2)]),
      ).success,
    ).toBe(false);
  });

  it("rejects items before the requested cursor", () => {
    expect(
      createListOwnedSharingGrantsResponseSchema(
        { afterId: identifier(3) },
        owner,
      ).safeParse(
        page([distinctGrant(2)]),
      ).success,
    ).toBe(false);
  });

  it("rejects incomplete nonterminal pages", () => {
    expect(
      createListOwnedSharingGrantsResponseSchema(
        { limit: 10 },
        owner,
      ).safeParse(
        page([grant()], identifier()),
      ).success,
    ).toBe(false);
  });

  it("accepts incomplete terminal pages", () => {
    expect(
      createListOwnedSharingGrantsResponseSchema(
        { limit: 10 },
        owner,
      ).safeParse(page([grant()])).success,
    ).toBe(true);
  });

  it("accepts empty terminal pages after a cursor", () => {
    expect(
      createListOwnedSharingGrantsResponseSchema(
        { afterId: identifier(100) },
        owner,
      ).safeParse(page()).success,
    ).toBe(true);
  });
});

describe("request-aware bulk sharing", () => {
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
      createBulkSharingResponseSchema(
        request,
        owner,
      ).safeParse(
        bulk([first, second]),
      ).success,
    ).toBe(true);
  });

  it("rejects reordered results", () => {
    expect(
      createBulkSharingResponseSchema(
        request,
        owner,
      ).safeParse(
        bulk([second, first]),
      ).success,
    ).toBe(false);
  });

  it("rejects missing selections", () => {
    expect(
      createBulkSharingResponseSchema(
        request,
        owner,
      ).safeParse(bulk([first])).success,
    ).toBe(false);
  });

  it("rejects additional selections", () => {
    expect(
      createBulkSharingResponseSchema(
        request,
        owner,
      ).safeParse(
        bulk([
          first,
          second,
          distinctGrant(3),
        ]),
      ).success,
    ).toBe(false);
  });

  it("rejects resource substitutions", () => {
    expect(
      createBulkSharingResponseSchema(
        request,
        owner,
      ).safeParse(
        bulk([first, distinctGrant(3)]),
      ).success,
    ).toBe(false);
  });

  it("rejects relationship substitutions", () => {
    expect(
      createBulkSharingResponseSchema(
        request,
        owner,
      ).safeParse(
        bulk([
          first,
          {
            ...second,
            relationshipId: "relationship-b",
          },
        ]),
      ).success,
    ).toBe(false);
  });

  it("rejects unexpected sharing escalation", () => {
    expect(
      createBulkSharingResponseSchema(
        request,
        owner,
      ).safeParse(
        bulk([
          first,
          {
            ...second,
            mode: "collaborative",
            capabilities: ["resource.delete"],
          },
        ]),
      ).success,
    ).toBe(false);
  });

  it("rejects unexpected private scope substitution", () => {
    expect(
      createBulkSharingResponseSchema(
        request,
        owner,
      ).safeParse(
        bulk([
          first,
          {
            ...second,
            mode: "associated",
            connectionId: null,
            recipientUserId: null,
          },
        ]),
      ).success,
    ).toBe(false);
  });

  it("accepts mixed creation and unchanged results", () => {
    expect(
      createBulkSharingResponseSchema(
        request,
        owner,
      ).safeParse(
        bulk(
          [
            first,
            {
              ...second,
              revision: 5,
              updatedAt: latest,
            },
          ],
          1,
          1,
        ),
      ).success,
    ).toBe(true);
  });

  it("accepts separate private and connected selections", () => {
    const privateGrant = associatedGrant({
      id: identifier(2),
    });

    expect(
      createBulkSharingResponseSchema(
        {
          selections: [
            selection(),
            selection(privateGrant),
          ],
        },
        owner,
      ).safeParse(
        bulk([grant(), privateGrant]),
      ).success,
    ).toBe(true);
  });

  it("accepts separate relationship selections", () => {
    const other = grant({
      id: identifier(2),
      relationshipId: "relationship-b",
    });

    expect(
      createBulkSharingResponseSchema(
        {
          selections: [
            selection(),
            selection(other),
          ],
        },
        owner,
      ).safeParse(
        bulk([grant(), other]),
      ).success,
    ).toBe(true);
  });

  it("rejects results belonging to another owner", () => {
    const foreign = foreignGrant();

    expect(
      createBulkSharingResponseSchema(
        { selections: [selection(foreign)] },
        owner,
      ).safeParse(bulk([foreign])).success,
    ).toBe(false);
  });

  it("rejects unexpected collaborative capabilities", () => {
    const value = collaborativeGrant();

    expect(
      createBulkSharingResponseSchema(
        { selections: [selection(value)] },
        owner,
      ).safeParse(
        bulk([
          collaborativeGrant({
            capabilities: ["resource.delete"],
          }),
        ]),
      ).success,
    ).toBe(false);
  });
});

describe("sharing response factory input validation", () => {
  it("rejects invalid authenticated owners", () => {
    expect(() =>
      createSharingGrantResponseSchema(
        selection(),
        "",
      ),
    ).toThrow();

    expect(() =>
      createUpdateSharingGrantResponseSchema(
        updateRequest(),
        "",
      ),
    ).toThrow();

    expect(() =>
      createRevokeSharingGrantResponseSchema(
        revokeRequest(),
        "",
      ),
    ).toThrow();

    expect(() =>
      createReshareGrantResponseSchema(
        updateRequest(),
        "",
      ),
    ).toThrow();

    expect(() =>
      createGetSharingGrantResponseSchema(
        { grantId: identifier() },
        "",
      ),
    ).toThrow();

    expect(() =>
      createListOwnedSharingGrantsResponseSchema(
        {},
        "",
      ),
    ).toThrow();

    expect(() =>
      createBulkSharingResponseSchema(
        { selections: [selection()] },
        "",
      ),
    ).toThrow();
  });

  it("rejects invalid mutation revisions", () => {
    expect(() =>
      createUpdateSharingGrantResponseSchema(
        updateRequest(grant(), 0),
        owner,
      ),
    ).toThrow();

    expect(() =>
      createRevokeSharingGrantResponseSchema(
        revokeRequest(0),
        owner,
      ),
    ).toThrow();

    expect(() =>
      createReshareGrantResponseSchema(
        updateRequest(grant(), -1),
        owner,
      ),
    ).toThrow();
  });

  it("rejects invalid page limits", () => {
    expect(() =>
      createListOwnedSharingGrantsResponseSchema(
        { limit: 101 },
        owner,
      ),
    ).toThrow();
  });

  it("rejects empty bulk requests", () => {
    expect(() =>
      createBulkSharingResponseSchema(
        { selections: [] },
        owner,
      ),
    ).toThrow();
  });

  it("rejects duplicate bulk selections", () => {
    expect(() =>
      createBulkSharingResponseSchema(
        {
          selections: [
            selection(),
            selection(),
          ],
        },
        owner,
      ),
    ).toThrow();
  });

  it("rejects invalid retrieval identifiers", () => {
    expect(() =>
      createGetSharingGrantResponseSchema(
        { grantId: "invalid/path" },
        owner,
      ),
    ).toThrow();
  });
});

function transitionResult(
  previous: RelationshipSharingGrant,
  transition: SharingGrantTransition,
  current: unknown,
): boolean {
  return createSharingGrantTransitionSchema(
    previous,
    transition,
  ).safeParse(current).success;
}

describe("sharing grant update lifecycle", () => {
  it("accepts unchanged shared grants", () => {
    expect(
      transitionResult(grant(), "update", grant()),
    ).toBe(true);
  });

  it("accepts unchanged collaborative grants", () => {
    const previous = collaborativeGrant();

    expect(
      transitionResult(previous, "update", previous),
    ).toBe(true);
  });

  it("accepts unchanged private associations", () => {
    const previous = associatedGrant();

    expect(
      transitionResult(previous, "update", previous),
    ).toBe(true);
  });

  it("accepts shared to collaborative transitions", () => {
    expect(
      transitionResult(
        grant(),
        "update",
        collaborativeGrant({
          revision: 2,
          updatedAt: later,
        }),
      ),
    ).toBe(true);
  });

  it("accepts collaborative to shared transitions", () => {
    expect(
      transitionResult(
        collaborativeGrant(),
        "update",
        grant({
          revision: 2,
          updatedAt: later,
        }),
      ),
    ).toBe(true);
  });

  it("accepts capability reductions", () => {
    expect(
      transitionResult(
        collaborativeGrant(),
        "update",
        collaborativeGrant({
          capabilities: ["progress.add"],
          revision: 2,
          updatedAt: later,
        }),
      ),
    ).toBe(true);
  });

  it("accepts capability additions", () => {
    expect(
      transitionResult(
        collaborativeGrant({
          capabilities: ["progress.add"],
        }),
        "update",
        collaborativeGrant({
          revision: 2,
          updatedAt: later,
        }),
      ),
    ).toBe(true);
  });

  it("accepts legitimate same-millisecond updates", () => {
    expect(
      transitionResult(
        grant(),
        "update",
        collaborativeGrant({
          revision: 2,
          updatedAt: now,
        }),
      ),
    ).toBe(true);
  });

  it("supports historical revisions", () => {
    expect(
      transitionResult(
        grant({
          revision: 20,
          updatedAt: later,
        }),
        "update",
        collaborativeGrant({
          revision: 21,
          updatedAt: latest,
        }),
      ),
    ).toBe(true);
  });

  it.each([1, 3, 4, 10, 100])(
    "rejects incorrect changed revision %i",
    (revision) => {
      expect(
        transitionResult(
          grant(),
          "update",
          collaborativeGrant({
            revision,
            updatedAt: later,
          }),
        ),
      ).toBe(false);
    },
  );

  it("rejects revision increments without configuration changes", () => {
    expect(
      transitionResult(
        grant(),
        "update",
        grant({
          revision: 2,
          updatedAt: later,
        }),
      ),
    ).toBe(false);
  });

  it("rejects timestamp changes on no-op updates", () => {
    expect(
      transitionResult(
        grant(),
        "update",
        grant({
          updatedAt: later,
        }),
      ),
    ).toBe(false);
  });

  it("rejects backwards update timestamps", () => {
    expect(
      transitionResult(
        grant({
          revision: 2,
          updatedAt: later,
        }),
        "update",
        collaborativeGrant({
          revision: 3,
          updatedAt: now,
        }),
      ),
    ).toBe(false);
  });

  it("rejects updates to revoked grants", () => {
    expect(
      transitionResult(
        revokedGrant(),
        "update",
        grant({
          revision: 3,
          updatedAt: latest,
        }),
      ),
    ).toBe(false);
  });

  it("rejects revocation through an update", () => {
    expect(
      transitionResult(
        grant(),
        "update",
        revokedGrant(),
      ),
    ).toBe(false);
  });

  it("rejects private to connected scope changes", () => {
    expect(
      transitionResult(
        associatedGrant(),
        "update",
        grant({
          revision: 2,
          updatedAt: later,
        }),
      ),
    ).toBe(false);
  });

  it("rejects connected to private scope changes", () => {
    expect(
      transitionResult(
        grant(),
        "update",
        associatedGrant({
          revision: 2,
          updatedAt: later,
        }),
      ),
    ).toBe(false);
  });
});

describe("sharing grant revocation lifecycle", () => {
  it("accepts initial revocation", () => {
    expect(
      transitionResult(
        grant(),
        "revoke",
        revokedGrant(),
      ),
    ).toBe(true);
  });

  it("accepts private association revocation", () => {
    expect(
      transitionResult(
        associatedGrant(),
        "revoke",
        revokedGrant({
          mode: "associated",
          connectionId: null,
          recipientUserId: null,
        }),
      ),
    ).toBe(true);
  });

  it("preserves collaborative capabilities during revocation", () => {
    expect(
      transitionResult(
        collaborativeGrant(),
        "revoke",
        revokedGrant({
          mode: "collaborative",
          capabilities: [
            "details.edit",
            "progress.add",
          ],
        }),
      ),
    ).toBe(true);
  });

  it("accepts repeated revocation without modification", () => {
    const previous = revokedGrant();

    expect(
      transitionResult(
        previous,
        "revoke",
        previous,
      ),
    ).toBe(true);
  });

  it("accepts same-millisecond revocation", () => {
    expect(
      transitionResult(
        grant(),
        "revoke",
        revokedGrant({
          updatedAt: now,
          revokedAt: now,
        }),
      ),
    ).toBe(true);
  });

  it.each([1, 3, 4, 10, 100])(
    "rejects incorrect initial revocation revision %i",
    (revision) => {
      expect(
        transitionResult(
          grant(),
          "revoke",
          revokedGrant({ revision }),
        ),
      ).toBe(false);
    },
  );

  it("rejects active revocation results", () => {
    expect(
      transitionResult(
        grant(),
        "revoke",
        grant(),
      ),
    ).toBe(false);
  });

  it("rejects permission escalation during revocation", () => {
    expect(
      transitionResult(
        grant(),
        "revoke",
        revokedGrant({
          mode: "collaborative",
          capabilities: ["progress.add"],
        }),
      ),
    ).toBe(false);
  });

  it("rejects permission reductions during revocation", () => {
    expect(
      transitionResult(
        collaborativeGrant(),
        "revoke",
        revokedGrant(),
      ),
    ).toBe(false);
  });

  it("rejects mismatched revocation timestamps", () => {
    expect(
      transitionResult(
        grant(),
        "revoke",
        revokedGrant({
          updatedAt: latest,
          revokedAt: later,
        }),
      ),
    ).toBe(false);
  });

  it.each([
    { revision: 3 },
    { updatedAt: latest },
    {
      updatedAt: latest,
      revokedAt: latest,
    },
    {
      mode: "collaborative",
      capabilities: ["progress.add"],
    },
  ])("rejects repeated revocation modifications %j", (patch) => {
    expect(
      transitionResult(
        revokedGrant(),
        "revoke",
        {
          ...revokedGrant(),
          ...patch,
        },
      ),
    ).toBe(false);
  });

  it("rejects reactivation through repeated revocation", () => {
    expect(
      transitionResult(
        revokedGrant(),
        "revoke",
        grant({
          revision: 3,
          updatedAt: latest,
        }),
      ),
    ).toBe(false);
  });
});

describe("sharing grant reshare lifecycle", () => {
  it("accepts resharing with the original configuration", () => {
    expect(
      transitionResult(
        revokedGrant(),
        "reshare",
        grant({
          revision: 3,
          updatedAt: latest,
        }),
      ),
    ).toBe(true);
  });

  it("accepts explicitly changed sharing permissions", () => {
    expect(
      transitionResult(
        revokedGrant(),
        "reshare",
        collaborativeGrant({
          revision: 3,
          updatedAt: latest,
        }),
      ),
    ).toBe(true);
  });

  it("accepts resharing private associations", () => {
    expect(
      transitionResult(
        revokedGrant({
          mode: "associated",
          connectionId: null,
          recipientUserId: null,
        }),
        "reshare",
        associatedGrant({
          revision: 3,
          updatedAt: latest,
        }),
      ),
    ).toBe(true);
  });

  it("accepts same-millisecond resharing", () => {
    expect(
      transitionResult(
        revokedGrant(),
        "reshare",
        grant({
          revision: 3,
          updatedAt: later,
        }),
      ),
    ).toBe(true);
  });

  it.each([1, 2, 4, 5, 100])(
    "rejects incorrect reshare revision %i",
    (revision) => {
      expect(
        transitionResult(
          revokedGrant(),
          "reshare",
          grant({
            revision,
            updatedAt: latest,
          }),
        ),
      ).toBe(false);
    },
  );

  it("rejects resharing an active grant", () => {
    expect(
      transitionResult(
        grant(),
        "reshare",
        grant({
          revision: 2,
          updatedAt: later,
        }),
      ),
    ).toBe(false);
  });

  it("rejects resharing that leaves the grant revoked", () => {
    expect(
      transitionResult(
        revokedGrant(),
        "reshare",
        revokedGrant({
          revision: 3,
          updatedAt: latest,
        }),
      ),
    ).toBe(false);
  });

  it("rejects backwards reshare timestamps", () => {
    expect(
      transitionResult(
        revokedGrant(),
        "reshare",
        grant({
          revision: 3,
          updatedAt: now,
        }),
      ),
    ).toBe(false);
  });

  it("rejects retained revocation metadata", () => {
    expect(
      transitionResult(
        revokedGrant(),
        "reshare",
        grant({
          revision: 3,
          updatedAt: latest,
          revokedAt: later,
          revokedByUserId: owner,
        }),
      ),
    ).toBe(false);
  });

  it("rejects private to connected resharing", () => {
    expect(
      transitionResult(
        revokedGrant({
          mode: "associated",
          connectionId: null,
          recipientUserId: null,
        }),
        "reshare",
        grant({
          revision: 3,
          updatedAt: latest,
        }),
      ),
    ).toBe(false);
  });

  it("rejects connected to private resharing", () => {
    expect(
      transitionResult(
        revokedGrant(),
        "reshare",
        associatedGrant({
          revision: 3,
          updatedAt: latest,
        }),
      ),
    ).toBe(false);
  });
});

describe("protected sharing grant fields across transitions", () => {
  const transitions: SharingGrantTransition[] = [
    "update",
    "revoke",
    "reshare",
  ];

  function validTransition(
    transition: SharingGrantTransition,
  ): {
    previous: RelationshipSharingGrant;
    current: RelationshipSharingGrant;
  } {
    switch (transition) {
      case "update":
        return {
          previous: grant(),
          current: collaborativeGrant({
            revision: 2,
            updatedAt: later,
          }),
        };

      case "revoke":
        return {
          previous: grant(),
          current: revokedGrant(),
        };

      case "reshare":
        return {
          previous: revokedGrant(),
          current: grant({
            revision: 3,
            updatedAt: latest,
          }),
        };
    }
  }

  for (const transition of transitions) {
    describe(transition, () => {
      const { previous, current } =
        validTransition(transition);

      it("accepts the valid baseline transition", () => {
        expect(
          transitionResult(
            previous,
            transition,
            current,
          ),
        ).toBe(true);
      });

      it.each([
        { id: identifier(99) },
        { relationshipId: "relationship-b" },
        { connectionId: "connection-b" },
        { recipientUserId: "user-c" },
        {
          createdAt: "2026-12-28T10:00:00.000Z",
        },
        {
          resource: {
            ...current.resource,
            resourceId: "goal-b",
          },
        },
        {
          resource: {
            ...current.resource,
            resourceType: "milestone",
          },
        },
        {
          resource: {
            ...current.resource,
            module: "growth",
          },
        },
      ])("rejects protected field changes %j", (patch) => {
        expect(
          transitionResult(
            previous,
            transition,
            {
              ...current,
              ...patch,
            },
          ),
        ).toBe(false);
      });

      it("rejects internally consistent ownership transfers", () => {
        const foreign = {
          ...current,
          ownerUserId: "user-c",
          resource: {
            ...current.resource,
            ownerUserId: "user-c",
          },
          revokedByUserId:
            current.status === "revoked"
              ? "user-c"
              : null,
        };

        expect(
          sharingGrantResultSchema.safeParse(
            foreign,
          ).success,
        ).toBe(true);

        expect(
          transitionResult(
            previous,
            transition,
            foreign,
          ),
        ).toBe(false);
      });

      it("rejects malformed response structures", () => {
        expect(
          transitionResult(
            previous,
            transition,
            {
              ...current,
              unexpected: true,
            },
          ),
        ).toBe(false);
      });

      it("rejects malformed previous snapshots", () => {
        expect(() =>
          createSharingGrantTransitionSchema(
            {
              ...previous,
              revision: 0,
            },
            transition,
          ),
        ).toThrow();
      });
    });
  }
});

describe("complete sharing grant lifecycle", () => {
  it("validates creation, update, revocation and resharing", () => {
    const created = grant();

    const updated = collaborativeGrant({
      revision: 2,
      updatedAt: later,
    });

    const revoked = revokedGrant({
      mode: "collaborative",
      capabilities: [
        "details.edit",
        "progress.add",
      ],
      revision: 3,
      updatedAt: latest,
      revokedAt: latest,
    });

    const reshared = grant({
      revision: 4,
      updatedAt: latest,
    });

    expect(
      createSharingGrantResponseSchema(
        selection(created),
        owner,
      ).safeParse(created).success,
    ).toBe(true);

    expect(
      createUpdateSharingGrantResponseSchema(
        updateRequest(updated, 1),
        owner,
      ).safeParse(updated).success,
    ).toBe(true);

    expect(
      transitionResult(
        created,
        "update",
        updated,
      ),
    ).toBe(true);

    expect(
      createRevokeSharingGrantResponseSchema(
        revokeRequest(2),
        owner,
      ).safeParse(revoked).success,
    ).toBe(true);

    expect(
      transitionResult(
        updated,
        "revoke",
        revoked,
      ),
    ).toBe(true);

    expect(
      transitionResult(
        revoked,
        "revoke",
        revoked,
      ),
    ).toBe(true);

    expect(
      createReshareGrantResponseSchema(
        updateRequest(reshared, 3),
        owner,
      ).safeParse(reshared).success,
    ).toBe(true);

    expect(
      transitionResult(
        revoked,
        "reshare",
        reshared,
      ),
    ).toBe(true);

    expect(
      transitionResult(
        reshared,
        "update",
        reshared,
      ),
    ).toBe(true);
  });
});
