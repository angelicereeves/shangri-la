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
  GrowthOrganizationCreateOperation,
  GrowthOrganizationVersionedOperation,
  GrowthOrganizationLifecycleOperation,
} from "@/types/growth/organizationOperations";

import type {
  GrowthMutationRequest,
  GrowthVersionedMutationPayload,
} from "@/types/growth/operations";

import * as requests from "./organizationRequests";

import type {
  GrowthOrganizationRequest,
  GrowthOrganizationCreateRequest,
  GrowthOrganizationUpdateRequest,
  GrowthOrganizationMoveRequest,
  GrowthOrganizationArchiveRequest,
  GrowthOrganizationRestoreRequest,
  GrowthOrganizationReorderRequest,
  GrowthOrganizationLifecycleRequest,
  GrowthOrganizationVersionedRequest,
} from "./organizationRequests";

/* =========================================================
   Shared fixtures
========================================================= */

const operationId = "operation-123";

const versionedPayload = {
  entityId: "entity-123",
  expectedVersion: 4,
};

const organizationCreationPayload = {
  name: "Software Development",
  description: "Professional development",
  color: "#10B981",
  icon: "code",
  order: 0,
};

const tagCreationPayload = {
  name: "TypeScript",
  description: "Programming language",
  color: "#3178C6",
};

const updatePayload = {
  ...versionedPayload,
  changes: {
    name: "Updated Name",
    description: null,
  },
};

/* =========================================================
   Complete operation fixture inventory
========================================================= */

const cases = [
  {
    operation: "organization.createDomain",
    schema: requests.growthCreateDomainRequestSchema,
    payload: organizationCreationPayload,
  },
  {
    operation: "organization.createCategory",
    schema: requests.growthCreateCategoryRequestSchema,
    payload: {
      ...organizationCreationPayload,
      domainId: "domain-123",
    },
  },
  {
    operation: "organization.createSubcategory",
    schema: requests.growthCreateSubcategoryRequestSchema,
    payload: {
      ...organizationCreationPayload,
      categoryId: "category-123",
    },
  },
  {
    operation: "organization.createTag",
    schema: requests.growthCreateTagRequestSchema,
    payload: tagCreationPayload,
  },
  {
    operation: "organization.updateDomain",
    schema: requests.growthUpdateDomainRequestSchema,
    payload: updatePayload,
  },
  {
    operation: "organization.updateCategory",
    schema: requests.growthUpdateCategoryRequestSchema,
    payload: updatePayload,
  },
  {
    operation: "organization.updateSubcategory",
    schema: requests.growthUpdateSubcategoryRequestSchema,
    payload: updatePayload,
  },
  {
    operation: "organization.updateTag",
    schema: requests.growthUpdateTagRequestSchema,
    payload: updatePayload,
  },
  {
    operation: "organization.moveCategory",
    schema: requests.growthMoveCategoryRequestSchema,
    payload: {
      ...versionedPayload,
      domainId: "destination-domain",
    },
  },
  {
    operation: "organization.moveSubcategory",
    schema: requests.growthMoveSubcategoryRequestSchema,
    payload: {
      ...versionedPayload,
      categoryId: "destination-category",
    },
  },
  {
    operation: "organization.archiveDomain",
    schema: requests.growthArchiveDomainRequestSchema,
    payload: versionedPayload,
  },
  {
    operation: "organization.archiveCategory",
    schema: requests.growthArchiveCategoryRequestSchema,
    payload: versionedPayload,
  },
  {
    operation: "organization.archiveSubcategory",
    schema: requests.growthArchiveSubcategoryRequestSchema,
    payload: versionedPayload,
  },
  {
    operation: "organization.archiveTag",
    schema: requests.growthArchiveTagRequestSchema,
    payload: versionedPayload,
  },
  {
    operation: "organization.restoreDomain",
    schema: requests.growthRestoreDomainRequestSchema,
    payload: versionedPayload,
  },
  {
    operation: "organization.restoreCategory",
    schema: requests.growthRestoreCategoryRequestSchema,
    payload: versionedPayload,
  },
  {
    operation: "organization.restoreSubcategory",
    schema: requests.growthRestoreSubcategoryRequestSchema,
    payload: versionedPayload,
  },
  {
    operation: "organization.restoreTag",
    schema: requests.growthRestoreTagRequestSchema,
    payload: versionedPayload,
  },
  {
    operation: "organization.reorderDomain",
    schema: requests.growthReorderDomainRequestSchema,
    payload: {
      ...versionedPayload,
      order: 10,
    },
  },
  {
    operation: "organization.reorderCategory",
    schema: requests.growthReorderCategoryRequestSchema,
    payload: {
      ...versionedPayload,
      order: 10,
    },
  },
  {
    operation: "organization.reorderSubcategory",
    schema: requests.growthReorderSubcategoryRequestSchema,
    payload: {
      ...versionedPayload,
      order: 10,
    },
  },
] as const;

/* =========================================================
   Request inventory integrity
========================================================= */

describe("Growth organization request inventory", () => {
  it("defines exactly 21 request fixtures", () => {
    expect(cases).toHaveLength(21);
  });

  it("contains no duplicate operation names", () => {
    expect(
      new Set(cases.map(({ operation }) => operation)).size,
    ).toBe(21);
  });

  it("covers every supported organization operation", () => {
    expect(
      cases.map(({ operation }) => operation).sort(),
    ).toEqual(
      [...GROWTH_ORGANIZATION_OPERATIONS].sort(),
    );
  });

  it("defines a distinct request schema for each operation", () => {
    expect(
      new Set(cases.map(({ schema }) => schema)).size,
    ).toBe(21);
  });
});

/* =========================================================
   Complete request validation
========================================================= */

describe.each(cases)(
  "Growth $operation request",
  ({ operation, schema, payload }) => {
    const validRequest = {
      operationId,
      operationType: operation,
      payload,
    };

    it("accepts its intended operation and payload", () => {
      expect(schema.parse(validRequest))
        .toEqual(validRequest);
    });

    it("preserves the exact operation identity", () => {
      expect(
        schema.parse(validRequest).operationType,
      ).toBe(operation);
    });

    it("preserves the operation identifier", () => {
      expect(
        schema.parse(validRequest).operationId,
      ).toBe(operationId);
    });

    it("preserves exactly the supported envelope fields", () => {
      expect(
        Object.keys(schema.parse(validRequest)).sort(),
      ).toEqual([
        "operationId",
        "operationType",
        "payload",
      ]);
    });

    it.each([
      "operationId",
      "operationType",
      "payload",
    ])("requires envelope field %s", (field) => {
      const candidate: Record<string, unknown> = {
        ...validRequest,
      };

      delete candidate[field];

      expect(schema.safeParse(candidate).success)
        .toBe(false);
    });

    it.each([
      null,
      undefined,
      "",
      123,
      true,
      [],
      {},
    ])("rejects invalid request root %j", (candidate) => {
      expect(schema.safeParse(candidate).success)
        .toBe(false);
    });

    it.each([
      "",
      " ",
      ".",
      "..",
      "operation/child",
      " operation",
      "operation ",
      "__reserved__",
      "operation\nchild",
      "operation\u0000child",
      "a".repeat(151),
      null,
      undefined,
      123,
      true,
      {},
      [],
    ])("rejects invalid operation ID %j", (invalidId) => {
      expect(
        schema.safeParse({
          ...validRequest,
          operationId: invalidId,
        }).success,
      ).toBe(false);
    });

    it("accepts a maximum-length operation identifier", () => {
      const maximumId = "a".repeat(150);

      expect(
        schema.parse({
          ...validRequest,
          operationId: maximumId,
        }).operationId,
      ).toBe(maximumId);
    });

    it.each([
      "userId",
      "ownerId",
      "entityId",
      "expectedVersion",
      "schemaVersion",
      "requestFingerprint",
      "createdAt",
      "updatedAt",
      "completedAt",
      "result",
      "success",
      "data",
      "error",
      "unexpected",
    ])("rejects additional envelope field %s", (field) => {
      expect(
        schema.safeParse({
          ...validRequest,
          [field]: "injected-value",
        }).success,
      ).toBe(false);
    });

    it.each([
      null,
      undefined,
      "",
      123,
      true,
      [],
      {},
    ])("rejects invalid payload %j", (invalidPayload) => {
      expect(
        schema.safeParse({
          ...validRequest,
          payload: invalidPayload,
        }).success,
      ).toBe(false);
    });

    it.each([
      "userId",
      "ownerId",
      "schemaVersion",
      "version",
      "createdAt",
      "updatedAt",
      "archivedAt",
      "normalizedName",
      "operationId",
      "operationType",
      "requestFingerprint",
      "unexpected",
    ])("rejects injected payload field %s", (field) => {
      expect(
        schema.safeParse({
          ...validRequest,
          payload: {
            ...payload,
            [field]: "injected-value",
          },
        }).success,
      ).toBe(false);
    });

    it("rejects every other registered operation name", () => {
      for (const other of GROWTH_ORGANIZATION_OPERATIONS) {
        if (other === operation) {
          continue;
        }

        expect(
          schema.safeParse({
            ...validRequest,
            operationType: other,
          }).success,
          `${operation} must reject ${other}`,
        ).toBe(false);
      }
    });

    it.each([
      "organization.deleteDomain",
      "organization.moveTag",
      "organization.reorderTag",
      "skill.create",
      "organization.domain.create",
      "constructor",
      "__proto__",
      "",
      null,
      undefined,
      123,
      {},
    ])("rejects unsupported operation name %j", (other) => {
      expect(
        schema.safeParse({
          ...validRequest,
          operationType: other,
        }).success,
      ).toBe(false);
    });

    it("does not mutate the supplied request", () => {
      const candidate = structuredClone(validRequest);
      const original = structuredClone(candidate);

      schema.parse(candidate);

      expect(candidate).toEqual(original);
    });

    it("accepts frozen request and payload objects", () => {
      const candidate = Object.freeze({
        ...validRequest,
        payload: Object.freeze({
          ...payload,
        }),
      });

      expect(schema.parse(candidate))
        .toEqual(validRequest);
    });

    it("returns an independent parsed request", () => {
      const parsed = schema.parse(validRequest);

      expect(parsed).not.toBe(validRequest);
      expect(parsed.payload).not.toBe(payload);
    });

    it("produces deterministic output", () => {
      expect(schema.parse(validRequest))
        .toEqual(schema.parse(validRequest));
    });

    it("accepts its previously parsed output", () => {
      const parsed = schema.parse(validRequest);

      expect(schema.parse(parsed)).toEqual(parsed);
    });
  },
);

/* =========================================================
   Nested payload validation
========================================================= */

describe("Growth organization nested request validation", () => {
  it("normalizes creation names through the request envelope", () => {
    const result =
      requests.growthCreateDomainRequestSchema.parse({
        operationId,
        operationType: "organization.createDomain",
        payload: {
          name: "  Software Development  ",
          order: 0,
        },
      });

    expect(result.payload.name)
      .toBe("Software Development");
  });

  it("normalizes tag names through the request envelope", () => {
    const result =
      requests.growthCreateTagRequestSchema.parse({
        operationId,
        operationType: "organization.createTag",
        payload: {
          name: "  TypeScript  ",
        },
      });

    expect(result.payload.name).toBe("TypeScript");
  });

  it("preserves explicit optional-field removal", () => {
    const result =
      requests.growthUpdateDomainRequestSchema.parse({
        operationId,
        operationType: "organization.updateDomain",
        payload: {
          ...versionedPayload,
          changes: {
            description: null,
            color: null,
            icon: null,
          },
        },
      });

    expect(result.payload.changes).toEqual({
      description: null,
      color: null,
      icon: null,
    });
  });

  it("rejects empty update changes", () => {
    expect(
      requests.growthUpdateDomainRequestSchema.safeParse({
        operationId,
        operationType: "organization.updateDomain",
        payload: {
          ...versionedPayload,
          changes: {},
        },
      }).success,
    ).toBe(false);
  });

  it("rejects undefined-only update changes", () => {
    expect(
      requests.growthUpdateDomainRequestSchema.safeParse({
        operationId,
        operationType: "organization.updateDomain",
        payload: {
          ...versionedPayload,
          changes: {
            name: undefined,
          },
        },
      }).success,
    ).toBe(false);
  });

  it("rejects server metadata inside nested changes", () => {
    expect(
      requests.growthUpdateDomainRequestSchema.safeParse({
        operationId,
        operationType: "organization.updateDomain",
        payload: {
          ...versionedPayload,
          changes: {
            name: "Updated Name",
            version: 10,
          },
        },
      }).success,
    ).toBe(false);
  });

  it("rejects tag icon changes", () => {
    expect(
      requests.growthUpdateTagRequestSchema.safeParse({
        operationId,
        operationType: "organization.updateTag",
        payload: {
          ...versionedPayload,
          changes: {
            icon: "code",
          },
        },
      }).success,
    ).toBe(false);
  });

  it("rejects category creation without a parent", () => {
    expect(
      requests.growthCreateCategoryRequestSchema.safeParse({
        operationId,
        operationType: "organization.createCategory",
        payload: organizationCreationPayload,
      }).success,
    ).toBe(false);
  });

  it("rejects subcategory creation without a parent", () => {
    expect(
      requests.growthCreateSubcategoryRequestSchema.safeParse({
        operationId,
        operationType: "organization.createSubcategory",
        payload: organizationCreationPayload,
      }).success,
    ).toBe(false);
  });

  it("rejects direct category self-parent movement", () => {
    expect(
      requests.growthMoveCategoryRequestSchema.safeParse({
        operationId,
        operationType: "organization.moveCategory",
        payload: {
          ...versionedPayload,
          domainId: versionedPayload.entityId,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects direct subcategory self-parent movement", () => {
    expect(
      requests.growthMoveSubcategoryRequestSchema.safeParse({
        operationId,
        operationType: "organization.moveSubcategory",
        payload: {
          ...versionedPayload,
          categoryId: versionedPayload.entityId,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects a client-generated archival timestamp", () => {
    expect(
      requests.growthArchiveDomainRequestSchema.safeParse({
        operationId,
        operationType: "organization.archiveDomain",
        payload: {
          ...versionedPayload,
          archivedAt: "2026-12-11T09:00:00.000Z",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects negative reorder values", () => {
    expect(
      requests.growthReorderDomainRequestSchema.safeParse({
        operationId,
        operationType: "organization.reorderDomain",
        payload: {
          ...versionedPayload,
          order: -1,
        },
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Concurrency boundary validation
========================================================= */

describe("Growth organization request concurrency boundaries", () => {
  for (const entry of cases) {
    const { operation, schema, payload } = entry;

    if (operation.startsWith("organization.create")) {
      it(`${operation} rejects client-generated entity IDs`, () => {
        expect(
          schema.safeParse({
            operationId,
            operationType: operation,
            payload: {
              ...payload,
              entityId: "client-generated-id",
            },
          }).success,
        ).toBe(false);
      });

      it(`${operation} rejects expected versions`, () => {
        expect(
          schema.safeParse({
            operationId,
            operationType: operation,
            payload: {
              ...payload,
              expectedVersion: 1,
            },
          }).success,
        ).toBe(false);
      });

      continue;
    }

    it(`${operation} requires an entity ID`, () => {
      const candidate: Record<string, unknown> = {
        ...payload,
      };

      delete candidate.entityId;

      expect(
        schema.safeParse({
          operationId,
          operationType: operation,
          payload: candidate,
        }).success,
      ).toBe(false);
    });

    it(`${operation} requires an expected version`, () => {
      const candidate: Record<string, unknown> = {
        ...payload,
      };

      delete candidate.expectedVersion;

      expect(
        schema.safeParse({
          operationId,
          operationType: operation,
          payload: candidate,
        }).success,
      ).toBe(false);
    });

    it(`${operation} rejects invalid expected versions`, () => {
      for (const expectedVersion of [
        0,
        -1,
        1.5,
        NaN,
        Infinity,
        Number.MAX_SAFE_INTEGER + 1,
        "4",
        null,
        undefined,
      ]) {
        expect(
          schema.safeParse({
            operationId,
            operationType: operation,
            payload: {
              ...payload,
              expectedVersion,
            },
          }).success,
        ).toBe(false);
      }
    });
  }
});

/* =========================================================
   Compile-time request contracts
========================================================= */

describe("Growth organization request type contracts", () => {
  it("covers exactly the supported operation names", () => {
    expectTypeOf<
      GrowthOrganizationRequest["operationType"]
    >().toEqualTypeOf<GrowthOrganizationOperation>();
  });

  it("matches the union of registered request schema outputs", () => {
    type Schema = (typeof cases)[number]["schema"];

    expectTypeOf<GrowthOrganizationRequest>()
      .toEqualTypeOf<Readonly<z.output<Schema>>>();
  });

  it("extends the generic Growth request contract", () => {
    expectTypeOf<GrowthOrganizationRequest>()
      .toExtend<
        GrowthMutationRequest<
          GrowthOrganizationOperation,
          unknown
        >
      >();
  });

  it("preserves exactly three envelope fields", () => {
    expectTypeOf<
      keyof GrowthOrganizationRequest
    >().toEqualTypeOf<
      "operationId" | "operationType" | "payload"
    >();
  });

  it("matches the creation operation family", () => {
    expectTypeOf<
      GrowthOrganizationCreateRequest["operationType"]
    >().toEqualTypeOf<GrowthOrganizationCreateOperation>();
  });

  it("matches the versioned operation family", () => {
    expectTypeOf<
      GrowthOrganizationVersionedRequest["operationType"]
    >().toEqualTypeOf<GrowthOrganizationVersionedOperation>();
  });

  it("matches the lifecycle operation family", () => {
    expectTypeOf<
      GrowthOrganizationLifecycleRequest["operationType"]
    >().toEqualTypeOf<GrowthOrganizationLifecycleOperation>();
  });

  it("requires concurrency metadata on versioned requests", () => {
    expectTypeOf<
      GrowthOrganizationVersionedRequest["payload"]
    >().toExtend<GrowthVersionedMutationPayload>();
  });

  it("excludes concurrency metadata from creation requests", () => {
    expectTypeOf<
      Extract<
        keyof GrowthOrganizationCreateRequest["payload"],
        "entityId" | "expectedVersion"
      >
    >().toBeNever();
  });

  it("combines all request families", () => {
    expectTypeOf<
      | GrowthOrganizationCreateRequest
      | GrowthOrganizationUpdateRequest
      | GrowthOrganizationMoveRequest
      | GrowthOrganizationArchiveRequest
      | GrowthOrganizationRestoreRequest
      | GrowthOrganizationReorderRequest
    >().toEqualTypeOf<GrowthOrganizationRequest>();
  });

  it("keeps creation and versioned requests disjoint", () => {
    expectTypeOf<
      Extract<
        GrowthOrganizationCreateRequest,
        GrowthOrganizationVersionedRequest
      >
    >().toBeNever();
  });

  it("narrows category creation to its correct payload", () => {
    type Request = Extract<
      GrowthOrganizationRequest,
      { operationType: "organization.createCategory" }
    >;

    expectTypeOf<Request>()
      .toEqualTypeOf<requests.GrowthCreateCategoryRequest>();

    expectTypeOf<Request["payload"]["domainId"]>()
      .toEqualTypeOf<string>();
  });

  it("narrows subcategory creation to its correct payload", () => {
    type Request = Extract<
      GrowthOrganizationRequest,
      { operationType: "organization.createSubcategory" }
    >;

    expectTypeOf<Request>()
      .toEqualTypeOf<requests.GrowthCreateSubcategoryRequest>();

    expectTypeOf<Request["payload"]["categoryId"]>()
      .toEqualTypeOf<string>();
  });

  it("narrows movement requests to their correct destination", () => {
    type Request = Extract<
      GrowthOrganizationRequest,
      { operationType: "organization.moveCategory" }
    >;

    expectTypeOf<Request>()
      .toEqualTypeOf<requests.GrowthMoveCategoryRequest>();

    expectTypeOf<Request["payload"]["domainId"]>()
      .toEqualTypeOf<string>();
  });

  it("narrows reorder requests to their correct order field", () => {
    type Request = Extract<
      GrowthOrganizationRequest,
      { operationType: "organization.reorderDomain" }
    >;

    expectTypeOf<Request>()
      .toEqualTypeOf<requests.GrowthReorderDomainRequest>();

    expectTypeOf<Request["payload"]["order"]>()
      .toEqualTypeOf<number>();
  });

  it("excludes unsupported operations from the request union", () => {
    expectTypeOf<
      Extract<
        GrowthOrganizationRequest,
        {
          operationType:
            | "organization.deleteDomain"
            | "organization.moveTag"
            | "organization.reorderTag";
        }
      >
    >().toBeNever();
  });
});
