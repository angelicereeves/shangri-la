import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  resolveAccount: vi.fn(),
  createRegistries: vi.fn(),
  listDefinitions: vi.fn(),
  discoverOwnedResources: vi.fn(),
}));

vi.mock("../identity/accountResolution", () => ({
  resolveRelationshipAccount: mocks.resolveAccount,
}));

vi.mock("./productionRegistry", () => ({
  createProductionRelationshipRegistries:
    mocks.createRegistries,
}));

import {
  listResourceDefinitions,
  listOwnedResources,
} from "./resourceDiscoveryQueries";

import {
  relationshipApiRequestSchema,
} from "@/lib/validation/relationship/api";

const actor = "authenticated-user";

const discoveryInput = {
  module: "growth",
  resourceType: "skill",
} as const;

const page = {
  items: [],
  nextCursor: null,
};

describe("authenticated resource discovery", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    mocks.resolveAccount.mockResolvedValue({
      userId: actor,
      emailVerified: true,
      disabled: false,
    });

    mocks.createRegistries.mockReturnValue({
      resources: {
        registry: {
          listDefinitions: mocks.listDefinitions,
        },
        discoverOwnedResources:
          mocks.discoverOwnedResources,
      },
    });

    mocks.listDefinitions.mockReturnValue([]);
    mocks.discoverOwnedResources.mockResolvedValue(page);
  });

  it("lists registered definitions", async () => {
    await expect(
      listResourceDefinitions(actor, {}),
    ).resolves.toEqual([]);

    expect(mocks.resolveAccount)
      .toHaveBeenCalledExactlyOnceWith(actor);

    expect(mocks.listDefinitions)
      .toHaveBeenCalledExactlyOnceWith(undefined);
  });

  it("supports definition module filtering", async () => {
    await listResourceDefinitions(actor, {
      module: "growth",
    });

    expect(mocks.listDefinitions)
      .toHaveBeenCalledExactlyOnceWith("growth");
  });

  it("binds discovery ownership to the authenticated actor", async () => {
    await expect(
      listOwnedResources(actor, discoveryInput),
    ).resolves.toEqual(page);

    expect(mocks.resolveAccount)
      .toHaveBeenCalledExactlyOnceWith(actor);

    expect(mocks.discoverOwnedResources)
      .toHaveBeenCalledExactlyOnceWith(
        "growth",
        "skill",
        {
          ownerUserId: actor,
          limit: 25,
        },
      );
  });

  it("preserves pagination and category filtering", async () => {
    await listOwnedResources(actor, {
      ...discoveryInput,
      categoryId: "category-1",
      afterId: "resource-1",
      limit: 50,
    });

    expect(mocks.discoverOwnedResources)
      .toHaveBeenCalledExactlyOnceWith(
        "growth",
        "skill",
        {
          ownerUserId: actor,
          categoryId: "category-1",
          afterId: "resource-1",
          limit: 50,
        },
      );
  });

  it("establishes account eligibility before registry access", async () => {
    await listOwnedResources(actor, discoveryInput);

    expect(
      mocks.resolveAccount.mock.invocationCallOrder[0],
    ).toBeLessThan(
      mocks.createRegistries.mock.invocationCallOrder[0],
    );
  });

  it.each([
    "ownerUserId",
    "actorUserId",
    "userId",
    "registry",
    "requiredCapability",
  ])("rejects injected field %s", async (field) => {
    await expect(
      listOwnedResources(actor, {
        ...discoveryInput,
        [field]: "another-user",
      }),
    ).rejects.toThrow();

    expect(mocks.resolveAccount)
      .not.toHaveBeenCalled();

    expect(mocks.createRegistries)
      .not.toHaveBeenCalled();

    expect(mocks.discoverOwnedResources)
      .not.toHaveBeenCalled();
  });

  it("rejects Journal discovery", async () => {
    await expect(
      listOwnedResources(actor, {
        ...discoveryInput,
        module: "journal",
      }),
    ).rejects.toThrow();

    expect(mocks.createRegistries)
      .not.toHaveBeenCalled();
  });

  it("rejects Journal definition filtering", async () => {
    await expect(
      listResourceDefinitions(actor, {
        module: "journal",
      }),
    ).rejects.toThrow();

    expect(mocks.createRegistries)
      .not.toHaveBeenCalled();
  });

  it.each([0, -1, 101, 1.5, "25"])(
    "rejects invalid discovery limit %s",
    async (limit) => {
      await expect(
        listOwnedResources(actor, {
          ...discoveryInput,
          limit,
        }),
      ).rejects.toThrow();

      expect(mocks.createRegistries)
        .not.toHaveBeenCalled();
    },
  );

  it("accepts the maximum supported discovery limit", async () => {
    await listOwnedResources(actor, {
      ...discoveryInput,
      limit: 100,
    });

    expect(mocks.discoverOwnedResources)
      .toHaveBeenCalledExactlyOnceWith(
        "growth",
        "skill",
        {
          ownerUserId: actor,
          limit: 100,
        },
      );
  });

  it("blocks discovery when account eligibility fails", async () => {
    const failure = new Error("Account unavailable");

    mocks.resolveAccount.mockRejectedValue(failure);

    await expect(
      listOwnedResources(actor, discoveryInput),
    ).rejects.toBe(failure);

    expect(mocks.createRegistries)
      .not.toHaveBeenCalled();
  });

  it("blocks definitions when account eligibility fails", async () => {
    const failure = new Error("Account unavailable");

    mocks.resolveAccount.mockRejectedValue(failure);

    await expect(
      listResourceDefinitions(actor, {}),
    ).rejects.toBe(failure);

    expect(mocks.createRegistries)
      .not.toHaveBeenCalled();
  });

  it("preserves registry failures", async () => {
    const failure = new Error("Unsupported resource");

    mocks.discoverOwnedResources.mockRejectedValue(failure);

    await expect(
      listOwnedResources(actor, discoveryInput),
    ).rejects.toBe(failure);
  });
});

describe("resource discovery API validation", () => {
  it("accepts definition discovery", () => {
    expect(
      relationshipApiRequestSchema.safeParse({
        operation: "resource.definitions",
        input: {},
      }).success,
    ).toBe(true);
  });

  it("applies the default discovery limit", () => {
    expect(
      relationshipApiRequestSchema.parse({
        operation: "resource.listOwned",
        input: discoveryInput,
      }),
    ).toEqual({
      operation: "resource.listOwned",
      input: {
        ...discoveryInput,
        limit: 25,
      },
    });
  });

  it.each([
    "ownerUserId",
    "actorUserId",
    "registry",
  ])("rejects API identity or registry injection: %s", (field) => {
    expect(
      relationshipApiRequestSchema.safeParse({
        operation: "resource.listOwned",
        input: {
          ...discoveryInput,
          [field]: "untrusted-value",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects injected envelope properties", () => {
    expect(
      relationshipApiRequestSchema.safeParse({
        operation: "resource.definitions",
        actorUserId: "another-user",
        input: {},
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected definition request properties", () => {
    expect(
      relationshipApiRequestSchema.safeParse({
        operation: "resource.definitions",
        input: {
          ownerUserId: "another-user",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects Journal at the API boundary", () => {
    expect(
      relationshipApiRequestSchema.safeParse({
        operation: "resource.listOwned",
        input: {
          module: "journal",
          resourceType: "entry",
        },
      }).success,
    ).toBe(false);
  });
});
