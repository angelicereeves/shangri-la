import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import type {
  RelationshipResourceReference,
} from "@/types/relationship/resources";

import {
  createSharingGrantId,
} from "./sharingGrantIdentity";

import {
  parseStoredSharingGrant,
} from "./sharingGrantIntegrity";

const resource: RelationshipResourceReference = {
  module: "goals",
  resourceType: "goal",
  resourceId: "goal-a",
  ownerUserId: "user-a",
};

const now = "2026-12-01T10:00:00.000Z";

const id = createSharingGrantId(
  resource,
  "relationship-a",
  "connection-a",
);

const grant = {
  id,
  ownerUserId: "user-a",
  relationshipId: "relationship-a",
  connectionId: "connection-a",
  recipientUserId: "user-b",
  resource,
  mode: "shared",
  capabilities: [],
  status: "active",
  revision: 1,
  createdAt: now,
  updatedAt: now,
  revokedAt: null,
  revokedByUserId: null,
};

describe("sharing grant identity", () => {
  it("generates deterministic identifiers", () => {
    expect(
      createSharingGrantId(
        resource,
        "relationship-a",
        "connection-a",
      ),
    ).toBe(id);

    expect(id).toMatch(/^[a-f0-9]{64}$/);
  });

  it("separates private associations from sharing", () => {
    expect(
      createSharingGrantId(
        resource,
        "relationship-a",
        null,
      ),
    ).not.toBe(id);
  });

  it("isolates different relationships", () => {
    expect(
      createSharingGrantId(
        resource,
        "relationship-b",
        "connection-a",
      ),
    ).not.toBe(id);
  });

  it("isolates replacement connections", () => {
    expect(
      createSharingGrantId(
        resource,
        "relationship-a",
        "connection-b",
      ),
    ).not.toBe(id);
  });

  it.each([
    { ownerUserId: "user-c" },
    { resourceId: "goal-b" },
    { resourceType: "milestone" },
    { module: "wellness" as const },
  ])(
    "isolates resource identities: %j",
    (patch) => {
      expect(
        createSharingGrantId(
          {
            ...resource,
            ...patch,
          },
          "relationship-a",
          "connection-a",
        ),
      ).not.toBe(id);
    },
  );

  it("rejects invalid identifiers", () => {
    expect(() =>
      createSharingGrantId(
        resource,
        "invalid/path",
        "connection-a",
      ),
    ).toThrow();
  });
});

describe("stored sharing grant integrity", () => {
  it("accepts canonical stored grants", () => {
    expect(
      parseStoredSharingGrant(grant, id),
    ).toEqual(grant);
  });

  it("rejects incorrect document identifiers", () => {
    expect(() =>
      parseStoredSharingGrant(
        grant,
        "incorrect-id",
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("rejects modified connection scopes", () => {
    expect(() =>
      parseStoredSharingGrant(
        {
          ...grant,
          connectionId: "connection-b",
        },
        id,
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("rejects modified relationship scopes", () => {
    expect(() =>
      parseStoredSharingGrant(
        {
          ...grant,
          relationshipId: "relationship-b",
        },
        id,
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("rejects modified resource identities", () => {
    expect(() =>
      parseStoredSharingGrant(
        {
          ...grant,
          resource: {
            ...resource,
            resourceId: "goal-b",
          },
        },
        id,
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("rejects mismatched ownership", () => {
    expect(() =>
      parseStoredSharingGrant(
        {
          ...grant,
          ownerUserId: "user-c",
        },
        id,
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("rejects malformed revisions", () => {
    expect(() =>
      parseStoredSharingGrant(
        {
          ...grant,
          revision: 0,
        },
        id,
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("rejects invalid revocation metadata", () => {
    expect(() =>
      parseStoredSharingGrant(
        {
          ...grant,
          status: "revoked",
        },
        id,
      ),
    ).toThrow("INTEGRITY_ERROR");
  });
});
