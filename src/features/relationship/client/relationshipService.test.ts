import {
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from "vitest";

import {
  relationshipApiRequestSchema,
  type RelationshipApiRequestInput,
} from "@/lib/validation/relationship/api";

import {
  createRelationshipTransport,
  type RelationshipClientIdentity,
} from "./relationshipTransport";

import {
  createRelationshipService,
  type RelationshipServiceRequest,
} from "./relationshipService";

import {
  relationshipResponseSchemas,
  type RelationshipOperationResult,
} from "./relationshipResponseRegistry";

import {
  relationshipApiErrorCodes,
  relationshipApiErrorStatus,
} from "./relationshipResponseEnvelope";

import {
  RelationshipClientError,
} from "./relationshipClientError";

vi.mock("./relationshipTransportBinding", () => ({
  relationshipTransport: vi.fn(),
}));

const actorUserId = "owner-1";
const relationshipId = "relationship-1";
const timestamp = "2026-12-29T12:00:00.000Z";

const options = {
  expectedUserId: actorUserId,
};

function createRecord() {
  return {
    id: relationshipId,
    ownerUserId: actorUserId,

    name: "Alex",
    category: "friendship" as const,
    customCategory: null,
    description: null,
    color: null,
    icon: null,
    startDate: null,
    importantDates: [],
    privateNotes: null,

    connectionId: null,
    status: "active" as const,

    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
  };
}

function createArchivedRecord() {
  return {
    ...createRecord(),
    status: "archived" as const,
    archivedAt: timestamp,
  };
}

const getRequest = {
  operation: "record.get",
  input: {
    relationshipId,
  },
} satisfies RelationshipServiceRequest<"record.get">;

function success(data: unknown): Response {
  return Response.json({
    ok: true,
    data,
  });
}

function fixture() {
  const user = {
    uid: actorUserId,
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

  const execute =
    createRelationshipService(transport);

  return {
    user,
    fetch,
    execute,

    setUser(
      value: RelationshipClientIdentity | null,
    ) {
      currentUser = value;
    },
  };
}

describe("Relationship service type safety", () => {
  it("preserves operation-specific return types", () => {
    const test = fixture();

    const get = () =>
      test.execute(getRequest, options);

    const list = () =>
      test.execute({
        operation: "record.list",
        input: {},
      }, options);

    const create = () =>
      test.execute({
        operation: "record.create",
        input: {
          name: "Alex",
          category: "friendship",
        },
      }, options);

    expectTypeOf<ReturnType<typeof get>>()
      .toEqualTypeOf<
        Promise<
          RelationshipOperationResult<"record.get">
        >
      >();

    expectTypeOf<ReturnType<typeof list>>()
      .toEqualTypeOf<
        Promise<
          RelationshipOperationResult<"record.list">
        >
      >();

    expectTypeOf<ReturnType<typeof create>>()
      .toEqualTypeOf<
        Promise<
          RelationshipOperationResult<"record.create">
        >
      >();
  });

  it("preserves operation-specific request contracts", () => {
    expectTypeOf<
      RelationshipServiceRequest<"record.get">
    >().toEqualTypeOf<{
      operation: "record.get";
      input: {
        relationshipId: string;
      };
    }>();
  });
});

describe("Relationship service record operations", () => {
  it("returns a contextually valid record", async () => {
    const test = fixture();
    const record = createRecord();

    test.fetch.mockResolvedValueOnce(
      success(record),
    );

    await expect(
      test.execute(getRequest, options),
    ).resolves.toEqual(record);

    expect(test.fetch).toHaveBeenCalledTimes(1);

    expect(test.fetch).toHaveBeenCalledWith(
      "/api/relationship",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify(getRequest),
        cache: "no-store",
        headers: expect.objectContaining({
          Authorization: "Bearer test-token",
        }),
      }),
    );
  });

  it("normalizes creation input before submission", async () => {
    const test = fixture();

    const request = {
      operation: "record.create",
      input: {
        name: "  Alex  ",
        category: "friendship",
        description: "  Close friend  ",
        color: "#AABBCC",
        privateNotes: "  Private note  ",
      },
    } satisfies RelationshipServiceRequest<"record.create">;

    const record = {
      ...createRecord(),
      description: "Close friend",
      color: "#aabbcc",
      privateNotes: "  Private note  ",
    };

    test.fetch.mockResolvedValueOnce(
      success(record),
    );

    await expect(
      test.execute(request, options),
    ).resolves.toEqual(record);

    const submitted = JSON.parse(
      String(test.fetch.mock.calls[0][1]?.body),
    );

    expect(submitted).toEqual(
      relationshipApiRequestSchema.parse(request),
    );

    expect(submitted.input).toMatchObject({
      name: "Alex",
      description: "Close friend",
      color: "#aabbcc",
      privateNotes: "  Private note  ",
    });
  });

  it("validates the requested update", async () => {
    const test = fixture();

    const record = {
      ...createRecord(),
      name: "Updated name",
    };

    test.fetch.mockResolvedValueOnce(
      success(record),
    );

    await expect(
      test.execute({
        operation: "record.update",
        input: {
          relationshipId,
          updates: {
            name: "  Updated name  ",
          },
        },
      }, options),
    ).resolves.toEqual(record);
  });

  it("validates archive responses", async () => {
    const test = fixture();
    const record = createArchivedRecord();

    test.fetch.mockResolvedValueOnce(
      success(record),
    );

    await expect(
      test.execute({
        operation: "record.archive",
        input: {
          relationshipId,
        },
      }, options),
    ).resolves.toEqual(record);
  });

  it("validates restore responses", async () => {
    const test = fixture();
    const record = createRecord();

    test.fetch.mockResolvedValueOnce(
      success(record),
    );

    await expect(
      test.execute({
        operation: "record.restore",
        input: {
          relationshipId,
        },
      }, options),
    ).resolves.toEqual(record);
  });

  it("applies default pagination limits", async () => {
    const test = fixture();

    const page = {
      records: [createRecord()],
      nextCursor: null,
    };

    test.fetch.mockResolvedValueOnce(
      success(page),
    );

    await expect(
      test.execute({
        operation: "record.list",
        input: {},
      }, options),
    ).resolves.toEqual(page);

    expect(
      JSON.parse(
        String(test.fetch.mock.calls[0][1]?.body),
      ),
    ).toEqual({
      operation: "record.list",
      input: {
        limit: 25,
      },
    });
  });
});

describe("Relationship service contextual integrity", () => {
  it.each([
    ["ownerUserId", "other-owner"],
    ["id", "other-record"],
  ] as const)(
    "rejects a structurally valid mismatched %s",
    async (field, value) => {
      const test = fixture();

      const record = {
        ...createRecord(),
        [field]: value,
      };

      expect(
        relationshipResponseSchemas[
          "record.get"
        ].safeParse(record).success,
      ).toBe(true);

      test.fetch.mockResolvedValueOnce(
        success(record),
      );

      await expect(
        test.execute(getRequest, options),
      ).rejects.toMatchObject({
        code: "INVALID_RESPONSE",
        status: 200,
      });

      expect(test.fetch).toHaveBeenCalledTimes(1);
    },
  );

  it("rejects unapplied updates", async () => {
    const test = fixture();

    test.fetch.mockResolvedValueOnce(
      success(createRecord()),
    );

    await expect(
      test.execute({
        operation: "record.update",
        input: {
          relationshipId,
          updates: {
            name: "Different name",
          },
        },
      }, options),
    ).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("rejects pages exceeding the default limit", async () => {
    const test = fixture();

    test.fetch.mockResolvedValueOnce(
      success({
        records: Array.from(
          { length: 26 },
          (_, index) => ({
            ...createRecord(),
            id: `relationship-${index}`,
          }),
        ),
        nextCursor: null,
      }),
    );

    await expect(
      test.execute({
        operation: "record.list",
        input: {},
      }, options),
    ).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("rejects foreign records inside a valid page", async () => {
    const test = fixture();

    test.fetch.mockResolvedValueOnce(
      success({
        records: [
          createRecord(),
          {
            ...createRecord(),
            id: "relationship-2",
            ownerUserId: "other-owner",
          },
        ],
        nextCursor: null,
      }),
    );

    await expect(
      test.execute({
        operation: "record.list",
        input: {},
      }, options),
    ).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });
});

describe("Relationship service request validation", () => {
  it.each([
    null,
    {},
    {
      operation: "unknown.operation",
      input: {},
    },
    {
      operation: "record.get",
      input: {},
    },
    {
      operation: "record.get",
      input: {
        relationshipId,
        unexpected: true,
      },
    },
    {
      operation: "record.list",
      input: {
        limit: 0,
      },
    },
    {
      operation: "record.list",
      input: {
        limit: 51,
      },
    },
  ])(
    "rejects invalid request %j before authentication",
    async (request) => {
      const test = fixture();

      await expect(
        test.execute(
          request as RelationshipApiRequestInput,
          options,
        ),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(test.user.getIdToken)
        .not.toHaveBeenCalled();

      expect(test.fetch)
        .not.toHaveBeenCalled();
    },
  );

  it.each(["", " ", "   "])(
    "rejects an invalid expected account %j",
    async (expectedUserId) => {
      const test = fixture();

      await expect(
        test.execute(getRequest, {
          expectedUserId,
        }),
      ).rejects.toMatchObject({
        code: "UNAUTHENTICATED",
      });

      expect(test.fetch).not.toHaveBeenCalled();
    },
  );
});

describe("Relationship service request integrity", () => {
  it("captures input before asynchronous work", async () => {
    const test = fixture();

    const request = {
      operation: "record.update",
      input: {
        relationshipId,
        updates: {
          name: "Original name",
        },
      },
    } satisfies RelationshipServiceRequest<"record.update">;

    test.user.getIdToken.mockImplementationOnce(
      async () => {
        request.input.relationshipId =
          "different-record";

        request.input.updates.name =
          "Changed name";

        return "test-token";
      },
    );

    test.fetch.mockResolvedValueOnce(
      success({
        ...createRecord(),
        name: "Original name",
      }),
    );

    await expect(
      test.execute(request, options),
    ).resolves.toMatchObject({
      id: relationshipId,
      name: "Original name",
    });

    expect(
      JSON.parse(
        String(test.fetch.mock.calls[0][1]?.body),
      ),
    ).toEqual({
      operation: "record.update",
      input: {
        relationshipId,
        updates: {
          name: "Original name",
        },
      },
    });
  });

  it("isolates concurrent request contexts", async () => {
    const test = fixture();

    const first = createRecord();

    const second = {
      ...createRecord(),
      id: "relationship-2",
    };

    test.fetch
      .mockResolvedValueOnce(success(first))
      .mockResolvedValueOnce(success(second));

    const results = await Promise.all([
      test.execute(getRequest, options),

      test.execute({
        operation: "record.get",
        input: {
          relationshipId: second.id,
        },
      }, options),
    ]);

    expect(results).toEqual([first, second]);
  });

  it("does not reuse a previous request context", async () => {
    const test = fixture();

    test.fetch
      .mockResolvedValueOnce(
        success(createRecord()),
      )
      .mockResolvedValueOnce(
        success(createRecord()),
      );

    await test.execute(getRequest, options);

    await expect(
      test.execute({
        operation: "record.get",
        input: {
          relationshipId: "relationship-2",
        },
      }, options),
    ).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });
});

describe("Relationship service account isolation", () => {
  it("rejects missing authentication", async () => {
    const test = fixture();

    test.setUser(null);

    await expect(
      test.execute(getRequest, options),
    ).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });

    expect(test.fetch).not.toHaveBeenCalled();
  });

  it("rejects a different authenticated account", async () => {
    const test = fixture();

    await expect(
      test.execute(getRequest, {
        expectedUserId: "different-owner",
      }),
    ).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });

    expect(test.fetch).not.toHaveBeenCalled();
  });

  it("rejects responses after account replacement", async () => {
    const test = fixture();

    test.fetch.mockImplementationOnce(
      async () => {
        test.setUser({
          uid: actorUserId,
          getIdToken: async () => "new-token",
        });

        return success(createRecord());
      },
    );

    await expect(
      test.execute(getRequest, options),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });
  });

  it("rejects responses after signing out", async () => {
    const test = fixture();

    test.fetch.mockImplementationOnce(
      async () => {
        test.setUser(null);

        return success(createRecord());
      },
    );

    await expect(
      test.execute(getRequest, options),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });
  });
});

describe("Relationship service cancellation", () => {
  it("rejects preflight cancellation", async () => {
    const test = fixture();
    const controller = new AbortController();

    controller.abort();

    await expect(
      test.execute(getRequest, {
        ...options,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });

    expect(test.user.getIdToken)
      .not.toHaveBeenCalled();

    expect(test.fetch)
      .not.toHaveBeenCalled();
  });

  it("rejects in-flight cancellation", async () => {
    const test = fixture();
    const controller = new AbortController();

    test.fetch.mockImplementationOnce(
      async () => {
        controller.abort();

        return success(createRecord());
      },
    );

    await expect(
      test.execute(getRequest, {
        ...options,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });

    expect(test.fetch.mock.calls[0][1]?.signal)
      .toBe(controller.signal);
  });
});

describe("Relationship service error propagation", () => {
  it.each(relationshipApiErrorCodes)(
    "preserves API error %s without retrying",
    async (code) => {
      const test = fixture();

      const status =
        relationshipApiErrorStatus[code];

      test.fetch.mockResolvedValueOnce(
        Response.json({
          ok: false,
          error: {
            code,
            message: "PRIVATE_SERVER_INFORMATION",
          },
        }, { status }),
      );

      const operation =
        test.execute(getRequest, options);

      await expect(operation)
        .rejects.toBeInstanceOf(
          RelationshipClientError,
        );

      await expect(operation)
        .rejects.toMatchObject({
          code,
          status,
        });

      await operation.catch((error: unknown) => {
        expect(String(error)).not.toContain(
          "PRIVATE_SERVER_INFORMATION",
        );
      });

      expect(test.fetch).toHaveBeenCalledTimes(1);
    },
  );

  it("never retries uncertain network failures", async () => {
    const test = fixture();

    test.fetch.mockRejectedValueOnce(
      new TypeError("Network unavailable"),
    );

    await expect(
      test.execute({
        operation: "record.create",
        input: {
          name: "Alex",
          category: "friendship",
        },
      }, options),
    ).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });

    expect(test.fetch).toHaveBeenCalledTimes(1);
  });

  it("recovers independently after invalid responses", async () => {
    const test = fixture();

    test.fetch
      .mockResolvedValueOnce(success({}))
      .mockResolvedValueOnce(
        success(createRecord()),
      );

    await expect(
      test.execute(getRequest, options),
    ).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });

    await expect(
      test.execute(getRequest, options),
    ).resolves.toEqual(createRecord());

    expect(test.fetch).toHaveBeenCalledTimes(2);
  });
});
