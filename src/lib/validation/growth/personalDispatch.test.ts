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
  GROWTH_PERSONAL_OPERATION_TYPES,
} from "@/types/growth/personalOperations";

import {
  parseGrowthPersonalRequest,
} from "./personalDispatch";

import {
  GROWTH_PERSONAL_REQUEST_SCHEMAS,
} from "./personalMutations";

import type {
  GrowthPersonalOperation,
  GrowthPersonalRequest,
  GrowthPersonalRequestFor,
} from "./personalMutations";

/* =========================================================
   Request fixtures
========================================================= */

const operationId = "operation-123";

const identity = {
  entityId: "entity-123",
  expectedVersion: 3,
};

const fixtures = {
  "personal.createInterest": {
    title: "Learn Guitar",
  },

  "personal.updateInterest": {
    ...identity,
    changes: {
      title: "Practice Guitar",
    },
  },

  "personal.archiveInterest": {
    ...identity,
  },

  "personal.restoreInterest": {
    ...identity,
  },

  "personal.createDevelopmentArea": {
    title: "Communication",
    desiredOutcome: "Communicate confidently.",
  },

  "personal.updateDevelopmentArea": {
    ...identity,
    changes: {
      desiredOutcome: "Communicate clearly.",
    },
  },

  "personal.archiveDevelopmentArea": {
    ...identity,
  },

  "personal.restoreDevelopmentArea": {
    ...identity,
  },
} satisfies Record<GrowthPersonalOperation, object>;

const operations = GROWTH_PERSONAL_OPERATION_TYPES;

function request(operationType: GrowthPersonalOperation) {
  return {
    operationId,
    operationType,
    payload: structuredClone(fixtures[operationType]),
  };
}

const unsupportedOperationMessage =
  "Unsupported personal Growth operation.";

const invalidRequestMessage =
  "Invalid personal Growth mutation request.";

function expectValidationFailure(
  value: unknown,
  message: string,
) {
  const parse = () =>
    parseGrowthPersonalRequest(value);

  expect(parse).toThrow(GrowthDomainError);

  expect(parse).toThrow(
    expect.objectContaining({
      code: "VALIDATION_FAILED",
      message,
    }),
  );
}

/* =========================================================
   Typed dispatcher contract
========================================================= */

describe("Personal Growth dispatcher type contracts", () => {
  it("returns the discriminated request union", () => {
    expectTypeOf<
      ReturnType<typeof parseGrowthPersonalRequest>
    >().toEqualTypeOf<GrowthPersonalRequest>();
  });

  it("preserves interest creation discrimination", () => {
    const parsed = parseGrowthPersonalRequest(
      request("personal.createInterest"),
    );

    if (
      parsed.operationType !== "personal.createInterest"
    ) {
      throw new Error("Unexpected operation.");
    }

    expectTypeOf(parsed).toEqualTypeOf<
      GrowthPersonalRequestFor<"personal.createInterest">
    >();

    expect(parsed.payload.title).toBe("Learn Guitar");
    expect(parsed.payload.favorite).toBe(false);
    expect(parsed.payload.tagIds).toEqual([]);
  });

  it("preserves development area update discrimination", () => {
    const parsed = parseGrowthPersonalRequest(
      request("personal.updateDevelopmentArea"),
    );

    if (
      parsed.operationType !==
      "personal.updateDevelopmentArea"
    ) {
      throw new Error("Unexpected operation.");
    }

    expectTypeOf(parsed).toEqualTypeOf<
      GrowthPersonalRequestFor<
        "personal.updateDevelopmentArea"
      >
    >();

    expect(parsed.payload.expectedVersion).toBe(3);

    expect(parsed.payload.changes.desiredOutcome)
      .toBe("Communicate clearly.");
  });
});

/* =========================================================
   Exhaustive successful dispatch
========================================================= */

describe.each(operations)(
  "Personal Growth dispatcher success: %s",
  (operation) => {
    it("dispatches to the exact operation schema", () => {
      const input = request(operation);

      const expected =
        GROWTH_PERSONAL_REQUEST_SCHEMAS[
          operation
        ].parse(input);

      expect(parseGrowthPersonalRequest(input))
        .toStrictEqual(expected);
    });

    it("preserves the operation discriminator", () => {
      expect(
        parseGrowthPersonalRequest(request(operation))
          .operationType,
      ).toBe(operation);
    });

    it("preserves the operation identifier", () => {
      expect(
        parseGrowthPersonalRequest(request(operation))
          .operationId,
      ).toBe(operationId);
    });

    it("does not mutate the supplied request", () => {
      const input = request(operation);
      const original = structuredClone(input);

      Object.freeze(input.payload);
      Object.freeze(input);

      parseGrowthPersonalRequest(input);

      expect(input).toStrictEqual(original);
    });

    it("returns independent parsed request data", () => {
      const input = request(operation);

      const first = parseGrowthPersonalRequest(input);
      const second = parseGrowthPersonalRequest(input);

      expect(first).toStrictEqual(second);
      expect(first).not.toBe(second);
      expect(first.payload).not.toBe(second.payload);
      expect(first.payload).not.toBe(input.payload);
    });
  },
);

/* =========================================================
   Canonical creation output
========================================================= */

const creationOperations = [
  "personal.createInterest",
  "personal.createDevelopmentArea",
] as const;

describe.each(creationOperations)(
  "Personal Growth creation normalization: %s",
  (operation) => {
    it("normalizes title whitespace", () => {
      const parsed = parseGrowthPersonalRequest({
        ...request(operation),
        payload: {
          title: "  Personal Growth  ",
        },
      });

      expect(parsed.payload).toStrictEqual({
        title: "Personal Growth",
        favorite: false,
        tagIds: [],
      });
    });

    it("produces equivalent omitted and explicit defaults", () => {
      const omitted = parseGrowthPersonalRequest({
        ...request(operation),
        payload: {
          title: "Personal Growth",
        },
      });

      const explicit = parseGrowthPersonalRequest({
        ...request(operation),
        payload: {
          title: "Personal Growth",
          favorite: false,
          tagIds: [],
        },
      });

      expect(omitted).toStrictEqual(explicit);
    });

    it("preserves explicit non-default values", () => {
      const payload = {
        title: "Personal Growth",
        favorite: true,
        tagIds: ["tag-1", "tag-2"],
        organization: {
          kind: "domain",
          id: "domain-1",
        },
      };

      expect(
        parseGrowthPersonalRequest({
          ...request(operation),
          payload,
        }).payload,
      ).toStrictEqual(payload);
    });
  },
);

/* =========================================================
   Canonical update output
========================================================= */

const updateOperations = [
  "personal.updateInterest",
  "personal.updateDevelopmentArea",
] as const;

describe.each(updateOperations)(
  "Personal Growth update normalization: %s",
  (operation) => {
    it("preserves explicit optional field removal", () => {
      const payload = {
        ...identity,
        changes: {
          description: null,
          motivation: null,
          notes: null,
          organization: null,
          favorite: false,
          tagIds: [],
        },
      };

      expect(
        parseGrowthPersonalRequest({
          ...request(operation),
          payload,
        }).payload,
      ).toStrictEqual(payload);
    });

    it("does not introduce creation defaults", () => {
      const payload = {
        ...identity,
        changes: {
          title: "Updated title",
        },
      };

      expect(
        parseGrowthPersonalRequest({
          ...request(operation),
          payload,
        }).payload,
      ).toStrictEqual(payload);
    });

    it("preserves concurrency metadata", () => {
      const payload = {
        entityId: "different-entity",
        expectedVersion: 19,
        changes: {
          notes: null,
        },
      };

      expect(
        parseGrowthPersonalRequest({
          ...request(operation),
          payload,
        }).payload,
      ).toStrictEqual(payload);
    });

    it("rejects an empty update", () => {
      expectValidationFailure(
        {
          ...request(operation),
          payload: {
            ...identity,
            changes: {},
          },
        },
        invalidRequestMessage,
      );
    });
  },
);

describe("Development area desired outcome dispatch", () => {
  it("preserves explicit desired outcome removal", () => {
    const payload = {
      ...identity,
      changes: {
        desiredOutcome: null,
      },
    };

    expect(
      parseGrowthPersonalRequest({
        ...request("personal.updateDevelopmentArea"),
        payload,
      }).payload,
    ).toStrictEqual(payload);
  });

  it("rejects desired outcome on interest creation", () => {
    expectValidationFailure(
      {
        ...request("personal.createInterest"),
        payload: {
          title: "Interest",
          desiredOutcome: "Unsupported",
        },
      },
      invalidRequestMessage,
    );
  });

  it("rejects desired outcome on interest update", () => {
    expectValidationFailure(
      {
        ...request("personal.updateInterest"),
        payload: {
          ...identity,
          changes: {
            desiredOutcome: null,
          },
        },
      },
      invalidRequestMessage,
    );
  });
});

/* =========================================================
   Unsupported operation dispatch
========================================================= */

const unsupportedOperations = [
  "",
  "personal",
  "personal.unknown",
  "personal.create",
  "personal.deleteInterest",
  "personal.deleteDevelopmentArea",
  "Personal.createInterest",
  "PERSONAL.createInterest",
  "personal.createinterest",
  " personal.createInterest",
  "personal.createInterest ",
  "personal.createInterest.extra",
  "skill.createSkill",
  "path.createPath",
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
  ["personal.createInterest"],
  new String("personal.createInterest"),
  Symbol("personal.createInterest"),
];

describe("Unsupported personal Growth operations", () => {
  it.each(
    unsupportedOperations.map(
      (operationType, index) => ({
        operationType,
        index,
      }),
    ),
  )("rejects unsupported fixture $index", ({
    operationType,
  }) => {
    expectValidationFailure(
      {
        operationId,
        operationType,
        payload: fixtures["personal.createInterest"],
      },
      unsupportedOperationMessage,
    );
  });
});

/* =========================================================
   Malformed request envelopes
========================================================= */

const malformedEnvelopes = [
  undefined,
  null,
  "",
  "personal.createInterest",
  0,
  123,
  true,
  false,
  [],
  ["personal.createInterest"],
  {},
  {
    operationId,
    payload: fixtures["personal.createInterest"],
  },
  new Date("2026-12-17T12:00:00.000Z"),
  () => "personal.createInterest",
  Symbol("personal.createInterest"),
];

describe("Malformed personal Growth request envelopes", () => {
  it.each(
    malformedEnvelopes.map((value, index) => ({
      value,
      index,
    })),
  )("rejects malformed envelope $index", ({ value }) => {
    expectValidationFailure(
      value,
      unsupportedOperationMessage,
    );
  });
});

/* =========================================================
   Recognized operations with invalid requests
========================================================= */

describe.each(operations)(
  "Invalid recognized personal Growth request: %s",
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
      "rejects malformed payload $index",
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

    it("rejects caller-supplied ownership", () => {
      expectValidationFailure(
        {
          ...request(operation),
          payload: {
            ...fixtures[operation],
            userId: "another-user",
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
  "Personal Growth discriminator ownership: %s",
  (operation) => {
    it("rejects an inherited discriminator", () => {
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

    it("rejects an own getter without invoking it", () => {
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

    it("rejects an inherited getter without invoking it", () => {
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

    it("rejects a throwing getter without invoking it", () => {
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
   Explicit cross-operation compatibility matrix
========================================================= */

const lifecycleOperations = [
  "personal.archiveInterest",
  "personal.restoreInterest",
  "personal.archiveDevelopmentArea",
  "personal.restoreDevelopmentArea",
] as const;

const compatiblePayloadSources = {
  "personal.createInterest": [
    "personal.createInterest",
  ],

  "personal.createDevelopmentArea": [
    "personal.createInterest",
    "personal.createDevelopmentArea",
  ],

  "personal.updateInterest": [
    "personal.updateInterest",
  ],

  "personal.updateDevelopmentArea": [
    "personal.updateInterest",
    "personal.updateDevelopmentArea",
  ],

  "personal.archiveInterest": lifecycleOperations,

  "personal.restoreInterest": lifecycleOperations,

  "personal.archiveDevelopmentArea": lifecycleOperations,

  "personal.restoreDevelopmentArea": lifecycleOperations,
} satisfies Record<
  GrowthPersonalOperation,
  readonly GrowthPersonalOperation[]
>;

describe.each(operations)(
  "Personal Growth operation isolation: %s",
  (operation) => {
    it.each(operations)(
      "dispatches payload from %s correctly",
      (sourceOperation) => {
        const input = {
          operationId,
          operationType: operation,
          payload: structuredClone(
            fixtures[sourceOperation],
          ),
        };

        const compatible:
          readonly GrowthPersonalOperation[] =
            compatiblePayloadSources[operation];

        if (compatible.includes(sourceOperation)) {
          const parsed =
            parseGrowthPersonalRequest(input);

          expect(parsed.operationType).toBe(operation);

          expect(parsed).toStrictEqual(
            GROWTH_PERSONAL_REQUEST_SCHEMAS[
              operation
            ].parse(input),
          );

          return;
        }

        expectValidationFailure(
          input,
          invalidRequestMessage,
        );
      },
    );
  },
);
