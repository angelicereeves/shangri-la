import {
  describe,
  expectTypeOf,
  it,
  vi,
} from "vitest";

import {
  createServiceContractHarness,
} from "../testing/serviceContractHarness";

import type {
  RelationshipService,
  RelationshipServiceRequest,
} from "./relationshipService";

import type {
  RelationshipOperationResult,
} from "./relationshipResponseRegistry";

import type {
  RelationshipSharingGrant,
} from "@/types/relationship/sharing";

vi.mock("./relationshipTransportBinding", () => ({
  relationshipTransport: vi.fn(),
}));

const owner = "user-a";
const recipient = "user-b";

const now = "2026-12-29T10:00:00.000Z";
const later = "2026-12-29T11:00:00.000Z";

function harness() {
  return createServiceContractHarness(owner);
}

function identifier(index = 1): string {
  return index.toString(16).padStart(64, "0");
}

function receipt() {
  return {
    id: "receipt-1",
    email: "person@example.com",
    relationshipId: null,
    status: "submitted" as const,
    createdAt: "2026-12-20T12:00:00.000Z",
    expiresAt: "2026-12-27T12:00:00.000Z",
    cancelledAt: null,
    connectionId: null,
  };
}

function cancelledReceipt() {
  return {
    ...receipt(),
    status: "cancelled" as const,
    cancelledAt: "2026-12-21T12:00:00.000Z",
  };
}

function resource(resourceId = "goal-a") {
  return {
    module: "goals" as const,
    resourceType: "goal",
    resourceId,
    ownerUserId: owner,
  };
}

function summary(resourceId = "goal-a") {
  return {
    reference: resource(resourceId),
    title: "Example goal",
    description: "Example description",
    categoryId: "category-a",
    categoryLabel: "Personal",
    archived: false,
    updatedAt: now,
  };
}

function definition() {
  return {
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
    resource: resource(),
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

function associatedGrant() {
  return grant({
    mode: "associated",
    connectionId: null,
    recipientUserId: null,
  });
}

function collaborativeGrant(
  overrides: Partial<RelationshipSharingGrant> = {},
) {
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
) {
  return grant({
    status: "revoked",
    revision: 2,
    updatedAt: later,
    revokedAt: later,
    revokedByUserId: owner,
    ...overrides,
  });
}

function foreignGrant() {
  return grant({
    ownerUserId: "foreign-owner",
    resource: {
      ...resource(),
      ownerUserId: "foreign-owner",
    },
  });
}

function distinctGrant(index: number) {
  return grant({
    id: identifier(index),
    resource: resource(`goal-${index}`),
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

function page<Item>(
  items: Item[],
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

describe("Relationship email receipt service contracts", () => {
  it("retrieves only the requested receipt", async () => {
    const request = {
      operation: "emailReceipt.get",
      input: { receiptId: receipt().id },
    } satisfies RelationshipServiceRequest<"emailReceipt.get">;

    const test = harness();

    await test.verify(request, receipt(), true);

    await test.verify(request, {
      ...receipt(),
      id: "foreign-receipt",
    }, false);

    for (const field of [
      "ownerUserId",
      "recipientUserId",
      "invitationId",
      "accountExists",
      "recipientExists",
      "deliveryStatus",
      "privateNotes",
    ]) {
      await test.verify(request, {
        ...receipt(),
        [field]: "private-value",
      }, false);
    }
  });

  it("preserves valid receipt lifecycle states", async () => {
    const test = harness();

    const request = {
      operation: "emailReceipt.get",
      input: { receiptId: receipt().id },
    } as const;

    await test.verify(request, cancelledReceipt(), true);

    await test.verify(request, {
      ...receipt(),
      status: "expired",
    }, true);

    await test.verify(request, {
      ...receipt(),
      status: "accepted",
      relationshipId: "relationship-a",
      connectionId: "connection-a",
    }, true);

    await test.verify(request, {
      ...receipt(),
      status: "accepted",
    }, false);
  });

  it("enforces cancellation outcomes and identity", async () => {
    const request = {
      operation: "emailReceipt.cancel",
      input: { receiptId: receipt().id },
    } satisfies RelationshipServiceRequest<"emailReceipt.cancel">;

    const test = harness();

    await test.verify(request, cancelledReceipt(), true);

    await test.verify(request, {
      ...receipt(),
      status: "expired",
    }, true);

    await test.verify(request, receipt(), false);

    await test.verify(request, {
      ...cancelledReceipt(),
      id: "foreign-receipt",
    }, false);

    await test.verify(request, {
      ...cancelledReceipt(),
      recipientUserId: recipient,
    }, false);
  });

  it("normalizes the default receipt page limit", async () => {
    const request = {
      operation: "emailReceipt.list",
      input: {},
    } satisfies RelationshipServiceRequest<"emailReceipt.list">;

    const items = Array.from(
      { length: 26 },
      (_, index) => ({
        ...receipt(),
        id: `receipt-${index}`,
      }),
    );

    const test = harness();

    await test.verify(request, page([]), true);

    await test.verify(
      request,
      page(items.slice(0, 25)),
      true,
    );

    await test.verify(request, page(items), false);
  });

  it("enforces receipt pagination boundaries", async () => {
    const first = receipt();

    const second = {
      ...receipt(),
      id: "receipt-2",
    };

    const request = {
      operation: "emailReceipt.list",
      input: { limit: 1, afterId: first.id },
    } satisfies RelationshipServiceRequest<"emailReceipt.list">;

    const test = harness();

    await test.verify(
      request,
      page([second], second.id),
      true,
    );

    await test.verify(
      request,
      page([first]),
      false,
    );

    await test.verify(
      request,
      page([second], "foreign-cursor"),
      false,
    );

    await test.verify(
      request,
      page([first, second]),
      false,
    );

    await test.verify(request, page([{
      ...second,
      recipientUserId: recipient,
    }]), false);
  });
});

describe("Relationship resource discovery service contracts", () => {
  it("retrieves the requested definition catalog", async () => {
    const request = {
      operation: "resource.definitions",
      input: { module: "goals" },
    } satisfies RelationshipServiceRequest<"resource.definitions">;

    const test = harness();

    await test.verify(request, [], true);

    await test.verify(
      request,
      [definition()],
      true,
    );

    await test.verify(request, [{
      ...definition(),
      module: "growth",
      resourceType: "skill",
    }], false);

    await test.verify(request, [{
      ...definition(),
      module: "journal",
      resourceType: "entry",
    }], false);

    await test.verify(request, [{
      ...definition(),
      collectionPath: "private/path",
    }], false);
  });

  it("supports unfiltered definition discovery", async () => {
    const test = harness();

    const request = {
      operation: "resource.definitions",
      input: {},
    } as const;

    await test.verify(request, [
      definition(),
      {
        ...definition(),
        module: "growth",
        resourceType: "skill",
      },
    ], true);

    await test.verify(request, [
      definition(),
      definition(),
    ], false);
  });

  it("binds discovered resources to the requested owner and type", async () => {
    const request = {
      operation: "resource.listOwned",
      input: {
        module: "goals",
        resourceType: "goal",
      },
    } satisfies RelationshipServiceRequest<"resource.listOwned">;

    const test = harness();

    await test.verify(
      request,
      page([summary()]),
      true,
    );

    for (const mismatch of [
      { ownerUserId: "foreign-owner" },
      { module: "growth" },
      { resourceType: "milestone" },
    ]) {
      await test.verify(request, page([{
        ...summary(),
        reference: {
          ...resource(),
          ...mismatch,
        },
      }]), false);
    }

    await test.verify(request, page([{
      ...summary(),
      privateNotes: "private",
    }]), false);

    await test.verify(request, page([{
      ...summary(),
      content: { private: true },
    }]), false);
  });

  it("enforces resource category filtering", async () => {
    const request = {
      operation: "resource.listOwned",
      input: {
        module: "goals",
        resourceType: "goal",
        categoryId: "category-a",
      },
    } satisfies RelationshipServiceRequest<"resource.listOwned">;

    const test = harness();

    await test.verify(request, page([]), true);

    await test.verify(
      request,
      page([summary()]),
      true,
    );

    await test.verify(request, page([{
      ...summary(),
      categoryId: "category-b",
    }]), false);

    await test.verify(request, page([{
      ...summary(),
      categoryId: null,
      categoryLabel: null,
    }]), false);
  });

  it("normalizes resource discovery pagination", async () => {
    const request = {
      operation: "resource.listOwned",
      input: {
        module: "goals",
        resourceType: "goal",
      },
    } satisfies RelationshipServiceRequest<"resource.listOwned">;

    const items = Array.from(
      { length: 26 },
      (_, index) => summary(`goal-${index}`),
    );

    const test = harness();

    await test.verify(
      request,
      page(items.slice(0, 25)),
      true,
    );

    await test.verify(request, page(items), false);
  });

  it("rejects non-advancing resource cursors", async () => {
    const request = {
      operation: "resource.listOwned",
      input: {
        module: "goals",
        resourceType: "goal",
        afterId: "goal-a",
        limit: 1,
      },
    } satisfies RelationshipServiceRequest<"resource.listOwned">;

    const test = harness();

    await test.verify(
      request,
      page([summary("goal-b")], "goal-b"),
      true,
    );

    await test.verify(
      request,
      page([summary("goal-a")], "goal-a"),
      false,
    );

    await test.verify(
      request,
      page([summary("goal-b")], "foreign-cursor"),
      false,
    );
  });
});

describe("Relationship sharing creation contracts", () => {
  it("normalizes default sharing capabilities", async () => {
    const request = {
      operation: "sharing.create",
      input: {
        relationshipId: "relationship-a",
        resource: resource(),
        mode: "shared",
      },
    } satisfies RelationshipServiceRequest<"sharing.create">;

    const test = harness();

    await test.verify(request, grant(), true);

    await test.verify(request, grant({
      revision: 8,
      updatedAt: later,
    }), true);

    for (const invalid of [
      foreignGrant(),
      associatedGrant(),
      collaborativeGrant(),
      revokedGrant(),
      grant({ relationshipId: "relationship-b" }),
      grant({ resource: resource("goal-b") }),
      { ...grant(), privateNotes: "private" },
    ]) {
      await test.verify(request, invalid, false);
    }
  });

  it("preserves private associations", async () => {
    const value = associatedGrant();

    const request = {
      operation: "sharing.create",
      input: selection(value),
    } satisfies RelationshipServiceRequest<"sharing.create">;

    const test = harness();

    await test.verify(request, value, true);

    await test.verify(request, {
      ...value,
      recipientUserId: recipient,
    }, false);
  });

  it("matches collaborative capability sets", async () => {
    const value = collaborativeGrant();

    const request = {
      operation: "sharing.create",
      input: {
        ...selection(value),
        capabilities: [
          "progress.add",
          "details.edit",
        ],
      },
    } satisfies RelationshipServiceRequest<"sharing.create">;

    const test = harness();

    await test.verify(request, value, true);

    await test.verify(request, {
      ...value,
      capabilities: ["details.edit"],
    }, false);

    await test.verify(request, {
      ...value,
      capabilities: [
        ...value.capabilities,
        "resource.delete",
      ],
    }, false);
  });
});

describe("Relationship sharing update contracts", () => {
  it("accepts unchanged or incremented revisions", async () => {
    const request = {
      operation: "sharing.update",
      input: {
        grantId: identifier(),
        expectedRevision: 4,
        mode: "shared",
      },
    } satisfies RelationshipServiceRequest<"sharing.update">;

    const test = harness();

    for (const revision of [4, 5]) {
      await test.verify(
        request,
        grant({ revision }),
        true,
      );
    }

    for (const revision of [1, 3, 6, 100]) {
      await test.verify(
        request,
        grant({ revision }),
        false,
      );
    }

    await test.verify(request, grant({
      id: identifier(2),
      revision: 5,
    }), false);

    await test.verify(request, grant({
      ...foreignGrant(),
      revision: 5,
    }), false);
  });

  it("requires the requested collaboration configuration", async () => {
    const value = collaborativeGrant({
      revision: 2,
      updatedAt: later,
    });

    const request = {
      operation: "sharing.update",
      input: updateRequest(value),
    } satisfies RelationshipServiceRequest<"sharing.update">;

    const test = harness();

    await test.verify(request, value, true);

    await test.verify(request, grant({
      revision: 2,
    }), false);

    await test.verify(request, {
      ...value,
      capabilities: ["details.edit"],
    }, false);

    await test.verify(request, revokedGrant(), false);
  });
});

describe("Relationship sharing revocation contracts", () => {
  it("supports historical idempotent revocation", async () => {
    const test = harness();

    for (const expectedRevision of [1, 2, 10, 100]) {
      await test.verify({
        operation: "sharing.revoke",
        input: {
          grantId: identifier(),
          expectedRevision,
        },
      }, revokedGrant(), true);
    }
  });

  it("rejects incorrect revocation results", async () => {
    const request = {
      operation: "sharing.revoke",
      input: {
        grantId: identifier(),
        expectedRevision: 1,
      },
    } satisfies RelationshipServiceRequest<"sharing.revoke">;

    const test = harness();

    await test.verify(request, grant(), false);

    await test.verify(request, revokedGrant({
      id: identifier(2),
    }), false);

    await test.verify(request, revokedGrant({
      revokedAt: null,
    }), false);

    await test.verify(request, revokedGrant({
      revokedByUserId: null,
    }), false);

    await test.verify(request, revokedGrant({
      ownerUserId: "foreign-owner",
      resource: foreignGrant().resource,
      revokedByUserId: "foreign-owner",
    }), false);
  });
});

describe("Relationship sharing restoration contracts", () => {
  it("requires exactly one revision increment", async () => {
    const request = {
      operation: "sharing.reshare",
      input: updateRequest(grant(), 2),
    } satisfies RelationshipServiceRequest<"sharing.reshare">;

    const test = harness();

    await test.verify(request, grant({
      revision: 3,
      updatedAt: later,
    }), true);

    for (const revision of [1, 2, 4, 100]) {
      await test.verify(
        request,
        grant({ revision }),
        false,
      );
    }

    await test.verify(request, revokedGrant({
      revision: 3,
    }), false);

    await test.verify(request, collaborativeGrant({
      revision: 3,
    }), false);

    await test.verify(request, grant({
      id: identifier(2),
      revision: 3,
    }), false);
  });
});

describe("Relationship sharing retrieval contracts", () => {
  it("retrieves only the requested owned grant", async () => {
    const request = {
      operation: "sharing.get",
      input: { grantId: identifier() },
    } satisfies RelationshipServiceRequest<"sharing.get">;

    const test = harness();

    for (const valid of [
      grant(),
      associatedGrant(),
      collaborativeGrant(),
      revokedGrant(),
    ]) {
      await test.verify(request, valid, true);
    }

    await test.verify(request, distinctGrant(2), false);
    await test.verify(request, foreignGrant(), false);

    await test.verify(request, {
      ...grant(),
      internalMetadata: true,
    }, false);
  });

  it("isolates grant retrieval by authenticated account", async () => {
    const test =
      createServiceContractHarness("different-owner");

    await test.verify({
      operation: "sharing.get",
      input: { grantId: identifier() },
    }, grant(), false);
  });
});

describe("Relationship sharing pagination contracts", () => {
  it("normalizes the default sharing page limit", async () => {
    const request = {
      operation: "sharing.list",
      input: {},
    } satisfies RelationshipServiceRequest<"sharing.list">;

    const items = Array.from(
      { length: 51 },
      (_, index) => distinctGrant(index + 1),
    );

    const test = harness();

    await test.verify(request, page([]), true);

    await test.verify(
      request,
      page(items.slice(0, 50), identifier(50)),
      true,
    );

    await test.verify(request, page(items), false);
  });

  it("enforces grant ownership and ordering", async () => {
    const request = {
      operation: "sharing.list",
      input: { limit: 2 },
    } satisfies RelationshipServiceRequest<"sharing.list">;

    const first = distinctGrant(1);
    const second = distinctGrant(2);

    const test = harness();

    await test.verify(
      request,
      page([first, second], second.id),
      true,
    );

    for (const invalid of [
      page([second, first]),
      page([first, first]),
      page([foreignGrant()]),
      page([first], second.id),
      page([first, second, distinctGrant(3)]),
    ]) {
      await test.verify(request, invalid, false);
    }
  });

  it("enforces relationship and lifecycle filters", async () => {
    const request = {
      operation: "sharing.list",
      input: {
        relationshipId: "relationship-a",
        status: "active",
      },
    } satisfies RelationshipServiceRequest<"sharing.list">;

    const test = harness();

    await test.verify(
      request,
      page([grant()]),
      true,
    );

    await test.verify(
      request,
      page([revokedGrant()]),
      false,
    );

    await test.verify(request, page([
      grant({ relationshipId: "relationship-b" }),
    ]), false);
  });

  it("rejects repeated or earlier sharing cursors", async () => {
    const request = {
      operation: "sharing.list",
      input: {
        afterId: identifier(2),
        limit: 1,
      },
    } satisfies RelationshipServiceRequest<"sharing.list">;

    const test = harness();

    await test.verify(
      request,
      page([distinctGrant(3)], identifier(3)),
      true,
    );

    for (const index of [1, 2]) {
      await test.verify(
        request,
        page([distinctGrant(index)]),
        false,
      );
    }
  });
});

describe("Relationship bulk sharing contracts", () => {
  it("preserves selection ordering and result counts", async () => {
    const first = distinctGrant(1);
    const second = distinctGrant(2);

    const request = {
      operation: "sharing.bulkCreate",
      input: {
        selections: [
          selection(first),
          selection(second),
        ],
      },
    } satisfies RelationshipServiceRequest<"sharing.bulkCreate">;

    const test = harness();

    for (const createdCount of [0, 1, 2]) {
      await test.verify(request, bulk(
        [first, second],
        createdCount,
        2 - createdCount,
      ), true);
    }

    for (const invalid of [
      bulk([second, first]),
      bulk([first]),
      bulk([first, first]),
      bulk([first, distinctGrant(3)]),
      bulk([first, second, distinctGrant(3)]),
      bulk([first, second], 1, 0),
      bulk([first, second], 2, 2),
      bulk([first, second], -1, 3),
      bulk([first, second], 0.5, 1.5),
    ]) {
      await test.verify(request, invalid, false);
    }
  });

  it("rejects substituted grant identities and permissions", async () => {
    const first = distinctGrant(1);
    const second = distinctGrant(2);

    const request = {
      operation: "sharing.bulkCreate",
      input: {
        selections: [
          selection(first),
          selection(second),
        ],
      },
    } satisfies RelationshipServiceRequest<"sharing.bulkCreate">;

    const test = harness();

    for (const invalid of [
      {
        ...second,
        relationshipId: "relationship-b",
      },
      {
        ...second,
        ownerUserId: "foreign-owner",
        resource: {
          ...second.resource,
          ownerUserId: "foreign-owner",
        },
      },
      {
        ...second,
        mode: "associated" as const,
        connectionId: null,
        recipientUserId: null,
      },
      {
        ...second,
        status: "revoked" as const,
        revision: 2,
        updatedAt: later,
        revokedAt: later,
        revokedByUserId: owner,
      },
    ]) {
      await test.verify(
        request,
        bulk([first, invalid]),
        false,
      );
    }
  });
});

describe("Relationship sharing service return types", () => {
  it("preserves all twelve operation-specific result types", () => {
    type Operations =
      | "emailReceipt.get"
      | "emailReceipt.list"
      | "emailReceipt.cancel"
      | "resource.definitions"
      | "resource.listOwned"
      | "sharing.create"
      | "sharing.update"
      | "sharing.revoke"
      | "sharing.reshare"
      | "sharing.get"
      | "sharing.list"
      | "sharing.bulkCreate";

    function execute<
      Request extends RelationshipServiceRequest<Operations>,
    >(
      service: RelationshipService,
      request: Request,
    ) {
      return service(request, {
        expectedUserId: owner,
      });
    }

    type Actual = {
      [Operation in Operations]: ReturnType<
        typeof execute<RelationshipServiceRequest<Operation>>
      >;
    };

    type Expected = {
      [Operation in Operations]:
        Promise<RelationshipOperationResult<Operation>>;
    };

    expectTypeOf<Actual>().toEqualTypeOf<Expected>();
  });
});
