import {
  describe,
  expect,
  it,
} from "vitest";

import {
  GROWTH_INITIAL_ENTITY_VERSION,
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GROWTH_ORGANIZATION_CREATE_OPERATIONS,
  GROWTH_ORGANIZATION_UPDATE_OPERATIONS,
  GROWTH_ORGANIZATION_MOVE_OPERATIONS,
  GROWTH_ORGANIZATION_ARCHIVE_OPERATIONS,
  GROWTH_ORGANIZATION_RESTORE_OPERATIONS,
  GROWTH_ORGANIZATION_REORDER_OPERATIONS,
} from "@/types/growth/organizationOperations";

import type {
  GrowthOrganizationCreateOperation,
  GrowthOrganizationVersionedOperation,
} from "@/types/growth/organizationOperations";

import {
  prepareGrowthOrganizationRequestFor,
} from "@/features/growth/persistence/organizationRequests";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  verifyGrowthOrganizationResult,
} from "./resultIntegrity";

const ENTITY_ID = "entity-001";
const OTHER_ENTITY_ID = "entity-002";
const OPERATION_ID = "operation-001";
const EXPECTED_VERSION = 7;

const VERSIONED_OPERATIONS = [
  ...GROWTH_ORGANIZATION_UPDATE_OPERATIONS,
  ...GROWTH_ORGANIZATION_MOVE_OPERATIONS,
  ...GROWTH_ORGANIZATION_ARCHIVE_OPERATIONS,
  ...GROWTH_ORGANIZATION_RESTORE_OPERATIONS,
  ...GROWTH_ORGANIZATION_REORDER_OPERATIONS,
] as const;

/* =========================================================
   Validated request fixtures
========================================================= */

function createRequest(
  operationType: GrowthOrganizationCreateOperation,
) {
  const payload = {
    name: "Example",
    ...(operationType !== "organization.createTag"
      ? { order: 0 }
      : {}),
    ...(operationType === "organization.createCategory"
      ? { domainId: "domain-001" }
      : {}),
    ...(operationType === "organization.createSubcategory"
      ? { categoryId: "category-001" }
      : {}),
  };

  return prepareGrowthOrganizationRequestFor(
    operationType,
    {
      operationId: OPERATION_ID,
      operationType,
      payload,
    },
  ).request;
}

function versionedRequest(
  operationType: GrowthOrganizationVersionedOperation,
  expectedVersion = EXPECTED_VERSION,
) {
  const base = {
    entityId: ENTITY_ID,
    expectedVersion,
  };

  let payload: object = base;

  if (operationType.startsWith("organization.update")) {
    payload = {
      ...base,
      changes: {
        name: "Updated example",
      },
    };
  } else if (
    operationType === "organization.moveCategory"
  ) {
    payload = {
      ...base,
      domainId: "domain-002",
    };
  } else if (
    operationType === "organization.moveSubcategory"
  ) {
    payload = {
      ...base,
      categoryId: "category-002",
    };
  } else if (
    operationType.startsWith("organization.reorder")
  ) {
    payload = {
      ...base,
      order: 3,
    };
  }

  return prepareGrowthOrganizationRequestFor(
    operationType,
    {
      operationId: OPERATION_ID,
      operationType,
      payload,
    },
  ).request;
}

/* =========================================================
   Error assertions
========================================================= */

function expectGrowthError(
  execute: () => unknown,
  code: "INTEGRITY_ERROR" | "LIMIT_EXCEEDED",
): void {
  expect(execute).toThrow(GrowthDomainError);

  expect(execute).toThrow(
    expect.objectContaining({ code }),
  );
}

/* =========================================================
   Creation result integrity
========================================================= */

describe.each(
  GROWTH_ORGANIZATION_CREATE_OPERATIONS,
)("%s creation result integrity", (operationType) => {
  const validResult = {
    entityId: ENTITY_ID,
    version: GROWTH_INITIAL_ENTITY_VERSION,
    changed: true,
  };

  function verify(
    result: unknown,
    generatedEntityId: string | undefined = ENTITY_ID,
  ) {
    return verifyGrowthOrganizationResult({
      operationType,
      request: createRequest(operationType),
      result,
      mode: {
        kind: "execution",
        generatedEntityId,
      },
    });
  }

  it("accepts a valid creation result", () => {
    expect(verify(validResult)).toEqual(validResult);
  });

  it("rejects an unrelated entity identifier", () => {
    expectGrowthError(
      () => verify({
        ...validResult,
        entityId: OTHER_ENTITY_ID,
      }),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an incorrect initial version", () => {
    expectGrowthError(
      () => verify({
        ...validResult,
        version: 2,
      }),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an unchanged creation result", () => {
    expectGrowthError(
      () => verify({
        ...validResult,
        changed: false,
      }),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an invalid generated identifier", () => {
    expectGrowthError(
      () => verify(validResult, "invalid/id"),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects a missing generated identifier", () => {
    expectGrowthError(
      () => verifyGrowthOrganizationResult({
        operationType,
        request: createRequest(operationType),
        result: validResult,
        mode: {
          kind: "execution",
        },
      }),
      "INTEGRITY_ERROR",
    );
  });

  it("preserves the historical creation identifier", () => {
    const historicalResult = {
      ...validResult,
      entityId: OTHER_ENTITY_ID,
    };

    expect(
      verifyGrowthOrganizationResult({
        operationType,
        request: createRequest(operationType),
        result: historicalResult,
        mode: {
          kind: "replay",
        },
      }),
    ).toEqual(historicalResult);
  });

  it("rejects malformed historical creation results", () => {
    expectGrowthError(
      () => verifyGrowthOrganizationResult({
        operationType,
        request: createRequest(operationType),
        result: {
          ...validResult,
          version: 2,
        },
        mode: {
          kind: "replay",
        },
      }),
      "INTEGRITY_ERROR",
    );
  });
});

/* =========================================================
   Versioned result integrity
========================================================= */

describe.each(
  VERSIONED_OPERATIONS,
)("%s versioned result integrity", (operationType) => {
  const changedResult = {
    entityId: ENTITY_ID,
    version: EXPECTED_VERSION + 1,
    changed: true,
  };

  const unchangedResult = {
    entityId: ENTITY_ID,
    version: EXPECTED_VERSION,
    changed: false,
  };

  function verify(
    result: unknown,
    expectedVersion = EXPECTED_VERSION,
  ) {
    return verifyGrowthOrganizationResult({
      operationType,
      request: versionedRequest(
        operationType,
        expectedVersion,
      ),
      result,
      mode: {
        kind: "execution",
      },
    });
  }

  it("accepts a correctly advanced version", () => {
    expect(
      verify(changedResult),
    ).toEqual(changedResult);
  });

  it("accepts an unchanged entity version", () => {
    expect(
      verify(unchangedResult),
    ).toEqual(unchangedResult);
  });

  it("rejects an unrelated entity identifier", () => {
    expectGrowthError(
      () => verify({
        ...changedResult,
        entityId: OTHER_ENTITY_ID,
      }),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects a changed result preserving its version", () => {
    expectGrowthError(
      () => verify({
        ...changedResult,
        version: EXPECTED_VERSION,
      }),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects a changed result skipping versions", () => {
    expectGrowthError(
      () => verify({
        ...changedResult,
        version: EXPECTED_VERSION + 2,
      }),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an unchanged result advancing its version", () => {
    expectGrowthError(
      () => verify({
        ...unchangedResult,
        version: EXPECTED_VERSION + 1,
      }),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an unchanged result decreasing its version", () => {
    expectGrowthError(
      () => verify({
        ...unchangedResult,
        version: EXPECTED_VERSION - 1,
      }),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects unexpected generated identifiers", () => {
    expectGrowthError(
      () => verifyGrowthOrganizationResult({
        operationType,
        request: versionedRequest(operationType),
        result: changedResult,
        mode: {
          kind: "execution",
          generatedEntityId: OTHER_ENTITY_ID,
        },
      }),
      "INTEGRITY_ERROR",
    );
  });

  it("accepts advancement to the maximum version", () => {
    const maximum =
      GROWTH_VALIDATION_LIMITS.maximumVersion;

    const result = {
      ...changedResult,
      version: maximum,
    };

    expect(
      verify(result, maximum - 1),
    ).toEqual(result);
  });

  it("accepts unchanged results at the maximum version", () => {
    const maximum =
      GROWTH_VALIDATION_LIMITS.maximumVersion;

    const result = {
      ...unchangedResult,
      version: maximum,
    };

    expect(
      verify(result, maximum),
    ).toEqual(result);
  });

  it("rejects advancement beyond the maximum version", () => {
    const maximum =
      GROWTH_VALIDATION_LIMITS.maximumVersion;

    expectGrowthError(
      () => verify({
        ...changedResult,
        version: maximum,
      }, maximum),
      "LIMIT_EXCEEDED",
    );
  });

  it("preserves historical changed results", () => {
    expect(
      verifyGrowthOrganizationResult({
        operationType,
        request: versionedRequest(operationType),
        result: changedResult,
        mode: {
          kind: "replay",
        },
      }),
    ).toEqual(changedResult);
  });

  it("preserves historical unchanged results", () => {
    expect(
      verifyGrowthOrganizationResult({
        operationType,
        request: versionedRequest(operationType),
        result: unchangedResult,
        mode: {
          kind: "replay",
        },
      }),
    ).toEqual(unchangedResult);
  });

  it("rejects historical results referencing unrelated entities", () => {
    expectGrowthError(
      () => verifyGrowthOrganizationResult({
        operationType,
        request: versionedRequest(operationType),
        result: {
          ...changedResult,
          entityId: OTHER_ENTITY_ID,
        },
        mode: {
          kind: "replay",
        },
      }),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects inconsistent historical versions", () => {
    expectGrowthError(
      () => verifyGrowthOrganizationResult({
        operationType,
        request: versionedRequest(operationType),
        result: {
          ...changedResult,
          version: EXPECTED_VERSION + 2,
        },
        mode: {
          kind: "replay",
        },
      }),
      "INTEGRITY_ERROR",
    );
  });
});
