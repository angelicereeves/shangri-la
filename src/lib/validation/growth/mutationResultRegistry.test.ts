import { describe, expect, it } from "vitest";

import type {
  GrowthOperationType,
} from "@/types/growth/operations";

import type {
  GrowthPathOperationType,
} from "@/types/growth/pathOperations";

import {
  findGrowthMutationResultSchema,
} from "./mutationResultRegistry";

import {
  GROWTH_PERSONAL_OPERATION_TYPES,
} from "@/types/growth/personalOperations";

import {
  GROWTH_CAREER_OPERATION_TYPES,
} from "@/types/growth/careerOperations";

import {
  GROWTH_CAREER_RESULT_SCHEMAS,
  getGrowthCareerResultSchema,
  findGrowthCareerResultSchema,
} from "./careerResultRegistry";

import {
  growthCareerCreationResultSchema,
  growthCareerUpdateResultSchema,
  growthCareerLifecycleResultSchema,
} from "./careerResults";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GROWTH_PERSONAL_RESULT_SCHEMAS,
  getGrowthPersonalResultSchema,
} from "./personalResultRegistry";

import {
  GROWTH_PATH_RESULT_SCHEMAS,
  getGrowthPathResultSchema,
} from "./pathResultRegistry";

import {
  growthEntityMutationResultSchema,
} from "./operations";

import {
  findGrowthOrganizationResultSchema,
} from "./organizationDispatch";

/* =========================================================
   Test fixtures
========================================================= */

const entityResult = {
  entityId: "entity-123",
  version: 3,
  changed: true,
};

const creationResult = {
  ...entityResult,
  version: 1,
};

const stepResult = {
  ...entityResult,
  pathId: "path-123",
  pathVersion: 5,
};

const stepCreationResult = {
  ...stepResult,
  version: 1,
};

const pathOperations = Object.keys(
  GROWTH_PATH_RESULT_SCHEMAS,
) as GrowthPathOperationType[];

const existingCreationOperations = [
  "skill.createSkill",
  "skill.recordAssessment",
  "learning.createItem",
  "learning.createUnit",
  "practice.recordSession",
  "practice.startTimer",
  "practice.finishTimer",
] as const satisfies readonly GrowthOperationType[];

const existingMutationOperations = [
  "learning.updateItem",
  "learning.archiveItem",
  "learning.restoreItem",
  "learning.setProgress",
  "learning.setProgressMode",
  "learning.setStatus",
  "learning.updateUnit",
  "learning.archiveUnit",
  "learning.restoreUnit",
  "practice.correctSession",
  "practice.voidSession",
  "practice.restoreSession",
  "practice.pauseTimer",
  "practice.resumeTimer",
  "practice.discardTimer",
] as const satisfies readonly GrowthOperationType[];

const organizationOperations = [
  "organization.createDomain",
  "organization.createCategory",
  "organization.createSubcategory",
  "organization.createTag",
  "organization.updateDomain",
  "organization.updateCategory",
  "organization.updateSubcategory",
  "organization.updateTag",
] as const satisfies readonly GrowthOperationType[];

/* =========================================================
   Development path registry integration
========================================================= */

describe("Shared Growth path result registry", () => {
  it.each(pathOperations)(
    "resolves the exact dedicated schema for %s",
    (operation) => {
      expect(
        findGrowthMutationResultSchema(operation),
      ).toBe(getGrowthPathResultSchema(operation));
    },
  );

  it("resolves all twelve development path operations", () => {
    expect(pathOperations).toHaveLength(12);

    for (const operation of pathOperations) {
      expect(
        findGrowthMutationResultSchema(operation),
      ).toBeDefined();
    }
  });

  it("preserves path creation invariants", () => {
    const schema = findGrowthMutationResultSchema(
      "path.createPath",
    )!;

    expect(schema.parse(creationResult)).toEqual(
      creationResult,
    );

    expect(
      schema.safeParse(entityResult).success,
    ).toBe(false);

    expect(
      schema.safeParse({
        ...creationResult,
        changed: false,
      }).success,
    ).toBe(false);
  });

  it("preserves step creation invariants", () => {
    const schema = findGrowthMutationResultSchema(
      "path.createStep",
    )!;

    expect(schema.parse(stepCreationResult)).toEqual(
      stepCreationResult,
    );

    expect(
      schema.safeParse(stepResult).success,
    ).toBe(false);

    expect(
      schema.safeParse(creationResult).success,
    ).toBe(false);
  });

  it("preserves authoritative parent metadata", () => {
    const schema = findGrowthMutationResultSchema(
      "path.updateStep",
    )!;

    expect(schema.parse(stepResult)).toEqual(stepResult);
  });

  it("requires parent metadata for step mutations", () => {
    const schema = findGrowthMutationResultSchema(
      "path.updateStep",
    )!;

    expect(
      schema.safeParse(entityResult).success,
    ).toBe(false);
  });

  it("rejects step metadata for path mutations", () => {
    const schema = findGrowthMutationResultSchema(
      "path.updatePath",
    )!;

    expect(
      schema.safeParse(stepResult).success,
    ).toBe(false);
  });
});

/* =========================================================
   Existing creation result compatibility
========================================================= */

describe.each(existingCreationOperations)(
  "Shared registry creation compatibility: %s",
  (operation) => {
    const schema =
      findGrowthMutationResultSchema(operation)!;

    it("resolves an existing result schema", () => {
      expect(schema).toBeDefined();
    });

    it("accepts changed version-one results", () => {
      expect(schema.parse(creationResult)).toEqual(
        creationResult,
      );
    });

    it("rejects later creation versions", () => {
      expect(
        schema.safeParse(entityResult).success,
      ).toBe(false);
    });

    it("rejects unchanged creation", () => {
      expect(
        schema.safeParse({
          ...creationResult,
          changed: false,
        }).success,
      ).toBe(false);
    });

    it("rejects development path step metadata", () => {
      expect(
        schema.safeParse(stepCreationResult).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Existing mutation result compatibility
========================================================= */

describe.each(existingMutationOperations)(
  "Shared registry mutation compatibility: %s",
  (operation) => {
    const schema =
      findGrowthMutationResultSchema(operation)!;

    it("preserves the original single-entity schema", () => {
      expect(schema).toBe(
        growthEntityMutationResultSchema,
      );
    });

    it("accepts changed entity results", () => {
      expect(schema.parse(entityResult)).toEqual(
        entityResult,
      );
    });

    it("accepts unchanged entity results", () => {
      const result = {
        ...entityResult,
        changed: false,
      };

      expect(schema.parse(result)).toEqual(result);
    });

    it("rejects development path step metadata", () => {
      expect(
        schema.safeParse(stepResult).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Organization registry compatibility
========================================================= */

describe("Shared registry organization compatibility", () => {
  it.each(organizationOperations)(
    "preserves organization delegation for %s",
    (operation) => {
      const expected =
        findGrowthOrganizationResultSchema(operation);

      expect(expected).toBeDefined();

      expect(
        findGrowthMutationResultSchema(operation),
      ).toBe(expected);
    },
  );
});

/* =========================================================
   Unsupported operation isolation
========================================================= */

describe("Shared registry unsupported operation isolation", () => {
  it.each([
    "path.deletePath",
    "path.deleteStep",
    "path.unknown",
    "skill.unknown",
    "learning.unknown",
    "practice.unknown",
    "organization.unknown",
    "unknown.operation",
    "path.createPath ",
    "Path.createPath",
    "__proto__",
    "constructor",
    "prototype",
    "toString",
    "hasOwnProperty",
    "",
    null,
    undefined,
    123,
    true,
    false,
    [],
    {},
  ])(
    "does not resolve unsupported operation %s",
    (operation) => {
      expect(
        findGrowthMutationResultSchema(
          operation as GrowthOperationType,
        ),
      ).toBeUndefined();
    },
  );
});

/* =========================================================
   Personal Growth registry integration
========================================================= */

const personalCreationOperations = [
  "personal.createInterest",
  "personal.createDevelopmentArea",
] as const;

const personalUpdateOperations = [
  "personal.updateInterest",
  "personal.updateDevelopmentArea",
] as const;

const personalLifecycleOperations = [
  "personal.archiveInterest",
  "personal.restoreInterest",
  "personal.archiveDevelopmentArea",
  "personal.restoreDevelopmentArea",
] as const;

describe("Shared Growth personal result registry", () => {
  it("resolves exactly eight registered personal operations", () => {
    expect(
      GROWTH_PERSONAL_OPERATION_TYPES,
    ).toHaveLength(8);

    expect(
      Object.keys(GROWTH_PERSONAL_RESULT_SCHEMAS).sort(),
    ).toEqual(
      [...GROWTH_PERSONAL_OPERATION_TYPES].sort(),
    );

    for (const operation of GROWTH_PERSONAL_OPERATION_TYPES) {
      expect(
        findGrowthMutationResultSchema(operation),
      ).toBeDefined();
    }
  });

  it.each(GROWTH_PERSONAL_OPERATION_TYPES)(
    "resolves the exact dedicated schema for %s",
    (operation) => {
      expect(
        findGrowthMutationResultSchema(operation),
      ).toBe(
        getGrowthPersonalResultSchema(operation),
      );
    },
  );

  it("does not overlap with development path operations", () => {
    for (const operation of GROWTH_PERSONAL_OPERATION_TYPES) {
      expect(
        Object.hasOwn(
          GROWTH_PATH_RESULT_SCHEMAS,
          operation,
        ),
      ).toBe(false);
    }
  });

  it.each(GROWTH_PERSONAL_OPERATION_TYPES)(
    "does not delegate %s to the organization registry",
    (operation) => {
      expect(
        findGrowthOrganizationResultSchema(operation),
      ).toBeUndefined();
    },
  );

  describe.each(personalCreationOperations)(
    "%s creation invariants",
    (operation) => {
      const schema =
        findGrowthMutationResultSchema(operation)!;

      it("accepts changed version-one results", () => {
        expect(
          schema.parse(creationResult),
        ).toStrictEqual(creationResult);
      });

      it("rejects unchanged version-one results", () => {
        expect(
          schema.safeParse({
            ...creationResult,
            changed: false,
          }).success,
        ).toBe(false);
      });

      it.each([
        2,
        3,
        100,
        GROWTH_VALIDATION_LIMITS.maximumVersion,
      ])(
        "rejects creation at version %i",
        (version) => {
          expect(
            schema.safeParse({
              ...creationResult,
              version,
            }).success,
          ).toBe(false);
        },
      );
    },
  );

  describe.each(personalUpdateOperations)(
    "%s update invariants",
    (operation) => {
      const schema =
        findGrowthMutationResultSchema(operation)!;

      it("rejects changed version-one results", () => {
        expect(
          schema.safeParse(creationResult).success,
        ).toBe(false);
      });

      it("accepts unchanged version-one results", () => {
        const result = {
          ...creationResult,
          changed: false,
        };

        expect(schema.parse(result))
          .toStrictEqual(result);
      });

      it.each([
        2,
        3,
        100,
        GROWTH_VALIDATION_LIMITS.maximumVersion,
      ])(
        "accepts changed results at version %i",
        (version) => {
          const result = {
            ...entityResult,
            version,
          };

          expect(schema.parse(result))
            .toStrictEqual(result);
        },
      );

      it.each([
        1,
        2,
        3,
        100,
        GROWTH_VALIDATION_LIMITS.maximumVersion,
      ])(
        "accepts unchanged results at version %i",
        (version) => {
          const result = {
            ...entityResult,
            version,
            changed: false,
          };

          expect(schema.parse(result))
            .toStrictEqual(result);
        },
      );
    },
  );

  describe.each(personalLifecycleOperations)(
    "%s lifecycle invariants",
    (operation) => {
      const schema =
        findGrowthMutationResultSchema(operation)!;

      it("rejects changed version-one results", () => {
        expect(
          schema.safeParse(creationResult).success,
        ).toBe(false);
      });

      it.each([
        2,
        3,
        100,
        GROWTH_VALIDATION_LIMITS.maximumVersion,
      ])(
        "accepts changed results at version %i",
        (version) => {
          const result = {
            ...entityResult,
            version,
          };

          expect(schema.parse(result))
            .toStrictEqual(result);
        },
      );

      it.each([
        1,
        2,
        3,
        100,
        GROWTH_VALIDATION_LIMITS.maximumVersion,
      ])(
        "rejects unchanged results at version %i",
        (version) => {
          expect(
            schema.safeParse({
              ...entityResult,
              version,
              changed: false,
            }).success,
          ).toBe(false);
        },
      );
    },
  );
});

/* =========================================================
   Personal result structure and module isolation
========================================================= */

describe.each(GROWTH_PERSONAL_OPERATION_TYPES)(
  "%s authoritative result isolation",
  (operation) => {
    const schema =
      findGrowthMutationResultSchema(operation)!;

    const validResult = operation.startsWith("personal.create")
      ? creationResult
      : entityResult;

    it.each([
      { pathId: "path-123" },
      { pathVersion: 3 },
      { pathId: "path-123", pathVersion: 3 },
      { userId: "user-123" },
      { operationId: "operation-123" },
      { operationType: operation },
      { archivedAt: "2026-12-17T12:00:00.000Z" },
      { schemaVersion: 1 },
      { entity: {} },
      { unexpected: undefined },
    ])(
      "rejects unrelated result metadata %j",
      (fields) => {
        expect(
          schema.safeParse({
            ...validResult,
            ...fields,
          }).success,
        ).toBe(false);
      },
    );

    it.each([
      "entityId",
      "version",
      "changed",
    ] as const)(
      "rejects missing %s",
      (field) => {
        const candidate: Record<string, unknown> = {
          ...validResult,
        };

        delete candidate[field];

        expect(
          schema.safeParse(candidate).success,
        ).toBe(false);
      },
    );

    it.each([
      0,
      -1,
      1.5,
      GROWTH_VALIDATION_LIMITS.maximumVersion + 1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      "2",
    ])(
      "rejects invalid version %j",
      (version) => {
        expect(
          schema.safeParse({
            ...validResult,
            version,
          }).success,
        ).toBe(false);
      },
    );

    it("rejects invalid identifiers", () => {
      expect(
        schema.safeParse({
          ...validResult,
          entityId: "",
        }).success,
      ).toBe(false);
    });

    it("rejects non-boolean change indicators", () => {
      expect(
        schema.safeParse({
          ...validResult,
          changed: "true",
        }).success,
      ).toBe(false);
    });

    it("preserves canonical frozen results", () => {
      const candidate = Object.freeze({
        ...validResult,
      });

      expect(schema.parse(candidate))
        .toStrictEqual(candidate);
    });
  },
);

/* =========================================================
   Unsupported personal operation isolation
========================================================= */

describe("Shared registry unsupported personal operations", () => {
  it.each([
    "personal",
    "personal.unknown",
    "personal.deleteInterest",
    "personal.deleteDevelopmentArea",
    "personal.createinterest",
    "Personal.createInterest",
    "personal.createInterest ",
    " personal.createInterest",
    "personal.constructor",
    "personal.__proto__",
    "personal.toString",
    ["personal.createInterest"],
    new String("personal.createInterest"),
  ])(
    "does not resolve unsupported operation %j",
    (operation) => {
      expect(
        findGrowthMutationResultSchema(
          operation as GrowthOperationType,
        ),
      ).toBeUndefined();
    },
  );
});

/* =========================================================
   Existing skill result compatibility
========================================================= */

describe.each([
  "skill.updateSkill",
  "skill.archiveSkill",
  "skill.restoreSkill",
  "skill.correctAssessment",
  "skill.voidAssessment",
  "skill.restoreAssessment",
] as const)(
  "Shared registry skill compatibility: %s",
  (operation) => {
    const schema =
      findGrowthMutationResultSchema(operation)!;

    it("preserves the original entity result schema", () => {
      expect(schema).toBe(
        growthEntityMutationResultSchema,
      );
    });

    it("preserves changed results", () => {
      expect(schema.parse(entityResult))
        .toStrictEqual(entityResult);
    });

    it("preserves unchanged results", () => {
      const result = {
        ...entityResult,
        changed: false,
      };

      expect(schema.parse(result))
        .toStrictEqual(result);
    });

    it("rejects unrelated parent metadata", () => {
      expect(
        schema.safeParse(stepResult).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Career Growth registry integration
========================================================= */

const careerCreationOperations = [
  "career.createDirection",
  "career.createRole",
  "career.createHistory",
] as const;

const careerUpdateOperations = [
  "career.updateDirection",
  "career.changeDirectionStatus",
  "career.updateRole",
  "career.correctHistory",
] as const;

const careerLifecycleOperations = [
  "career.archiveDirection",
  "career.restoreDirection",
  "career.archiveRole",
  "career.restoreRole",
  "career.voidHistory",
  "career.restoreHistory",
] as const;

const careerResultVersions = [
  1,
  2,
  3,
  100,
  GROWTH_VALIDATION_LIMITS.maximumVersion - 1,
  GROWTH_VALIDATION_LIMITS.maximumVersion,
];

const careerResultMatrix =
  careerResultVersions.flatMap(
    (version) =>
      [true, false].map(
        (changed) => ({
          version,
          changed,
        }),
      ),
  );

describe("Shared Growth career result registry", () => {
  it("resolves exactly thirteen Career operations", () => {
    expect(
      GROWTH_CAREER_OPERATION_TYPES,
    ).toHaveLength(13);

    expect(
      Object.keys(
        GROWTH_CAREER_RESULT_SCHEMAS,
      ).sort(),
    ).toEqual(
      [...GROWTH_CAREER_OPERATION_TYPES].sort(),
    );

    for (const operation of GROWTH_CAREER_OPERATION_TYPES) {
      expect(
        findGrowthMutationResultSchema(operation),
      ).toBeDefined();
    }
  });

  it("classifies every Career operation exactly once", () => {
    const operations = [
      ...careerCreationOperations,
      ...careerUpdateOperations,
      ...careerLifecycleOperations,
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

  it.each(GROWTH_CAREER_OPERATION_TYPES)(
    "resolves the exact authoritative schema for %s",
    (operation) => {
      const expected =
        getGrowthCareerResultSchema(operation);

      expect(
        findGrowthMutationResultSchema(operation),
      ).toBe(expected);

      expect(
        findGrowthCareerResultSchema(operation),
      ).toBe(expected);

      expect(
        GROWTH_CAREER_RESULT_SCHEMAS[operation],
      ).toBe(expected);
    },
  );

  it.each(GROWTH_CAREER_OPERATION_TYPES)(
    "preserves registry isolation for %s",
    (operation) => {
      expect(
        Object.hasOwn(
          GROWTH_PATH_RESULT_SCHEMAS,
          operation,
        ),
      ).toBe(false);

      expect(
        Object.hasOwn(
          GROWTH_PERSONAL_RESULT_SCHEMAS,
          operation,
        ),
      ).toBe(false);

      expect(
        findGrowthOrganizationResultSchema(
          operation,
        ),
      ).toBeUndefined();

      expect(
        findGrowthMutationResultSchema(operation),
      ).not.toBe(
        growthEntityMutationResultSchema,
      );
    },
  );

  describe.each(careerCreationOperations)(
    "%s creation invariants",
    (operation) => {
      const schema =
        findGrowthMutationResultSchema(operation)!;

      it("uses the dedicated creation contract", () => {
        expect(schema).toBe(
          growthCareerCreationResultSchema,
        );
      });

      it.each(careerResultMatrix)(
        "validates version $version changed=$changed",
        ({ version, changed }) => {
          const candidate = {
            ...entityResult,
            version,
            changed,
          };

          expect(
            schema.safeParse(candidate).success,
          ).toBe(
            version === 1 && changed,
          );
        },
      );
    },
  );

  describe.each(careerUpdateOperations)(
    "%s update invariants",
    (operation) => {
      const schema =
        findGrowthMutationResultSchema(operation)!;

      it("uses the dedicated update contract", () => {
        expect(schema).toBe(
          growthCareerUpdateResultSchema,
        );
      });

      it.each(careerResultMatrix)(
        "validates version $version changed=$changed",
        ({ version, changed }) => {
          const candidate = {
            ...entityResult,
            version,
            changed,
          };

          expect(
            schema.safeParse(candidate).success,
          ).toBe(
            !changed || version > 1,
          );
        },
      );
    },
  );

  describe.each(careerLifecycleOperations)(
    "%s lifecycle invariants",
    (operation) => {
      const schema =
        findGrowthMutationResultSchema(operation)!;

      it("uses the dedicated lifecycle contract", () => {
        expect(schema).toBe(
          growthCareerLifecycleResultSchema,
        );
      });

      it.each(careerResultMatrix)(
        "validates version $version changed=$changed",
        ({ version, changed }) => {
          const candidate = {
            ...entityResult,
            version,
            changed,
          };

          expect(
            schema.safeParse(candidate).success,
          ).toBe(
            version > 1 && changed,
          );
        },
      );
    },
  );
});

/* =========================================================
   Career result structure isolation
========================================================= */

describe.each(GROWTH_CAREER_OPERATION_TYPES)(
  "%s global result boundaries",
  (operation) => {
    const schema =
      findGrowthMutationResultSchema(operation)!;

    const validResult =
      operation.startsWith("career.create")
        ? creationResult
        : entityResult;

    it("preserves canonical frozen results", () => {
      const candidate = Object.freeze({
        ...validResult,
      });

      expect(
        schema.parse(candidate),
      ).toStrictEqual(candidate);
    });

    it.each([
      { pathId: "path-123" },
      { pathVersion: 3 },
      { pathId: "path-123", pathVersion: 3 },
      { userId: "user-123" },
      { operationId: "operation-123" },
      { operationType: operation },
      { schemaVersion: 1 },
      { archivedAt: "2026-12-17T12:00:00.000Z" },
      { revisionId: "revision-123" },
      { currentRevisionId: "revision-123" },
      { previousRevisionId: "revision-122" },
      { revisionNumber: 3 },
      { snapshot: {} },
      { action: "corrected" },
      { reason: "Historical correction" },
      { entity: {} },
      { unexpected: undefined },
    ])(
      "rejects unrelated result metadata %j",
      (fields) => {
        expect(
          schema.safeParse({
            ...validResult,
            ...fields,
          }).success,
        ).toBe(false);
      },
    );

    it.each([
      "entityId",
      "version",
      "changed",
    ] as const)(
      "rejects missing %s",
      (field) => {
        const candidate: Record<string, unknown> = {
          ...validResult,
        };

        delete candidate[field];

        expect(
          schema.safeParse(candidate).success,
        ).toBe(false);
      },
    );

    it.each([
      0,
      -1,
      1.5,
      GROWTH_VALIDATION_LIMITS.maximumVersion + 1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      "2",
    ])(
      "rejects invalid version %j",
      (version) => {
        expect(
          schema.safeParse({
            ...validResult,
            version,
          }).success,
        ).toBe(false);
      },
    );
  },
);

/* =========================================================
   Unsupported Career operation isolation
========================================================= */

describe("Shared registry unsupported Career operations", () => {
  it.each([
    "career",
    "career.",
    "career.unknown",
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
    "career.createDirection ",
    " career.createDirection",
    "career.createDirection\n",
    "career.createDirection\0",
    "career.constructor",
    "career.__proto__",
    "career.toString",
    ["career.createDirection"],
    new String("career.createDirection"),
  ])(
    "does not resolve unsupported operation %j",
    (operation) => {
      expect(
        findGrowthMutationResultSchema(
          operation as GrowthOperationType,
        ),
      ).toBeUndefined();
    },
  );
});

/* =========================================================
   Existing module compatibility after Career integration
========================================================= */

describe("Career integration preserves existing modules", () => {
  const existingOperations = [
    ...existingCreationOperations,
    ...existingMutationOperations,
    ...organizationOperations,
    ...pathOperations,
    ...GROWTH_PERSONAL_OPERATION_TYPES,
    "skill.updateSkill",
    "skill.archiveSkill",
    "skill.restoreSkill",
    "skill.correctAssessment",
    "skill.voidAssessment",
    "skill.restoreAssessment",
  ] as const;

  it.each(existingOperations)(
    "does not intercept existing operation %s",
    (operation) => {
      expect(
        findGrowthCareerResultSchema(operation),
      ).toBeUndefined();

      expect(
        findGrowthMutationResultSchema(operation),
      ).toBeDefined();

      expect(
        Object.hasOwn(
          GROWTH_CAREER_RESULT_SCHEMAS,
          operation,
        ),
      ).toBe(false);
    },
  );
});
