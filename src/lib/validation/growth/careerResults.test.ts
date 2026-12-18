import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import {
  GROWTH_INITIAL_ENTITY_VERSION,
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GROWTH_CAREER_OPERATION_TYPES,
} from "@/types/growth/careerOperations";

import type {
  GrowthCareerOperationType,
} from "@/types/growth/careerOperations";

import {
  growthCareerMutationResultSchema,
  growthCareerCreationResultSchema,
  growthCareerUpdateResultSchema,
  growthCareerLifecycleResultSchema,
  growthCareerHistoryCreationResultSchema,
  growthCareerHistoryCorrectionResultSchema,
  growthCareerHistoryLifecycleResultSchema,
} from "./careerResults";

import {
  GROWTH_CAREER_RESULT_SCHEMAS,
  getGrowthCareerResultSchema,
  findGrowthCareerResultSchema,
} from "./careerResultRegistry";

import type {
  GrowthCareerResult,
  GrowthCareerResultFor,
} from "./careerResultRegistry";

const limits = GROWTH_VALIDATION_LIMITS;

const initialVersion =
  GROWTH_INITIAL_ENTITY_VERSION;

const maximumVersion =
  limits.maximumVersion;

const entityId = "career-entity-1";

const creationOperations = [
  "career.createDirection",
  "career.createRole",
  "career.createHistory",
] as const satisfies readonly GrowthCareerOperationType[];

const updateOperations = [
  "career.updateDirection",
  "career.changeDirectionStatus",
  "career.updateRole",
  "career.correctHistory",
] as const satisfies readonly GrowthCareerOperationType[];

const lifecycleOperations = [
  "career.archiveDirection",
  "career.restoreDirection",
  "career.archiveRole",
  "career.restoreRole",
  "career.voidHistory",
  "career.restoreHistory",
] as const satisfies readonly GrowthCareerOperationType[];

function result(
  version: number,
  changed: boolean,
) {
  return {
    entityId,
    version,
    changed,
  };
}

/* =========================================================
   Result classification completeness
========================================================= */

describe("Career result classifications", () => {
  it("classifies all thirteen operations exactly once", () => {
    const operations = [
      ...creationOperations,
      ...updateOperations,
      ...lifecycleOperations,
    ];

    expect(operations).toHaveLength(13);

    expect(
      new Set(operations).size,
    ).toBe(13);

    expect(
      [...operations].sort(),
    ).toEqual(
      [...GROWTH_CAREER_OPERATION_TYPES].sort(),
    );
  });

  it("defines three creation operations", () => {
    expect(creationOperations).toHaveLength(3);
  });

  it("defines four update operations", () => {
    expect(updateOperations).toHaveLength(4);
  });

  it("defines six lifecycle operations", () => {
    expect(lifecycleOperations).toHaveLength(6);
  });
});

/* =========================================================
   Shared result contract
========================================================= */

describe("Career base mutation result", () => {
  it.each([
    initialVersion,
    initialVersion + 1,
    100,
    maximumVersion - 1,
    maximumVersion,
  ])("accepts valid version %i", (version) => {
    for (const changed of [true, false]) {
      const value = result(version, changed);

      expect(
        growthCareerMutationResultSchema.parse(
          value,
        ),
      ).toEqual(value);
    }
  });

  it("accepts maximum-length entity identifiers", () => {
    expect(
      growthCareerMutationResultSchema.safeParse({
        ...result(1, true),
        entityId: "x".repeat(
          limits.entityIdLength,
        ),
      }).success,
    ).toBe(true);
  });

  it("does not mutate the supplied result", () => {
    const value = Object.freeze(
      result(1, true),
    );

    expect(
      growthCareerMutationResultSchema.parse(
        value,
      ),
    ).toEqual(value);
  });
});

/* =========================================================
   Creation result semantics
========================================================= */

describe("Career creation results", () => {
  it("accepts changed initial-version entities", () => {
    const value = result(
      initialVersion,
      true,
    );

    expect(
      growthCareerCreationResultSchema.parse(
        value,
      ),
    ).toEqual(value);
  });

  it("rejects unchanged initial-version entities", () => {
    expect(
      growthCareerCreationResultSchema.safeParse(
        result(initialVersion, false),
      ).success,
    ).toBe(false);
  });

  it.each([
    initialVersion + 1,
    initialVersion + 2,
    100,
    maximumVersion - 1,
    maximumVersion,
  ])("rejects noninitial creation version %i", (version) => {
    for (const changed of [true, false]) {
      expect(
        growthCareerCreationResultSchema.safeParse(
          result(version, changed),
        ).success,
      ).toBe(false);
    }
  });
});

/* =========================================================
   Update result semantics
========================================================= */

describe("Career update results", () => {
  it("accepts unchanged initial-version entities", () => {
    expect(
      growthCareerUpdateResultSchema.safeParse(
        result(initialVersion, false),
      ).success,
    ).toBe(true);
  });

  it("rejects changed initial-version entities", () => {
    expect(
      growthCareerUpdateResultSchema.safeParse(
        result(initialVersion, true),
      ).success,
    ).toBe(false);
  });

  it.each([
    initialVersion + 1,
    initialVersion + 2,
    100,
    maximumVersion - 1,
    maximumVersion,
  ])("accepts changed and unchanged version %i", (version) => {
    for (const changed of [true, false]) {
      const value = result(version, changed);

      expect(
        growthCareerUpdateResultSchema.parse(
          value,
        ),
      ).toEqual(value);
    }
  });
});

/* =========================================================
   Lifecycle result semantics
========================================================= */

describe("Career lifecycle results", () => {
  it.each([true, false])(
    "rejects initial-version lifecycle result with changed=%s",
    (changed) => {
      expect(
        growthCareerLifecycleResultSchema.safeParse(
          result(initialVersion, changed),
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    initialVersion + 1,
    initialVersion + 2,
    100,
    maximumVersion - 1,
    maximumVersion,
  ])("accepts changed existing version %i", (version) => {
    const value = result(version, true);

    expect(
      growthCareerLifecycleResultSchema.parse(
        value,
      ),
    ).toEqual(value);
  });

  it.each([
    initialVersion + 1,
    initialVersion + 2,
    100,
    maximumVersion - 1,
    maximumVersion,
  ])("rejects unchanged existing version %i", (version) => {
    expect(
      growthCareerLifecycleResultSchema.safeParse(
        result(version, false),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Historical result aliases
========================================================= */

describe("Career history result contracts", () => {
  it("uses the authoritative creation contract", () => {
    expect(
      growthCareerHistoryCreationResultSchema,
    ).toBe(
      growthCareerCreationResultSchema,
    );
  });

  it("uses the authoritative correction contract", () => {
    expect(
      growthCareerHistoryCorrectionResultSchema,
    ).toBe(
      growthCareerUpdateResultSchema,
    );
  });

  it("uses the authoritative lifecycle contract", () => {
    expect(
      growthCareerHistoryLifecycleResultSchema,
    ).toBe(
      growthCareerLifecycleResultSchema,
    );
  });

  it("permits unchanged historical corrections", () => {
    expect(
      growthCareerHistoryCorrectionResultSchema.safeParse(
        result(initialVersion, false),
      ).success,
    ).toBe(true);
  });

  it("rejects unchanged historical lifecycle transitions", () => {
    expect(
      growthCareerHistoryLifecycleResultSchema.safeParse(
        result(initialVersion + 1, false),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Registry completeness and identity
========================================================= */

describe("Career result registry", () => {
  it("registers exactly thirteen operations", () => {
    expect(
      Object.keys(
        GROWTH_CAREER_RESULT_SCHEMAS,
      ).sort(),
    ).toEqual(
      [...GROWTH_CAREER_OPERATION_TYPES].sort(),
    );
  });

  it("keeps the registry immutable", () => {
    expect(
      Object.isFrozen(
        GROWTH_CAREER_RESULT_SCHEMAS,
      ),
    ).toBe(true);
  });

  it.each(creationOperations)(
    "maps %s to the creation contract",
    (operationType) => {
      expect(
        getGrowthCareerResultSchema(
          operationType,
        ),
      ).toBe(
        growthCareerCreationResultSchema,
      );
    },
  );

  it.each(updateOperations)(
    "maps %s to the update contract",
    (operationType) => {
      expect(
        getGrowthCareerResultSchema(
          operationType,
        ),
      ).toBe(
        growthCareerUpdateResultSchema,
      );
    },
  );

  it.each(lifecycleOperations)(
    "maps %s to the lifecycle contract",
    (operationType) => {
      expect(
        getGrowthCareerResultSchema(
          operationType,
        ),
      ).toBe(
        growthCareerLifecycleResultSchema,
      );
    },
  );

  it.each(GROWTH_CAREER_OPERATION_TYPES)(
    "resolves the exact registered schema for %s",
    (operationType) => {
      const registered =
        GROWTH_CAREER_RESULT_SCHEMAS[
          operationType
        ];

      expect(
        Object.hasOwn(
          GROWTH_CAREER_RESULT_SCHEMAS,
          operationType,
        ),
      ).toBe(true);

      expect(
        getGrowthCareerResultSchema(
          operationType,
        ),
      ).toBe(registered);

      expect(
        findGrowthCareerResultSchema(
          operationType,
        ),
      ).toBe(registered);
    },
  );
});

/* =========================================================
   Unsupported dynamic lookups
========================================================= */

describe("Career dynamic result lookup", () => {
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
    "career.deleteDirection",
    "career.deleteRole",
    "career.deleteHistory",
    "career.updateHistory",
    "career.archiveHistory",
    "career.voidDirection",
    "career.voidRole",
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
  ])("rejects unsupported lookup %j", (value) => {
    expect(
      findGrowthCareerResultSchema(value),
    ).toBeUndefined();
  });

  it("does not coerce arbitrary objects", () => {
    const value = {
      toString() {
        throw new Error(
          "Unexpected operation coercion",
        );
      },
    };

    expect(() =>
      findGrowthCareerResultSchema(value),
    ).not.toThrow();

    expect(
      findGrowthCareerResultSchema(value),
    ).toBeUndefined();
  });
});

/* =========================================================
   Exhaustive operation result matrix
========================================================= */

const validVersions = [
  initialVersion,
  initialVersion + 1,
  initialVersion + 2,
  100,
  maximumVersion - 1,
  maximumVersion,
];

const matrix = validVersions.flatMap(
  (version) =>
    [true, false].map(
      (changed) => ({
        version,
        changed,
      }),
    ),
);

describe.each(creationOperations)(
  "Creation operation %s",
  (operationType) => {
    const schema =
      getGrowthCareerResultSchema(
        operationType,
      );

    it.each(matrix)(
      "validates version $version changed=$changed",
      ({ version, changed }) => {
        expect(
          schema.safeParse(
            result(version, changed),
          ).success,
        ).toBe(
          version === initialVersion &&
            changed,
        );
      },
    );
  },
);

describe.each(updateOperations)(
  "Update operation %s",
  (operationType) => {
    const schema =
      getGrowthCareerResultSchema(
        operationType,
      );

    it.each(matrix)(
      "validates version $version changed=$changed",
      ({ version, changed }) => {
        expect(
          schema.safeParse(
            result(version, changed),
          ).success,
        ).toBe(
          !changed ||
            version > initialVersion,
        );
      },
    );
  },
);

describe.each(lifecycleOperations)(
  "Lifecycle operation %s",
  (operationType) => {
    const schema =
      getGrowthCareerResultSchema(
        operationType,
      );

    it.each(matrix)(
      "validates version $version changed=$changed",
      ({ version, changed }) => {
        expect(
          schema.safeParse(
            result(version, changed),
          ).success,
        ).toBe(
          version > initialVersion &&
            changed,
        );
      },
    );
  },
);

/* =========================================================
   Strict result validation for every operation
========================================================= */

describe.each(GROWTH_CAREER_OPERATION_TYPES)(
  "Career result boundaries for %s",
  (operationType) => {
    const schema =
      getGrowthCareerResultSchema(
        operationType,
      );

    const isCreation =
      creationOperations.some(
        (candidate) =>
          candidate === operationType,
      );

    const validResult = result(
      isCreation
        ? initialVersion
        : initialVersion + 1,
      true,
    );

    it("accepts a valid result without transformation", () => {
      expect(
        schema.parse(validResult),
      ).toEqual(validResult);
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
    ])("rejects invalid entity identifier %j", (value) => {
      expect(
        schema.safeParse({
          ...validResult,
          entityId: value,
        }).success,
      ).toBe(false);
    });

    it.each([
      undefined,
      null,
      0,
      -1,
      1.5,
      NaN,
      Infinity,
      -Infinity,
      "1",
      true,
      {},
      [],
      maximumVersion + 1,
    ])("rejects invalid version %j", (version) => {
      expect(
        schema.safeParse({
          ...validResult,
          version,
        }).success,
      ).toBe(false);
    });

    it.each([
      undefined,
      null,
      "",
      "true",
      "false",
      0,
      1,
      {},
      [],
    ])("rejects invalid changed flag %j", (changed) => {
      expect(
        schema.safeParse({
          ...validResult,
          changed,
        }).success,
      ).toBe(false);
    });

    it.each([
      "id",
      "userId",
      "schemaVersion",
      "operationId",
      "operationType",
      "expectedVersion",
      "previousVersion",
      "createdAt",
      "updatedAt",
      "archivedAt",
      "status",
      "title",
      "revisionId",
      "currentRevisionId",
      "previousRevisionId",
      "revisionNumber",
      "recordedAt",
      "action",
      "snapshot",
      "reason",
      "receipt",
      "entity",
      "success",
      "unknownField",
    ])("rejects unexpected result field %s", (field) => {
      expect(
        schema.safeParse({
          ...validResult,
          [field]: "injected",
        }).success,
      ).toBe(false);
    });

    it.each([
      undefined,
      null,
      "",
      true,
      123,
      [],
      {},
    ])("rejects malformed result %j", (value) => {
      expect(() =>
        schema.safeParse(value),
      ).not.toThrow();

      expect(
        schema.safeParse(value).success,
      ).toBe(false);
    });

    it("does not mutate result inputs", () => {
      const value = Object.freeze({
        ...validResult,
      });

      expect(
        schema.parse(value),
      ).toEqual(validResult);

      expect(value).toEqual(validResult);
    });
  },
);

/* =========================================================
   Compile-time result contracts
========================================================= */

describe("Career result type contracts", () => {
  type ExpectedResult = {
    entityId: string;
    version: number;
    changed: boolean;
  };

  it("preserves the shared result structure", () => {
    expectTypeOf<
      GrowthCareerResult
    >().toEqualTypeOf<
      ExpectedResult
    >();
  });

  it("preserves direction creation result typing", () => {
    expectTypeOf<
      GrowthCareerResultFor<
        "career.createDirection"
      >
    >().toEqualTypeOf<
      ExpectedResult
    >();
  });

  it("preserves role update result typing", () => {
    expectTypeOf<
      GrowthCareerResultFor<
        "career.updateRole"
      >
    >().toEqualTypeOf<
      ExpectedResult
    >();
  });

  it("preserves historical correction result typing", () => {
    expectTypeOf<
      GrowthCareerResultFor<
        "career.correctHistory"
      >
    >().toEqualTypeOf<
      ExpectedResult
    >();
  });

  it("preserves historical lifecycle result typing", () => {
    expectTypeOf<
      GrowthCareerResultFor<
        "career.restoreHistory"
      >
    >().toEqualTypeOf<
      ExpectedResult
    >();
  });

  it("preserves typed schema retrieval", () => {
    const schema =
      getGrowthCareerResultSchema(
        "career.createDirection",
      );

    expectTypeOf(
      schema,
    ).toEqualTypeOf<
      typeof growthCareerCreationResultSchema
    >();
  });
});
