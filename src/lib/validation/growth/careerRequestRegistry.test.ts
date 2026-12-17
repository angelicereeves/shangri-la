import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GROWTH_CAREER_DIRECTION_OPERATION_TYPES,
  GROWTH_CAREER_ROLE_OPERATION_TYPES,
  GROWTH_CAREER_HISTORY_OPERATION_TYPES,
  GROWTH_CAREER_PLANNING_OPERATION_TYPES,
  GROWTH_CAREER_OPERATION_TYPES,
} from "@/types/growth/careerOperations";

import type {
  GrowthCareerOperationType,
} from "@/types/growth/careerOperations";

import {
  GROWTH_CAREER_REQUEST_SCHEMAS,
  isGrowthCareerOperation,
} from "./careerMutations";

import type {
  GrowthCareerOperation,
  GrowthCareerRequest,
  GrowthCareerRequestFor,
  GrowthCreateCareerDirectionPayload,
  GrowthCreateCareerRolePayload,
  GrowthCreateCareerHistoryPayload,
  GrowthCorrectCareerHistoryPayload,
} from "./careerMutations";

const limits = GROWTH_VALIDATION_LIMITS;

const operationId = "operation-1";

const directionTarget = {
  entityId: "direction-1",
  expectedVersion: 1,
};

const roleTarget = {
  entityId: "role-1",
  expectedVersion: 1,
};

const historyTarget = {
  entityId: "history-1",
  expectedVersion: 1,
};

const expectedOperations = [
  "career.createDirection",
  "career.updateDirection",
  "career.changeDirectionStatus",
  "career.archiveDirection",
  "career.restoreDirection",
  "career.createRole",
  "career.updateRole",
  "career.archiveRole",
  "career.restoreRole",
  "career.createHistory",
  "career.correctHistory",
  "career.voidHistory",
  "career.restoreHistory",
] as const satisfies readonly GrowthCareerOperationType[];

const validPayloads = {
  "career.createDirection": {
    title: "Software Engineering",
  },

  "career.updateDirection": {
    ...directionTarget,
    changes: {
      title: "Updated direction",
    },
  },

  "career.changeDirectionStatus": {
    ...directionTarget,
    status: "pursuing",
  },

  "career.archiveDirection": directionTarget,

  "career.restoreDirection": directionTarget,

  "career.createRole": {
    title: "Full-Stack Developer",
  },

  "career.updateRole": {
    ...roleTarget,
    changes: {
      title: "Updated role",
    },
  },

  "career.archiveRole": roleTarget,

  "career.restoreRole": roleTarget,

  "career.createHistory": {
    title: "Software Developer",
    experienceType: "employment",
  },

  "career.correctHistory": {
    ...historyTarget,
    changes: {
      title: "Corrected title",
    },
    reason: "Correcting a typo.",
  },

  "career.voidHistory": {
    ...historyTarget,
    reason: "Duplicate record.",
  },

  "career.restoreHistory": {
    ...historyTarget,
    reason: "Restoring valid record.",
  },
} satisfies Record<
  GrowthCareerOperationType,
  object
>;

function requestFor(
  operationType: GrowthCareerOperationType,
) {
  return {
    operationId,
    operationType,
    payload: validPayloads[operationType],
  };
}

/* =========================================================
   Operation classification
========================================================= */

describe("Career operation classifications", () => {
  it("defines exactly thirteen supported operations", () => {
    expect(
      GROWTH_CAREER_OPERATION_TYPES,
    ).toHaveLength(13);

    expect(
      new Set(GROWTH_CAREER_OPERATION_TYPES).size,
    ).toBe(13);

    expect(
      [...GROWTH_CAREER_OPERATION_TYPES].sort(),
    ).toEqual(
      [...expectedOperations].sort(),
    );
  });

  it("defines exactly five direction operations", () => {
    expect(
      GROWTH_CAREER_DIRECTION_OPERATION_TYPES,
    ).toEqual([
      "career.createDirection",
      "career.updateDirection",
      "career.changeDirectionStatus",
      "career.archiveDirection",
      "career.restoreDirection",
    ]);
  });

  it("defines exactly four role operations", () => {
    expect(
      GROWTH_CAREER_ROLE_OPERATION_TYPES,
    ).toEqual([
      "career.createRole",
      "career.updateRole",
      "career.archiveRole",
      "career.restoreRole",
    ]);
  });

  it("defines exactly four historical operations", () => {
    expect(
      GROWTH_CAREER_HISTORY_OPERATION_TYPES,
    ).toEqual([
      "career.createHistory",
      "career.correctHistory",
      "career.voidHistory",
      "career.restoreHistory",
    ]);
  });

  it("combines planning operations without duplication", () => {
    expect(
      GROWTH_CAREER_PLANNING_OPERATION_TYPES,
    ).toEqual([
      ...GROWTH_CAREER_DIRECTION_OPERATION_TYPES,
      ...GROWTH_CAREER_ROLE_OPERATION_TYPES,
    ]);

    expect(
      new Set(
        GROWTH_CAREER_PLANNING_OPERATION_TYPES,
      ).size,
    ).toBe(9);
  });

  it("combines planning and historical operations", () => {
    expect(
      GROWTH_CAREER_OPERATION_TYPES,
    ).toEqual([
      ...GROWTH_CAREER_PLANNING_OPERATION_TYPES,
      ...GROWTH_CAREER_HISTORY_OPERATION_TYPES,
    ]);
  });

  it("keeps operation classifications immutable", () => {
    for (const classification of [
      GROWTH_CAREER_DIRECTION_OPERATION_TYPES,
      GROWTH_CAREER_ROLE_OPERATION_TYPES,
      GROWTH_CAREER_HISTORY_OPERATION_TYPES,
      GROWTH_CAREER_PLANNING_OPERATION_TYPES,
      GROWTH_CAREER_OPERATION_TYPES,
    ]) {
      expect(
        Object.isFrozen(classification),
      ).toBe(true);
    }
  });
});

/* =========================================================
   Request registry completeness
========================================================= */

describe("Career request registry completeness", () => {
  it("registers exactly the supported operations", () => {
    expect(
      Object.keys(
        GROWTH_CAREER_REQUEST_SCHEMAS,
      ).sort(),
    ).toEqual(
      [...expectedOperations].sort(),
    );
  });

  it("keeps the request registry immutable", () => {
    expect(
      Object.isFrozen(
        GROWTH_CAREER_REQUEST_SCHEMAS,
      ),
    ).toBe(true);
  });

  it.each(expectedOperations)(
    "registers an own schema for %s",
    (operationType) => {
      expect(
        Object.hasOwn(
          GROWTH_CAREER_REQUEST_SCHEMAS,
          operationType,
        ),
      ).toBe(true);

      expect(
        typeof GROWTH_CAREER_REQUEST_SCHEMAS[
          operationType
        ].safeParse,
      ).toBe("function");
    },
  );
});

/* =========================================================
   Operation recognition
========================================================= */

describe("Career operation recognition", () => {
  it.each(expectedOperations)(
    "recognizes %s",
    (operationType) => {
      expect(
        isGrowthCareerOperation(operationType),
      ).toBe(true);
    },
  );

  it.each([
    undefined,
    null,
    true,
    false,
    0,
    1,
    {},
    [],
    Symbol("career.createDirection"),
    new String("career.createDirection"),
    "",
    "career",
    "career.",
    "career.create",
    "career.deleteDirection",
    "career.deleteRole",
    "career.deleteHistory",
    "career.updateHistory",
    "career.archiveHistory",
    "career.voidDirection",
    "career.voidRole",
    "career.createSkill",
    "career.createApplication",
    "career.createAchievement",
    "Career.createDirection",
    "career.CreateDirection",
    " career.createDirection",
    "career.createDirection ",
    "career.createDirection\n",
    "career.createDirection\0",
    "organization.createDomain",
    "personal.createInterest",
    "path.createPath",
    "skill.createSkill",
    "learning.createItem",
    "practice.recordSession",
    "__proto__",
    "constructor",
    "prototype",
    "toString",
    "valueOf",
    "hasOwnProperty",
    "isPrototypeOf",
    "propertyIsEnumerable",
    "__defineGetter__",
    "__defineSetter__",
    "__lookupGetter__",
    "__lookupSetter__",
  ])("rejects unsupported operation %j", (value) => {
    expect(
      isGrowthCareerOperation(value),
    ).toBe(false);
  });

  it("does not coerce objects into operation names", () => {
    const value = {
      toString() {
        throw new Error("Unexpected coercion");
      },
    };

    expect(() =>
      isGrowthCareerOperation(value),
    ).not.toThrow();

    expect(
      isGrowthCareerOperation(value),
    ).toBe(false);
  });
});

/* =========================================================
   Valid operation-specific requests
========================================================= */

describe.each(expectedOperations)(
  "Career request %s",
  (operationType) => {
    const schema =
      GROWTH_CAREER_REQUEST_SCHEMAS[
        operationType
      ];

    it("accepts its intended request", () => {
      const result = schema.safeParse(
        requestFor(operationType),
      );

      expect(result.success).toBe(true);

      if (result.success) {
        expect(
          result.data.operationType,
        ).toBe(operationType);

        expect(
          result.data.operationId,
        ).toBe(operationId);
      }
    });

    it("preserves the operation identifier", () => {
      const result = schema.parse({
        ...requestFor(operationType),
        operationId: "another-operation-123",
      });

      expect(result.operationId).toBe(
        "another-operation-123",
      );
    });

    it("accepts maximum-length operation identifiers", () => {
      expect(
        schema.safeParse({
          ...requestFor(operationType),
          operationId: "x".repeat(
            limits.entityIdLength,
          ),
        }).success,
      ).toBe(true);
    });

    it.each([
      undefined,
      null,
      "",
      " ",
      123,
      true,
      {},
      [],
      "x".repeat(limits.entityIdLength + 1),
    ])("rejects invalid operation identifier %j", (value) => {
      expect(
        schema.safeParse({
          ...requestFor(operationType),
          operationId: value,
        }).success,
      ).toBe(false);
    });

    it.each([
      undefined,
      null,
      "",
      true,
      123,
      {},
      [],
      "career.unsupported",
      "__proto__",
      "constructor",
    ])("rejects invalid operation type %j", (value) => {
      expect(
        schema.safeParse({
          ...requestFor(operationType),
          operationType: value,
        }).success,
      ).toBe(false);
    });

    it.each(
      expectedOperations.filter(
        (candidate) =>
          candidate !== operationType,
      ),
    )("rejects mismatched operation literal %s", (candidate) => {
      expect(
        schema.safeParse({
          ...requestFor(operationType),
          operationType: candidate,
        }).success,
      ).toBe(false);
    });

    it.each([
      undefined,
      null,
      "",
      123,
      true,
      [],
      {},
    ])("rejects invalid payload %j", (payload) => {
      expect(
        schema.safeParse({
          ...requestFor(operationType),
          payload,
        }).success,
      ).toBe(false);
    });

    it.each([
      "id",
      "userId",
      "entityId",
      "expectedVersion",
      "version",
      "schemaVersion",
      "createdAt",
      "updatedAt",
      "result",
      "changed",
      "reason",
      "metadata",
      "unknownField",
    ])("rejects unexpected envelope field %s", (field) => {
      expect(
        schema.safeParse({
          ...requestFor(operationType),
          [field]: "injected",
        }).success,
      ).toBe(false);
    });

    it.each([
      "userId",
      "schemaVersion",
      "version",
      "createdAt",
      "updatedAt",
      "currentRevisionId",
      "revisionNumber",
      "operationId",
      "operationType",
      "unknownField",
    ])("rejects protected payload field %s", (field) => {
      expect(
        schema.safeParse({
          ...requestFor(operationType),
          payload: {
            ...validPayloads[operationType],
            [field]: "injected",
          },
        }).success,
      ).toBe(false);
    });

    it.each([
      undefined,
      null,
      "",
      123,
      true,
      [],
      {},
    ])("rejects malformed request %j", (value) => {
      expect(() =>
        schema.safeParse(value),
      ).not.toThrow();

      expect(
        schema.safeParse(value).success,
      ).toBe(false);
    });

    it("does not mutate the supplied request", () => {
      const payload = Object.freeze({
        ...validPayloads[operationType],
      });

      const request = Object.freeze({
        operationId,
        operationType,
        payload,
      });

      expect(
        schema.safeParse(request).success,
      ).toBe(true);

      expect(request).toEqual({
        operationId,
        operationType,
        payload: validPayloads[operationType],
      });
    });
  },
);

/* =========================================================
   Request payload normalization
========================================================= */

describe("Career request normalization", () => {
  it("applies direction creation defaults", () => {
    const result =
      GROWTH_CAREER_REQUEST_SCHEMAS[
        "career.createDirection"
      ].parse(
        requestFor("career.createDirection"),
      );

    expect(result.payload).toEqual({
      title: "Software Engineering",
      favorite: false,
      tagIds: [],
      skillIds: [],
      pathIds: [],
    });
  });

  it("applies role creation defaults", () => {
    const result =
      GROWTH_CAREER_REQUEST_SCHEMAS[
        "career.createRole"
      ].parse(
        requestFor("career.createRole"),
      );

    expect(result.payload).toEqual({
      title: "Full-Stack Developer",
      favorite: false,
      tagIds: [],
      directionIds: [],
      skillRequirements: [],
    });
  });

  it("applies historical creation defaults", () => {
    const result =
      GROWTH_CAREER_REQUEST_SCHEMAS[
        "career.createHistory"
      ].parse(
        requestFor("career.createHistory"),
      );

    expect(result.payload).toEqual({
      title: "Software Developer",
      experienceType: "employment",
      isCurrent: false,
      directionIds: [],
      roleIds: [],
      skillIds: [],
      tagIds: [],
    });
  });

  it("preserves explicit correction clearing", () => {
    const request = {
      operationId,
      operationType: "career.correctHistory",
      payload: {
        ...historyTarget,
        changes: {
          endDate: null,
          isCurrent: true,
          roleIds: [],
        },
        reason: "Correcting employment status.",
      },
    };

    expect(
      GROWTH_CAREER_REQUEST_SCHEMAS[
        "career.correctHistory"
      ].parse(request),
    ).toEqual(request);
  });

  it("does not inject defaults into direction changes", () => {
    const result =
      GROWTH_CAREER_REQUEST_SCHEMAS[
        "career.updateDirection"
      ].parse(
        requestFor("career.updateDirection"),
      );

    expect(result.payload.changes).toEqual({
      title: "Updated direction",
    });
  });

  it("does not inject defaults into role changes", () => {
    const result =
      GROWTH_CAREER_REQUEST_SCHEMAS[
        "career.updateRole"
      ].parse(
        requestFor("career.updateRole"),
      );

    expect(result.payload.changes).toEqual({
      title: "Updated role",
    });
  });

  it("does not inject defaults into historical corrections", () => {
    const result =
      GROWTH_CAREER_REQUEST_SCHEMAS[
        "career.correctHistory"
      ].parse(
        requestFor("career.correctHistory"),
      );

    expect(result.payload.changes).toEqual({
      title: "Corrected title",
    });
  });
});

/* =========================================================
   Cross-operation payload isolation
========================================================= */

describe("Career request payload isolation", () => {
  it.each([
    {
      operation: "career.createDirection",
      payload: {
        title: "Direction",
        skillRequirements: [],
      },
    },
    {
      operation: "career.createRole",
      payload: {
        title: "Role",
        pathIds: [],
      },
    },
    {
      operation: "career.createHistory",
      payload: {
        title: "History",
        favorite: true,
        experienceType: "employment",
      },
    },
    {
      operation: "career.updateDirection",
      payload: {
        ...directionTarget,
        changes: {
          status: "pursuing",
        },
      },
    },
    {
      operation: "career.updateRole",
      payload: {
        ...roleTarget,
        changes: {
          skillIds: [],
        },
      },
    },
    {
      operation: "career.correctHistory",
      payload: {
        ...historyTarget,
        changes: {
          status: "voided",
        },
      },
    },
    {
      operation: "career.archiveDirection",
      payload: {
        ...directionTarget,
        reason: "Unsupported reason",
      },
    },
    {
      operation: "career.archiveRole",
      payload: {
        ...roleTarget,
        changes: {
          title: "Unsupported update",
        },
      },
    },
    {
      operation: "career.voidHistory",
      payload: {
        ...historyTarget,
        status: "voided",
      },
    },
    {
      operation: "career.restoreHistory",
      payload: {
        ...historyTarget,
        changes: {
          title: "Unsupported correction",
        },
      },
    },
  ] as const)(
    "rejects foreign payload fields for $operation",
    ({ operation, payload }) => {
      expect(
        GROWTH_CAREER_REQUEST_SCHEMAS[
          operation
        ].safeParse({
          operationId,
          operationType: operation,
          payload,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Compile-time request contracts
========================================================= */

describe("Career request type contracts", () => {
  it("matches the complete operation classification", () => {
    expectTypeOf<
      GrowthCareerOperation
    >().toEqualTypeOf<
      GrowthCareerOperationType
    >();
  });

  it("preserves every operation in the request union", () => {
    expectTypeOf<
      GrowthCareerRequest["operationType"]
    >().toEqualTypeOf<
      GrowthCareerOperationType
    >();
  });

  it("preserves direction creation payload typing", () => {
    expectTypeOf<
      GrowthCareerRequestFor<
        "career.createDirection"
      >["payload"]
    >().toEqualTypeOf<
      GrowthCreateCareerDirectionPayload
    >();
  });

  it("preserves role creation payload typing", () => {
    expectTypeOf<
      GrowthCareerRequestFor<
        "career.createRole"
      >["payload"]
    >().toEqualTypeOf<
      GrowthCreateCareerRolePayload
    >();
  });

  it("preserves historical creation payload typing", () => {
    expectTypeOf<
      GrowthCareerRequestFor<
        "career.createHistory"
      >["payload"]
    >().toEqualTypeOf<
      GrowthCreateCareerHistoryPayload
    >();
  });

  it("preserves historical correction payload typing", () => {
    expectTypeOf<
      GrowthCareerRequestFor<
        "career.correctHistory"
      >["payload"]
    >().toEqualTypeOf<
      GrowthCorrectCareerHistoryPayload
    >();
  });

  it("preserves discriminated request narrowing", () => {
    function inspect(
      request: GrowthCareerRequest,
    ) {
      if (
        request.operationType ===
        "career.correctHistory"
      ) {
        expectTypeOf(
          request.payload,
        ).toEqualTypeOf<
          GrowthCorrectCareerHistoryPayload
        >();

        return request.payload.changes;
      }

      return undefined;
    }

    const request =
      GROWTH_CAREER_REQUEST_SCHEMAS[
        "career.correctHistory"
      ].parse(
        requestFor("career.correctHistory"),
      );

    expect(inspect(request)).toEqual({
      title: "Corrected title",
    });
  });
});
