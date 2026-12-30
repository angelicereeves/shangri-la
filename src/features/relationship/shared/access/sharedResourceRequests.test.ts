import {
  describe,
  expect,
  it,
} from "vitest";

import {
  getSharedResourceSchema,
  listSharedResourcesSchema,
  sharedResourceAccessRequestSchema,
} from "@/lib/validation/relationship/sharedResources";

describe("shared resource retrieval requests", () => {
  it("accepts an individual grant identifier", () => {
    expect(
      getSharedResourceSchema.parse({
        grantId: "grant-a",
      }),
    ).toEqual({
      grantId: "grant-a",
    });
  });

  it.each([
    { actorUserId: "another-user" },
    { ownerUserId: "another-user" },
    { recipientUserId: "another-user" },
    { canView: true },
    { bypassAuthorization: true },
  ])(
    "rejects unauthorized request overrides",
    (override) => {
      expect(
        getSharedResourceSchema.safeParse({
          grantId: "grant-a",
          ...override,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects malformed grant identifiers", () => {
    expect(
      getSharedResourceSchema.safeParse({
        grantId: "invalid/path",
      }).success,
    ).toBe(false);
  });
});

describe("shared resource listing requests", () => {
  it("provides bounded default pagination", () => {
    expect(
      listSharedResourcesSchema.parse({}),
    ).toEqual({
      limit: 25,
    });
  });

  it("accepts connection filtering", () => {
    expect(
      listSharedResourcesSchema.parse({
        connectionId: "connection-a",
      }),
    ).toEqual({
      connectionId: "connection-a",
      limit: 25,
    });
  });

  it("accepts module and resource type filtering", () => {
    expect(
      listSharedResourcesSchema.parse({
        module: "goals",
        resourceType: "goal",
      }),
    ).toEqual({
      module: "goals",
      resourceType: "goal",
      limit: 25,
    });
  });

  it("supports combined filters and pagination", () => {
    const input = {
      connectionId: "connection-a",
      module: "goals",
      resourceType: "goal",
      afterId: "grant-a",
      limit: 10,
    };

    expect(
      listSharedResourcesSchema.parse(input),
    ).toEqual(input);
  });

  it("requires a module for resource type filtering", () => {
    expect(
      listSharedResourcesSchema.safeParse({
        resourceType: "goal",
      }).success,
    ).toBe(false);
  });

  it.each([
    0,
    -1,
    51,
    10000,
    1.5,
  ])(
    "rejects invalid page sizes: %s",
    (limit) => {
      expect(
        listSharedResourcesSchema.safeParse({
          limit,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    { recipientUserId: "another-user" },
    { ownerUserId: "another-user" },
    { includeRevoked: true },
    { includePrivate: true },
    { includeDisconnected: true },
    { module: "unknown" },
  ])(
    "rejects unsupported listing options",
    (input) => {
      expect(
        listSharedResourcesSchema.safeParse(
          input,
        ).success,
      ).toBe(false);
    },
  );
});

describe("collaborative access request validation", () => {
  const input = {
    grantId: "grant-a",

    resource: {
      module: "goals",
      resourceType: "goal",
      resourceId: "goal-a",
      ownerUserId: "user-a",
    },

    requiredCapability: "progress.add",
  };

  it("accepts an explicit resource and capability", () => {
    expect(
      sharedResourceAccessRequestSchema.parse(
        input,
      ),
    ).toEqual(input);
  });

  it("rejects permission overrides", () => {
    expect(
      sharedResourceAccessRequestSchema.safeParse({
        ...input,
        canCollaborate: true,
      }).success,
    ).toBe(false);
  });

  it("rejects wildcard capabilities", () => {
    expect(
      sharedResourceAccessRequestSchema.safeParse({
        ...input,
        requiredCapability: "*",
      }).success,
    ).toBe(false);
  });
});
