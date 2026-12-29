import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  ResourceAdapterRegistry,
} from "../resources/adapterRegistry";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  sharedProjectionFixtures,
} from "../../testing/projectionFixtures";

import {
  listSupportedSharedProjections,
} from "@/lib/validation/relationship/projections/registry";

const mocks = vi.hoisted(() => ({
  resolveAccount: vi.fn(),
  authorize: vi.fn(),
  readContent: vi.fn(),
  runTransaction: vi.fn(),
  getFirestore: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore: mocks.getFirestore,
}));

vi.mock("../identity/accountResolution", () => ({
  resolveRelationshipAccount: mocks.resolveAccount,
}));

vi.mock("./authorizeSharedResource", () => ({
  authorizeSharedResource: mocks.authorize,
}));

import {
  getSharedResource,
} from "./sharedResourceQueries";

/* =========================================================
   Test infrastructure
========================================================= */

const actorUserId = "recipient-user";
const ownerUserId = "owner-user";
const grantId = "grant-1";

const request = {
  grantId,
};

const transaction = Object.freeze({
  testTransaction: true,
});

const adapters = {
  readSharedContent: mocks.readContent,
} as unknown as ResourceAdapterRegistry;

const projectionCases = Object.entries(
  sharedProjectionFixtures,
).flatMap(([module, resources]) =>
  Object.entries(resources).map(
    ([resourceType, factory]) => ({
      module,
      resourceType,
      factory,
    }),
  ),
);

function configureResource(
  module: string,
  resourceType: string,
  content: unknown,
  archived = false,
) {
  const resource = {
    module,
    resourceType,
    resourceId: "resource-1",
    ownerUserId,
  };

  const access = {
    grantId,
    connectionId: "connection-1",
    recipientUserId: actorUserId,
    resource,
  };

  const summary = {
    resource,
    title: "Shared resource",
    archived,
  };

  mocks.authorize.mockResolvedValue(access);

  mocks.readContent.mockResolvedValue({
    summary,
    content,
  });

  return {
    resource,
    access,
    summary,
  };
}

function retrieve() {
  return getSharedResource(
    actorUserId,
    request,
    adapters,
  );
}

async function expectDomainError(
  operation: Promise<unknown>,
  code: string,
) {
  await expect(operation).rejects.toBeInstanceOf(
    RelationshipDomainError,
  );

  await expect(operation).rejects.toMatchObject({
    code,
  });
}

beforeEach(() => {
  vi.resetAllMocks();

  mocks.resolveAccount.mockResolvedValue({
    userId: actorUserId,
  });

  mocks.runTransaction.mockImplementation(
    async (
      callback: (
        value: typeof transaction,
      ) => Promise<unknown>,
    ) => callback(transaction),
  );

  mocks.getFirestore.mockReturnValue({
    runTransaction: mocks.runTransaction,
  });

  configureResource(
    "goals",
    "goal",
    sharedProjectionFixtures.goals.goal(),
  );
});

/* =========================================================
   Supported projection coverage
========================================================= */

describe("shared resource projection coverage", () => {
  it("covers every registered projection", () => {
    const actual = projectionCases.map(
      ({ module, resourceType }) =>
        `${module}:${resourceType}`,
    );

    const expected =
      listSupportedSharedProjections().map(
        ({ module, resourceType }) =>
          `${module}:${resourceType}`,
      );

    expect(actual).toHaveLength(12);

    expect(actual.sort()).toEqual(
      expected.sort(),
    );
  });

  it.each(projectionCases)(
    "returns valid $module/$resourceType content",
    async ({ module, resourceType, factory }) => {
      const content = factory();

      const {
        access,
        summary,
        resource,
      } = configureResource(
        module,
        resourceType,
        content,
      );

      const result = await retrieve();

      expect(result).toEqual({
        ...access,
        summary,
        content,
      });

      expect(result.content).not.toBe(content);

      expect(
        mocks.resolveAccount,
      ).toHaveBeenCalledExactlyOnceWith(
        actorUserId,
      );

      expect(
        mocks.authorize,
      ).toHaveBeenCalledExactlyOnceWith(
        transaction,
        actorUserId,
        { grantId },
        adapters,
      );

      expect(
        mocks.readContent,
      ).toHaveBeenCalledExactlyOnceWith(
        transaction,
        resource,
      );

      expect(
        mocks.runTransaction,
      ).toHaveBeenCalledTimes(1);
    },
  );
});

/* =========================================================
   Resource-specific projection enforcement
========================================================= */

describe("resource-specific projection enforcement", () => {
  it.each(projectionCases)(
    "rejects empty $module/$resourceType content",
    async ({ module, resourceType }) => {
      configureResource(
        module,
        resourceType,
        {},
      );

      await expectDomainError(
        retrieve(),
        "INTEGRITY_ERROR",
      );
    },
  );

  it.each(projectionCases)(
    "rejects unexpected fields in $module/$resourceType",
    async ({ module, resourceType, factory }) => {
      configureResource(
        module,
        resourceType,
        {
          ...factory(),
          privateOwnerData: "must-not-be-shared",
        },
      );

      await expectDomainError(
        retrieve(),
        "INTEGRITY_ERROR",
      );
    },
  );

  it.each(projectionCases)(
    "rejects missing required fields in $module/$resourceType",
    async ({ module, resourceType, factory }) => {
      const content = {
        ...factory(),
      };

      const field = Object.keys(content)[0];

      expect(field).toBeDefined();

      Reflect.deleteProperty(content, field);

      configureResource(
        module,
        resourceType,
        content,
      );

      await expectDomainError(
        retrieve(),
        "INTEGRITY_ERROR",
      );
    },
  );

  it("rejects invalid nested Habit content", async () => {
    const content =
      sharedProjectionFixtures.habits.habit();

    configureResource(
      "habits",
      "habit",
      {
        ...content,
        habit: {
          ...content.habit,
          privateNotes: "private",
        },
      },
    );

    await expectDomainError(
      retrieve(),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects invalid nested Goal content", async () => {
    const content =
      sharedProjectionFixtures.goals.goal();

    configureResource(
      "goals",
      "goal",
      {
        ...content,
        concurrency: {
          ...content.concurrency,
          version: -1,
        },
      },
    );

    await expectDomainError(
      retrieve(),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects invalid nested Schedule content", async () => {
    const content =
      sharedProjectionFixtures.schedule.template();

    configureResource(
      "schedule",
      "template",
      {
        ...content,
        activities: [
          {
            ...content.activities[0],
            privateOwnerData: "private",
          },
        ],
      },
    );

    await expectDomainError(
      retrieve(),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects invalid nested Growth content", async () => {
    const content =
      sharedProjectionFixtures.growth["learning-item"]();

    configureResource(
      "growth",
      "learning-item",
      {
        ...content,
        progress: {
          ...content.progress,
          progressBasisPoints: -1,
        },
      },
    );

    await expectDomainError(
      retrieve(),
      "INTEGRITY_ERROR",
    );
  });
});

/* =========================================================
   Cross-module projection enforcement
========================================================= */

describe("cross-module projection enforcement", () => {
  const mismatches = projectionCases.flatMap(
    (source) =>
      projectionCases
        .filter(
          (target) =>
            source.module !== target.module,
        )
        .map((target) => ({
          sourceModule: source.module,
          sourceType: source.resourceType,
          targetModule: target.module,
          targetType: target.resourceType,
          factory: source.factory,
        })),
  );

  it.each(mismatches)(
    "rejects $sourceModule/$sourceType as $targetModule/$targetType",
    async ({
      targetModule,
      targetType,
      factory,
    }) => {
      configureResource(
        targetModule,
        targetType,
        factory(),
      );

      await expectDomainError(
        retrieve(),
        "INTEGRITY_ERROR",
      );
    },
  );

  it.each([
    ["journal", "entry"],
    ["wellness", "record"],
    ["growth", "unknown-resource"],
    ["unknown-module", "unknown-resource"],
    ["constructor", "prototype"],
  ])(
    "fails closed for unsupported %s/%s",
    async (module, resourceType) => {
      configureResource(
        module,
        resourceType,
        sharedProjectionFixtures.goals.goal(),
      );

      await expectDomainError(
        retrieve(),
        "INTEGRITY_ERROR",
      );
    },
  );
});

/* =========================================================
   Generic content integrity
========================================================= */

describe("generic content integrity at retrieval", () => {
  const invalidContentCases: {
    name: string;
    create: () => unknown;
  }[] = [
    {
      name: "null content",
      create: () => null,
    },
    {
      name: "array content",
      create: () => [],
    },
    {
      name: "primitive content",
      create: () => "invalid",
    },
    {
      name: "non-finite number",
      create: () => ({
        value: Infinity,
      }),
    },
    {
      name: "undefined value",
      create: () => ({
        value: undefined,
      }),
    },
    {
      name: "unsupported object prototype",
      create: () => ({
        value: new Date(),
      }),
    },
    {
      name: "forbidden property",
      create: () =>
        JSON.parse(
          '{"constructor":{"private":true}}',
        ),
    },
    {
      name: "circular reference",
      create: () => {
        const content: Record<string, unknown> = {};

        content.self = content;

        return content;
      },
    },
    {
      name: "sparse array",
      create: () => ({
        items: new Array(3),
      }),
    },
    {
      name: "excessive nesting",
      create: () => {
        let content: unknown = {};

        for (let index = 0; index < 25; index++) {
          content = {
            nested: content,
          };
        }

        return content;
      },
    },
    {
      name: "excessive node count",
      create: () => ({
        items: Array.from(
          { length: 25001 },
          () => null,
        ),
      }),
    },
    {
      name: "oversized payload",
      create: () => ({
        value: "x".repeat(513 * 1024),
      }),
    },
  ];

  it.each(invalidContentCases)(
    "rejects $name",
    async ({ create }) => {
      configureResource(
        "goals",
        "goal",
        create(),
      );

      await expectDomainError(
        retrieve(),
        "INTEGRITY_ERROR",
      );
    },
  );
});

/* =========================================================
   Existing retrieval behavior
========================================================= */

describe("existing retrieval behavior", () => {
  it("preserves NOT_FOUND for missing resources", async () => {
    mocks.readContent.mockResolvedValue(null);

    await expectDomainError(
      retrieve(),
      "NOT_FOUND",
    );
  });

  it("preserves NOT_FOUND for archived resources", async () => {
    configureResource(
      "goals",
      "goal",
      {},
      true,
    );

    await expectDomainError(
      retrieve(),
      "NOT_FOUND",
    );
  });

  it("preserves authorization errors without reading content", async () => {
    const error = new RelationshipDomainError(
      "NOT_FOUND",
    );

    mocks.authorize.mockRejectedValue(error);

    await expect(retrieve()).rejects.toBe(error);

    expect(
      mocks.readContent,
    ).not.toHaveBeenCalled();
  });

  it("preserves account resolution errors", async () => {
    const error = new RelationshipDomainError(
      "NOT_FOUND",
    );

    mocks.resolveAccount.mockRejectedValue(error);

    await expect(retrieve()).rejects.toBe(error);

    expect(
      mocks.getFirestore,
    ).not.toHaveBeenCalled();

    expect(
      mocks.authorize,
    ).not.toHaveBeenCalled();

    expect(
      mocks.readContent,
    ).not.toHaveBeenCalled();
  });

  it("preserves adapter retrieval errors", async () => {
    const error = new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );

    mocks.readContent.mockRejectedValue(error);

    await expect(retrieve()).rejects.toBe(error);
  });

  it("rejects resource injection before account resolution", async () => {
    await expect(
      getSharedResource(
        actorUserId,
        {
          grantId,
          resource: {
            module: "growth",
            resourceType: "skill",
          },
        },
        adapters,
      ),
    ).rejects.toThrow();

    expect(
      mocks.resolveAccount,
    ).not.toHaveBeenCalled();

    expect(
      mocks.authorize,
    ).not.toHaveBeenCalled();

    expect(
      mocks.readContent,
    ).not.toHaveBeenCalled();
  });

  it("does not expose unexpected private field values in errors", async () => {
    const privateValue =
      "sensitive-owner-information";

    configureResource(
      "goals",
      "goal",
      {
        ...sharedProjectionFixtures.goals.goal(),
        privateOwnerData: privateValue,
      },
    );

    await expect(retrieve()).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
      message: "INTEGRITY_ERROR",
    });
  });
});
