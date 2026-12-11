import {
  describe,
  expectTypeOf,
  it,
} from "vitest";

import {
  prepareGrowthOrganizationRequest,
  prepareGrowthOrganizationRequestFor,
  verifyGrowthPreparedOrganizationRequest,
  verifyGrowthPreparedOrganizationRequestFor,
} from "./organizationRequests";

import type {
  GrowthPreparedOrganizationRequest,
} from "./organizationRequests";

import {
  createGrowthOrganizationReceipt,
  createGrowthOrganizationReceiptFor,
} from "./organizationReceipts";

import type {
  GrowthOrganizationReceipt,
  GrowthOrganizationReceiptConstructionInputFor,
} from "./organizationReceipts";

import type {
  GrowthOrganizationRequestFor,
  GrowthOrganizationResultFor,
} from "@/lib/validation/growth/organizationRegistry";

/* =========================================================
   Fixtures
========================================================= */

const createDomainRequest = {
  operationId: "operation-123",
  operationType: "organization.createDomain",
  payload: {
    name: "Software Development",
    order: 0,
  },
};

const moveCategoryRequest = {
  operationId: "operation-456",
  operationType: "organization.moveCategory",
  payload: {
    entityId: "category-123",
    expectedVersion: 4,
    domainId: "domain-456",
  },
};

const userId = "user-123";

/* =========================================================
   Dynamic preparation contracts
========================================================= */

describe("dynamic organization request contracts", () => {
  it("preserves the general prepared request contract", () => {
    expectTypeOf<
      ReturnType<typeof prepareGrowthOrganizationRequest>
    >().toEqualTypeOf<
      GrowthPreparedOrganizationRequest
    >();
  });

  it("preserves the general verification contract", () => {
    expectTypeOf<
      ReturnType<typeof verifyGrowthPreparedOrganizationRequest>
    >().toEqualTypeOf<
      GrowthPreparedOrganizationRequest
    >();
  });
});

/* =========================================================
   Operation-specific preparation contracts
========================================================= */

describe("typed organization request preparation", () => {
  it("preserves the exact creation operation", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.createDomain",
        createDomainRequest,
      );

    expectTypeOf(prepared).toEqualTypeOf<
      GrowthPreparedOrganizationRequest<
        "organization.createDomain"
      >
    >();

    expectTypeOf(
      prepared.request.operationType,
    ).toEqualTypeOf<
      "organization.createDomain"
    >();
  });

  it("preserves the operation-specific request contract", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.createDomain",
        createDomainRequest,
      );

    expectTypeOf(
      prepared.request,
    ).toEqualTypeOf<
      GrowthOrganizationRequestFor<
        "organization.createDomain"
      >
    >();
  });

  it("preserves creation payload fields", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.createDomain",
        createDomainRequest,
      );

    expectTypeOf(
      prepared.request.payload.name,
    ).toEqualTypeOf<string>();

    expectTypeOf(
      prepared.request.payload.order,
    ).toEqualTypeOf<number>();
  });

  it("preserves move-specific payload fields", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.moveCategory",
        moveCategoryRequest,
      );

    expectTypeOf(
      prepared.request.operationType,
    ).toEqualTypeOf<
      "organization.moveCategory"
    >();

    expectTypeOf(
      prepared.request.payload.entityId,
    ).toEqualTypeOf<string>();

    expectTypeOf(
      prepared.request.payload.expectedVersion,
    ).toEqualTypeOf<number>();

    expectTypeOf(
      prepared.request.payload.domainId,
    ).toEqualTypeOf<string>();
  });

  it("preserves the fingerprint contract", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.createDomain",
        createDomainRequest,
      );

    expectTypeOf(
      prepared.requestFingerprint,
    ).toEqualTypeOf<string>();
  });
});

/* =========================================================
   Operation-specific verification contracts
========================================================= */

describe("typed organization request verification", () => {
  it("preserves the exact operation after verification", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.createDomain",
        createDomainRequest,
      );

    const verified =
      verifyGrowthPreparedOrganizationRequestFor(
        "organization.createDomain",
        prepared,
      );

    expectTypeOf(verified).toEqualTypeOf<
      GrowthPreparedOrganizationRequest<
        "organization.createDomain"
      >
    >();
  });

  it("preserves move payload typing after verification", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.moveCategory",
        moveCategoryRequest,
      );

    const verified =
      verifyGrowthPreparedOrganizationRequestFor(
        "organization.moveCategory",
        prepared,
      );

    expectTypeOf(
      verified.request.payload.domainId,
    ).toEqualTypeOf<string>();

    expectTypeOf(
      verified.request.operationType,
    ).toEqualTypeOf<
      "organization.moveCategory"
    >();
  });

  it("can establish a specific contract from dynamic preparation", () => {
    const prepared =
      prepareGrowthOrganizationRequest(
        createDomainRequest,
      );

    const verified =
      verifyGrowthPreparedOrganizationRequestFor(
        "organization.createDomain",
        prepared,
      );

    expectTypeOf(verified).toEqualTypeOf<
      GrowthPreparedOrganizationRequest<
        "organization.createDomain"
      >
    >();
  });
});

/* =========================================================
   Operation-specific receipt contracts
========================================================= */

describe("typed organization receipt construction", () => {
  it("preserves the exact creation receipt type", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.createDomain",
        createDomainRequest,
      );

    const receipt =
      createGrowthOrganizationReceiptFor(
        "organization.createDomain",
        {
          userId,
          prepared,
          result: {
            entityId: "domain-123",
            version: 1,
            changed: true,
          },
        },
      );

    expectTypeOf(receipt).toEqualTypeOf<
      GrowthOrganizationReceipt<
        "organization.createDomain"
      >
    >();

    expectTypeOf(
      receipt.operationType,
    ).toEqualTypeOf<
      "organization.createDomain"
    >();
  });

  it("preserves creation result literal types", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.createDomain",
        createDomainRequest,
      );

    const receipt =
      createGrowthOrganizationReceiptFor(
        "organization.createDomain",
        {
          userId,
          prepared,
          result: {
            entityId: "domain-123",
            version: 1,
            changed: true,
          },
        },
      );

    expectTypeOf(
      receipt.result.entityId,
    ).toEqualTypeOf<string>();

    expectTypeOf(
      receipt.result.version,
    ).toEqualTypeOf<1>();

    expectTypeOf(
      receipt.result.changed,
    ).toEqualTypeOf<true>();
  });

  it("preserves existing mutation result types", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.moveCategory",
        moveCategoryRequest,
      );

    const receipt =
      createGrowthOrganizationReceiptFor(
        "organization.moveCategory",
        {
          userId,
          prepared,
          result: {
            entityId: "category-123",
            version: 5,
            changed: true,
          },
        },
      );

    expectTypeOf(receipt).toEqualTypeOf<
      GrowthOrganizationReceipt<
        "organization.moveCategory"
      >
    >();

    expectTypeOf(
      receipt.result.version,
    ).toEqualTypeOf<number>();

    expectTypeOf(
      receipt.result.changed,
    ).toEqualTypeOf<boolean>();
  });

  it("preserves the existing mutation no-op contract", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.moveCategory",
        moveCategoryRequest,
      );

    const receipt =
      createGrowthOrganizationReceiptFor(
        "organization.moveCategory",
        {
          userId,
          prepared,
          result: {
            entityId: "category-123",
            version: 4,
            changed: false,
          },
        },
      );

    expectTypeOf(
      receipt.result.changed,
    ).toEqualTypeOf<boolean>();
  });
});

/* =========================================================
   Dynamic receipt narrowing
========================================================= */

describe("dynamic organization receipt narrowing", () => {
  it("returns the complete discriminated receipt union", () => {
    expectTypeOf<
      ReturnType<typeof createGrowthOrganizationReceipt>
    >().toEqualTypeOf<
      GrowthOrganizationReceipt
    >();
  });

  it("narrows creation results by operation type", () => {
    const receipt =
      createGrowthOrganizationReceipt({
        userId,
        prepared:
          prepareGrowthOrganizationRequest(
            createDomainRequest,
          ),
        result: {
          entityId: "domain-123",
          version: 1,
          changed: true,
        },
      });

    if (
      receipt.operationType ===
      "organization.createDomain"
    ) {
      expectTypeOf(receipt).toEqualTypeOf<
        GrowthOrganizationReceipt<
          "organization.createDomain"
        >
      >();

      expectTypeOf(
        receipt.result.version,
      ).toEqualTypeOf<1>();

      expectTypeOf(
        receipt.result.changed,
      ).toEqualTypeOf<true>();
    }
  });

  it("narrows existing mutation results by operation type", () => {
    const receipt =
      createGrowthOrganizationReceipt({
        userId,
        prepared:
          prepareGrowthOrganizationRequest(
            moveCategoryRequest,
          ),
        result: {
          entityId: "category-123",
          version: 5,
          changed: true,
        },
      });

    if (
      receipt.operationType ===
      "organization.moveCategory"
    ) {
      expectTypeOf(receipt).toEqualTypeOf<
        GrowthOrganizationReceipt<
          "organization.moveCategory"
        >
      >();

      expectTypeOf(
        receipt.result.version,
      ).toEqualTypeOf<number>();

      expectTypeOf(
        receipt.result.changed,
      ).toEqualTypeOf<boolean>();
    }
  });
});

/* =========================================================
   Negative compile-time contracts
========================================================= */

describe("organization receipt contract rejection", () => {
  it("rejects prepared requests for different operations", () => {
    expectTypeOf<
      GrowthPreparedOrganizationRequest<
        "organization.moveCategory"
      >
    >().not.toExtend<
      GrowthPreparedOrganizationRequest<
        "organization.createDomain"
      >
    >();
  });

  it("rejects broad mutation results as creation results", () => {
    expectTypeOf<
      GrowthOrganizationResultFor<
        "organization.moveCategory"
      >
    >().not.toExtend<
      GrowthOrganizationResultFor<
        "organization.createDomain"
      >
    >();
  });

  it("rejects creation results with changed false", () => {
    expectTypeOf<{
      entityId: string;
      version: 1;
      changed: false;
    }>().not.toExtend<
      GrowthOrganizationResultFor<
        "organization.createDomain"
      >
    >();
  });

  it("rejects creation results with an incorrect version", () => {
    expectTypeOf<{
      entityId: string;
      version: 2;
      changed: true;
    }>().not.toExtend<
      GrowthOrganizationResultFor<
        "organization.createDomain"
      >
    >();
  });

  it("rejects incompatible typed construction inputs", () => {
    expectTypeOf<
      GrowthOrganizationReceiptConstructionInputFor<
        "organization.moveCategory"
      >
    >().not.toExtend<
      GrowthOrganizationReceiptConstructionInputFor<
        "organization.createDomain"
      >
    >();
  });

  it("rejects incompatible operation-specific receipts", () => {
    expectTypeOf<
      GrowthOrganizationReceipt<
        "organization.moveCategory"
      >
    >().not.toExtend<
      GrowthOrganizationReceipt<
        "organization.createDomain"
      >
    >();
  });

  it("prevents conflicting arguments from widening the operation", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.moveCategory",
        moveCategoryRequest,
      );

    // This function is intentionally never invoked.
    // TypeScript must still validate its body.
    const invalidConstruction = () =>
      createGrowthOrganizationReceiptFor(
        "organization.createDomain",
        {
          userId,
          // @ts-expect-error Prepared request belongs to a different operation.
          prepared,
          result: {
            entityId: "domain-123",
            version: 1,
            changed: true,
          },
        },
      );

    expectTypeOf(
      invalidConstruction,
    ).toBeFunction();
  });

  it("rejects invalid creation results at the constructor boundary", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.createDomain",
        createDomainRequest,
      );

    // Intentionally never invoked.
    const invalidConstruction = () =>
      createGrowthOrganizationReceiptFor(
        "organization.createDomain",
        {
          userId,
          prepared,
          result: {
            entityId: "domain-123",
            version: 1,
            // @ts-expect-error Creation results must have changed true.
            changed: false,
          },
        },
      );

    expectTypeOf(
      invalidConstruction,
    ).toBeFunction();
  });
});
