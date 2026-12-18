import {
  describe,
  expect,
  it,
} from "vitest";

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

/* =========================================================
   Shared fixtures
========================================================= */

const USER_ID = "user-123";
const OPERATION_ID = "operation-123";
const ENTITY_ID = "entity-123";
const EXPECTED_VERSION = 4;
const COMPLETED_AT = "2026-12-11T12:00:00.000Z";

const existingEntity = {
  entityId: ENTITY_ID,
  expectedVersion: EXPECTED_VERSION,
};

const creationResult = {
  entityId: ENTITY_ID,
  version: 1,
  changed: true,
} as const;

const changedResult = {
  entityId: ENTITY_ID,
  version: EXPECTED_VERSION + 1,
  changed: true,
} as const;

const unchangedResult = {
  entityId: ENTITY_ID,
  version: EXPECTED_VERSION,
  changed: false,
} as const;

/* =========================================================
   Creation operation fixtures
========================================================= */

const creationFixtures = {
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

/* =========================================================
   Existing mutation fixtures
========================================================= */

const mutationFixtures = {
  "organization.updateDomain": {
    ...existingEntity,
    changes: {
      name: "Updated Domain",
    },
  },

  "organization.updateCategory": {
    ...existingEntity,
    changes: {
      name: "Updated Category",
    },
  },

  "organization.updateSubcategory": {
    ...existingEntity,
    changes: {
      name: "Updated Subcategory",
    },
  },

  "organization.updateTag": {
    ...existingEntity,
    changes: {
      name: "Updated Tag",
    },
  },

  "organization.archiveDomain": {
    ...existingEntity,
  },

  "organization.archiveCategory": {
    ...existingEntity,
  },

  "organization.archiveSubcategory": {
    ...existingEntity,
  },

  "organization.archiveTag": {
    ...existingEntity,
  },

  "organization.restoreDomain": {
    ...existingEntity,
  },

  "organization.restoreCategory": {
    ...existingEntity,
  },

  "organization.restoreSubcategory": {
    ...existingEntity,
  },

  "organization.restoreTag": {
    ...existingEntity,
  },

  "organization.moveCategory": {
    ...existingEntity,
    domainId: "destination-domain",
  },

  "organization.moveSubcategory": {
    ...existingEntity,
    categoryId: "destination-category",
  },

  "organization.reorderDomain": {
    ...existingEntity,
    order: 10,
  },

  "organization.reorderCategory": {
    ...existingEntity,
    order: 10,
  },

  "organization.reorderSubcategory": {
    ...existingEntity,
    order: 10,
  },
} as const;

const operationFixtures = {
  ...creationFixtures,
  ...mutationFixtures,
} satisfies Record<
  GrowthOrganizationOperation,
  object
>;

const creationOperations = Object.keys(
  creationFixtures,
) as Array<keyof typeof creationFixtures>;

const mutationOperations = Object.keys(
  mutationFixtures,
) as Array<keyof typeof mutationFixtures>;

const allOperations = Object.keys(
  operationFixtures,
) as GrowthOrganizationOperation[];

/* =========================================================
   Fixture construction
========================================================= */

function prepareOperation<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,
  payload: unknown = operationFixtures[operationType],
) {
  return prepareGrowthOrganizationRequestFor(
    operationType,
    {
      operationId: OPERATION_ID,
      operationType,
      payload,
    },
  );
}

function createFixture<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,
  result: unknown,
) {
  const prepared = prepareOperation(operationType);

  const stored = createGrowthOrganizationReceipt({
    userId: USER_ID,
    prepared,
    result,
    completedAt: COMPLETED_AT,
  });

  return {
    userId: USER_ID,
    prepared,
    stored,
  };
}

/* =========================================================
   Fixture completeness
========================================================= */

describe("typed resolution fixture completeness", () => {
  it("covers all four creation operations", () => {
    expect(creationOperations).toHaveLength(4);
  });

  it("covers all seventeen existing mutation operations", () => {
    expect(mutationOperations).toHaveLength(17);
  });

  it("covers all twenty-one organization operations", () => {
    expect(allOperations).toHaveLength(21);
    expect(new Set(allOperations).size).toBe(21);
  });
});

/* =========================================================
   Typed creation resolution
========================================================= */

describe("typed creation receipt resolution", () => {
  for (const operationType of creationOperations) {
    describe(operationType, () => {
      it("returns not-found for a missing receipt", () => {
        const resolution =
          resolveGrowthOrganizationReceiptFor(
            operationType,
            {
              userId: USER_ID,
              prepared: prepareOperation(operationType),
              stored: undefined,
            },
          );

        expect(resolution).toEqual({
          state: "not-found",
        });
      });

      it("replays the original creation result", () => {
        const resolution =
          resolveGrowthOrganizationReceiptFor(
            operationType,
            createFixture(
              operationType,
              creationResult,
            ),
          );

        expect(resolution).toEqual({
          state: "replay",
          result: creationResult,
        });
      });

      it("matches the dynamic resolver", () => {
        const input = createFixture(
          operationType,
          creationResult,
        );

        expect(
          resolveGrowthOrganizationReceiptFor(
            operationType,
            input,
          ),
        ).toEqual(
          resolveGrowthOrganizationReceipt(input),
        );
      });

      it("replays a serialized receipt", () => {
        const input = createFixture(
          operationType,
          creationResult,
        );

        const stored = JSON.parse(
          JSON.stringify(input.stored),
        );

        expect(
          resolveGrowthOrganizationReceiptFor(
            operationType,
            {
              ...input,
              stored,
            },
          ),
        ).toEqual({
          state: "replay",
          result: creationResult,
        });
      });

      it("detects a changed request fingerprint", () => {
        const input = createFixture(
          operationType,
          creationResult,
        );

        const prepared = prepareOperation(
          operationType,
          {
            ...creationFixtures[operationType],
            name: "Different Name",
          },
        );

        expect(
          resolveGrowthOrganizationReceiptFor(
            operationType,
            {
              ...input,
              prepared,
            },
          ),
        ).toEqual({
          state: "conflict",
        });
      });
    });
  }
});

/* =========================================================
   Typed existing mutation resolution
========================================================= */

describe("typed existing mutation receipt resolution", () => {
  for (const operationType of mutationOperations) {
    describe(operationType, () => {
      it("returns not-found for a missing receipt", () => {
        expect(
          resolveGrowthOrganizationReceiptFor(
            operationType,
            {
              userId: USER_ID,
              prepared: prepareOperation(operationType),
              stored: undefined,
            },
          ),
        ).toEqual({
          state: "not-found",
        });
      });

      it("replays the original changed result", () => {
        expect(
          resolveGrowthOrganizationReceiptFor(
            operationType,
            createFixture(
              operationType,
              changedResult,
            ),
          ),
        ).toEqual({
          state: "replay",
          result: changedResult,
        });
      });

      it("replays the original unchanged result", () => {
        expect(
          resolveGrowthOrganizationReceiptFor(
            operationType,
            createFixture(
              operationType,
              unchangedResult,
            ),
          ),
        ).toEqual({
          state: "replay",
          result: unchangedResult,
        });
      });

      it("matches the dynamic resolver for changed results", () => {
        const input = createFixture(
          operationType,
          changedResult,
        );

        expect(
          resolveGrowthOrganizationReceiptFor(
            operationType,
            input,
          ),
        ).toEqual(
          resolveGrowthOrganizationReceipt(input),
        );
      });

      it("matches the dynamic resolver for unchanged results", () => {
        const input = createFixture(
          operationType,
          unchangedResult,
        );

        expect(
          resolveGrowthOrganizationReceiptFor(
            operationType,
            input,
          ),
        ).toEqual(
          resolveGrowthOrganizationReceipt(input),
        );
      });

      it("replays a serialized changed receipt", () => {
        const input = createFixture(
          operationType,
          changedResult,
        );

        const stored = JSON.parse(
          JSON.stringify(input.stored),
        );

        expect(
          resolveGrowthOrganizationReceiptFor(
            operationType,
            {
              ...input,
              stored,
            },
          ),
        ).toEqual({
          state: "replay",
          result: changedResult,
        });
      });

      it("replays a serialized unchanged receipt", () => {
        const input = createFixture(
          operationType,
          unchangedResult,
        );

        const stored = JSON.parse(
          JSON.stringify(input.stored),
        );

        expect(
          resolveGrowthOrganizationReceiptFor(
            operationType,
            {
              ...input,
              stored,
            },
          ),
        ).toEqual({
          state: "replay",
          result: unchangedResult,
        });
      });

      it("detects a changed expected version", () => {
        const input = createFixture(
          operationType,
          changedResult,
        );

        const prepared = prepareOperation(
          operationType,
          {
            ...mutationFixtures[operationType],
            expectedVersion: EXPECTED_VERSION + 1,
          },
        );

        expect(
          resolveGrowthOrganizationReceiptFor(
            operationType,
            {
              ...input,
              prepared,
            },
          ),
        ).toEqual({
          state: "conflict",
        });
      });

      it("detects a changed entity identifier", () => {
        const input = createFixture(
          operationType,
          changedResult,
        );

        const prepared = prepareOperation(
          operationType,
          {
            ...mutationFixtures[operationType],
            entityId: "different-entity",
          },
        );

        expect(
          resolveGrowthOrganizationReceiptFor(
            operationType,
            {
              ...input,
              prepared,
            },
          ),
        ).toEqual({
          state: "conflict",
        });
      });
    });
  }
});

/* =========================================================
   Exhaustive cross-operation conflict verification
========================================================= */

describe("cross-operation receipt conflict verification", () => {
  for (const storedOperation of allOperations) {
    describe(`stored ${storedOperation}`, () => {
      for (const requestedOperation of allOperations) {
        if (storedOperation === requestedOperation) {
          continue;
        }

        it(`rejects reuse by ${requestedOperation}`, () => {
          const isCreation =
            Object.prototype.hasOwnProperty.call(
              creationFixtures,
              storedOperation,
            );

          const storedFixture = createFixture(
            storedOperation,
            isCreation
              ? creationResult
              : changedResult,
          );

          const prepared = prepareOperation(
            requestedOperation,
          );

          const input = {
            userId: USER_ID,
            prepared,
            stored: storedFixture.stored,
          };

          expect(
            resolveGrowthOrganizationReceipt(input),
          ).toEqual({
            state: "conflict",
          });

          expect(
            resolveGrowthOrganizationReceiptFor(
              requestedOperation,
              input,
            ),
          ).toEqual({
            state: "conflict",
          });
        });
      }
    });
  }
});

/* =========================================================
   Unchanged mutation cross-operation conflicts
========================================================= */

describe("unchanged receipt cross-operation conflicts", () => {
  for (const storedOperation of mutationOperations) {
    describe(`stored unchanged ${storedOperation}`, () => {
      for (const requestedOperation of allOperations) {
        if (storedOperation === requestedOperation) {
          continue;
        }

        it(`rejects reuse by ${requestedOperation}`, () => {
          const storedFixture = createFixture(
            storedOperation,
            unchangedResult,
          );

          const input = {
            userId: USER_ID,
            prepared: prepareOperation(
              requestedOperation,
            ),
            stored: storedFixture.stored,
          };

          expect(
            resolveGrowthOrganizationReceipt(input),
          ).toEqual({
            state: "conflict",
          });

          expect(
            resolveGrowthOrganizationReceiptFor(
              requestedOperation,
              input,
            ),
          ).toEqual({
            state: "conflict",
          });
        });
      }
    });
  }
});

/* =========================================================
   Cross-operation matrix completeness
========================================================= */

describe("cross-operation conflict matrix completeness", () => {
  it("covers every ordered cross-operation combination", () => {
    const combinations = allOperations.flatMap(
      (storedOperation) =>
        allOperations.filter(
          (requestedOperation) =>
            requestedOperation !== storedOperation,
        ),
    );

    expect(combinations).toHaveLength(420);
  });

  it("covers every unchanged mutation cross-operation combination", () => {
    const combinations = mutationOperations.flatMap(
      (storedOperation) =>
        allOperations.filter(
          (requestedOperation) =>
            requestedOperation !== storedOperation,
        ),
    );

    expect(combinations).toHaveLength(340);
  });
});
