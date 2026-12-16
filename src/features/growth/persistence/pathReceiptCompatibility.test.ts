import { describe, expect, it } from "vitest";

import type {
  GrowthOperationType,
} from "@/types/growth/operations";

import {
  createGrowthOperationReceipt,
  resolveGrowthStoredOperationReceipt,
  assertNoGrowthOperationReceiptConflict,
} from "./operationReceipts";

import {
  findGrowthMutationResultSchema,
} from "@/lib/validation/growth/mutationResultRegistry";

import {
  GROWTH_PATH_RESULT_SCHEMAS,
} from "@/lib/validation/growth/pathResultRegistry";

import type {
  GrowthPathOperationType,
} from "@/types/growth/pathOperations";

/* =========================================================
   Receipt fixtures
========================================================= */

const userId = "user-123";
const operationId = "operation-123";
const requestFingerprint = "a".repeat(64);
const completedAt = "2026-12-16T12:00:00.000Z";

const pathId = "path-123";
const stepId = "step-123";

const pathResult = {
  entityId: pathId,
  version: 3,
  changed: true,
};

const stepResult = {
  entityId: stepId,
  version: 3,
  changed: true,
  pathId,
  pathVersion: 5,
};

const pathOperations = Object.keys(
  GROWTH_PATH_RESULT_SCHEMAS,
) as GrowthPathOperationType[];

function lookup(
  operationType: GrowthOperationType,
  overrides: Partial<{
    userId: string;
    operationId: string;
    requestFingerprint: string;
  }> = {},
) {
  return {
    userId,
    operationId,
    operationType,
    requestFingerprint,
    ...overrides,
  };
}

function createReceipt(
  operationType: GrowthOperationType,
  result: object,
) {
  const schema =
    findGrowthMutationResultSchema(operationType);

  if (!schema) {
    throw new Error(
      `Missing result schema for ${operationType}`,
    );
  }

  return createGrowthOperationReceipt(
    {
      ...lookup(operationType),
      result,
      completedAt,
    },
    schema,
  );
}

function resultFor(
  operationType: GrowthPathOperationType,
) {
  if (operationType === "path.createPath") {
    return {
      ...pathResult,
      version: 1,
    };
  }

  if (operationType === "path.createStep") {
    return {
      ...stepResult,
      version: 1,
    };
  }

  if (operationType.endsWith("Step") ||
      operationType === "path.setStepStatus" ||
      operationType === "path.setStepDependencies") {
    return stepResult;
  }

  return pathResult;
}

function resolve(
  stored: unknown,
  request: ReturnType<typeof lookup>,
) {
  return resolveGrowthStoredOperationReceipt(
    stored,
    request,
    findGrowthMutationResultSchema,
  );
}

/* =========================================================
   Operation-specific receipt round trips
========================================================= */

describe.each(pathOperations)(
  "Development path receipt compatibility: %s",
  (operationType) => {
    const result = resultFor(operationType);

    it("constructs an operation-specific receipt", () => {
      const receipt = createReceipt(
        operationType,
        result,
      );

      expect(receipt).toMatchObject({
        id: operationId,
        userId,
        operationType,
        requestFingerprint,
        completedAt,
        result,
      });
    });

    it("preserves the complete result during replay", () => {
      const receipt = createReceipt(
        operationType,
        result,
      );

      expect(
        resolve(receipt, lookup(operationType)),
      ).toEqual({
        state: "replay",
        result,
      });
    });

    it("preserves the result after serialization", () => {
      const receipt = createReceipt(
        operationType,
        result,
      );

      const stored = JSON.parse(
        JSON.stringify(receipt),
      );

      expect(
        resolve(stored, lookup(operationType)),
      ).toEqual({
        state: "replay",
        result,
      });
    });

    it("classifies a changed fingerprint as a conflict", () => {
      const receipt = createReceipt(
        operationType,
        result,
      );

      const resolution = resolve(
        receipt,
        lookup(operationType, {
          requestFingerprint: "b".repeat(64),
        }),
      );

      expect(resolution).toEqual({
        state: "conflict",
      });

      expect(() =>
        assertNoGrowthOperationReceiptConflict(
          resolution,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "OPERATION_ID_CONFLICT",
        }),
      );
    });

    it("rejects corrupted stored results", () => {
      const receipt = createReceipt(
        operationType,
        result,
      );

      expect(() =>
        resolve(
          {
            ...receipt,
            result: {
              ...result,
              version: 0,
            },
          },
          lookup(operationType),
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );
    });
  },
);

/* =========================================================
   Cross-module receipt compatibility
========================================================= */

const existingOperations = [
  "skill.createSkill",
  "learning.createItem",
  "learning.updateItem",
  "practice.recordSession",
  "practice.pauseTimer",
] as const satisfies readonly GrowthOperationType[];

function existingResultFor(
  operationType: typeof existingOperations[number],
) {
  return {
    entityId: "entity-123",
    version:
      operationType === "skill.createSkill" ||
      operationType === "learning.createItem" ||
      operationType === "practice.recordSession"
        ? 1
        : 3,
    changed: true,
  };
}

describe.each(existingOperations)(
  "Cross-module path receipt compatibility: %s",
  (existingOperation) => {
    it.each(pathOperations)(
      "recognizes an existing module receipt during %s",
      (pathOperation) => {
        const receipt = createReceipt(
          existingOperation,
          existingResultFor(existingOperation),
        );

        expect(
          resolve(receipt, lookup(pathOperation)),
        ).toEqual({
          state: "conflict",
        });
      },
    );

    it.each(pathOperations)(
      "recognizes a stored %s receipt during an existing module request",
      (pathOperation) => {
        const receipt = createReceipt(
          pathOperation,
          resultFor(pathOperation),
        );

        expect(
          resolve(
            receipt,
            lookup(existingOperation),
          ),
        ).toEqual({
          state: "conflict",
        });
      },
    );
  },
);

/* =========================================================
   Cross-operation path receipt isolation
========================================================= */

describe.each(pathOperations)(
  "Stored %s receipt isolation",
  (storedOperation) => {
    it.each(
      pathOperations.filter(
        (operation) => operation !== storedOperation,
      ),
    )(
      "classifies a request for %s as a conflict",
      (requestedOperation) => {
        const receipt = createReceipt(
          storedOperation,
          resultFor(storedOperation),
        );

        expect(
          resolve(
            receipt,
            lookup(requestedOperation),
          ),
        ).toEqual({
          state: "conflict",
        });
      },
    );
  },
);

/* =========================================================
   Stored receipt integrity
========================================================= */

describe("Development path receipt integrity", () => {
  it.each(pathOperations)(
    "returns not-found for a missing %s receipt",
    (operationType) => {
      expect(
        resolve(undefined, lookup(operationType)),
      ).toEqual({
        state: "not-found",
      });
    },
  );

  it("rejects a receipt belonging to another user", () => {
    const receipt = createReceipt(
      "path.updateStep",
      stepResult,
    );

    expect(() =>
      resolve(
        {
          ...receipt,
          userId: "another-user",
        },
        lookup("path.updateStep"),
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects an inconsistent receipt identifier", () => {
    const receipt = createReceipt(
      "path.updateStep",
      stepResult,
    );

    expect(() =>
      resolve(
        {
          ...receipt,
          id: "another-operation",
        },
        lookup("path.updateStep"),
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it.each([
    "pathId",
    "pathVersion",
  ] as const)(
    "rejects a stored step receipt missing %s",
    (field) => {
      const receipt = createReceipt(
        "path.updateStep",
        stepResult,
      );

      const result: Record<string, unknown> = {
        ...stepResult,
      };

      delete result[field];

      expect(() =>
        resolve(
          {
            ...receipt,
            result,
          },
          lookup("path.updateStep"),
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );
    },
  );

  it("validates stored step metadata before classifying a cross-module conflict", () => {
    const receipt = createReceipt(
      "path.updateStep",
      stepResult,
    );

    expect(() =>
      resolve(
        {
          ...receipt,
          result: pathResult,
        },
        lookup("learning.updateItem"),
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("validates stored creation invariants before classifying a conflict", () => {
    const receipt = createReceipt(
      "path.createStep",
      {
        ...stepResult,
        version: 1,
      },
    );

    expect(() =>
      resolve(
        {
          ...receipt,
          result: stepResult,
        },
        lookup("practice.pauseTimer"),
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects step metadata in a stored single-entity receipt", () => {
    const receipt = createReceipt(
      "learning.updateItem",
      pathResult,
    );

    expect(() =>
      resolve(
        {
          ...receipt,
          result: stepResult,
        },
        lookup("path.updateStep"),
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects an unsupported stored operation", () => {
    const receipt = createReceipt(
      "path.updateStep",
      stepResult,
    );

    expect(() =>
      resolve(
        {
          ...receipt,
          operationType: "path.unknown",
        },
        lookup("path.updateStep"),
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });
});

/* =========================================================
   Organization and development path receipt compatibility
========================================================= */

import type {
  GrowthOrganizationOperation,
} from "@/types/growth/organizationOperations";

import {
  prepareGrowthOrganizationRequestFor,
} from "./organizationRequests";

import {
  createGrowthOrganizationReceipt,
} from "./organizationReceipts";

import {
  resolveGrowthOrganizationReceipt,
  resolveGrowthOrganizationReceiptFor,
} from "./organizationReceiptResolution";

const organizationExistingEntity = {
  entityId: "entity-123",
  expectedVersion: 4,
};

const organizationCreationFixtures = {
  "organization.createDomain": {
    name: "Software Development",
    order: 0,
  },

  "organization.createCategory": {
    domainId: "domain-123",
    name: "Frontend Development",
    order: 0,
  },

  "organization.createSubcategory": {
    categoryId: "category-123",
    name: "React",
    order: 0,
  },

  "organization.createTag": {
    name: "TypeScript",
  },
} as const;

const organizationMutationFixtures = {
  "organization.updateDomain": {
    ...organizationExistingEntity,
    changes: {
      name: "Updated Domain",
    },
  },

  "organization.updateCategory": {
    ...organizationExistingEntity,
    changes: {
      name: "Updated Category",
    },
  },

  "organization.updateSubcategory": {
    ...organizationExistingEntity,
    changes: {
      name: "Updated Subcategory",
    },
  },

  "organization.updateTag": {
    ...organizationExistingEntity,
    changes: {
      name: "Updated Tag",
    },
  },

  "organization.archiveDomain": {
    ...organizationExistingEntity,
  },

  "organization.archiveCategory": {
    ...organizationExistingEntity,
  },

  "organization.archiveSubcategory": {
    ...organizationExistingEntity,
  },

  "organization.archiveTag": {
    ...organizationExistingEntity,
  },

  "organization.restoreDomain": {
    ...organizationExistingEntity,
  },

  "organization.restoreCategory": {
    ...organizationExistingEntity,
  },

  "organization.restoreSubcategory": {
    ...organizationExistingEntity,
  },

  "organization.restoreTag": {
    ...organizationExistingEntity,
  },

  "organization.moveCategory": {
    ...organizationExistingEntity,
    domainId: "destination-domain",
  },

  "organization.moveSubcategory": {
    ...organizationExistingEntity,
    categoryId: "destination-category",
  },

  "organization.reorderDomain": {
    ...organizationExistingEntity,
    order: 10,
  },

  "organization.reorderCategory": {
    ...organizationExistingEntity,
    order: 10,
  },

  "organization.reorderSubcategory": {
    ...organizationExistingEntity,
    order: 10,
  },
} as const;

const organizationFixtures = {
  ...organizationCreationFixtures,
  ...organizationMutationFixtures,
} satisfies Record<
  GrowthOrganizationOperation,
  object
>;

const organizationOperations = Object.keys(
  organizationFixtures,
) as GrowthOrganizationOperation[];

const organizationMutationOperations = Object.keys(
  organizationMutationFixtures,
) as Array<keyof typeof organizationMutationFixtures>;

function prepareOrganizationOperation<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,
) {
  return prepareGrowthOrganizationRequestFor(
    operationType,
    {
      operationId,
      operationType,
      payload: organizationFixtures[operationType],
    },
  );
}

function organizationResultFor(
  operationType: GrowthOrganizationOperation,
) {
  const isCreation =
    Object.prototype.hasOwnProperty.call(
      organizationCreationFixtures,
      operationType,
    );

  return {
    entityId: organizationExistingEntity.entityId,
    version: isCreation ? 1 : 5,
    changed: true,
  };
}

function createOrganizationFixture<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,
  result: unknown = organizationResultFor(operationType),
) {
  const prepared =
    prepareOrganizationOperation(operationType);

  const stored = createGrowthOrganizationReceipt({
    userId,
    prepared,
    result,
    completedAt,
  });

  return {
    userId,
    prepared,
    stored,
  };
}

/* =========================================================
   Fixture completeness
========================================================= */

describe("Organization and path fixture completeness", () => {
  it("covers every organization operation", () => {
    expect(organizationOperations).toHaveLength(21);
    expect(new Set(organizationOperations).size).toBe(21);
  });

  it("covers every development path operation", () => {
    expect(pathOperations).toHaveLength(12);
    expect(new Set(pathOperations).size).toBe(12);
  });

  it("covers every existing organization mutation", () => {
    expect(organizationMutationOperations).toHaveLength(17);
  });
});

/* =========================================================
   Bidirectional cross-module conflicts
========================================================= */

describe.each(organizationOperations)(
  "Organization and path receipt compatibility: %s",
  (organizationOperation) => {
    it.each(pathOperations)(
      "recognizes an organization receipt during %s",
      (pathOperation) => {
        const fixture = createOrganizationFixture(
          organizationOperation,
        );

        const resolution = resolve(
          fixture.stored,
          lookup(pathOperation),
        );

        expect(resolution).toEqual({
          state: "conflict",
        });

        expect(() =>
          assertNoGrowthOperationReceiptConflict(
            resolution,
          ),
        ).toThrow(
          expect.objectContaining({
            code: "OPERATION_ID_CONFLICT",
          }),
        );
      },
    );

    it.each(pathOperations)(
      "recognizes a stored %s receipt through both organization resolvers",
      (pathOperation) => {
        const stored = createReceipt(
          pathOperation,
          resultFor(pathOperation),
        );

        const input = {
          userId,
          prepared: prepareOrganizationOperation(
            organizationOperation,
          ),
          stored,
        };

        expect(
          resolveGrowthOrganizationReceipt(input),
        ).toEqual({
          state: "conflict",
        });

        expect(
          resolveGrowthOrganizationReceiptFor(
            organizationOperation,
            input,
          ),
        ).toEqual({
          state: "conflict",
        });
      },
    );

    it("preserves existing organization replay behavior", () => {
      const result = organizationResultFor(
        organizationOperation,
      );

      const fixture = createOrganizationFixture(
        organizationOperation,
        result,
      );

      expect(
        resolveGrowthOrganizationReceipt(fixture),
      ).toEqual({
        state: "replay",
        result,
      });

      expect(
        resolveGrowthOrganizationReceiptFor(
          organizationOperation,
          fixture,
        ),
      ).toEqual({
        state: "replay",
        result,
      });
    });
  },
);

/* =========================================================
   Unchanged organization receipt compatibility
========================================================= */

describe.each(organizationMutationOperations)(
  "Unchanged organization receipt compatibility: %s",
  (organizationOperation) => {
    it.each(pathOperations)(
      "recognizes an unchanged organization receipt during %s",
      (pathOperation) => {
        const fixture = createOrganizationFixture(
          organizationOperation,
          {
            entityId: organizationExistingEntity.entityId,
            version: organizationExistingEntity.expectedVersion,
            changed: false,
          },
        );

        expect(
          resolve(
            fixture.stored,
            lookup(pathOperation),
          ),
        ).toEqual({
          state: "conflict",
        });
      },
    );
  },
);

/* =========================================================
   Cross-module receipt integrity precedence
========================================================= */

describe.each(organizationOperations)(
  "Organization and path receipt integrity: %s",
  (organizationOperation) => {
    it.each(pathOperations)(
      "rejects a corrupted organization receipt before conflict classification for %s",
      (pathOperation) => {
        const fixture = createOrganizationFixture(
          organizationOperation,
        );

        const corrupted = {
          ...fixture.stored,
          result: {
            ...fixture.stored.result,
            version: 0,
          },
        };

        expect(() =>
          resolve(
            corrupted,
            lookup(pathOperation),
          ),
        ).toThrow(
          expect.objectContaining({
            code: "INTEGRITY_ERROR",
          }),
        );
      },
    );

    it.each(pathOperations)(
      "rejects a corrupted %s receipt through both organization resolvers",
      (pathOperation) => {
        const result = resultFor(pathOperation);

        const receipt = createReceipt(
          pathOperation,
          result,
        );

        const input = {
          userId,
          prepared: prepareOrganizationOperation(
            organizationOperation,
          ),
          stored: {
            ...receipt,
            result: {
              ...result,
              version: 0,
            },
          },
        };

        expect(() =>
          resolveGrowthOrganizationReceipt(input),
        ).toThrow(
          expect.objectContaining({
            code: "INTEGRITY_ERROR",
          }),
        );

        expect(() =>
          resolveGrowthOrganizationReceiptFor(
            organizationOperation,
            input,
          ),
        ).toThrow(
          expect.objectContaining({
            code: "INTEGRITY_ERROR",
          }),
        );
      },
    );
  },
);

/* =========================================================
   Extended path result integrity through organization resolvers
========================================================= */

const pathStepOperations = pathOperations.filter(
  (operationType) =>
    Object.prototype.hasOwnProperty.call(
      resultFor(operationType),
      "pathId",
    ),
);

const pathEntityOperations = pathOperations.filter(
  (operationType) =>
    !pathStepOperations.includes(operationType),
);

const corruptedStepResults: ReadonlyArray<{
  readonly name: string;
  readonly corrupt: (result: object) => unknown;
}> = [
  {
    name: "missing parent identifier",
    corrupt: (result) => {
      const copy: Record<string, unknown> = {
        ...result,
      };

      delete copy.pathId;

      return copy;
    },
  },
  {
    name: "missing parent version",
    corrupt: (result) => {
      const copy: Record<string, unknown> = {
        ...result,
      };

      delete copy.pathVersion;

      return copy;
    },
  },
  {
    name: "empty parent identifier",
    corrupt: (result) => ({
      ...result,
      pathId: "",
    }),
  },
  {
    name: "null parent identifier",
    corrupt: (result) => ({
      ...result,
      pathId: null,
    }),
  },
  {
    name: "numeric parent identifier",
    corrupt: (result) => ({
      ...result,
      pathId: 123,
    }),
  },
  {
    name: "zero parent version",
    corrupt: (result) => ({
      ...result,
      pathVersion: 0,
    }),
  },
  {
    name: "negative parent version",
    corrupt: (result) => ({
      ...result,
      pathVersion: -1,
    }),
  },
  {
    name: "fractional parent version",
    corrupt: (result) => ({
      ...result,
      pathVersion: 1.5,
    }),
  },
  {
    name: "string parent version",
    corrupt: (result) => ({
      ...result,
      pathVersion: "5",
    }),
  },
  {
    name: "null parent version",
    corrupt: (result) => ({
      ...result,
      pathVersion: null,
    }),
  },
  {
    name: "unexpected result property",
    corrupt: (result) => ({
      ...result,
      unexpected: true,
    }),
  },
  {
    name: "single-entity result substitution",
    corrupt: () => pathResult,
  },
];

function assertOrganizationReceiptIntegrityFailure(
  organizationOperation: GrowthOrganizationOperation,
  stored: unknown,
) {
  const input = {
    userId,
    prepared: prepareOrganizationOperation(
      organizationOperation,
    ),
    stored,
  };

  expect(() =>
    resolveGrowthOrganizationReceipt(input),
  ).toThrow(
    expect.objectContaining({
      code: "INTEGRITY_ERROR",
    }),
  );

  expect(() =>
    resolveGrowthOrganizationReceiptFor(
      organizationOperation,
      input,
    ),
  ).toThrow(
    expect.objectContaining({
      code: "INTEGRITY_ERROR",
    }),
  );
}

/* =========================================================
   Extended result fixture completeness
========================================================= */

describe("Extended path result fixture completeness", () => {
  it("covers all seven path step operations", () => {
    expect(pathStepOperations).toHaveLength(7);
  });

  it("covers all five path entity operations", () => {
    expect(pathEntityOperations).toHaveLength(5);
  });
});

/* =========================================================
   Parent metadata integrity
========================================================= */

describe.each(organizationOperations)(
  "Extended path receipt integrity during %s",
  (organizationOperation) => {
    describe.each(pathStepOperations)(
      "Stored %s receipt",
      (pathOperation) => {
        it.each(corruptedStepResults)(
          "rejects $name before conflict classification",
          ({ corrupt }) => {
            const result = resultFor(pathOperation);

            const receipt = createReceipt(
              pathOperation,
              result,
            );

            assertOrganizationReceiptIntegrityFailure(
              organizationOperation,
              {
                ...receipt,
                result: corrupt(result),
              },
            );
          },
        );
      },
    );
  },
);

/* =========================================================
   Single-entity result isolation
========================================================= */

describe.each(organizationOperations)(
  "Path entity receipt isolation during %s",
  (organizationOperation) => {
    describe.each(pathEntityOperations)(
      "Stored %s receipt",
      (pathOperation) => {
        it.each([
          {
            name: "unexpected parent identifier",
            extra: {
              pathId,
            },
          },
          {
            name: "unexpected parent version",
            extra: {
              pathVersion: 5,
            },
          },
          {
            name: "unexpected complete parent metadata",
            extra: {
              pathId,
              pathVersion: 5,
            },
          },
          {
            name: "unexpected arbitrary property",
            extra: {
              unexpected: true,
            },
          },
        ])(
          "rejects $name",
          ({ extra }) => {
            const result = resultFor(pathOperation);

            const receipt = createReceipt(
              pathOperation,
              result,
            );

            assertOrganizationReceiptIntegrityFailure(
              organizationOperation,
              {
                ...receipt,
                result: {
                  ...result,
                  ...extra,
                },
              },
            );
          },
        );
      },
    );
  },
);

/* =========================================================
   Creation result invariants
========================================================= */

describe.each(organizationOperations)(
  "Path creation receipt integrity during %s",
  (organizationOperation) => {
    describe.each([
      "path.createPath",
      "path.createStep",
    ] as const)(
      "Stored %s receipt",
      (pathOperation) => {
        it.each([
          {
            name: "version greater than one",
            overrides: {
              version: 2,
            },
          },
          {
            name: "unchanged creation",
            overrides: {
              changed: false,
            },
          },
          {
            name: "unchanged creation with advanced version",
            overrides: {
              version: 2,
              changed: false,
            },
          },
        ])(
          "rejects $name before conflict classification",
          ({ overrides }) => {
            const result = resultFor(pathOperation);

            const receipt = createReceipt(
              pathOperation,
              result,
            );

            assertOrganizationReceiptIntegrityFailure(
              organizationOperation,
              {
                ...receipt,
                result: {
                  ...result,
                  ...overrides,
                },
              },
            );
          },
        );
      },
    );
  },
);

/* =========================================================
   Valid unchanged path receipt compatibility
========================================================= */

const existingPathOperations = pathOperations.filter(
  (operationType) =>
    operationType !== "path.createPath" &&
    operationType !== "path.createStep",
);

describe.each(organizationOperations)(
  "Unchanged path receipt compatibility during %s",
  (organizationOperation) => {
    it.each(existingPathOperations)(
      "recognizes a valid unchanged %s receipt",
      (pathOperation) => {
        const receipt = createReceipt(
          pathOperation,
          {
            ...resultFor(pathOperation),
            changed: false,
          },
        );

        const input = {
          userId,
          prepared: prepareOrganizationOperation(
            organizationOperation,
          ),
          stored: receipt,
        };

        expect(
          resolveGrowthOrganizationReceipt(input),
        ).toEqual({
          state: "conflict",
        });

        expect(
          resolveGrowthOrganizationReceiptFor(
            organizationOperation,
            input,
          ),
        ).toEqual({
          state: "conflict",
        });
      },
    );
  },
);
