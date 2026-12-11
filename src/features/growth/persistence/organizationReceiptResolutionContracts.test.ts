import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import type {
  GrowthReceiptResolution,
} from "@/types/growth/operations";

import type {
  GrowthOrganizationResultFor,
} from "@/lib/validation/growth/organizationRegistry";

import {
  prepareGrowthOrganizationRequest,
  prepareGrowthOrganizationRequestFor,
} from "./organizationRequests";

import {
  createGrowthOrganizationReceiptFor,
} from "./organizationReceipts";

import {
  resolveGrowthOrganizationReceipt,
  resolveGrowthOrganizationReceiptFor,
} from "./organizationReceiptResolution";

import type {
  GrowthOrganizationReceiptResolution,
  GrowthOrganizationReceiptResolutionInputFor,
} from "./organizationReceiptResolution";

/* =========================================================
   Fixtures
========================================================= */

const USER_ID = "user-123";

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

function createCreationFixture() {
  const prepared =
    prepareGrowthOrganizationRequestFor(
      "organization.createDomain",
      createDomainRequest,
    );

  const stored =
    createGrowthOrganizationReceiptFor(
      "organization.createDomain",
      {
        userId: USER_ID,
        prepared,
        result: {
          entityId: "domain-123",
          version: 1,
          changed: true,
        },
      },
    );

  return {
    userId: USER_ID,
    prepared,
    stored,
  };
}

function createMutationFixture() {
  const prepared =
    prepareGrowthOrganizationRequestFor(
      "organization.moveCategory",
      moveCategoryRequest,
    );

  const stored =
    createGrowthOrganizationReceiptFor(
      "organization.moveCategory",
      {
        userId: USER_ID,
        prepared,
        result: {
          entityId: "category-123",
          version: 5,
          changed: true,
        },
      },
    );

  return {
    userId: USER_ID,
    prepared,
    stored,
  };
}

/* =========================================================
   Dynamic resolution compatibility
========================================================= */

describe("dynamic organization resolution contracts", () => {
  it("preserves the existing dynamic return contract", () => {
    expectTypeOf<
      ReturnType<typeof resolveGrowthOrganizationReceipt>
    >().toEqualTypeOf<
      GrowthReceiptResolution<object>
    >();
  });

  it("preserves the dynamic resolution discriminator", () => {
    const resolution =
      resolveGrowthOrganizationReceipt(
        createCreationFixture(),
      );

    expectTypeOf(
      resolution.state,
    ).toEqualTypeOf<
      "not-found" | "replay" | "conflict"
    >();
  });

  it("retains the broad dynamic replay result", () => {
    const resolution =
      resolveGrowthOrganizationReceipt(
        createCreationFixture(),
      );

    expect(resolution.state).toBe("replay");

    if (resolution.state === "replay") {
      expectTypeOf(
        resolution.result,
      ).toEqualTypeOf<Readonly<object>>();
    }
  });
});

/* =========================================================
   Creation resolution contracts
========================================================= */

describe("typed creation resolution contracts", () => {
  it("preserves the exact operation-specific resolution", () => {
    const resolution =
      resolveGrowthOrganizationReceiptFor(
        "organization.createDomain",
        createCreationFixture(),
      );

    expectTypeOf(resolution).toEqualTypeOf<
      GrowthOrganizationReceiptResolution<
        "organization.createDomain"
      >
    >();
  });

  it("preserves the shared resolution contract", () => {
    expectTypeOf<
      GrowthOrganizationReceiptResolution<
        "organization.createDomain"
      >
    >().toEqualTypeOf<
      GrowthReceiptResolution<
        GrowthOrganizationResultFor<
          "organization.createDomain"
        >
      >
    >();
  });

  it("preserves the exact creation replay result", () => {
    const resolution =
      resolveGrowthOrganizationReceiptFor(
        "organization.createDomain",
        createCreationFixture(),
      );

    expect(resolution.state).toBe("replay");

    if (resolution.state === "replay") {
      expectTypeOf(
        resolution.result,
      ).toEqualTypeOf<
        Readonly<
          GrowthOrganizationResultFor<
            "organization.createDomain"
          >
        >
      >();
    }
  });

  it("preserves creation result entity identifiers", () => {
    const resolution =
      resolveGrowthOrganizationReceiptFor(
        "organization.createDomain",
        createCreationFixture(),
      );

    expect(resolution.state).toBe("replay");

    if (resolution.state === "replay") {
      expectTypeOf(
        resolution.result.entityId,
      ).toEqualTypeOf<string>();
    }
  });

  it("preserves the literal initial version", () => {
    const resolution =
      resolveGrowthOrganizationReceiptFor(
        "organization.createDomain",
        createCreationFixture(),
      );

    expect(resolution.state).toBe("replay");

    if (resolution.state === "replay") {
      expectTypeOf(
        resolution.result.version,
      ).toEqualTypeOf<1>();
    }
  });

  it("preserves the literal changed indicator", () => {
    const resolution =
      resolveGrowthOrganizationReceiptFor(
        "organization.createDomain",
        createCreationFixture(),
      );

    expect(resolution.state).toBe("replay");

    if (resolution.state === "replay") {
      expectTypeOf(
        resolution.result.changed,
      ).toEqualTypeOf<true>();
    }
  });
});

/* =========================================================
   Existing mutation resolution contracts
========================================================= */

describe("typed existing mutation resolution contracts", () => {
  it("preserves the exact operation-specific resolution", () => {
    const resolution =
      resolveGrowthOrganizationReceiptFor(
        "organization.moveCategory",
        createMutationFixture(),
      );

    expectTypeOf(resolution).toEqualTypeOf<
      GrowthOrganizationReceiptResolution<
        "organization.moveCategory"
      >
    >();
  });

  it("preserves the exact mutation replay result", () => {
    const resolution =
      resolveGrowthOrganizationReceiptFor(
        "organization.moveCategory",
        createMutationFixture(),
      );

    expect(resolution.state).toBe("replay");

    if (resolution.state === "replay") {
      expectTypeOf(
        resolution.result,
      ).toEqualTypeOf<
        Readonly<
          GrowthOrganizationResultFor<
            "organization.moveCategory"
          >
        >
      >();
    }
  });

  it("preserves numeric mutation versions", () => {
    const resolution =
      resolveGrowthOrganizationReceiptFor(
        "organization.moveCategory",
        createMutationFixture(),
      );

    expect(resolution.state).toBe("replay");

    if (resolution.state === "replay") {
      expectTypeOf(
        resolution.result.version,
      ).toEqualTypeOf<number>();
    }
  });

  it("preserves boolean mutation change indicators", () => {
    const resolution =
      resolveGrowthOrganizationReceiptFor(
        "organization.moveCategory",
        createMutationFixture(),
      );

    expect(resolution.state).toBe("replay");

    if (resolution.state === "replay") {
      expectTypeOf(
        resolution.result.changed,
      ).toEqualTypeOf<boolean>();
    }
  });
});

/* =========================================================
   Resolution state narrowing
========================================================= */

describe("organization resolution state narrowing", () => {
  it("preserves all three resolution states", () => {
    const resolution =
      resolveGrowthOrganizationReceiptFor(
        "organization.createDomain",
        createCreationFixture(),
      );

    expectTypeOf(
      resolution.state,
    ).toEqualTypeOf<
      "not-found" | "replay" | "conflict"
    >();
  });

  it("preserves the missing receipt contract", () => {
    const resolution =
      resolveGrowthOrganizationReceiptFor(
        "organization.createDomain",
        {
          ...createCreationFixture(),
          stored: undefined,
        },
      );

    expect(resolution.state).toBe("not-found");

    if (resolution.state === "not-found") {
      expectTypeOf(resolution).toEqualTypeOf<{
        readonly state: "not-found";
      }>();
    }
  });

  it("preserves the conflict contract", () => {
    const resolution =
      resolveGrowthOrganizationReceiptFor(
        "organization.createDomain",
        {
          ...createCreationFixture(),
          prepared:
            prepareGrowthOrganizationRequestFor(
              "organization.createDomain",
              {
                ...createDomainRequest,
                payload: {
                  name: "Different Domain",
                  order: 0,
                },
              },
            ),
        },
      );

    expect(resolution.state).toBe("conflict");

    if (resolution.state === "conflict") {
      expectTypeOf(resolution).toEqualTypeOf<{
        readonly state: "conflict";
      }>();
    }
  });

  it("requires narrowing before accessing replay results", () => {
    const resolution =
      resolveGrowthOrganizationReceiptFor(
        "organization.createDomain",
        createCreationFixture(),
      );

    // Intentionally never invoked.
    const invalidAccess = () => {
      // @ts-expect-error Resolution must first be narrowed to replay.
      return resolution.result;
    };

    expectTypeOf(invalidAccess).toBeFunction();
  });
});

/* =========================================================
   Negative compile-time contracts
========================================================= */

describe("organization resolution contract rejection", () => {
  it("rejects incompatible operation-specific inputs", () => {
    expectTypeOf<
      GrowthOrganizationReceiptResolutionInputFor<
        "organization.moveCategory"
      >
    >().not.toExtend<
      GrowthOrganizationReceiptResolutionInputFor<
        "organization.createDomain"
      >
    >();
  });

  it("prevents incompatible arguments from widening the operation", () => {
    const input = createMutationFixture();

    // Intentionally never invoked.
    const invalidResolution = () =>
      resolveGrowthOrganizationReceiptFor(
        "organization.createDomain",
        // @ts-expect-error Prepared request belongs to a different operation.
        input,
      );

    expectTypeOf(
      invalidResolution,
    ).toBeFunction();
  });

  it("rejects mismatches between operations sharing result schemas", () => {
    const input = createCreationFixture();

    // Intentionally never invoked.
    const invalidResolution = () =>
      resolveGrowthOrganizationReceiptFor(
        "organization.createTag",
        // @ts-expect-error Matching result schemas do not establish operation identity.
        input,
      );

    expectTypeOf(
      invalidResolution,
    ).toBeFunction();
  });

  it("requires operation-specific preparation for typed resolution", () => {
    const prepared =
      prepareGrowthOrganizationRequest(
        createDomainRequest,
      );

    // Intentionally never invoked.
    const invalidResolution = () =>
      resolveGrowthOrganizationReceiptFor(
        "organization.createDomain",
        {
          userId: USER_ID,
          // @ts-expect-error Dynamic preparation does not establish a specific operation.
          prepared,
          stored: undefined,
        },
      );

    expectTypeOf(
      invalidResolution,
    ).toBeFunction();
  });

  it("rejects unsupported operation names", () => {
    const input = createCreationFixture();

    // Intentionally never invoked.
    const invalidResolution = () =>
      resolveGrowthOrganizationReceiptFor(
        // @ts-expect-error Operation is not registered.
        "organization.deleteDomain",
        input,
      );

    expectTypeOf(
      invalidResolution,
    ).toBeFunction();
  });

  it("rejects broad mutation resolutions as creation resolutions", () => {
    expectTypeOf<
      GrowthOrganizationReceiptResolution<
        "organization.moveCategory"
      >
    >().not.toExtend<
      GrowthOrganizationReceiptResolution<
        "organization.createDomain"
      >
    >();
  });

  it("prevents mutation of replay result properties", () => {
    const resolution =
      resolveGrowthOrganizationReceiptFor(
        "organization.createDomain",
        createCreationFixture(),
      );

    // Intentionally never invoked.
    const invalidMutation = () => {
      if (resolution.state === "replay") {
        // @ts-expect-error Replay result properties are readonly.
        resolution.result.entityId = "different-domain";
      }
    };

    expectTypeOf(
      invalidMutation,
    ).toBeFunction();
  });

  it("prevents mutation of the resolution discriminator", () => {
    const resolution =
      resolveGrowthOrganizationReceiptFor(
        "organization.createDomain",
        createCreationFixture(),
      );

    // Intentionally never invoked.
    const invalidMutation = () => {
      // @ts-expect-error Resolution discriminator is readonly.
      resolution.state = "conflict";
    };

    expectTypeOf(
      invalidMutation,
    ).toBeFunction();
  });
});
