import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const binding = vi.hoisted(() => ({
  auth: {
    currentUser: null as {
      uid: string;
      getIdToken: () => Promise<string>;
    } | null,
  },
}));

vi.mock("@/lib/firebase/client", () => ({
  auth: binding.auth,
}));

import {
  executeGrowthMutation,
} from "./mutationService";

const USER_ID = "growth-test-owner";

const request = {
  operationId: "a7a48a20-13ad-4b79-8e42-efbb1d5e9d80",
  operationType: "path.createPath",
  payload: {
    title: "Learn guitar",
  },
} as const;

const result = {
  entityId: "path-test-entity",
  version: 1,
  changed: true,
};

const fetchMock = vi.fn();

describe("Growth client mutation transport", () => {
  beforeEach(() => {
    fetchMock.mockReset();

    binding.auth.currentUser = {
      uid: USER_ID,
      getIdToken: vi.fn().mockResolvedValue("test-token"),
    };

    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    binding.auth.currentUser = null;
    vi.unstubAllGlobals();
  });

  it("submits an authenticated mutation without replacing its operation ID", async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        success: true,
        data: result,
      }),
    );

    await expect(
      executeGrowthMutation(USER_ID, request),
    ).resolves.toEqual(result);

    expect(fetchMock).toHaveBeenCalledTimes(1);

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/growth/mutations",
      expect.objectContaining({
        method: "POST",
        headers: {
          Authorization: "Bearer test-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(request),
        cache: "no-store",
      }),
    );
  });

  it("preserves parent versions in step mutation results", async () => {
    const stepResult = {
      ...result,
      entityId: "step-test-entity",
      pathId: "path-test-entity",
      pathVersion: 2,
    };

    fetchMock.mockResolvedValue(
      Response.json({
        success: true,
        data: stepResult,
      }),
    );

    await expect(
      executeGrowthMutation(USER_ID, {
        ...request,
        operationType: "path.createStep",
        payload: {
          pathId: stepResult.pathId,
          expectedPathVersion: 1,
          title: "Practice chords",
        },
      }),
    ).resolves.toEqual(stepResult);
  });

  it("validates the target captured before token retrieval", async () => {
    const payload = { entityId: "original", expectedVersion: 1 };
    fetchMock.mockResolvedValue(Response.json({
      success: true, data: { ...result, entityId: "other", version: 2 },
    }));
    const pending = executeGrowthMutation(USER_ID, {
      ...request, operationType: "career.archiveRole", payload,
    });
    payload.entityId = "other";
    await expect(pending).rejects.toMatchObject({ code: "INTEGRITY_ERROR" });
  });

  it("rejects unauthenticated and mismatched accounts", async () => {
    await expect(
      executeGrowthMutation("different-owner", request),
    ).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });

    binding.auth.currentUser = null;

    await expect(
      executeGrowthMutation(USER_ID, request),
    ).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects unsupported operations before transport", async () => {
    await expect(
      executeGrowthMutation(USER_ID, {
        ...request,
        operationType: "path.unsupported",
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("preserves authoritative server errors", async () => {
    fetchMock.mockResolvedValue(
      Response.json(
        {
          success: false,
          error: {
            code: "VERSION_CONFLICT",
            message: "Refresh and try again.",
          },
        },
        { status: 409 },
      ),
    );

    await expect(
      executeGrowthMutation(USER_ID, request),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
      message: "Refresh and try again.",
    });
  });

  it("rejects malformed success results", async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        success: true,
        data: {
          ...result,
          version: -1,
        },
      }),
    );

    await expect(
      executeGrowthMutation(USER_ID, request),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("does not automatically retry an uncertain mutation", async () => {
    fetchMock.mockRejectedValue(
      new TypeError("Network unavailable"),
    );

    await expect(
      executeGrowthMutation(USER_ID, request),
    ).rejects.toMatchObject({
      code: "TEMPORARILY_UNAVAILABLE",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("honors cancellation before and during transport", async () => {
    const controller = new AbortController();

    controller.abort();

    await expect(
      executeGrowthMutation(USER_ID, request, {
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({
      name: "RequestCancelledError",
    });

    expect(fetchMock).not.toHaveBeenCalled();

    const pending = new AbortController();

    fetchMock.mockImplementation(async () => {
      pending.abort();

      return Response.json({
        success: true,
        data: result,
      });
    });

    await expect(
      executeGrowthMutation(USER_ID, request, {
        signal: pending.signal,
      }),
    ).rejects.toMatchObject({
      name: "RequestCancelledError",
    });
  });

  it("discards responses after an account change", async () => {
    fetchMock.mockImplementation(async () => {
      binding.auth.currentUser = {
        uid: "different-owner",
        getIdToken: vi.fn(),
      };

      return Response.json({
        success: true,
        data: result,
      });
    });

    await expect(
      executeGrowthMutation(USER_ID, request),
    ).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
  });
});

describe("Personal Growth client mutation transport", () => {
  const personalCases = [
    {
      operationType: "personal.createInterest",
      kind: "creation",
      payload: {
        title: "Guitar",
      },
    },
    {
      operationType: "personal.updateInterest",
      kind: "update",
      payload: {
        entityId: "personal-entity-001",
        expectedVersion: 1,
        changes: { favorite: true },
      },
    },
    {
      operationType: "personal.archiveInterest",
      kind: "lifecycle",
      payload: {
        entityId: "personal-entity-001",
        expectedVersion: 1,
      },
    },
    {
      operationType: "personal.restoreInterest",
      kind: "lifecycle",
      payload: {
        entityId: "personal-entity-001",
        expectedVersion: 2,
      },
    },
    {
      operationType: "personal.createDevelopmentArea",
      kind: "creation",
      payload: {
        title: "Communication",
        desiredOutcome: "Build confidence",
      },
    },
    {
      operationType: "personal.updateDevelopmentArea",
      kind: "update",
      payload: {
        entityId: "personal-entity-001",
        expectedVersion: 1,
        changes: {
          desiredOutcome: "Communicate clearly",
        },
      },
    },
    {
      operationType: "personal.archiveDevelopmentArea",
      kind: "lifecycle",
      payload: {
        entityId: "personal-entity-001",
        expectedVersion: 1,
      },
    },
    {
      operationType: "personal.restoreDevelopmentArea",
      kind: "lifecycle",
      payload: {
        entityId: "personal-entity-001",
        expectedVersion: 2,
      },
    },
  ] as const;

  const personalResult = {
    entityId: "personal-entity-001",
    version: 1,
    changed: true,
  };

  function makeRequest(
    entry: (typeof personalCases)[number],
  ) {
    return {
      operationId: request.operationId,
      operationType: entry.operationType,
      payload: entry.payload,
    };
  }

  function makeResult(
    entry: (typeof personalCases)[number],
  ) {
    return {
      ...personalResult,
      version:
        "expectedVersion" in entry.payload
          ? entry.payload.expectedVersion + 1
          : 1,
    };
  }

  beforeEach(() => {
    fetchMock.mockReset();

    binding.auth.currentUser = {
      uid: USER_ID,
      getIdToken: vi.fn().mockResolvedValue(
        "test-token",
      ),
    };

    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    binding.auth.currentUser = null;
    vi.unstubAllGlobals();
  });

  it.each(personalCases)(
    "transports $operationType with its original request",
    async (entry) => {
      const input = makeRequest(entry);
      const expected = makeResult(entry);

      fetchMock.mockResolvedValue(
        Response.json({
          success: true,
          data: expected,
        }),
      );

      await expect(
        executeGrowthMutation(USER_ID, input),
      ).resolves.toStrictEqual(expected);

      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        "/api/growth/mutations",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer test-token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(input),
          signal: undefined,
          cache: "no-store",
        },
      );
    },
  );

  it.each(personalCases)(
    "rejects unauthenticated $operationType requests",
    async (entry) => {
      binding.auth.currentUser = null;

      await expect(
        executeGrowthMutation(
          USER_ID,
          makeRequest(entry),
        ),
      ).rejects.toMatchObject({
        code: "UNAUTHENTICATED",
      });

      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each(personalCases)(
    "rejects mismatched ownership for $operationType",
    async (entry) => {
      await expect(
        executeGrowthMutation(
          "different-owner",
          makeRequest(entry),
        ),
      ).rejects.toMatchObject({
        code: "UNAUTHENTICATED",
      });

      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each(personalCases)(
    "rejects malformed $operationType result metadata",
    async (entry) => {
      const expected = makeResult(entry);

      const invalidResults = [
        { ...expected, version: 0 },
        { ...expected, version: -1 },
        { ...expected, version: 1.5 },
        { ...expected, version: "2" },
        { ...expected, entityId: "" },
        { ...expected, changed: "true" },
        { ...expected, userId: USER_ID },
        { ...expected, pathVersion: 2 },
        { ...expected, pathId: "unrelated-path" },
        null,
        {},
      ];

      for (const invalid of invalidResults) {
        fetchMock.mockResolvedValue(
          Response.json({
            success: true,
            data: invalid,
          }),
        );

        await expect(
          executeGrowthMutation(
            USER_ID,
            makeRequest(entry),
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      }
    },
  );

  it.each(
    personalCases.filter(
      (entry) => entry.kind === "creation",
    ),
  )(
    "enforces version-one changed creation results for $operationType",
    async (entry) => {
      for (const invalid of [
        { ...personalResult, changed: false },
        { ...personalResult, version: 2 },
        { ...personalResult, version: 3 },
      ]) {
        fetchMock.mockResolvedValue(
          Response.json({
            success: true,
            data: invalid,
          }),
        );

        await expect(
          executeGrowthMutation(
            USER_ID,
            makeRequest(entry),
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      }
    },
  );

  it.each(
    personalCases.filter(
      (entry) => entry.kind === "update",
    ),
  )(
    "accepts unchanged $operationType results",
    async (entry) => {
      for (const version of [1, 2, 10]) {
        const unchanged = {
          ...personalResult,
          version,
          changed: false,
        };

        fetchMock.mockResolvedValue(
          Response.json({
            success: true,
            data: unchanged,
          }),
        );

        await expect(
          executeGrowthMutation(
            USER_ID,
            makeRequest(entry),
          ),
        ).resolves.toStrictEqual(unchanged);
      }
    },
  );

  it.each(
    personalCases.filter(
      (entry) => entry.kind === "update",
    ),
  )(
    "rejects changed version-one $operationType results",
    async (entry) => {
      fetchMock.mockResolvedValue(
        Response.json({
          success: true,
          data: personalResult,
        }),
      );

      await expect(
        executeGrowthMutation(
          USER_ID,
          makeRequest(entry),
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    },
  );

  it.each(
    personalCases.filter(
      (entry) => entry.kind === "lifecycle",
    ),
  )(
    "requires changed existing entities for $operationType",
    async (entry) => {
      for (const invalid of [
        personalResult,
        {
          ...personalResult,
          version: 2,
          changed: false,
        },
        {
          ...personalResult,
          version: 3,
          changed: false,
        },
      ]) {
        fetchMock.mockResolvedValue(
          Response.json({
            success: true,
            data: invalid,
          }),
        );

        await expect(
          executeGrowthMutation(
            USER_ID,
            makeRequest(entry),
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      }
    },
  );

  it.each(personalCases)(
    "preserves authoritative errors for $operationType",
    async (entry) => {
      const error = {
        code: "VALIDATION_FAILED",
        message: "Invalid personal mutation.",
        fieldErrors: [
          {
            path: ["payload", "title"],
            message: "Invalid title.",
          },
        ],
      };

      fetchMock.mockResolvedValue(
        Response.json(
          {
            success: false,
            error,
          },
          { status: 400 },
        ),
      );

      await expect(
        executeGrowthMutation(
          USER_ID,
          makeRequest(entry),
        ),
      ).rejects.toMatchObject(error);
    },
  );

  it.each(personalCases)(
    "preserves the operation identifier when retrying $operationType",
    async (entry) => {
      const input = makeRequest(entry);
      const expected = makeResult(entry);

      fetchMock.mockRejectedValueOnce(
        new TypeError("Connection lost"),
      );

      await expect(
        executeGrowthMutation(USER_ID, input),
      ).rejects.toMatchObject({
        code: "TEMPORARILY_UNAVAILABLE",
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);

      fetchMock.mockResolvedValueOnce(
        Response.json({
          success: true,
          data: expected,
        }),
      );

      await expect(
        executeGrowthMutation(USER_ID, input),
      ).resolves.toStrictEqual(expected);

      expect(fetchMock).toHaveBeenCalledTimes(2);

      expect(fetchMock.mock.calls[0][1].body)
        .toBe(JSON.stringify(input));

      expect(fetchMock.mock.calls[1][1].body)
        .toBe(fetchMock.mock.calls[0][1].body);
    },
  );

  it.each(personalCases)(
    "honors preflight cancellation for $operationType",
    async (entry) => {
      const controller = new AbortController();
      controller.abort();

      await expect(
        executeGrowthMutation(
          USER_ID,
          makeRequest(entry),
          { signal: controller.signal },
        ),
      ).rejects.toMatchObject({
        name: "RequestCancelledError",
      });

      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each(personalCases)(
    "honors in-flight cancellation for $operationType",
    async (entry) => {
      const controller = new AbortController();

      fetchMock.mockImplementation(async () => {
        controller.abort();

        return Response.json({
          success: true,
          data: makeResult(entry),
        });
      });

      await expect(
        executeGrowthMutation(
          USER_ID,
          makeRequest(entry),
          { signal: controller.signal },
        ),
      ).rejects.toMatchObject({
        name: "RequestCancelledError",
      });

      expect(fetchMock.mock.calls[0][1].signal)
        .toBe(controller.signal);
    },
  );

  it.each(personalCases)(
    "rejects account changes during token acquisition for $operationType",
    async (entry) => {
      binding.auth.currentUser = {
        uid: USER_ID,
        getIdToken: vi.fn().mockImplementation(
          async () => {
            binding.auth.currentUser = {
              uid: "different-owner",
              getIdToken: vi.fn(),
            };

            return "old-account-token";
          },
        ),
      };

      await expect(
        executeGrowthMutation(
          USER_ID,
          makeRequest(entry),
        ),
      ).rejects.toMatchObject({
        code: "UNAUTHENTICATED",
      });

      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each(personalCases)(
    "discards $operationType responses after account replacement",
    async (entry) => {
      fetchMock.mockImplementation(async () => {
        binding.auth.currentUser = {
          uid: USER_ID,
          getIdToken: vi.fn(),
        };

        return Response.json({
          success: true,
          data: makeResult(entry),
        });
      });

      await expect(
        executeGrowthMutation(
          USER_ID,
          makeRequest(entry),
        ),
      ).rejects.toMatchObject({
        code: "UNAUTHENTICATED",
      });
    },
  );

  it.each(personalCases)(
    "discards $operationType results after account changes during response decoding",
    async (entry) => {
      const response = Response.json({
        success: true,
        data: makeResult(entry),
      });

      vi.spyOn(response, "json").mockImplementation(
        async () => {
          binding.auth.currentUser = null;

          return {
            success: true,
            data: makeResult(entry),
          };
        },
      );

      fetchMock.mockResolvedValue(response);

      await expect(
        executeGrowthMutation(
          USER_ID,
          makeRequest(entry),
        ),
      ).rejects.toMatchObject({
        code: "UNAUTHENTICATED",
      });
    },
  );
});
