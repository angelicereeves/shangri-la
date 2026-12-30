import { describe, expect, it, vi } from "vitest";

import {
  createRelationshipTransport,
  type RelationshipClientIdentity,
} from "./relationshipTransport";

import {
  RelationshipClientError,
} from "./relationshipClientError";

import {
  getRelationshipContextualResponseSchema,
} from "./relationshipContextualResponseRegistry";

import {
  relationshipApiErrorCodes,
  relationshipApiErrorStatus,
} from "./relationshipResponseEnvelope";

import {
  sharedProjectionFixtures,
} from "@/features/relationship/testing/projectionFixtures";

const recipient = "user-b";
const owner = "user-a";

const grantId = "a".repeat(64);
const alternateGrantId = "b".repeat(64);

const request = {
  operation: "sharedResource.get",
  input: {
    grantId,
  },
} as const;

const privateValue = "PRIVATE_OWNER_INFORMATION";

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

type ProjectionCase =
  (typeof projectionCases)[number];

function createResponse(
  projection: ProjectionCase,
) {
  const resource = {
    module: projection.module,
    resourceType: projection.resourceType,
    resourceId: "resource-a",
    ownerUserId: owner,
  };

  return {
    grantId,
    connectionId: "connection-a",
    resource,
    grantRevision: 1,

    permissions: {
      canView: true,
      canCollaborate: false,
      canManageSharing: false,
      capabilities: [],
    },

    summary: {
      reference: { ...resource },
      title: "Shared resource",
      description: null,
      categoryId: null,
      categoryLabel: null,
      archived: false,
      updatedAt: "2026-12-29T12:00:00.000Z",
    },

    content: projection.factory(),
  };
}

function success(data: unknown): Response {
  return Response.json({
    ok: true,
    data,
  });
}

function fixture() {
  const user = {
    uid: recipient,
    getIdToken: vi.fn(
      async () => "test-token",
    ),
  };

  let currentUser:
    RelationshipClientIdentity | null = user;

  const fetch = vi.fn<typeof globalThis.fetch>();

  const transport = createRelationshipTransport({
    getCurrentUser: () => currentUser,
    fetch,
  });

  const schema =
    getRelationshipContextualResponseSchema(
      request.operation,
      request.input,
      recipient,
    );

  return {
    user,
    fetch,

    execute(signal?: AbortSignal) {
      return transport(
        request,
        schema,
        {
          expectedUserId: recipient,
          signal,
        },
      );
    },

    setUser(
      value: RelationshipClientIdentity | null,
    ) {
      currentUser = value;
    },
  };
}

async function expectInvalidResponse(
  operation: Promise<unknown>,
) {
  await expect(operation).rejects.toBeInstanceOf(
    RelationshipClientError,
  );

  await expect(operation).rejects.toMatchObject({
    code: "INVALID_RESPONSE",
    status: 200,
    message:
      "The Relationship service returned an invalid response.",
  });
}

describe("shared projection transport completeness", () => {
  it("covers all twelve supported projections", () => {
    expect(projectionCases).toHaveLength(12);

    expect(
      new Set(
        projectionCases.map(
          ({ module, resourceType }) =>
            `${module}/${resourceType}`,
        ),
      ).size,
    ).toBe(12);
  });
});

describe.each(projectionCases)(
  "projection transport: $module/$resourceType",
  (projection) => {
    it("returns a valid resource projection", async () => {
      const test = fixture();
      const data = createResponse(projection);

      test.fetch.mockResolvedValueOnce(
        success(data),
      );

      await expect(
        test.execute(),
      ).resolves.toEqual(data);

      expect(test.fetch).toHaveBeenCalledTimes(1);

      expect(test.fetch).toHaveBeenCalledWith(
        "/api/relationship",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify(request),
          cache: "no-store",
          headers: expect.objectContaining({
            Authorization: "Bearer test-token",
          }),
        }),
      );
    });

    it("rejects empty projections without retrying", async () => {
      const test = fixture();

      test.fetch.mockResolvedValueOnce(
        success({
          ...createResponse(projection),
          content: {},
        }),
      );

      await expectInvalidResponse(test.execute());

      expect(test.fetch).toHaveBeenCalledTimes(1);
    });

    it("rejects missing required projection fields", async () => {
      const test = fixture();
      const data = createResponse(projection);
      const content = { ...data.content };

      Reflect.deleteProperty(
        content,
        Object.keys(content)[0]!,
      );

      test.fetch.mockResolvedValueOnce(
        success({
          ...data,
          content,
        }),
      );

      await expectInvalidResponse(test.execute());
    });

    it("rejects unexpected private fields", async () => {
      const test = fixture();
      const data = createResponse(projection);

      test.fetch.mockResolvedValueOnce(
        success({
          ...data,
          content: {
            ...data.content,
            privateOwnerNotes: privateValue,
          },
        }),
      );

      const operation = test.execute();

      await expectInvalidResponse(operation);

      await operation.catch((error: unknown) => {
        expect(String(error)).not.toContain(
          privateValue,
        );

        expect(JSON.stringify(error)).not.toContain(
          privateValue,
        );

        expect(error).not.toHaveProperty("issues");
        expect(error).not.toHaveProperty("data");
        expect(error).not.toHaveProperty("cause");
      });
    });

    it("rejects mismatched grant identifiers", async () => {
      const test = fixture();

      test.fetch.mockResolvedValueOnce(
        success({
          ...createResponse(projection),
          grantId: alternateGrantId,
        }),
      );

      await expectInvalidResponse(test.execute());
    });

    it("rejects recipient-owned resources", async () => {
      const test = fixture();
      const data = createResponse(projection);

      const resource = {
        ...data.resource,
        ownerUserId: recipient,
      };

      test.fetch.mockResolvedValueOnce(
        success({
          ...data,
          resource,
          summary: {
            ...data.summary,
            reference: resource,
          },
        }),
      );

      await expectInvalidResponse(test.execute());
    });

    it("rejects mismatched summary references", async () => {
      const test = fixture();
      const data = createResponse(projection);

      test.fetch.mockResolvedValueOnce(
        success({
          ...data,
          summary: {
            ...data.summary,
            reference: {
              ...data.resource,
              resourceId: "resource-b",
            },
          },
        }),
      );

      await expectInvalidResponse(test.execute());
    });

    it("rejects archived resources", async () => {
      const test = fixture();
      const data = createResponse(projection);

      test.fetch.mockResolvedValueOnce(
        success({
          ...data,
          summary: {
            ...data.summary,
            archived: true,
          },
        }),
      );

      await expectInvalidResponse(test.execute());
    });

    it("rejects inconsistent permissions", async () => {
      const test = fixture();
      const data = createResponse(projection);

      test.fetch.mockResolvedValueOnce(
        success({
          ...data,
          permissions: {
            ...data.permissions,
            canCollaborate: true,
          },
        }),
      );

      await expectInvalidResponse(test.execute());
    });

    it("rejects incompatible cross-module content", async () => {
      const test = fixture();

      const incompatible = projectionCases.find(
        ({ module }) => module !== projection.module,
      )!;

      test.fetch.mockResolvedValueOnce(
        success({
          ...createResponse(projection),
          content: incompatible.factory(),
        }),
      );

      await expectInvalidResponse(test.execute());
    });

    it("recovers independently after invalid responses", async () => {
      const test = fixture();
      const data = createResponse(projection);

      test.fetch
        .mockResolvedValueOnce(
          success({
            ...data,
            content: {},
          }),
        )
        .mockResolvedValueOnce(
          success(data),
        );

      await expectInvalidResponse(test.execute());

      await expect(
        test.execute(),
      ).resolves.toEqual(data);

      expect(test.fetch).toHaveBeenCalledTimes(2);
    });

    it("returns independent content between requests", async () => {
      const test = fixture();
      const data = createResponse(projection);

      test.fetch
        .mockResolvedValueOnce(success(data))
        .mockResolvedValueOnce(success(data));

      const first = await test.execute();
      const second = await test.execute();

      expect(first.content).toEqual(second.content);
      expect(first.content).not.toBe(second.content);
    });
  },
);

describe("shared projection transport advanced integrity", () => {
  it.each([
    ["growth", "learning"],
    ["growth", "development-path"],
    ["growth", "unknown"],
    ["growth", "constructor"],
    ["growth", "__proto__"],
    ["goals", "milestone"],
    ["journal", "entry"],
    ["wellness", "record"],
  ])(
    "rejects unsupported resource %s/%s",
    async (module, resourceType) => {
      const test = fixture();
      const data = createResponse(projectionCases[0]!);

      const resource = {
        ...data.resource,
        module,
        resourceType,
      };

      test.fetch.mockResolvedValueOnce(
        success({
          ...data,
          resource,
          summary: {
            ...data.summary,
            reference: resource,
          },
        }),
      );

      await expectInvalidResponse(test.execute());
    },
  );

  it("rejects nested private Habit information", async () => {
    const test = fixture();

    const projection = projectionCases.find(
      ({ module }) => module === "habits",
    )!;

    const content = sharedProjectionFixtures.habits.habit();

    test.fetch.mockResolvedValueOnce(
      success({
        ...createResponse(projection),
        content: {
          ...content,
          habit: {
            ...content.habit,
            privateNotes: privateValue,
          },
        },
      }),
    );

    await expectInvalidResponse(test.execute());
  });

  it("rejects invalid Goal concurrency metadata", async () => {
    const test = fixture();

    const projection = projectionCases.find(
      ({ module }) => module === "goals",
    )!;

    const content = sharedProjectionFixtures.goals.goal();

    test.fetch.mockResolvedValueOnce(
      success({
        ...createResponse(projection),
        content: {
          ...content,
          concurrency: {
            ...content.concurrency,
            version: -1,
          },
        },
      }),
    );

    await expectInvalidResponse(test.execute());
  });

  it("rejects private Schedule activity information", async () => {
    const test = fixture();

    const projection = projectionCases.find(
      ({ module, resourceType }) =>
        module === "schedule" &&
        resourceType === "template",
    )!;

    const content =
      sharedProjectionFixtures.schedule.template();

    test.fetch.mockResolvedValueOnce(
      success({
        ...createResponse(projection),
        content: {
          ...content,
          activities: content.activities.map(
            (activity) => ({
              ...activity,
              privateOwnerData: privateValue,
            }),
          ),
        },
      }),
    );

    await expectInvalidResponse(test.execute());
  });

  it("rejects invalid Learning progress", async () => {
    const test = fixture();

    const projection = projectionCases.find(
      ({ resourceType }) =>
        resourceType === "learning-item",
    )!;

    const content =
      sharedProjectionFixtures.growth["learning-item"]();

    test.fetch.mockResolvedValueOnce(
      success({
        ...createResponse(projection),
        content: {
          ...content,
          progress: {
            ...content.progress,
            progressBasisPoints: -1,
          },
        },
      }),
    );

    await expectInvalidResponse(test.execute());
  });

  it("rejects invalid Path progress", async () => {
    const test = fixture();

    const projection = projectionCases.find(
      ({ resourceType }) => resourceType === "path",
    )!;

    const content = sharedProjectionFixtures.growth.path();

    test.fetch.mockResolvedValueOnce(
      success({
        ...createResponse(projection),
        content: {
          ...content,
          progress: {
            ...content.progress,
            progressBasisPoints: 10001,
          },
        },
      }),
    );

    await expectInvalidResponse(test.execute());
  });

  it.each([
    {},
    { ok: true },
    { ok: true, data: null },
    { ok: "true", data: {} },
    { ok: true, data: {}, extra: true },
  ])(
    "rejects malformed success envelope %j",
    async (envelope) => {
      const test = fixture();

      test.fetch.mockResolvedValueOnce(
        Response.json(envelope),
      );

      await expectInvalidResponse(test.execute());
    },
  );

  it("rejects malformed JSON", async () => {
    const test = fixture();

    test.fetch.mockResolvedValueOnce(
      new Response("Invalid JSON"),
    );

    await expectInvalidResponse(test.execute());
  });
});

describe("shared projection transport error handling", () => {
  it.each(relationshipApiErrorCodes)(
    "preserves legitimate API error %s",
    async (code) => {
      const test = fixture();
      const status = relationshipApiErrorStatus[code];

      test.fetch.mockResolvedValueOnce(
        Response.json(
          {
            ok: false,
            error: {
              code,
              message: privateValue,
            },
          },
          { status },
        ),
      );

      const operation = test.execute();

      await expect(operation).rejects.toMatchObject({
        code,
        status,
      });

      await operation.catch((error: unknown) => {
        expect(String(error)).not.toContain(
          privateValue,
        );
      });

      expect(test.fetch).toHaveBeenCalledTimes(1);
    },
  );

  it("preserves network error classification", async () => {
    const test = fixture();

    test.fetch.mockRejectedValueOnce(
      new Error(privateValue),
    );

    const operation = test.execute();

    await expect(operation).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });

    await operation.catch((error: unknown) => {
      expect(String(error)).not.toContain(
        privateValue,
      );
    });

    expect(test.fetch).toHaveBeenCalledTimes(1);
  });

  it("discards valid projections after cancellation", async () => {
    const test = fixture();
    const controller = new AbortController();

    test.fetch.mockImplementationOnce(async () => {
      controller.abort();

      return success(
        createResponse(projectionCases[0]!),
      );
    });

    await expect(
      test.execute(controller.signal),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });
  });

  it("discards valid projections after account changes", async () => {
    const test = fixture();

    test.fetch.mockImplementationOnce(async () => {
      test.setUser({
        uid: "different-user",
        getIdToken: async () => "different-token",
      });

      return success(
        createResponse(projectionCases[0]!),
      );
    });

    await expect(
      test.execute(),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });
  });

  it("isolates concurrent valid and invalid projections", async () => {
    const test = fixture();
    const data = createResponse(projectionCases[0]!);

    test.fetch
      .mockResolvedValueOnce(
        success({
          ...data,
          content: {},
        }),
      )
      .mockResolvedValueOnce(success(data));

    const results = await Promise.allSettled([
      test.execute(),
      test.execute(),
    ]);

    expect(results[0]).toMatchObject({
      status: "rejected",
      reason: {
        code: "INVALID_RESPONSE",
      },
    });

    expect(results[1]).toEqual({
      status: "fulfilled",
      value: data,
    });
  });
});
