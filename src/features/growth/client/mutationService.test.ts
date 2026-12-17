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
