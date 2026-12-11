import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import type { z } from "zod";

import {
  GROWTH_ORGANIZATION_OPERATIONS,
} from "@/types/growth/organizationOperations";

import type {
  GrowthOrganizationOperation,
} from "@/types/growth/organizationOperations";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import type {
  GrowthReceiptResultSchemaLookup,
} from "@/features/growth/persistence/operationReceipts";

import {
  GROWTH_ORGANIZATION_OPERATION_REGISTRY,
} from "./organizationRegistry";

import type {
  GrowthOrganizationRegistry,
  GrowthOrganizationRegistryEntry,
  GrowthOrganizationOperationRegistry,
  GrowthOrganizationPayloadFor,
  GrowthOrganizationRequestFor,
  GrowthOrganizationResultFor,
  GrowthOrganizationPayloadSchemaFor,
  GrowthOrganizationRequestSchemaFor,
  GrowthOrganizationResultSchemaFor,
} from "./organizationRegistry";

import type {
  GrowthOrganizationRequest,
} from "./organizationRequests";

import type {
  GrowthOrganizationCreationResult,
  GrowthOrganizationMutationResult,
} from "./organizationResults";

import * as payloads from "./organizationMutations";
import * as requests from "./organizationRequests";
import * as results from "./organizationResults";

import {
  hasGrowthOrganizationOperation,
  findGrowthOrganizationOperation,
  getGrowthOrganizationOperation,
  getGrowthOrganizationPayloadSchema,
  getGrowthOrganizationRequestSchema,
  getGrowthOrganizationResultSchema,
  findGrowthOrganizationResultSchema,
  parseGrowthOrganizationPayload,
  parseGrowthOrganizationRequestFor,
  parseGrowthOrganizationRequest,
  parseGrowthOrganizationResult,
} from "./organizationDispatch";

/* =========================================================
   Independent operation contract inventory
========================================================= */

const versionedPayload = {
  entityId: "entity-123",
  expectedVersion: 4,
};

const creationPayload = {
  name: "Software Development",
  order: 0,
};

const updatePayload = {
  ...versionedPayload,
  changes: {
    name: "Updated Name",
  },
};

const reorderPayload = {
  ...versionedPayload,
  order: 10,
};

const creationResult = {
  entityId: "entity-123",
  version: 1,
  changed: true,
};

const mutationResult = {
  entityId: "entity-123",
  version: 5,
  changed: true,
};

const noOpResult = {
  entityId: "entity-123",
  version: 4,
  changed: false,
};

const cases = [
  {
    operation: "organization.createDomain",
    payloadSchema: payloads.growthCreateDomainPayloadSchema,
    requestSchema: requests.growthCreateDomainRequestSchema,
    resultSchema: results.growthCreateDomainResultSchema,
    payload: creationPayload,
    result: creationResult,
  },
  {
    operation: "organization.createCategory",
    payloadSchema: payloads.growthCreateCategoryPayloadSchema,
    requestSchema: requests.growthCreateCategoryRequestSchema,
    resultSchema: results.growthCreateCategoryResultSchema,
    payload: {
      ...creationPayload,
      domainId: "domain-123",
    },
    result: creationResult,
  },
  {
    operation: "organization.createSubcategory",
    payloadSchema: payloads.growthCreateSubcategoryPayloadSchema,
    requestSchema: requests.growthCreateSubcategoryRequestSchema,
    resultSchema: results.growthCreateSubcategoryResultSchema,
    payload: {
      ...creationPayload,
      categoryId: "category-123",
    },
    result: creationResult,
  },
  {
    operation: "organization.createTag",
    payloadSchema: payloads.growthCreateTagPayloadSchema,
    requestSchema: requests.growthCreateTagRequestSchema,
    resultSchema: results.growthCreateTagResultSchema,
    payload: {
      name: "TypeScript",
    },
    result: creationResult,
  },
  {
    operation: "organization.updateDomain",
    payloadSchema: payloads.growthUpdateDomainPayloadSchema,
    requestSchema: requests.growthUpdateDomainRequestSchema,
    resultSchema: results.growthUpdateDomainResultSchema,
    payload: updatePayload,
    result: mutationResult,
  },
  {
    operation: "organization.updateCategory",
    payloadSchema: payloads.growthUpdateCategoryPayloadSchema,
    requestSchema: requests.growthUpdateCategoryRequestSchema,
    resultSchema: results.growthUpdateCategoryResultSchema,
    payload: updatePayload,
    result: mutationResult,
  },
  {
    operation: "organization.updateSubcategory",
    payloadSchema: payloads.growthUpdateSubcategoryPayloadSchema,
    requestSchema: requests.growthUpdateSubcategoryRequestSchema,
    resultSchema: results.growthUpdateSubcategoryResultSchema,
    payload: updatePayload,
    result: mutationResult,
  },
  {
    operation: "organization.updateTag",
    payloadSchema: payloads.growthUpdateTagPayloadSchema,
    requestSchema: requests.growthUpdateTagRequestSchema,
    resultSchema: results.growthUpdateTagResultSchema,
    payload: updatePayload,
    result: mutationResult,
  },
  {
    operation: "organization.moveCategory",
    payloadSchema: payloads.growthMoveCategoryPayloadSchema,
    requestSchema: requests.growthMoveCategoryRequestSchema,
    resultSchema: results.growthMoveCategoryResultSchema,
    payload: {
      ...versionedPayload,
      domainId: "destination-domain",
    },
    result: mutationResult,
  },
  {
    operation: "organization.moveSubcategory",
    payloadSchema: payloads.growthMoveSubcategoryPayloadSchema,
    requestSchema: requests.growthMoveSubcategoryRequestSchema,
    resultSchema: results.growthMoveSubcategoryResultSchema,
    payload: {
      ...versionedPayload,
      categoryId: "destination-category",
    },
    result: mutationResult,
  },
  {
    operation: "organization.archiveDomain",
    payloadSchema: payloads.growthArchiveDomainPayloadSchema,
    requestSchema: requests.growthArchiveDomainRequestSchema,
    resultSchema: results.growthArchiveDomainResultSchema,
    payload: versionedPayload,
    result: mutationResult,
  },
  {
    operation: "organization.archiveCategory",
    payloadSchema: payloads.growthArchiveCategoryPayloadSchema,
    requestSchema: requests.growthArchiveCategoryRequestSchema,
    resultSchema: results.growthArchiveCategoryResultSchema,
    payload: versionedPayload,
    result: mutationResult,
  },
  {
    operation: "organization.archiveSubcategory",
    payloadSchema: payloads.growthArchiveSubcategoryPayloadSchema,
    requestSchema: requests.growthArchiveSubcategoryRequestSchema,
    resultSchema: results.growthArchiveSubcategoryResultSchema,
    payload: versionedPayload,
    result: mutationResult,
  },
  {
    operation: "organization.archiveTag",
    payloadSchema: payloads.growthArchiveTagPayloadSchema,
    requestSchema: requests.growthArchiveTagRequestSchema,
    resultSchema: results.growthArchiveTagResultSchema,
    payload: versionedPayload,
    result: mutationResult,
  },
  {
    operation: "organization.restoreDomain",
    payloadSchema: payloads.growthRestoreDomainPayloadSchema,
    requestSchema: requests.growthRestoreDomainRequestSchema,
    resultSchema: results.growthRestoreDomainResultSchema,
    payload: versionedPayload,
    result: mutationResult,
  },
  {
    operation: "organization.restoreCategory",
    payloadSchema: payloads.growthRestoreCategoryPayloadSchema,
    requestSchema: requests.growthRestoreCategoryRequestSchema,
    resultSchema: results.growthRestoreCategoryResultSchema,
    payload: versionedPayload,
    result: mutationResult,
  },
  {
    operation: "organization.restoreSubcategory",
    payloadSchema: payloads.growthRestoreSubcategoryPayloadSchema,
    requestSchema: requests.growthRestoreSubcategoryRequestSchema,
    resultSchema: results.growthRestoreSubcategoryResultSchema,
    payload: versionedPayload,
    result: mutationResult,
  },
  {
    operation: "organization.restoreTag",
    payloadSchema: payloads.growthRestoreTagPayloadSchema,
    requestSchema: requests.growthRestoreTagRequestSchema,
    resultSchema: results.growthRestoreTagResultSchema,
    payload: versionedPayload,
    result: mutationResult,
  },
  {
    operation: "organization.reorderDomain",
    payloadSchema: payloads.growthReorderDomainPayloadSchema,
    requestSchema: requests.growthReorderDomainRequestSchema,
    resultSchema: results.growthReorderDomainResultSchema,
    payload: reorderPayload,
    result: mutationResult,
  },
  {
    operation: "organization.reorderCategory",
    payloadSchema: payloads.growthReorderCategoryPayloadSchema,
    requestSchema: requests.growthReorderCategoryRequestSchema,
    resultSchema: results.growthReorderCategoryResultSchema,
    payload: reorderPayload,
    result: mutationResult,
  },
  {
    operation: "organization.reorderSubcategory",
    payloadSchema: payloads.growthReorderSubcategoryPayloadSchema,
    requestSchema: requests.growthReorderSubcategoryRequestSchema,
    resultSchema: results.growthReorderSubcategoryResultSchema,
    payload: reorderPayload,
    result: mutationResult,
  },
] as const;

/* =========================================================
   Error assertion helper
========================================================= */

function expectGrowthError(
  action: () => unknown,
  code: "VALIDATION_FAILED" | "INTEGRITY_ERROR",
): void {
  expect(action).toThrow(GrowthDomainError);

  expect(action).toThrow(
    expect.objectContaining({ code }),
  );
}

/* =========================================================
   Registry completeness and immutability
========================================================= */

describe("Growth organization registry integrity", () => {
  const registry =
    GROWTH_ORGANIZATION_OPERATION_REGISTRY;

  it("contains exactly 21 own operation definitions", () => {
    expect(Object.keys(registry)).toHaveLength(21);
  });

  it("matches the complete operation allowlist", () => {
    expect(Object.keys(registry).sort()).toEqual(
      [...GROWTH_ORGANIZATION_OPERATIONS].sort(),
    );
  });

  it("matches the independent contract inventory", () => {
    expect(Object.keys(registry).sort()).toEqual(
      cases.map(({ operation }) => operation).sort(),
    );
  });

  it("contains no duplicate fixture operations", () => {
    expect(
      new Set(cases.map(({ operation }) => operation)).size,
    ).toBe(21);
  });

  it("freezes the registry", () => {
    expect(Object.isFrozen(registry)).toBe(true);
  });

  it("prevents replacement of registered definitions", () => {
    const original =
      registry["organization.createDomain"];

    expect(
      Reflect.set(
        registry,
        "organization.createDomain",
        registry["organization.createTag"],
      ),
    ).toBe(false);

    expect(
      registry["organization.createDomain"],
    ).toBe(original);
  });

  it("prevents addition of unsupported operations", () => {
    expect(
      Reflect.set(
        registry,
        "organization.deleteDomain",
        registry["organization.createDomain"],
      ),
    ).toBe(false);

    expect(Object.keys(registry)).toHaveLength(21);
  });

  it("prevents removal of registered operations", () => {
    expect(
      Reflect.deleteProperty(
        registry,
        "organization.createDomain",
      ),
    ).toBe(false);
  });

  it("does not register inherited object properties", () => {
    for (const key of [
      "constructor",
      "__proto__",
      "toString",
      "hasOwnProperty",
    ]) {
      expect(
        Object.prototype.hasOwnProperty.call(
          registry,
          key,
        ),
      ).toBe(false);
    }
  });
});

/* =========================================================
   Exact operation mappings
========================================================= */

describe.each(cases)(
  "Growth $operation registry mapping",
  ({
    operation,
    payloadSchema,
    requestSchema,
    resultSchema,
    payload,
    result,
  }) => {
    const definition =
      GROWTH_ORGANIZATION_OPERATION_REGISTRY[
        operation
      ];

    const request = {
      operationId: "operation-123",
      operationType: operation,
      payload,
    };

    it("registers the correct operation identity", () => {
      expect(definition.operationType).toBe(operation);
    });

    it("registers the exact intended payload schema", () => {
      expect(definition.payloadSchema).toBe(payloadSchema);
    });

    it("registers the exact intended request schema", () => {
      expect(definition.requestSchema).toBe(requestSchema);
    });

    it("registers the exact intended result schema", () => {
      expect(definition.resultSchema).toBe(resultSchema);
    });

    it("contains exactly the supported definition fields", () => {
      expect(Object.keys(definition).sort()).toEqual([
        "operationType",
        "payloadSchema",
        "requestSchema",
        "resultSchema",
      ]);
    });

    it("freezes the operation definition", () => {
      expect(Object.isFrozen(definition)).toBe(true);
    });

    it("prevents replacement of schema references", () => {
      expect(
        Reflect.set(
          definition,
          "payloadSchema",
          null,
        ),
      ).toBe(false);

      expect(definition.payloadSchema).toBe(payloadSchema);
    });

    it("recognizes registry membership", () => {
      expect(
        hasGrowthOrganizationOperation(operation),
      ).toBe(true);
    });

    it("returns the exact definition from optional lookup", () => {
      expect(
        findGrowthOrganizationOperation(operation),
      ).toBe(definition);
    });

    it("returns the exact definition from required lookup", () => {
      expect(
        getGrowthOrganizationOperation(operation),
      ).toBe(definition);
    });

    it("returns the exact payload schema", () => {
      expect(
        getGrowthOrganizationPayloadSchema(operation),
      ).toBe(payloadSchema);
    });

    it("returns the exact request schema", () => {
      expect(
        getGrowthOrganizationRequestSchema(operation),
      ).toBe(requestSchema);
    });

    it("returns the exact result schema", () => {
      expect(
        getGrowthOrganizationResultSchema(operation),
      ).toBe(resultSchema);
    });

    it("returns the exact receipt result schema", () => {
      expect(
        findGrowthOrganizationResultSchema(operation),
      ).toBe(resultSchema);
    });

    it("validates the intended standalone payload", () => {
      expect(
        parseGrowthOrganizationPayload(
          operation,
          payload,
        ),
      ).toEqual(payload);
    });

    it("validates the intended explicit request", () => {
      expect(
        parseGrowthOrganizationRequestFor(
          operation,
          request,
        ),
      ).toEqual(request);
    });

    it("dispatches the request dynamically", () => {
      expect(
        parseGrowthOrganizationRequest(request),
      ).toEqual(request);
    });

    it("validates the intended successful result", () => {
      expect(
        parseGrowthOrganizationResult(
          operation,
          result,
        ),
      ).toEqual(result);
    });

    it("rejects invalid standalone payloads", () => {
      expectGrowthError(
        () => parseGrowthOrganizationPayload(
          operation,
          {},
        ),
        "VALIDATION_FAILED",
      );
    });

    it("rejects invalid explicit requests", () => {
      expectGrowthError(
        () => parseGrowthOrganizationRequestFor(
          operation,
          {
            ...request,
            payload: {},
          },
        ),
        "VALIDATION_FAILED",
      );
    });

    it("rejects invalid dynamically dispatched requests", () => {
      expectGrowthError(
        () => parseGrowthOrganizationRequest({
          ...request,
          payload: {},
        }),
        "VALIDATION_FAILED",
      );
    });

    it("classifies invalid results as integrity errors", () => {
      expectGrowthError(
        () => parseGrowthOrganizationResult(
          operation,
          {
            ...result,
            version: 0,
          },
        ),
        "INTEGRITY_ERROR",
      );
    });

    it("rejects client-supplied ownership", () => {
      expectGrowthError(
        () => parseGrowthOrganizationRequest({
          ...request,
          userId: "another-user",
        }),
        "VALIDATION_FAILED",
      );
    });

    it("preserves input immutability", () => {
      const candidate = structuredClone(request);
      const original = structuredClone(candidate);

      parseGrowthOrganizationRequest(candidate);

      expect(candidate).toEqual(original);
    });

    it("accepts frozen request inputs", () => {
      const candidate = Object.freeze({
        ...request,
        payload: Object.freeze({
          ...payload,
        }),
      });

      expect(
        parseGrowthOrganizationRequest(candidate),
      ).toEqual(request);
    });

    it("returns independent parsed request objects", () => {
      const parsed =
        parseGrowthOrganizationRequest(request);

      expect(parsed).not.toBe(request);
      expect(parsed.payload).not.toBe(payload);
    });

    it("preserves deterministic dispatch output", () => {
      expect(
        parseGrowthOrganizationRequest(request),
      ).toEqual(
        parseGrowthOrganizationRequest(request),
      );
    });

    it("rejects every mismatched explicit operation", () => {
      for (const other of GROWTH_ORGANIZATION_OPERATIONS) {
        if (other === operation) {
          continue;
        }

        expect(
          () => parseGrowthOrganizationRequestFor(
            other,
            request,
          ),
        ).toThrow(GrowthDomainError);
      }
    });

    it("enforces the correct result family", () => {
      if (operation.startsWith("organization.create")) {
        expectGrowthError(
          () => parseGrowthOrganizationResult(
            operation,
            noOpResult,
          ),
          "INTEGRITY_ERROR",
        );
      } else {
        expect(
          parseGrowthOrganizationResult(
            operation,
            noOpResult,
          ),
        ).toEqual(noOpResult);
      }
    });
  },
);

/* =========================================================
   Unsupported operation lookup
========================================================= */

describe("Growth unsupported registry operations", () => {
  it.each([
    "organization.deleteDomain",
    "organization.moveTag",
    "organization.reorderTag",
    "organization.bulkUpdate",
    "organization.constructor",
    "organization.toString",
    "skill.create",
    "learning.create",
    "practice.create",
    "path.create",
    "personal.create",
    "career.create",
    "job.create",
    "achievement.create",
    "resource.create",
    "constructor",
    "__proto__",
    "prototype",
    "toString",
    "hasOwnProperty",
    "organization",
    "organization.",
    "Organization.createDomain",
    "organization.createDomain ",
    " organization.createDomain",
    "",
    null,
    undefined,
    123,
    true,
    {},
    [],
    new String("organization.createDomain"),
  ])("rejects unsupported operation %j", (operation) => {
    expect(
      hasGrowthOrganizationOperation(operation),
    ).toBe(false);

    expect(
      findGrowthOrganizationOperation(operation),
    ).toBeUndefined();

    expectGrowthError(
      () => getGrowthOrganizationOperation(operation),
      "VALIDATION_FAILED",
    );

    expectGrowthError(
      () => parseGrowthOrganizationRequest({
        operationId: "operation-123",
        operationType: operation,
        payload: creationPayload,
      }),
      "VALIDATION_FAILED",
    );
  });
});

/* =========================================================
   Receipt lookup isolation
========================================================= */

describe("Growth organization receipt schema lookup", () => {
  it.each([
    "skill.create",
    "learning.create",
    "practice.create",
    "path.create",
    "personal.create",
    "career.create",
    "job.create",
    "achievement.create",
    "resource.create",
    "organization.deleteDomain",
  ] as const)(
    "returns undefined for unregistered operation %s",
    (operation) => {
      expect(
        findGrowthOrganizationResultSchema(operation),
      ).toBeUndefined();
    },
  );

  it("implements the persistence lookup contract", () => {
    expectTypeOf<
      typeof findGrowthOrganizationResultSchema
    >().toExtend<GrowthReceiptResultSchemaLookup>();
  });
});

/* =========================================================
   Dynamic dispatch boundary protection
========================================================= */

describe("Growth organization dispatch boundaries", () => {
  it.each([
    null,
    undefined,
    "",
    123,
    true,
    [],
    {},
  ])("rejects invalid request root %j", (value) => {
    expectGrowthError(
      () => parseGrowthOrganizationRequest(value),
      "VALIDATION_FAILED",
    );
  });

  it("rejects requests without an operation name", () => {
    expectGrowthError(
      () => parseGrowthOrganizationRequest({
        operationId: "operation-123",
        payload: creationPayload,
      }),
      "VALIDATION_FAILED",
    );
  });

  it("rejects inherited operation names", () => {
    const candidate = Object.assign(
      Object.create({
        operationType: "organization.createDomain",
      }),
      {
        operationId: "operation-123",
        payload: creationPayload,
      },
    );

    expectGrowthError(
      () => parseGrowthOrganizationRequest(candidate),
      "VALIDATION_FAILED",
    );
  });

  it("rejects operation name getters without invoking them", () => {
    let getterCalls = 0;

    const candidate = {
      operationId: "operation-123",
      payload: creationPayload,
    };

    Object.defineProperty(candidate, "operationType", {
      enumerable: true,
      get() {
        getterCalls += 1;

        return "organization.createDomain";
      },
    });

    expectGrowthError(
      () => parseGrowthOrganizationRequest(candidate),
      "VALIDATION_FAILED",
    );

    expect(getterCalls).toBe(0);
  });

  it("rejects setter-only operation properties", () => {
    const candidate = {
      operationId: "operation-123",
      payload: creationPayload,
    };

    Object.defineProperty(candidate, "operationType", {
      enumerable: true,
      set() {
        throw new Error("Setter must not be invoked.");
      },
    });

    expectGrowthError(
      () => parseGrowthOrganizationRequest(candidate),
      "VALIDATION_FAILED",
    );
  });

  it("accepts valid null-prototype request objects", () => {
    const request = {
      operationId: "operation-123",
      operationType: "organization.createDomain",
      payload: creationPayload,
    };

    const candidate = Object.assign(
      Object.create(null),
      request,
    );

    expect(
      parseGrowthOrganizationRequest(candidate),
    ).toEqual(request);
  });

  it("normalizes payloads consistently across dispatch paths", () => {
    const operation = "organization.createDomain";

    const payload = {
      name: "  Software Development  ",
      description: "  Learning new skills  ",
      order: 0,
    };

    const request = {
      operationId: "operation-123",
      operationType: operation,
      payload,
    };

    const standalone =
      parseGrowthOrganizationPayload(operation, payload);

    const explicit =
      parseGrowthOrganizationRequestFor(
        operation,
        request,
      );

    const dynamic =
      parseGrowthOrganizationRequest(request);

    expect(standalone).toEqual({
      name: "Software Development",
      description: "Learning new skills",
      order: 0,
    });

    expect(explicit.payload).toEqual(standalone);
    expect(dynamic).toEqual(explicit);
  });

  it("preserves explicit optional-field removal", () => {
    const request = {
      operationId: "operation-123",
      operationType: "organization.updateDomain",
      payload: {
        ...versionedPayload,
        changes: {
          description: null,
          color: null,
          icon: null,
        },
      },
    };

    expect(
      parseGrowthOrganizationRequest(request),
    ).toEqual(request);
  });

  it("rejects movement with the wrong destination field", () => {
    expectGrowthError(
      () => parseGrowthOrganizationRequest({
        operationId: "operation-123",
        operationType: "organization.moveCategory",
        payload: {
          ...versionedPayload,
          categoryId: "wrong-parent-kind",
        },
      }),
      "VALIDATION_FAILED",
    );
  });

  it("rejects an invalid creation result", () => {
    expectGrowthError(
      () => parseGrowthOrganizationResult(
        "organization.createDomain",
        {
          entityId: "domain-123",
          version: 1,
          changed: false,
        },
      ),
      "INTEGRITY_ERROR",
    );
  });
});

/* =========================================================
   Compile-time registry contracts
========================================================= */

describe("Growth organization registry type contracts", () => {
  it("contains exactly the supported operation keys", () => {
    expectTypeOf<
      keyof GrowthOrganizationRegistry
    >().toEqualTypeOf<GrowthOrganizationOperation>();
  });

  it("implements the complete mapped registry contract", () => {
    expectTypeOf<GrowthOrganizationRegistry>()
      .toExtend<GrowthOrganizationOperationRegistry>();
  });

  it("preserves operation-specific registry identity", () => {
    expectTypeOf<
      GrowthOrganizationRegistryEntry<
        "organization.createDomain"
      >["operationType"]
    >().toEqualTypeOf<"organization.createDomain">();
  });

  it("preserves the concrete payload schema", () => {
    expectTypeOf<
      GrowthOrganizationPayloadSchemaFor<
        "organization.moveCategory"
      >
    >().toEqualTypeOf<
      typeof payloads.growthMoveCategoryPayloadSchema
    >();
  });

  it("preserves the concrete request schema", () => {
    expectTypeOf<
      GrowthOrganizationRequestSchemaFor<
        "organization.archiveTag"
      >
    >().toEqualTypeOf<
      typeof requests.growthArchiveTagRequestSchema
    >();
  });

  it("preserves the concrete result schema", () => {
    expectTypeOf<
      GrowthOrganizationResultSchemaFor<
        "organization.createTag"
      >
    >().toEqualTypeOf<
      typeof results.growthCreateTagResultSchema
    >();
  });

  it("preserves the operation-specific payload type", () => {
    expectTypeOf<
      GrowthOrganizationPayloadFor<
        "organization.moveCategory"
      >
    >().toEqualTypeOf<
      z.output<typeof payloads.growthMoveCategoryPayloadSchema>
    >();
  });

  it("preserves the operation-specific request type", () => {
    expectTypeOf<
      GrowthOrganizationRequestFor<
        "organization.restoreTag"
      >
    >().toEqualTypeOf<
      requests.GrowthRestoreTagRequest
    >();
  });

  it("preserves the creation result type", () => {
    expectTypeOf<
      GrowthOrganizationResultFor<
        "organization.createDomain"
      >
    >().toEqualTypeOf<
      GrowthOrganizationCreationResult
    >();
  });

  it("preserves the existing entity result type", () => {
    expectTypeOf<
      GrowthOrganizationResultFor<
        "organization.updateDomain"
      >
    >().toEqualTypeOf<
      GrowthOrganizationMutationResult
    >();
  });

  it("preserves typed optional lookup inference", () => {
    const definition =
      findGrowthOrganizationOperation(
        "organization.createDomain",
      );

    expectTypeOf(definition).toEqualTypeOf<
      GrowthOrganizationRegistryEntry<
        "organization.createDomain"
      >
    >();
  });

  it("preserves typed required lookup inference", () => {
    const definition =
      getGrowthOrganizationOperation(
        "organization.moveCategory",
      );

    expectTypeOf(definition).toEqualTypeOf<
      GrowthOrganizationRegistryEntry<
        "organization.moveCategory"
      >
    >();
  });

  it("preserves typed payload parser inference", () => {
    const parsed =
      parseGrowthOrganizationPayload(
        "organization.moveCategory",
        {
          ...versionedPayload,
          domainId: "destination-domain",
        },
      );

    expectTypeOf(parsed).toEqualTypeOf<
      GrowthOrganizationPayloadFor<
        "organization.moveCategory"
      >
    >();
  });

  it("preserves typed request parser inference", () => {
    const parsed =
      parseGrowthOrganizationRequestFor(
        "organization.createDomain",
        {
          operationId: "operation-123",
          operationType: "organization.createDomain",
          payload: creationPayload,
        },
      );

    expectTypeOf(parsed).toEqualTypeOf<
      requests.GrowthCreateDomainRequest
    >();
  });

  it("preserves the dynamic request union", () => {
    expectTypeOf<
      ReturnType<typeof parseGrowthOrganizationRequest>
    >().toEqualTypeOf<GrowthOrganizationRequest>();
  });

  it("preserves literal creation result invariants", () => {
    const parsed =
      parseGrowthOrganizationResult(
        "organization.createDomain",
        creationResult,
      );

    expectTypeOf(parsed.version).toEqualTypeOf<1>();
    expectTypeOf(parsed.changed).toEqualTypeOf<true>();
  });

  it("preserves existing entity result inference", () => {
    const parsed =
      parseGrowthOrganizationResult(
        "organization.updateDomain",
        mutationResult,
      );

    expectTypeOf(parsed.version).toEqualTypeOf<number>();
    expectTypeOf(parsed.changed).toEqualTypeOf<boolean>();
  });

  it("narrows unknown registry operation names", () => {
    const candidate: unknown =
      "organization.createDomain";

    if (hasGrowthOrganizationOperation(candidate)) {
      expectTypeOf(candidate)
        .toEqualTypeOf<GrowthOrganizationOperation>();
    } else {
      throw new Error("Expected registered operation.");
    }
  });
});
