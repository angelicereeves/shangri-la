import {
  describe,
  expect,
  it,
} from "vitest";

import {
  buildRelationshipRecord,
  buildAcceptedConnectionCandidate,
  disconnectConnection,
} from "../connectionPolicy";

import {
  createResourceRegistry,
} from "../resources/resourceRegistry";

import {
  buildSharingGrant,
  updateSharingGrant,
  revokeSharingGrant,
} from "./sharingPolicy";

import {
  resolveResourcePermissions,
  assertResourceCapability,
  assertResourceViewPermission,
} from "./permissionResolution";

import type {
  RelationshipResourceReference,
  ResourceSharingMode,
} from "@/types/relationship/resources";

const now = "2026-12-01T10:00:00.000Z";
const later = "2026-12-01T11:00:00.000Z";

const registry = createResourceRegistry([
  {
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
        description: "Record progress.",
      },
      {
        id: "details.edit",
        label: "Edit details",
        description: "Edit goal details.",
      },
    ],
  },
]);

const resource: RelationshipResourceReference = {
  module: "goals",
  resourceType: "goal",
  resourceId: "goal-a",
  ownerUserId: "user-a",
};

const connection =
  buildAcceptedConnectionCandidate({
    id: "connection-a",
    invitationId: "invitation-a",
    initiatedByUserId: "user-a",
    acceptedByUserId: "user-b",
    now,
  });

const independent =
  buildRelationshipRecord({
    id: "relationship-a",
    ownerUserId: "user-a",
    presentation: {
      name: "Partner",
      category: "romantic",
    },
    now,
  });

const relationship = {
  ...independent,
  connectionId: connection.id,
};

const context = {
  actorUserId: "user-a",
  relationship,
  connection,
  registry,
  now,
};

function selection(
  mode: ResourceSharingMode = "shared",
) {
  return {
    relationshipId: relationship.id,
    resource,
    mode,
    capabilities:
      mode === "collaborative"
        ? ["progress.add"]
        : [],
  };
}

function grant(
  mode: ResourceSharingMode = "shared",
) {
  return buildSharingGrant(
    "grant-a",
    selection(mode),
    context,
  );
}

function permissionContext(
  mode: ResourceSharingMode = "shared",
) {
  return {
    actorUserId: "user-b",
    resource,
    grant: grant(mode),
    connection,
    registry,
  };
}

describe("sharing grant lifecycle", () => {
  it("creates a private association without a connection", () => {
    const result = buildSharingGrant(
      "grant-a",
      selection("associated"),
      {
        ...context,
        relationship: independent,
        connection: null,
      },
    );

    expect(result.connectionId).toBeNull();
    expect(result.recipientUserId).toBeNull();
    expect(result.mode).toBe("associated");
  });

  it("creates an explicitly addressed shared grant", () => {
    expect(grant()).toMatchObject({
      ownerUserId: "user-a",
      recipientUserId: "user-b",
      connectionId: "connection-a",
      revision: 1,
      status: "active",
    });
  });

  it("preserves explicit collaborative capabilities", () => {
    expect(
      grant("collaborative").capabilities,
    ).toEqual(["progress.add"]);
  });

  it("rejects sharing without a connection", () => {
    expect(() =>
      buildSharingGrant(
        "grant-a",
        selection(),
        {
          ...context,
          relationship: independent,
          connection: null,
        },
      ),
    ).toThrow("CONNECTION_UNAVAILABLE");
  });

  it("rejects sharing another owner's resource", () => {
    expect(() =>
      buildSharingGrant(
        "grant-a",
        {
          ...selection(),
          resource: {
            ...resource,
            ownerUserId: "user-c",
          },
        },
        context,
      ),
    ).toThrow("PERMISSION_DENIED");
  });

  it("rejects archived relationships", () => {
    expect(() =>
      buildSharingGrant(
        "grant-a",
        selection(),
        {
          ...context,
          relationship: {
            ...relationship,
            status: "archived",
            archivedAt: now,
          },
        },
      ),
    ).toThrow("CONFLICT");
  });

  it("rejects unsupported capabilities", () => {
    expect(() =>
      buildSharingGrant(
        "grant-a",
        {
          ...selection("collaborative"),
          capabilities: ["resource.delete"],
        },
        context,
      ),
    ).toThrow("PERMISSION_DENIED");
  });

  it("rejects editing capabilities on read-only grants", () => {
    expect(() =>
      buildSharingGrant(
        "grant-a",
        {
          ...selection(),
          capabilities: ["progress.add"],
        },
        context,
      ),
    ).toThrow();
  });

  it("updates permissions with revision protection", () => {
    const result = updateSharingGrant(
      grant(),
      {
        grantId: "grant-a",
        expectedRevision: 1,
        mode: "collaborative",
        capabilities: ["progress.add"],
      },
      {
        ...context,
        now: later,
      },
    );

    expect(result.revision).toBe(2);
    expect(result.mode).toBe("collaborative");
    expect(result.createdAt).toBe(now);
    expect(result.updatedAt).toBe(later);
  });

  it("rejects stale permission updates", () => {
    expect(() =>
      updateSharingGrant(
        grant(),
        {
          grantId: "grant-a",
          expectedRevision: 2,
          mode: "shared",
        },
        context,
      ),
    ).toThrow("CONFLICT");
  });

  it("preserves unchanged grants", () => {
    const original = grant();

    expect(
      updateSharingGrant(
        original,
        {
          grantId: original.id,
          expectedRevision: 1,
          mode: "shared",
        },
        context,
      ),
    ).toBe(original);
  });

  it("prevents transferring grants to a new connection", () => {
    const replacement = {
      ...connection,
      id: "connection-b",
    };

    expect(() =>
      updateSharingGrant(
        grant(),
        {
          grantId: "grant-a",
          expectedRevision: 1,
          mode: "shared",
        },
        {
          ...context,
          connection: replacement,
          relationship: {
            ...relationship,
            connectionId: replacement.id,
          },
        },
      ),
    ).toThrow("CONFLICT");
  });

  it("allows owner revocation", () => {
    const result = revokeSharingGrant(
      grant(),
      "user-a",
      1,
      later,
    );

    expect(result).toMatchObject({
      status: "revoked",
      revision: 2,
      revokedByUserId: "user-a",
      revokedAt: later,
    });
  });

  it("rejects recipient revocation of owner grants", () => {
    expect(() =>
      revokeSharingGrant(
        grant(),
        "user-b",
        1,
        later,
      ),
    ).toThrow("PERMISSION_DENIED");
  });

  it("supports repeated revocation", () => {
    const revoked = revokeSharingGrant(
      grant(),
      "user-a",
      1,
      later,
    );

    expect(
      revokeSharingGrant(
        revoked,
        "user-a",
        1,
        later,
      ),
    ).toBe(revoked);
  });

  it("prevents modifying revoked grants", () => {
    const revoked = revokeSharingGrant(
      grant(),
      "user-a",
      1,
      later,
    );

    expect(() =>
      updateSharingGrant(
        revoked,
        {
          grantId: "grant-a",
          expectedRevision: 2,
          mode: "shared",
        },
        {
          ...context,
          now: later,
        },
      ),
    ).toThrow("CONFLICT");
  });
});

describe("effective resource permissions", () => {
  it("preserves owner access and sharing management", () => {
    expect(
      resolveResourcePermissions({
        ...permissionContext(),
        actorUserId: "user-a",
        grant: null,
        connection: null,
      }),
    ).toMatchObject({
      canView: true,
      canManageSharing: true,
    });
  });

  it("denies access without an explicit grant", () => {
    expect(
      resolveResourcePermissions({
        ...permissionContext(),
        grant: null,
      }).canView,
    ).toBe(false);
  });

  it("denies access to unrelated accounts", () => {
    expect(
      resolveResourcePermissions({
        ...permissionContext(),
        actorUserId: "user-c",
      }).canView,
    ).toBe(false);
  });

  it("keeps private associations private", () => {
    expect(
      resolveResourcePermissions(
        permissionContext("associated"),
      ).canView,
    ).toBe(false);
  });

  it("allows read-only access without editing", () => {
    expect(
      resolveResourcePermissions(
        permissionContext(),
      ),
    ).toEqual({
      canView: true,
      canCollaborate: false,
      canManageSharing: false,
      capabilities: [],
    });
  });

  it("allows only explicitly granted capabilities", () => {
    const permissions =
      resolveResourcePermissions(
        permissionContext("collaborative"),
      );

    expect(() =>
      assertResourceCapability(
        permissions,
        "progress.add",
      ),
    ).not.toThrow();

    for (const capability of [
      "details.edit",
      "resource.delete",
      "sharing.manage",
      "ownership.transfer",
    ]) {
      expect(() =>
        assertResourceCapability(
          permissions,
          capability,
        ),
      ).toThrow("PERMISSION_DENIED");
    }
  });

  it("immediately denies disconnected access", () => {
    const disconnected =
      disconnectConnection(
        connection,
        "user-a",
        later,
      );

    expect(
      resolveResourcePermissions({
        ...permissionContext("collaborative"),
        connection: disconnected,
      }).canView,
    ).toBe(false);
  });

  it("does not restore grants after reconnection", () => {
    expect(
      resolveResourcePermissions({
        ...permissionContext(),
        connection: {
          ...connection,
          id: "connection-b",
        },
      }).canView,
    ).toBe(false);
  });

  it("denies revoked grants", () => {
    expect(
      resolveResourcePermissions({
        ...permissionContext(),
        grant: revokeSharingGrant(
          grant(),
          "user-a",
          1,
          later,
        ),
      }).canView,
    ).toBe(false);
  });

  it.each([
    { resourceId: "goal-b" },
    { ownerUserId: "user-c" },
    { resourceType: "milestone" },
    { module: "wellness" as const },
  ])(
    "denies mismatched resources: %j",
    (patch) => {
      expect(
        resolveResourcePermissions({
          ...permissionContext(),
          resource: {
            ...resource,
            ...patch,
          },
        }).canView,
      ).toBe(false);
    },
  );

  it("denies unsupported stored capabilities", () => {
    expect(
      resolveResourcePermissions({
        ...permissionContext("collaborative"),
        grant: {
          ...grant("collaborative"),
          capabilities: ["resource.delete"],
        },
      }).canView,
    ).toBe(false);
  });

  it("denies malformed stored grants", () => {
    expect(
      resolveResourcePermissions({
        ...permissionContext(),
        grant: {
          ...grant(),
          revision: 0,
        },
      }).canView,
    ).toBe(false);
  });

  it("enforces explicit view authorization", () => {
    const permissions =
      resolveResourcePermissions({
        ...permissionContext(),
        grant: null,
      });

    expect(() =>
      assertResourceViewPermission(
        permissions,
      ),
    ).toThrow("PERMISSION_DENIED");
  });
});
