import {
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from "vitest";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  GROWTH_PATH_OPERATION_TYPES,
} from "@/types/growth/pathOperations";

import {
  parseGrowthPathRequest,
} from "./pathDispatch";

import {
  GROWTH_PATH_REQUEST_SCHEMAS,
} from "./pathMutations";

import type {
  GrowthPathOperation,
  GrowthPathRequest,
  GrowthPathRequestFor,
} from "./pathMutations";

/* =========================================================
   Request fixtures
========================================================= */

const operationId = "operation-123";

const pathIdentity = {
  entityId: "path-123",
  expectedVersion: 3,
};

const parentIdentity = {
  pathId: "path-123",
  expectedPathVersion: 5,
};

const stepIdentity = {
  entityId: "step-123",
  expectedVersion: 2,
  ...parentIdentity,
};

const fixtures = {
  "path.createPath": {
    title: "Development path",
  },

  "path.updatePath": {
    ...pathIdentity,
    changes: {
      title: "Updated development path",
    },
  },

  "path.setStatus": {
    ...pathIdentity,
    status: "active",
  },

  "path.archivePath": {
    ...pathIdentity,
  },

  "path.restorePath": {
    ...pathIdentity,
  },

  "path.createStep": {
    ...parentIdentity,
    title: "Development step",
  },

  "path.updateStep": {
    ...stepIdentity,
    changes: {
      title: "Updated development step",
    },
  },

  "path.setStepStatus": {
    ...stepIdentity,
    status: "completed",
  },

  "path.archiveStep": {
    ...stepIdentity,
  },

  "path.restoreStep": {
    ...stepIdentity,
  },

  "path.reorderStep": {
    ...stepIdentity,
    order: 10,
  },

  "path.setStepDependencies": {
    ...stepIdentity,
    dependencyIds: ["step-456"],
  },
} satisfies Record<GrowthPathOperation, object>;

const operations = GROWTH_PATH_OPERATION_TYPES;

function request(operationType: GrowthPathOperation) {
  return {
    operationId,
    operationType,
    payload: structuredClone(fixtures[operationType]),
  };
}

function expectValidationFailure(
  value: unknown,
  message: string,
) {
  const parse = () => parseGrowthPathRequest(value);

  expect(parse).toThrow(GrowthDomainError);

  expect(parse).toThrow(
    expect.objectContaining({
      code: "VALIDATION_FAILED",
      message,
    }),
  );
}

const unsupportedOperationMessage =
  "Unsupported development path operation.";

const invalidRequestMessage =
  "Invalid development path mutation request.";

/* =========================================================
   Typed dispatcher contract
========================================================= */

describe("Path dispatcher type contracts", () => {
  it("returns the discriminated Path request union", () => {
    expectTypeOf<
      ReturnType<typeof parseGrowthPathRequest>
    >().toEqualTypeOf<GrowthPathRequest>();
  });

  it("preserves create Path discriminator narrowing", () => {
    const parsed = parseGrowthPathRequest(
      request("path.createPath"),
    );

    if (parsed.operationType !== "path.createPath") {
      throw new Error("Unexpected operation.");
    }

    expectTypeOf(parsed).toEqualTypeOf<
      GrowthPathRequestFor<"path.createPath">
    >();

    expect(parsed.payload.title).toBe(
      "Development path",
    );
  });

  it("preserves step mutation discriminator narrowing", () => {
    const parsed = parseGrowthPathRequest(
      request("path.updateStep"),
    );

    if (parsed.operationType !== "path.updateStep") {
      throw new Error("Unexpected operation.");
    }

    expectTypeOf(parsed).toEqualTypeOf<
      GrowthPathRequestFor<"path.updateStep">
    >();

    expect(parsed.payload.pathId).toBe("path-123");
    expect(parsed.payload.expectedPathVersion).toBe(5);
    expect(parsed.payload.expectedVersion).toBe(2);
  });
});

/* =========================================================
   Exhaustive successful dispatch
========================================================= */

describe.each(operations)(
  "Path dispatcher success: %s",
  (operation) => {
    it("dispatches to the exact operation schema", () => {
      const input = request(operation);

      const expected =
        GROWTH_PATH_REQUEST_SCHEMAS[operation].parse(
          input,
        );

      expect(
        parseGrowthPathRequest(input),
      ).toEqual(expected);
    });

    it("preserves the operation discriminator", () => {
      expect(
        parseGrowthPathRequest(request(operation))
          .operationType,
      ).toBe(operation);
    });

    it("preserves the operation identifier", () => {
      expect(
        parseGrowthPathRequest(request(operation))
          .operationId,
      ).toBe(operationId);
    });

    it("does not mutate the supplied request", () => {
      const input = request(operation);
      const original = structuredClone(input);

      parseGrowthPathRequest(input);

      expect(input).toEqual(original);
    });

    it("returns independent parsed request data", () => {
      const input = request(operation);

      const first = parseGrowthPathRequest(input);
      const second = parseGrowthPathRequest(input);

      expect(first).toEqual(second);
      expect(first).not.toBe(second);
      expect(first.payload).not.toBe(second.payload);
      expect(first.payload).not.toBe(input.payload);
    });
  },
);

/* =========================================================
   Canonical parsed output
========================================================= */

describe("Path dispatcher canonical output", () => {
  it("returns normalized Path creation data", () => {
    const parsed = parseGrowthPathRequest({
      ...request("path.createPath"),
      payload: {
        title: "  Development path  ",
      },
    });

    expect(parsed.payload).toEqual({
      title: "Development path",
      tagIds: [],
      skillIds: [],
      favorite: false,
    });
  });

  it("returns normalized step creation data", () => {
    const parsed = parseGrowthPathRequest({
      ...request("path.createStep"),
      payload: {
        ...parentIdentity,
        title: "  Development step  ",
      },
    });

    expect(parsed.payload).toEqual({
      ...parentIdentity,
      title: "Development step",
      dependencyIds: [],
      skillIds: [],
      learningItemIds: [],
      practiceSessionIds: [],
    });
  });

  it("preserves explicit nullable field removal", () => {
    const parsed = parseGrowthPathRequest({
      ...request("path.updatePath"),
      payload: {
        ...pathIdentity,
        changes: {
          description: null,
          organization: null,
          favorite: false,
          skillIds: [],
        },
      },
    });

    expect(parsed.payload).toEqual({
      ...pathIdentity,
      changes: {
        description: null,
        organization: null,
        favorite: false,
        skillIds: [],
      },
    });
  });

  it("preserves independent step concurrency metadata", () => {
    const parsed = parseGrowthPathRequest({
      ...request("path.updateStep"),
      payload: {
        ...stepIdentity,
        expectedVersion: 7,
        expectedPathVersion: 19,
        changes: {
          notes: null,
        },
      },
    });

    expect(parsed.payload).toEqual({
      ...stepIdentity,
      expectedVersion: 7,
      expectedPathVersion: 19,
      changes: {
        notes: null,
      },
    });
  });

  it("produces equivalent output for omitted and explicit defaults", () => {
    const omitted = parseGrowthPathRequest(
      request("path.createPath"),
    );

    const explicit = parseGrowthPathRequest({
      ...request("path.createPath"),
      payload: {
        ...fixtures["path.createPath"],
        tagIds: [],
        skillIds: [],
        favorite: false,
      },
    });

    expect(omitted).toEqual(explicit);
  });
});

/* =========================================================
   Unsupported operation dispatch
========================================================= */

const unsupportedOperations = [
  "",
  "path",
  "path.unknown",
  "path.create",
  "path.deletePath",
  "path.deleteStep",
  "Path.createPath",
  "PATH.createPath",
  "path.createpath",
  " path.createPath",
  "path.createPath ",
  "skill.createSkill",
  "learning.updateItem",
  "practice.createSession",
  "organization.createDomain",
  "__proto__",
  "constructor",
  "prototype",
  "toString",
  "valueOf",
  "hasOwnProperty",
  null,
  undefined,
  0,
  123,
  true,
  false,
  {},
  [],
  ["path.createPath"],
  new String("path.createPath"),
  Symbol("path.createPath"),
];

describe("Unsupported Path operation dispatch", () => {
  it.each(
    unsupportedOperations.map(
      (operationType, index) => ({
        operationType,
        index,
      }),
    ),
  )("rejects unsupported operation fixture $index", ({
    operationType,
  }) => {
    expectValidationFailure(
      {
        operationId,
        operationType,
        payload: fixtures["path.createPath"],
      },
      unsupportedOperationMessage,
    );
  });
});

/* =========================================================
   Invalid request envelope dispatch
========================================================= */

const malformedEnvelopes = [
  undefined,
  null,
  "",
  "path.createPath",
  0,
  123,
  true,
  false,
  [],
  ["path.createPath"],
  {},
  {
    operationId,
    payload: fixtures["path.createPath"],
  },
  new Date("2026-12-16T12:00:00.000Z"),
  () => "path.createPath",
  Symbol("path.createPath"),
];

describe("Malformed Path request dispatch", () => {
  it.each(
    malformedEnvelopes.map((value, index) => ({
      value,
      index,
    })),
  )("rejects malformed envelope fixture $index", ({
    value,
  }) => {
    expectValidationFailure(
      value,
      unsupportedOperationMessage,
    );
  });
});

/* =========================================================
   Recognized operation with invalid request data
========================================================= */

describe.each(operations)(
  "Invalid recognized Path request: %s",
  (operation) => {
    it.each([
      undefined,
      null,
      "",
      "invalid",
      0,
      true,
      false,
      [],
    ].map((payload, index) => ({
      payload,
      index,
    })))(
      "rejects malformed payload fixture $index",
      ({ payload }) => {
        expectValidationFailure(
          {
            ...request(operation),
            payload,
          },
          invalidRequestMessage,
        );
      },
    );

    it("rejects missing operation identifier", () => {
      expectValidationFailure(
        {
          operationType: operation,
          payload: fixtures[operation],
        },
        invalidRequestMessage,
      );
    });

    it("rejects missing payload", () => {
      expectValidationFailure(
        {
          operationId,
          operationType: operation,
        },
        invalidRequestMessage,
      );
    });

    it("rejects an invalid operation identifier", () => {
      expectValidationFailure(
        {
          ...request(operation),
          operationId: "invalid/id",
        },
        invalidRequestMessage,
      );
    });

    it("rejects unexpected envelope properties", () => {
      expectValidationFailure(
        {
          ...request(operation),
          unexpected: true,
        },
        invalidRequestMessage,
      );
    });

    it("rejects unexpected payload properties", () => {
      expectValidationFailure(
        {
          ...request(operation),
          payload: {
            ...fixtures[operation],
            unexpected: true,
          },
        },
        invalidRequestMessage,
      );
    });
  },
);

/* =========================================================
   Operation discriminator ownership
========================================================= */

describe.each(operations)(
  "Path discriminator ownership: %s",
  (operation) => {
    it("rejects an inherited operation discriminator", () => {
      const input = Object.assign(
        Object.create({
          operationType: operation,
        }),
        {
          operationId,
          payload: fixtures[operation],
        },
      );

      expectValidationFailure(
        input,
        unsupportedOperationMessage,
      );
    });

    it("rejects an own operation getter without invoking it", () => {
      const getter = vi.fn(() => operation);

      const input = {
        operationId,
        payload: fixtures[operation],
      };

      Object.defineProperty(input, "operationType", {
        enumerable: true,
        get: getter,
      });

      expectValidationFailure(
        input,
        unsupportedOperationMessage,
      );

      expect(getter).not.toHaveBeenCalled();
    });

    it("rejects an inherited operation getter without invoking it", () => {
      const getter = vi.fn(() => operation);

      const prototype = Object.defineProperty(
        {},
        "operationType",
        {
          enumerable: true,
          get: getter,
        },
      );

      const input = Object.assign(
        Object.create(prototype),
        {
          operationId,
          payload: fixtures[operation],
        },
      );

      expectValidationFailure(
        input,
        unsupportedOperationMessage,
      );

      expect(getter).not.toHaveBeenCalled();
    });

    it("rejects a throwing operation getter without invoking it", () => {
      const getter = vi.fn(() => {
        throw new Error("Getter must not execute.");
      });

      const input = {
        operationId,
        payload: fixtures[operation],
      };

      Object.defineProperty(input, "operationType", {
        enumerable: true,
        get: getter,
      });

      expectValidationFailure(
        input,
        unsupportedOperationMessage,
      );

      expect(getter).not.toHaveBeenCalled();
    });
  },
);

/* =========================================================
   Cross-operation dispatch isolation
========================================================= */

const equivalentPayloadGroups:
  readonly (readonly GrowthPathOperation[])[] = [
    [
      "path.archivePath",
      "path.restorePath",
    ],
    [
      "path.archiveStep",
      "path.restoreStep",
    ],
  ];

function hasEquivalentPayload(
  first: GrowthPathOperation,
  second: GrowthPathOperation,
) {
  return equivalentPayloadGroups.some(
    (group) =>
      group.includes(first) &&
      group.includes(second),
  );
}

describe.each(operations)(
  "Path dispatcher operation isolation: %s",
  (operation) => {
    it.each(
      operations.filter(
        (other) => other !== operation,
      ),
    )("dispatches payload from %s correctly", (other) => {
      const input = {
        operationId,
        operationType: operation,
        payload: fixtures[other],
      };

      if (hasEquivalentPayload(operation, other)) {
        const parsed = parseGrowthPathRequest(input);

        expect(parsed.operationType).toBe(operation);
        expect(parsed.payload).toEqual(fixtures[other]);

        return;
      }

      expectValidationFailure(
        input,
        invalidRequestMessage,
      );
    });
  },
);
