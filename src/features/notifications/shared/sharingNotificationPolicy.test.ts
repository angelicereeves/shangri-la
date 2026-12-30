import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  RelationshipSharingGrant,
} from "@/types/relationship/sharing";

import {
  resolveSharingNotificationEvents,
} from "./sharingNotificationPolicy";

const now = "2026-12-28T10:00:00.000Z";
const later = "2026-12-28T11:00:00.000Z";

const shared: RelationshipSharingGrant = {
  id: "grant-a",
  ownerUserId: "owner-a",
  relationshipId: "relationship-a",
  connectionId: "connection-a",
  recipientUserId: "recipient-a",

  resource: {
    module: "goals",
    resourceType: "goal",
    resourceId: "goal-a",
    ownerUserId: "owner-a",
  },

  mode: "shared",
  capabilities: [],
  status: "active",
  revision: 1,
  createdAt: now,
  updatedAt: now,
  revokedAt: null,
  revokedByUserId: null,
};

const collaborative: RelationshipSharingGrant = {
  ...shared,
  mode: "collaborative",
  capabilities: ["progress.add"],
};

const associated: RelationshipSharingGrant = {
  ...shared,
  id: "association-a",
  mode: "associated",
  connectionId: null,
  recipientUserId: null,
};

function next(
  grant: RelationshipSharingGrant,
  changes: Partial<RelationshipSharingGrant> = {},
): RelationshipSharingGrant {
  return {
    ...grant,
    revision: grant.revision + 1,
    updatedAt: later,
    ...changes,
  };
}

function revoke(
  grant: RelationshipSharingGrant,
): RelationshipSharingGrant {
  return next(grant, {
    status: "revoked",
    revokedAt: later,
    revokedByUserId: grant.ownerUserId,
  });
}

describe("new sharing notifications", () => {
  it("notifies recipients of new shared resources", () => {
    expect(
      resolveSharingNotificationEvents(
        null,
        shared,
      ),
    ).toEqual([
      "relationship.resource.shared",
    ]);
  });

  it("notifies recipients of new collaborative resources", () => {
    expect(
      resolveSharingNotificationEvents(
        null,
        collaborative,
      ),
    ).toEqual([
      "relationship.resource.shared",
      "relationship.resource.collaborationGranted",
    ]);
  });

  it("does not notify anyone about private associations", () => {
    expect(
      resolveSharingNotificationEvents(
        null,
        associated,
      ),
    ).toEqual([]);
  });
});

describe("sharing permission transitions", () => {
  it("notifies when collaboration is granted", () => {
    expect(
      resolveSharingNotificationEvents(
        shared,
        next(shared, {
          mode: "collaborative",
          capabilities: ["progress.add"],
        }),
      ),
    ).toEqual([
      "relationship.resource.collaborationGranted",
    ]);
  });

  it("notifies when capabilities are expanded", () => {
    expect(
      resolveSharingNotificationEvents(
        collaborative,
        next(collaborative, {
          capabilities: [
            "details.edit",
            "progress.add",
          ],
        }),
      ),
    ).toEqual([
      "relationship.resource.collaborationGranted",
    ]);
  });

  it("notifies when capabilities are reduced", () => {
    const expanded = {
      ...collaborative,
      capabilities: [
        "details.edit",
        "progress.add",
      ],
    };

    expect(
      resolveSharingNotificationEvents(
        expanded,
        next(expanded, {
          capabilities: ["progress.add"],
        }),
      ),
    ).toEqual([
      "relationship.resource.permissionRevoked",
    ]);
  });

  it("notifies when collaboration becomes view-only", () => {
    expect(
      resolveSharingNotificationEvents(
        collaborative,
        next(collaborative, {
          mode: "shared",
          capabilities: [],
        }),
      ),
    ).toEqual([
      "relationship.resource.permissionRevoked",
    ]);
  });

  it("supports simultaneous permission additions and removals", () => {
    expect(
      resolveSharingNotificationEvents(
        collaborative,
        next(collaborative, {
          capabilities: ["details.edit"],
        }),
      ),
    ).toEqual([
      "relationship.resource.collaborationGranted",
      "relationship.resource.permissionRevoked",
    ]);
  });

  it("does not notify for unchanged permissions", () => {
    expect(
      resolveSharingNotificationEvents(
        collaborative,
        next(collaborative),
      ),
    ).toEqual([]);
  });

  it("does not notify for reordered capabilities", () => {
    const expanded = {
      ...collaborative,
      capabilities: [
        "details.edit",
        "progress.add",
      ],
    };

    expect(
      resolveSharingNotificationEvents(
        expanded,
        next(expanded, {
          capabilities: [
            "progress.add",
            "details.edit",
          ],
        }),
      ),
    ).toEqual([]);
  });
});

describe("sharing revocation and restoration", () => {
  it.each([
    shared,
    collaborative,
  ])("notifies when external access is revoked", (grant) => {
    expect(
      resolveSharingNotificationEvents(
        grant,
        revoke(grant),
      ),
    ).toEqual([
      "relationship.resource.permissionRevoked",
    ]);
  });

  it("does not notify when a private association is revoked", () => {
    expect(
      resolveSharingNotificationEvents(
        associated,
        revoke(associated),
      ),
    ).toEqual([]);
  });

  it("notifies when a resource is explicitly reshared", () => {
    const revoked = revoke(shared);

    expect(
      resolveSharingNotificationEvents(
        revoked,
        next(revoked, {
          status: "active",
          revokedAt: null,
          revokedByUserId: null,
        }),
      ),
    ).toEqual([
      "relationship.resource.shared",
    ]);
  });

  it("notifies when collaborative access is explicitly restored", () => {
    const revoked = revoke(collaborative);

    expect(
      resolveSharingNotificationEvents(
        revoked,
        next(revoked, {
          status: "active",
          revokedAt: null,
          revokedByUserId: null,
        }),
      ),
    ).toEqual([
      "relationship.resource.shared",
      "relationship.resource.collaborationGranted",
    ]);
  });
});

describe("sharing notification integrity", () => {
  it("does not notify on identical retries", () => {
    expect(
      resolveSharingNotificationEvents(
        shared,
        shared,
      ),
    ).toEqual([]);
  });

  it("rejects mismatched grant identifiers", () => {
    expect(() =>
      resolveSharingNotificationEvents(
        shared,
        next(shared, {
          id: "different-grant",
        }),
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects mismatched recipients", () => {
    expect(() =>
      resolveSharingNotificationEvents(
        shared,
        next(shared, {
          recipientUserId: "outsider",
        }),
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects mismatched resource identities", () => {
    expect(() =>
      resolveSharingNotificationEvents(
        shared,
        next(shared, {
          resource: {
            ...shared.resource,
            resourceId: "different-goal",
          },
        }),
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects permission changes without a revision", () => {
    expect(() =>
      resolveSharingNotificationEvents(
        shared,
        collaborative,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects skipped revisions", () => {
    expect(() =>
      resolveSharingNotificationEvents(
        shared,
        {
          ...shared,
          revision: 4,
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects backward revisions", () => {
    expect(() =>
      resolveSharingNotificationEvents(
        next(shared),
        shared,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });
});
