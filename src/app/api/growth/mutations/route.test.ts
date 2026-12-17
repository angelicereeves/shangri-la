import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  GrowthErrorCode,
} from "@/types/growth/errors";

import {
  GROWTH_ERROR_CODES,
} from "@/types/growth/errors";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  createDependencies: vi.fn(),
  execute: vi.fn(),
  createEntityDependencies: vi.fn(),
  executeLearning: vi.fn(),
  executePractice: vi.fn(),
  executePath: vi.fn(),
  executeCareer: vi.fn(),
  executePersonal: vi.fn(),
}));

vi.mock("@/lib/firebase/serverAuth", () => {
  class ServerAuthenticationError extends Error {
    constructor(message = "Authentication is required.") {
      super(message);
      this.name = "ServerAuthenticationError";
    }
  }

  return {
    ServerAuthenticationError,
    requireAuthenticatedUser: mocks.authenticate,
  };
});

vi.mock(
  "@/features/growth/server/organization/transactionDependencies",
  () => ({
    createGrowthOrganizationTransactionDependencies:
      mocks.createDependencies,
  }),
);

vi.mock(
  "@/features/growth/server/organization/executeMutation",
  () => ({
    executeGrowthOrganizationMutation:
      mocks.execute,
  }),
);

vi.mock(
  "@/features/growth/server/executeEntityMutation",
  () => ({
    createGrowthEntityTransactionDependencies:
      mocks.createEntityDependencies,
  }),
);

vi.mock(
  "@/features/growth/server/learning/executeMutation",
  () => ({
    executeGrowthLearningMutation:
      mocks.executeLearning,
  }),
);

vi.mock(
  "@/features/growth/server/practice/executeMutation",
  () => ({
    executeGrowthPracticeMutation:
      mocks.executePractice,
  }),
);

import {
  ServerAuthenticationError,
} from "@/lib/firebase/serverAuth";

vi.mock(
  "@/features/growth/server/paths/executeMutation",
  () => ({
    executeGrowthPathMutation:
      mocks.executePath,
  }),
);

vi.mock(
  "@/features/growth/server/personal/executeMutation",
  () => ({
    executeGrowthPersonalMutation:
      mocks.executePersonal,
  }),
);

import { GROWTH_ORGANIZATION_OPERATION_REGISTRY } from "@/lib/validation/growth/organizationRegistry";
import { findGrowthMutationResultSchema } from "@/lib/validation/growth/mutationResultRegistry";
import type { GrowthOperationType } from "@/types/growth/operations";
import { GROWTH_SKILL_REQUEST_SCHEMAS } from "@/lib/validation/growth/skillMutations";
import { GROWTH_LEARNING_REQUEST_SCHEMAS } from "@/lib/validation/growth/learningMutations";
import { GROWTH_PRACTICE_REQUEST_SCHEMAS } from "@/lib/validation/growth/practiceMutations";
import { GROWTH_PATH_REQUEST_SCHEMAS } from "@/lib/validation/growth/pathMutations";
import { GROWTH_PERSONAL_REQUEST_SCHEMAS } from "@/lib/validation/growth/personalMutations";
import { GROWTH_CAREER_REQUEST_SCHEMAS } from "@/lib/validation/growth/careerMutations";
import { POST, runtime } from "./route";

import { parseGrowthCareerRequest } from "@/lib/validation/growth/careerDispatch";
import { GROWTH_CAREER_OPERATION_TYPES } from "@/types/growth/careerOperations";
import { executeGrowthMutation } from "@/features/growth/client/mutationService";

vi.mock("@/features/growth/server/career/executeMutation", () => ({
  executeGrowthCareerMutation: mocks.executeCareer,
}));

vi.mock("@/lib/firebase/client", () => ({
  auth: { currentUser: {
    uid: "authenticated-user-001",
    getIdToken: async () => "career-token",
  } },
}));

const USER_ID = "authenticated-user-001";

const VALID_REQUEST = {
  operationId: "operation-001",
  operationType: "organization.createDomain",
  payload: {
    name: "Professional development",
    order: 0,
  },
};

const RESULT = {
  entityId: "domain-001",
  version: 1,
  changed: true,
};

const DEPENDENCIES = Object.freeze({
  database: {},
  createTimestamp: vi.fn(),
  generateEntityId: vi.fn(),
});

const PRIVATE_MESSAGE =
  "Private internal exception with sensitive details.";

const EXPECTED_STATUSES = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION_FAILED: 400,
  VERSION_CONFLICT: 409,
  INVALID_TRANSITION: 409,
  DUPLICATE_OPERATION: 409,
  OPERATION_ID_CONFLICT: 409,
  REFERENCE_NOT_FOUND: 404,
  REFERENCE_ARCHIVED: 409,
  DEPENDENCY_CONFLICT: 409,
  DEPENDENCY_CYCLE: 422,
  ACTIVE_TIMER_EXISTS: 409,
  TIMER_ID_MISMATCH: 409,
  LIMIT_EXCEEDED: 422,
  REQUEST_TOO_LARGE: 413,
  INTEGRITY_ERROR: 500,
  RATE_LIMITED: 429,
  TEMPORARILY_UNAVAILABLE: 503,
} satisfies Record<GrowthErrorCode, number>;

function request(
  body: BodyInit | null =
    JSON.stringify(VALID_REQUEST),
  headers: Record<string, string> = {},
): Request {
  return new Request(
    "http://localhost/api/growth/mutations",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer test-token",
        ...headers,
      },
      body,
    },
  );
}

function jsonRequest(body: unknown): Request {
  return request(JSON.stringify(body));
}

async function expectFailure(
  response: Response,
  status: number,
  code: GrowthErrorCode,
) {
  expect(response.status).toBe(status);

  expect(
    response.headers.get("cache-control"),
  ).toBe("no-store");

  expect(
    response.headers.get("content-type"),
  ).toContain("application/json");

  const body = await response.json();

  expect(body).toStrictEqual({
    success: false,
    error: {
      code,
      message: expect.any(String),
    },
  });

  expect(body.error.message.length)
    .toBeGreaterThan(0);

  expect(JSON.stringify(body))
    .not.toContain(PRIVATE_MESSAGE);

  return body;
}

function expectNoExecution() {
  expect(mocks.executeCareer).not.toHaveBeenCalled();
  expect(mocks.createDependencies)
    .not.toHaveBeenCalled();

  expect(mocks.execute)
    .not.toHaveBeenCalled();

  expect(mocks.createEntityDependencies)
    .not.toHaveBeenCalled();

  expect(mocks.executeLearning)
    .not.toHaveBeenCalled();

  expect(mocks.executePractice)
    .not.toHaveBeenCalled();

  expect(mocks.executePath)
    .not.toHaveBeenCalled();

  expect(mocks.executePersonal)
    .not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.resetAllMocks();

  mocks.authenticate.mockResolvedValue(
    USER_ID,
  );

  mocks.createDependencies.mockReturnValue(
    DEPENDENCIES,
  );

  mocks.execute.mockResolvedValue(
    RESULT,
  );

  mocks.createEntityDependencies.mockReturnValue(
    DEPENDENCIES,
  );

  mocks.executeLearning.mockResolvedValue(
    RESULT,
  );

  mocks.executePractice.mockResolvedValue(
    RESULT,
  );

  mocks.executePersonal.mockResolvedValue(
    RESULT,
  );

  vi.spyOn(console, "error")
    .mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Growth mutation API configuration", () => {
  it("uses the Node.js runtime", () => {
    expect(runtime).toBe("nodejs");
  });
});

describe("Growth mutation API authentication", () => {
  it.each([
    "Missing authentication",
    "Invalid authentication token",
    "Expired authentication session",
  ])(
    "rejects %s without initializing persistence",
    async (message) => {
      mocks.authenticate.mockRejectedValue(
        new ServerAuthenticationError(message),
      );

      const response = await POST(request());

      const body = await expectFailure(
        response,
        401,
        "UNAUTHENTICATED",
      );

      expect(body.error.message)
        .toBe("Authentication is required.");

      expectNoExecution();
    },
  );

  it("authenticates before consuming the request body", async () => {
    mocks.authenticate.mockRejectedValue(
      new ServerAuthenticationError(),
    );

    const input = request("{ malformed");

    const response = await POST(input);

    await expectFailure(
      response,
      401,
      "UNAUTHENTICATED",
    );

    expect(input.bodyUsed).toBe(false);

    expectNoExecution();
  });
});

describe("Growth mutation API successful execution", () => {
  it("forwards the authenticated identity and validated request", async () => {
    const input = request();

    const response = await POST(input);

    expect(response.status).toBe(200);

    expect(
      response.headers.get("cache-control"),
    ).toBe("no-store");

    expect(
      response.headers.get("content-type"),
    ).toContain("application/json");

    expect(await response.json())
      .toStrictEqual({
        success: true,
        data: RESULT,
      });

    expect(mocks.authenticate)
      .toHaveBeenCalledExactlyOnceWith(input);

    expect(mocks.createDependencies)
      .toHaveBeenCalledTimes(1);

    expect(mocks.execute)
      .toHaveBeenCalledExactlyOnceWith(
        {
          userId: USER_ID,
          request: VALID_REQUEST,
        },
        DEPENDENCIES,
      );

    expect(
      mocks.execute.mock.calls[0][1],
    ).toBe(DEPENDENCIES);
  });
});

describe("Growth mutation API request validation", () => {
  const invalidRequests = [
    {
      label: "null envelope",
      body: null,
    },
    {
      label: "array envelope",
      body: [],
    },
    {
      label: "missing operation identifier",
      body: {
        operationType:
          VALID_REQUEST.operationType,
        payload: VALID_REQUEST.payload,
      },
    },
    {
      label: "unsupported operation",
      body: {
        ...VALID_REQUEST,
        operationType:
          "organization.deleteDomain",
      },
    },
    {
      label: "invalid payload",
      body: {
        ...VALID_REQUEST,
        payload: {},
      },
    },
    {
      label: "client-supplied user identity",
      body: {
        ...VALID_REQUEST,
        userId: "another-user",
      },
    },
    {
      label: "client-supplied entity ownership",
      body: {
        ...VALID_REQUEST,
        payload: {
          ...VALID_REQUEST.payload,
          userId: "another-user",
        },
      },
    },
    {
      label: "client-supplied version",
      body: {
        ...VALID_REQUEST,
        payload: {
          ...VALID_REQUEST.payload,
          version: 99,
        },
      },
    },
  ];

  it.each(invalidRequests)(
    "rejects $label before persistence initialization",
    async ({ body }) => {
      await expectFailure(
        await POST(jsonRequest(body)),
        400,
        "VALIDATION_FAILED",
      );

      expectNoExecution();
    },
  );

  it.each([
    "",
    "{",
    '{"operationId":}',
    "not-json",
  ])(
    "rejects malformed JSON: %j",
    async (body) => {
      await expectFailure(
        await POST(request(body)),
        400,
        "VALIDATION_FAILED",
      );

      expectNoExecution();
    },
  );

  it("rejects a missing request body", async () => {
    await expectFailure(
      await POST(request(null)),
      400,
      "VALIDATION_FAILED",
    );

    expectNoExecution();
  });

  it("rejects invalid UTF-8", async () => {
    const bytes = new Uint8Array([
      0x22,
      0xff,
      0x22,
    ]);

    await expectFailure(
      await POST(request(bytes)),
      400,
      "VALIDATION_FAILED",
    );

    expectNoExecution();
  });
});

describe("Growth mutation API request size limits", () => {
  it.each([
    "-1",
    "invalid",
    "1.5",
    "1e6",
  ])(
    "rejects invalid content length %s",
    async (length) => {
      await expectFailure(
        await POST(
          request(
            JSON.stringify(VALID_REQUEST),
            {
              "Content-Length": length,
            },
          ),
        ),
        400,
        "VALIDATION_FAILED",
      );

      expectNoExecution();
    },
  );

  it("rejects an oversized declared request before reading it", async () => {
    const input = request(
      JSON.stringify(VALID_REQUEST),
      {
        "Content-Length": "1000001",
      },
    );

    await expectFailure(
      await POST(input),
      413,
      "REQUEST_TOO_LARGE",
    );

    expect(input.bodyUsed).toBe(false);

    expectNoExecution();
  });

  it("rejects an oversized body without content length", async () => {
    await expectFailure(
      await POST(
        request("a".repeat(1_000_001)),
      ),
      413,
      "REQUEST_TOO_LARGE",
    );

    expectNoExecution();
  });

  it("enforces the actual byte limit despite an understated content length", async () => {
    await expectFailure(
      await POST(
        request(
          "a".repeat(1_000_001),
          {
            "Content-Length": "10",
          },
        ),
      ),
      413,
      "REQUEST_TOO_LARGE",
    );

    expectNoExecution();
  });

  it("measures multibyte content using bytes rather than string length", async () => {
    const body = "é".repeat(500_001);

    expect(body.length)
      .toBeLessThan(1_000_000);

    expect(
      new TextEncoder().encode(body).byteLength,
    ).toBeGreaterThan(1_000_000);

    await expectFailure(
      await POST(request(body)),
      413,
      "REQUEST_TOO_LARGE",
    );

    expectNoExecution();
  });

  it("accepts a valid request at the exact byte limit", async () => {
    const json = JSON.stringify(
      VALID_REQUEST,
    );

    const body =
      json + " ".repeat(1_000_000 - json.length);

    expect(
      new TextEncoder().encode(body).byteLength,
    ).toBe(1_000_000);

    const response = await POST(
      request(body),
    );

    expect(response.status).toBe(200);

    expect(mocks.execute)
      .toHaveBeenCalledTimes(1);
  });

  it("cancels a streaming request when the cumulative byte limit is exceeded", async () => {
    const cancel = vi.fn();

    let chunks = 0;

    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunks += 1;

        if (chunks <= 2) {
          controller.enqueue(
            new Uint8Array(600_000),
          );
        }
      },

      cancel,
    });

    const input = new Request(
      "http://localhost/api/growth/mutations",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer test-token",
          "Content-Type": "application/json",
        },
        body: stream,
        duplex: "half",
      } as RequestInit & {
        duplex: "half";
      },
    );

    await expectFailure(
      await POST(input),
      413,
      "REQUEST_TOO_LARGE",
    );

    expect(cancel)
      .toHaveBeenCalledTimes(1);

    expectNoExecution();
  });
});

describe("Growth mutation API public error handling", () => {
  it("defines a status expectation for every Growth error code", () => {
    expect(
      Object.keys(EXPECTED_STATUSES).sort(),
    ).toStrictEqual(
      [...GROWTH_ERROR_CODES].sort(),
    );
  });

  it.each(GROWTH_ERROR_CODES)(
    "maps %s to a safe public response",
    async (code) => {
      mocks.execute.mockRejectedValue(
        new GrowthDomainError(
          code,
          PRIVATE_MESSAGE,
          [
            {
              path: ["privateField"],
              message: PRIVATE_MESSAGE,
            },
          ],
        ),
      );

      const body = await expectFailure(
        await POST(request()),
        EXPECTED_STATUSES[code],
        code,
      );

      expect(body.error)
        .not.toHaveProperty("fieldErrors");

      expect(body.error)
        .not.toHaveProperty("stack");

      expect(mocks.execute)
        .toHaveBeenCalledTimes(1);
    },
  );

  it("protects unexpected transaction exception details", async () => {
    mocks.execute.mockRejectedValue(
      new Error(PRIVATE_MESSAGE),
    );

    const body = await expectFailure(
      await POST(request()),
      500,
      "INTEGRITY_ERROR",
    );

    expect(body.error.message)
      .toBe("Unable to complete the Growth operation.");
  });

  it("protects dependency initialization exception details", async () => {
    mocks.createDependencies.mockImplementation(
      () => {
        throw new Error(PRIVATE_MESSAGE);
      },
    );

    await expectFailure(
      await POST(request()),
      500,
      "INTEGRITY_ERROR",
    );

    expect(mocks.execute)
      .not.toHaveBeenCalled();
  });

  it("protects unexpected authentication infrastructure failures", async () => {
    mocks.authenticate.mockRejectedValue(
      new Error(PRIVATE_MESSAGE),
    );

    await expectFailure(
      await POST(request()),
      500,
      "INTEGRITY_ERROR",
    );

    expectNoExecution();
  });

  it("falls back safely for an unknown runtime error code", async () => {
    mocks.execute.mockRejectedValue(
      new GrowthDomainError(
        "constructor" as GrowthErrorCode,
        PRIVATE_MESSAGE,
      ),
    );

    await expectFailure(
      await POST(request()),
      500,
      "INTEGRITY_ERROR",
    );
  });
});

describe("Growth Learning and Practice API routing", () => {
  const LEARNING_REQUEST = {
    operationId: "learning-operation",
    operationType: "learning.createItem",
    payload: {
      title: "TypeScript course",
      type: "course",
      progressMode: "manual",
      favorite: false,
      tagIds: [],
      skillIds: [],
    },
  };

  const PRACTICE_REQUEST = {
    operationId: "practice-operation",
    operationType: "practice.startTimer",
    payload: {
      title: "Guitar practice",
      tagIds: [],
      skillIds: [],
    },
  };

  const cases = [
    {
      name: "Learning",
      body: LEARNING_REQUEST,
      execute: mocks.executeLearning,
      other: mocks.executePractice,
    },
    {
      name: "Practice",
      body: PRACTICE_REQUEST,
      execute: mocks.executePractice,
      other: mocks.executeLearning,
    },
  ];

  it.each(cases)(
    "routes $name requests to the correct authenticated service",
    async ({ body, execute, other }) => {
      const response = await POST(
        jsonRequest(body),
      );

      expect(response.status).toBe(200);

      expect(await response.json())
        .toStrictEqual({
          success: true,
          data: RESULT,
        });

      expect(response.headers.get("cache-control"))
        .toBe("no-store");

      expect(mocks.createEntityDependencies)
        .toHaveBeenCalledTimes(1);

      expect(execute)
        .toHaveBeenCalledExactlyOnceWith(
          {
            userId: USER_ID,
            request: body,
          },
          DEPENDENCIES,
        );

      expect(other).not.toHaveBeenCalled();

      expect(mocks.execute)
        .not.toHaveBeenCalled();

      expect(mocks.createDependencies)
        .not.toHaveBeenCalled();
    },
  );

  it.each(cases)(
    "authenticates before executing $name mutations",
    async ({ body }) => {
      mocks.authenticate.mockRejectedValue(
        new ServerAuthenticationError(),
      );

      const input = jsonRequest(body);

      await expectFailure(
        await POST(input),
        401,
        "UNAUTHENTICATED",
      );

      expect(input.bodyUsed).toBe(false);

      expectNoExecution();
    },
  );

  it.each(cases)(
    "rejects malformed $name payloads before persistence",
    async ({ body }) => {
      await expectFailure(
        await POST(jsonRequest({
          ...body,
          payload: {},
        })),
        400,
        "VALIDATION_FAILED",
      );

      expectNoExecution();
    },
  );

  it.each(cases)(
    "rejects client-controlled $name envelope ownership",
    async ({ body }) => {
      await expectFailure(
        await POST(jsonRequest({
          ...body,
          userId: "another-user",
        })),
        400,
        "VALIDATION_FAILED",
      );

      expectNoExecution();
    },
  );

  it.each(cases)(
    "rejects client-controlled $name payload ownership",
    async ({ body }) => {
      await expectFailure(
        await POST(jsonRequest({
          ...body,
          payload: {
            ...body.payload,
            userId: "another-user",
          },
        })),
        400,
        "VALIDATION_FAILED",
      );

      expectNoExecution();
    },
  );

  it.each([
    {
      ...LEARNING_REQUEST,
      payload: {
        ...LEARNING_REQUEST.payload,
        progressBasisPoints: 10000,
      },
    },
    {
      ...PRACTICE_REQUEST,
      payload: {
        ...PRACTICE_REQUEST.payload,
        accumulatedDurationMs: 999999,
      },
    },
    {
      ...PRACTICE_REQUEST,
      payload: {
        ...PRACTICE_REQUEST.payload,
        timerId: "client-controlled-timer",
      },
    },
  ])(
    "rejects client-controlled derived or immutable metadata",
    async (body) => {
      await expectFailure(
        await POST(jsonRequest(body)),
        400,
        "VALIDATION_FAILED",
      );

      expectNoExecution();
    },
  );

  it.each([
    "learning.deleteItem",
    "practice.deleteSession",
    "practice.replaceTimer",
  ])(
    "rejects unsupported operation %s",
    async (operationType) => {
      await expectFailure(
        await POST(jsonRequest({
          operationId: "unsupported-operation",
          operationType,
          payload: {},
        })),
        400,
        "VALIDATION_FAILED",
      );

      expectNoExecution();
    },
  );

  it.each(cases)(
    "preserves safe domain errors from $name",
    async ({ body, execute }) => {
      execute.mockRejectedValue(
        new GrowthDomainError(
          "VERSION_CONFLICT",
          PRIVATE_MESSAGE,
        ),
      );

      await expectFailure(
        await POST(jsonRequest(body)),
        409,
        "VERSION_CONFLICT",
      );
    },
  );

  it.each(cases)(
    "protects unexpected $name exception details",
    async ({ body, execute }) => {
      execute.mockRejectedValue(
        new Error(PRIVATE_MESSAGE),
      );

      await expectFailure(
        await POST(jsonRequest(body)),
        500,
        "INTEGRITY_ERROR",
      );
    },
  );
});


describe("Development path mutation routing", () => {
  it("dispatches authenticated path creation", async () => {
    mocks.createEntityDependencies.mockReturnValue(
      DEPENDENCIES,
    );

    mocks.executePath.mockResolvedValue(RESULT);

    const response = await POST(jsonRequest({
      operationId: "path-operation-001",
      operationType: "path.createPath",
      payload: {
        title: "Development plan",
      },
    }));

    expect(response.status).toBe(200);

    expect(mocks.executePath).toHaveBeenCalledTimes(1);

    expect(mocks.executePath).toHaveBeenCalledWith(
      {
        userId: USER_ID,
        request: {
          operationId: "path-operation-001",
          operationType: "path.createPath",
          payload: {
            title: "Development plan",
            tagIds: [],
            skillIds: [],
            favorite: false,
          },
        },
      },
      DEPENDENCIES,
    );

    expect(mocks.execute).not.toHaveBeenCalled();
    expect(mocks.executeLearning).not.toHaveBeenCalled();
    expect(mocks.executePractice).not.toHaveBeenCalled();
  });

  it("rejects invalid path requests before execution", async () => {
    const response = await POST(jsonRequest({
      operationId: "path-operation-002",
      operationType: "path.createPath",
      payload: {},
    }));

    await expectFailure(
      response,
      400,
      "VALIDATION_FAILED",
    );

    expect(mocks.executePath).not.toHaveBeenCalled();
    expectNoExecution();
  });

  it("preserves path step result metadata", async () => {
    const result = {
      entityId: "step-001",
      version: 1,
      changed: true,
      pathId: "path-001",
      pathVersion: 2,
    };

    mocks.createEntityDependencies.mockReturnValue(
      DEPENDENCIES,
    );

    mocks.executePath.mockResolvedValue(result);

    const response = await POST(jsonRequest({
      operationId: "path-operation-003",
      operationType: "path.createStep",
      payload: {
        pathId: "path-001",
        expectedPathVersion: 1,
        title: "First step",
      },
    }));

    expect(response.status).toBe(200);

    expect(await response.json()).toMatchObject({
      success: true,
      data: result,
    });
  });
});

describe("Personal Growth mutation API routing", () => {
  const cases = [
    {
      operationType: "personal.createInterest",
      payload: {
        title: "Guitar",
      },
      normalizedPayload: {
        title: "Guitar",
        tagIds: [],
        favorite: false,
      },
    },
    {
      operationType: "personal.updateInterest",
      payload: {
        entityId: "interest-001",
        expectedVersion: 1,
        changes: { title: "Music theory" },
      },
    },
    {
      operationType: "personal.archiveInterest",
      payload: {
        entityId: "interest-001",
        expectedVersion: 1,
      },
    },
    {
      operationType: "personal.restoreInterest",
      payload: {
        entityId: "interest-001",
        expectedVersion: 2,
      },
    },
    {
      operationType: "personal.createDevelopmentArea",
      payload: {
        title: "Communication",
        desiredOutcome: "Communicate more effectively",
      },
      normalizedPayload: {
        title: "Communication",
        desiredOutcome: "Communicate more effectively",
        tagIds: [],
        favorite: false,
      },
    },
    {
      operationType: "personal.updateDevelopmentArea",
      payload: {
        entityId: "development-area-001",
        expectedVersion: 1,
        changes: {
          desiredOutcome: "Build confidence",
        },
      },
    },
    {
      operationType: "personal.archiveDevelopmentArea",
      payload: {
        entityId: "development-area-001",
        expectedVersion: 1,
      },
    },
    {
      operationType: "personal.restoreDevelopmentArea",
      payload: {
        entityId: "development-area-001",
        expectedVersion: 2,
      },
    },
  ] as const;

  function personalRequest(
    operationType: string,
    payload: unknown,
  ) {
    return {
      operationId: "personal-operation-001",
      operationType,
      payload,
    };
  }

  it.each(cases)(
    "dispatches $operationType to the authenticated personal executor",
    async (entry) => {
      const body = personalRequest(
        entry.operationType,
        entry.payload,
      );

      const result = {
        entityId: "personal-entity-001",
        version:
          "expectedVersion" in entry.payload
            ? entry.payload.expectedVersion + 1
            : 1,
        changed: true,
      };

      mocks.executePersonal.mockResolvedValue(result);

      const input = jsonRequest(body);
      const response = await POST(input);

      expect(response.status).toBe(200);

      expect(response.headers.get("cache-control"))
        .toBe("no-store");

      expect(response.headers.get("content-type"))
        .toContain("application/json");

      expect(await response.json()).toStrictEqual({
        success: true,
        data: result,
      });

      expect(mocks.authenticate)
        .toHaveBeenCalledExactlyOnceWith(input);

      expect(mocks.createEntityDependencies)
        .toHaveBeenCalledTimes(1);

      expect(mocks.executePersonal)
        .toHaveBeenCalledExactlyOnceWith(
          {
            userId: USER_ID,
            request: {
              ...body,
              payload:
                "normalizedPayload" in entry
                  ? entry.normalizedPayload
                  : entry.payload,
            },
          },
          DEPENDENCIES,
        );

      expect(mocks.createDependencies)
        .not.toHaveBeenCalled();

      expect(mocks.execute).not.toHaveBeenCalled();
      expect(mocks.executeLearning).not.toHaveBeenCalled();
      expect(mocks.executePractice).not.toHaveBeenCalled();
      expect(mocks.executePath).not.toHaveBeenCalled();
    },
  );

  it.each(cases)(
    "authenticates before consuming $operationType",
    async ({ operationType, payload }) => {
      mocks.authenticate.mockRejectedValue(
        new ServerAuthenticationError(),
      );

      const input = jsonRequest(
        personalRequest(operationType, payload),
      );

      await expectFailure(
        await POST(input),
        401,
        "UNAUTHENTICATED",
      );

      expect(input.bodyUsed).toBe(false);

      expectNoExecution();
    },
  );

  it.each(cases)(
    "rejects malformed $operationType payloads",
    async ({ operationType }) => {
      await expectFailure(
        await POST(jsonRequest(
          personalRequest(operationType, {}),
        )),
        400,
        "VALIDATION_FAILED",
      );

      expectNoExecution();
    },
  );

  it.each(cases)(
    "rejects client-controlled $operationType envelope ownership",
    async ({ operationType, payload }) => {
      await expectFailure(
        await POST(jsonRequest({
          ...personalRequest(operationType, payload),
          userId: "another-user",
        })),
        400,
        "VALIDATION_FAILED",
      );

      expectNoExecution();
    },
  );

  it.each(cases)(
    "rejects client-controlled $operationType payload ownership",
    async ({ operationType, payload }) => {
      await expectFailure(
        await POST(jsonRequest(
          personalRequest(operationType, {
            ...payload,
            userId: "another-user",
          }),
        )),
        400,
        "VALIDATION_FAILED",
      );

      expectNoExecution();
    },
  );

  it.each(cases)(
    "rejects client-controlled $operationType version metadata",
    async ({ operationType, payload }) => {
      await expectFailure(
        await POST(jsonRequest(
          personalRequest(operationType, {
            ...payload,
            version: 99,
          }),
        )),
        400,
        "VALIDATION_FAILED",
      );

      expectNoExecution();
    },
  );

  it.each([
    "personal.deleteInterest",
    "personal.deleteDevelopmentArea",
    "personal.createUnknown",
    "personal.constructor",
    "personal.__proto__",
  ])(
    "rejects unsupported operation %s",
    async (operationType) => {
      await expectFailure(
        await POST(jsonRequest(
          personalRequest(operationType, {}),
        )),
        400,
        "VALIDATION_FAILED",
      );

      expectNoExecution();
    },
  );

  it.each(GROWTH_ERROR_CODES)(
    "maps personal executor error %s to a safe public response",
    async (code) => {
      mocks.executePersonal.mockRejectedValue(
        new GrowthDomainError(
          code,
          PRIVATE_MESSAGE,
          [
            {
              path: ["privateField"],
              message: PRIVATE_MESSAGE,
            },
          ],
        ),
      );

      const body = await expectFailure(
        await POST(jsonRequest(
          personalRequest(
            "personal.createInterest",
            { title: "Guitar" },
          ),
        )),
        EXPECTED_STATUSES[code],
        code,
      );

      expect(body.error).not.toHaveProperty("fieldErrors");
      expect(body.error).not.toHaveProperty("stack");

      expect(mocks.executePersonal)
        .toHaveBeenCalledTimes(1);
    },
  );

  it("protects unexpected personal executor exception details", async () => {
    mocks.executePersonal.mockRejectedValue(
      new Error(PRIVATE_MESSAGE),
    );

    await expectFailure(
      await POST(jsonRequest(
        personalRequest(
          "personal.createInterest",
          { title: "Guitar" },
        ),
      )),
      500,
      "INTEGRITY_ERROR",
    );
  });

  it("protects personal dependency initialization failures", async () => {
    mocks.createEntityDependencies.mockImplementation(
      () => {
        throw new Error(PRIVATE_MESSAGE);
      },
    );

    await expectFailure(
      await POST(jsonRequest(
        personalRequest(
          "personal.createInterest",
          { title: "Guitar" },
        ),
      )),
      500,
      "INTEGRITY_ERROR",
    );

    expect(mocks.executePersonal)
      .not.toHaveBeenCalled();
  });
});

describe("Career client and API routing", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
      POST(new Request(new URL(url, "http://localhost"), init)));
  });

  afterEach(() => { vi.unstubAllGlobals(); });

  it.each(GROWTH_CAREER_OPERATION_TYPES)("dispatches %s", async operationType => {
    const versioned = { entityId: "entity-001", expectedVersion: 1 };
    const title = "Designer";
    const creating = operationType.startsWith("career.create");
    const payload = creating
      ? operationType === "career.createHistory" ? { title, experienceType: "employment" } : { title }
      : operationType === "career.changeDirectionStatus"
        ? { ...versioned, status: "exploring" }
        : /^career\.(update|correct)/.test(operationType)
          ? { ...versioned, changes: { title } }
          : versioned;
    const body = { operationId: "career-operation-001", operationType, payload };
    const result = { entityId: versioned.entityId, changed: true, version: creating ? 1 : 2 };
    mocks.executeCareer.mockResolvedValue(result);

    await expect(executeGrowthMutation(USER_ID, body)).resolves.toEqual(result);
    expect(mocks.executeCareer).toHaveBeenCalledExactlyOnceWith(
      { userId: USER_ID, request: parseGrowthCareerRequest(body) },
      DEPENDENCIES,
    );
  });

  it("rejects invalid requests before execution and invalid creation results on return", async () => {
    const body = { operationId: "career-operation-001", operationType: "career.createRole" } as const;
    await expect(executeGrowthMutation(USER_ID, { ...body, payload: {} }))
      .rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expectNoExecution();
    mocks.executeCareer.mockResolvedValue({ ...RESULT, version: 2 });
    await expect(executeGrowthMutation(USER_ID, { ...body, payload: { title: "Designer" } }))
      .rejects.toMatchObject({ code: "INTEGRITY_ERROR" });
  });
});

it("routes every registered operation to its own validator and has a client result contract", async () => {
  const schemas = {
    ...Object.fromEntries(Object.entries(GROWTH_ORGANIZATION_OPERATION_REGISTRY)
      .map(([name, definition]) => [name, definition.requestSchema])),
    ...GROWTH_SKILL_REQUEST_SCHEMAS,
    ...GROWTH_LEARNING_REQUEST_SCHEMAS,
    ...GROWTH_PRACTICE_REQUEST_SCHEMAS,
    ...GROWTH_PATH_REQUEST_SCHEMAS,
    ...GROWTH_PERSONAL_REQUEST_SCHEMAS,
    ...GROWTH_CAREER_REQUEST_SCHEMAS,
  };

  // Intentionally stop at validation. Valid payloads and transaction effects
  // are exercised in the individual operation suites.
  for (const [operationType, schema] of Object.entries(schemas)) {
    expect(findGrowthMutationResultSchema(operationType as GrowthOperationType), operationType)
      .toBeDefined();
    const parse = vi.spyOn(schema, "safeParse");
    const response = await POST(jsonRequest({ operationType }));
    expect(parse, operationType).toHaveBeenCalledOnce();
    expect(response.status, operationType).toBe(400);
    parse.mockRestore();
  }
  expectNoExecution();
});
