import {
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from "vitest";

import {
  GROWTH_ORGANIZATION_OPERATIONS,
} from "@/types/growth/organizationOperations";

import type {
  GrowthOrganizationRequest,
  GrowthMoveCategoryRequest,
} from "@/lib/validation/growth/organizationRequests";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthRequestFingerprintSchema,
} from "@/lib/validation/growth/receipts";

import {
  prepareGrowthOrganizationRequest,
} from "./organizationRequests";

import type {
  GrowthPreparedOrganizationRequest,
} from "./organizationRequests";

import * as fingerprinting from "./requestFingerprint";

/* =========================================================
   Independent operation fixtures
========================================================= */

const operationId = "operation-123";

const creationPayload = {
  name: "Software Development",
  order: 0,
};

const versionedPayload = {
  entityId: "entity-123",
  expectedVersion: 4,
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

const cases = [
  {
    operationType: "organization.createDomain",
    payload: creationPayload,
  },
  {
    operationType: "organization.createCategory",
    payload: {
      ...creationPayload,
      domainId: "domain-123",
    },
  },
  {
    operationType: "organization.createSubcategory",
    payload: {
      ...creationPayload,
      categoryId: "category-123",
    },
  },
  {
    operationType: "organization.createTag",
    payload: {
      name: "TypeScript",
    },
  },
  {
    operationType: "organization.updateDomain",
    payload: updatePayload,
  },
  {
    operationType: "organization.updateCategory",
    payload: updatePayload,
  },
  {
    operationType: "organization.updateSubcategory",
    payload: updatePayload,
  },
  {
    operationType: "organization.updateTag",
    payload: updatePayload,
  },
  {
    operationType: "organization.moveCategory",
    payload: {
      ...versionedPayload,
      domainId: "destination-domain",
    },
  },
  {
    operationType: "organization.moveSubcategory",
    payload: {
      ...versionedPayload,
      categoryId: "destination-category",
    },
  },
  {
    operationType: "organization.archiveDomain",
    payload: versionedPayload,
  },
  {
    operationType: "organization.archiveCategory",
    payload: versionedPayload,
  },
  {
    operationType: "organization.archiveSubcategory",
    payload: versionedPayload,
  },
  {
    operationType: "organization.archiveTag",
    payload: versionedPayload,
  },
  {
    operationType: "organization.restoreDomain",
    payload: versionedPayload,
  },
  {
    operationType: "organization.restoreCategory",
    payload: versionedPayload,
  },
  {
    operationType: "organization.restoreSubcategory",
    payload: versionedPayload,
  },
  {
    operationType: "organization.restoreTag",
    payload: versionedPayload,
  },
  {
    operationType: "organization.reorderDomain",
    payload: reorderPayload,
  },
  {
    operationType: "organization.reorderCategory",
    payload: reorderPayload,
  },
  {
    operationType: "organization.reorderSubcategory",
    payload: reorderPayload,
  },
] as const;

const createRequest = {
  operationId,
  operationType: "organization.createDomain",
  payload: creationPayload,
};

const updateRequest = {
  operationId,
  operationType: "organization.updateDomain",
  payload: updatePayload,
};

function fingerprint(value: unknown): string {
  return prepareGrowthOrganizationRequest(value)
    .requestFingerprint;
}

function expectValidationError(value: unknown): void {
  expect(
    () => prepareGrowthOrganizationRequest(value),
  ).toThrow(GrowthDomainError);

  expect(
    () => prepareGrowthOrganizationRequest(value),
  ).toThrow(
    expect.objectContaining({
      code: "VALIDATION_FAILED",
    }),
  );
}

/* =========================================================
   Operation coverage
========================================================= */

describe("Growth organization preparation inventory", () => {
  it("covers exactly all registered organization operations", () => {
    expect(cases).toHaveLength(21);

    expect(
      cases.map(({ operationType }) => operationType).sort(),
    ).toEqual(
      [...GROWTH_ORGANIZATION_OPERATIONS].sort(),
    );
  });

  it("produces distinct fingerprints for all operation fixtures", () => {
    const fingerprints = cases.map((entry) =>
      fingerprint({
        operationId,
        ...entry,
      }),
    );

    expect(new Set(fingerprints).size).toBe(21);
  });
});

/* =========================================================
   Complete operation preparation
========================================================= */

describe.each(cases)(
  "Growth $operationType preparation",
  ({ operationType, payload }) => {
    const request = {
      operationId,
      operationType,
      payload,
    };

    it("returns the validated request", () => {
      expect(
        prepareGrowthOrganizationRequest(request).request,
      ).toEqual(request);
    });

    it("returns exactly the prepared request fields", () => {
      expect(
        Object.keys(
          prepareGrowthOrganizationRequest(request),
        ).sort(),
      ).toEqual([
        "request",
        "requestFingerprint",
      ]);
    });

    it("returns a valid SHA-256 fingerprint", () => {
      const result = fingerprint(request);

      expect(result).toMatch(/^[a-f0-9]{64}$/);

      expect(
        growthRequestFingerprintSchema.safeParse(result)
          .success,
      ).toBe(true);
    });

    it("uses the shared fingerprinting implementation", () => {
      expect(fingerprint(request)).toBe(
        fingerprinting.createGrowthRequestFingerprint(
          operationType,
          payload,
        ),
      );
    });

    it("produces deterministic prepared output", () => {
      expect(
        prepareGrowthOrganizationRequest(request),
      ).toEqual(
        prepareGrowthOrganizationRequest(
          structuredClone(request),
        ),
      );
    });

    it("excludes the operation identifier from the fingerprint", () => {
      const first =
        prepareGrowthOrganizationRequest(request);

      const second =
        prepareGrowthOrganizationRequest({
          ...request,
          operationId: "operation-456",
        });

      expect(second.request.operationId)
        .toBe("operation-456");

      expect(second.requestFingerprint)
        .toBe(first.requestFingerprint);
    });

    it("accepts its previously prepared request", () => {
      const prepared =
        prepareGrowthOrganizationRequest(request);

      expect(
        prepareGrowthOrganizationRequest(prepared.request),
      ).toEqual(prepared);
    });

    it("does not mutate the supplied request", () => {
      const candidate = structuredClone(request);
      const original = structuredClone(candidate);

      prepareGrowthOrganizationRequest(candidate);

      expect(candidate).toEqual(original);
    });

    it("returns independent request and payload objects", () => {
      const prepared =
        prepareGrowthOrganizationRequest(request);

      expect(prepared.request).not.toBe(request);

      expect(prepared.request.payload)
        .not.toBe(request.payload);
    });

    it("rejects invalid payloads", () => {
      expectValidationError({
        ...request,
        payload: {},
      });
    });

    it("rejects client-supplied ownership", () => {
      expectValidationError({
        ...request,
        userId: "another-user",
      });
    });
  },
);

/* =========================================================
   Validation and normalization
========================================================= */

describe("Growth organization preparation normalization", () => {
  it("fingerprints normalized creation fields", () => {
    const normalized = {
      ...createRequest,
      payload: {
        ...creationPayload,
        description: "Learning new skills",
      },
    };

    const candidate = {
      ...createRequest,
      payload: {
        name: "  Software Development  ",
        description: "  Learning new skills  ",
        order: 0,
      },
    };

    const prepared =
      prepareGrowthOrganizationRequest(candidate);

    expect(prepared.request).toEqual(normalized);

    expect(prepared.requestFingerprint)
      .toBe(fingerprint(normalized));
  });

  it("fingerprints normalized update fields", () => {
    expect(
      fingerprint({
        ...updateRequest,
        payload: {
          ...versionedPayload,
          changes: {
            name: "  Updated Name  ",
          },
        },
      }),
    ).toBe(fingerprint(updateRequest));
  });

  it("fingerprints normalized tag names", () => {
    const request = {
      operationId,
      operationType: "organization.createTag",
      payload: {
        name: "TypeScript",
      },
    };

    expect(
      fingerprint({
        ...request,
        payload: {
          name: "  TypeScript  ",
        },
      }),
    ).toBe(fingerprint(request));
  });

  it("ignores envelope and payload property ordering", () => {
    expect(
      fingerprint({
        payload: {
          order: 0,
          name: "Software Development",
        },
        operationType: "organization.createDomain",
        operationId,
      }),
    ).toBe(fingerprint(createRequest));
  });

  it("ignores nested change property ordering", () => {
    const first = {
      ...updateRequest,
      payload: {
        ...versionedPayload,
        changes: {
          name: "Updated Name",
          description: null,
        },
      },
    };

    const second = {
      ...updateRequest,
      payload: {
        ...versionedPayload,
        changes: {
          description: null,
          name: "Updated Name",
        },
      },
    };

    expect(fingerprint(first)).toBe(fingerprint(second));
  });

  it("treats omitted and undefined creation fields equivalently", () => {
    expect(
      fingerprint({
        ...createRequest,
        payload: {
          ...creationPayload,
          description: undefined,
          color: undefined,
          icon: undefined,
        },
      }),
    ).toBe(fingerprint(createRequest));
  });

  it("treats omitted and undefined update fields equivalently", () => {
    expect(
      fingerprint({
        ...updateRequest,
        payload: {
          ...versionedPayload,
          changes: {
            name: "Updated Name",
            description: undefined,
            color: undefined,
            icon: undefined,
          },
        },
      }),
    ).toBe(fingerprint(updateRequest));
  });

  it("distinguishes intentional removal from omission", () => {
    const candidate = {
      ...updateRequest,
      payload: {
        ...versionedPayload,
        changes: {
          name: "Updated Name",
          description: null,
        },
      },
    };

    expect(
      prepareGrowthOrganizationRequest(candidate).request,
    ).toEqual(candidate);

    expect(fingerprint(candidate))
      .not.toBe(fingerprint(updateRequest));
  });

  it("distinguishes intentional removal from replacement", () => {
    const removal = {
      ...updateRequest,
      payload: {
        ...versionedPayload,
        changes: {
          description: null,
        },
      },
    };

    const replacement = {
      ...updateRequest,
      payload: {
        ...versionedPayload,
        changes: {
          description: "New description",
        },
      },
    };

    expect(fingerprint(removal))
      .not.toBe(fingerprint(replacement));
  });
});

/* =========================================================
   Meaningful mutation distinctions
========================================================= */

describe("Growth organization fingerprint distinctions", () => {
  it("distinguishes operation types with identical payloads", () => {
    const archive = {
      operationId,
      operationType: "organization.archiveDomain",
      payload: versionedPayload,
    };

    expect(fingerprint(archive)).not.toBe(
      fingerprint({
        ...archive,
        operationType: "organization.restoreDomain",
      }),
    );
  });

  it("distinguishes entity types with identical payloads", () => {
    expect(fingerprint(updateRequest)).not.toBe(
      fingerprint({
        ...updateRequest,
        operationType: "organization.updateCategory",
      }),
    );
  });

  it("distinguishes changed entity identifiers", () => {
    expect(fingerprint(updateRequest)).not.toBe(
      fingerprint({
        ...updateRequest,
        payload: {
          ...updatePayload,
          entityId: "entity-456",
        },
      }),
    );
  });

  it("distinguishes changed expected versions", () => {
    expect(fingerprint(updateRequest)).not.toBe(
      fingerprint({
        ...updateRequest,
        payload: {
          ...updatePayload,
          expectedVersion: 5,
        },
      }),
    );
  });

  it("distinguishes changed creation names", () => {
    expect(fingerprint(createRequest)).not.toBe(
      fingerprint({
        ...createRequest,
        payload: {
          ...creationPayload,
          name: "Personal Development",
        },
      }),
    );
  });

  it("distinguishes changed update values", () => {
    expect(fingerprint(updateRequest)).not.toBe(
      fingerprint({
        ...updateRequest,
        payload: {
          ...versionedPayload,
          changes: {
            name: "Another Name",
          },
        },
      }),
    );
  });

  it("distinguishes changed creation parents", () => {
    const request = {
      operationId,
      operationType: "organization.createCategory",
      payload: {
        ...creationPayload,
        domainId: "domain-123",
      },
    };

    expect(fingerprint(request)).not.toBe(
      fingerprint({
        ...request,
        payload: {
          ...request.payload,
          domainId: "domain-456",
        },
      }),
    );
  });

  it("distinguishes changed movement destinations", () => {
    const request = {
      operationId,
      operationType: "organization.moveCategory",
      payload: {
        ...versionedPayload,
        domainId: "domain-123",
      },
    };

    expect(fingerprint(request)).not.toBe(
      fingerprint({
        ...request,
        payload: {
          ...request.payload,
          domainId: "domain-456",
        },
      }),
    );
  });

  it("distinguishes changed reorder values", () => {
    const request = {
      operationId,
      operationType: "organization.reorderDomain",
      payload: {
        ...versionedPayload,
        order: 0,
      },
    };

    expect(fingerprint(request)).not.toBe(
      fingerprint({
        ...request,
        payload: {
          ...request.payload,
          order: 10,
        },
      }),
    );
  });
});

/* =========================================================
   Preparation boundary protection
========================================================= */

describe("Growth organization preparation boundaries", () => {
  it.each([
    null,
    undefined,
    "",
    123,
    true,
    [],
    {},
  ])("rejects invalid request roots %j", (value) => {
    expectValidationError(value);
  });

  it.each([
    "organization.deleteDomain",
    "organization.moveTag",
    "organization.reorderTag",
    "skill.create",
    "constructor",
    "__proto__",
  ])("rejects unsupported operation %s", (operationType) => {
    expectValidationError({
      ...createRequest,
      operationType,
    });
  });

  it.each([
    "",
    " ",
    "operation/child",
    null,
    undefined,
    123,
  ])("rejects invalid operation identifiers %j", (invalidId) => {
    expectValidationError({
      ...createRequest,
      operationId: invalidId,
    });
  });

  it.each([
    "userId",
    "ownerId",
    "requestFingerprint",
    "result",
    "completedAt",
  ])("rejects injected envelope field %s", (field) => {
    expectValidationError({
      ...createRequest,
      [field]: "injected-value",
    });
  });

  it("rejects empty update changes", () => {
    expectValidationError({
      ...updateRequest,
      payload: {
        ...versionedPayload,
        changes: {},
      },
    });
  });

  it("rejects undefined-only update changes", () => {
    expectValidationError({
      ...updateRequest,
      payload: {
        ...versionedPayload,
        changes: {
          description: undefined,
        },
      },
    });
  });

  it("rejects invalid requests before fingerprinting", () => {
    const spy = vi.spyOn(
      fingerprinting,
      "createGrowthRequestFingerprint",
    );

    try {
      expectValidationError({
        ...createRequest,
        payload: {},
      });

      expectValidationError({
        ...createRequest,
        operationType: "organization.deleteDomain",
      });

      expectValidationError({
        ...createRequest,
        userId: "another-user",
      });

      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("passes only validated operation and payload to fingerprinting", () => {
    const spy = vi.spyOn(
      fingerprinting,
      "createGrowthRequestFingerprint",
    );

    try {
      prepareGrowthOrganizationRequest({
        ...createRequest,
        payload: {
          name: "  Software Development  ",
          order: 0,
        },
      });

      expect(spy).toHaveBeenCalledTimes(1);

      expect(spy).toHaveBeenCalledWith(
        "organization.createDomain",
        creationPayload,
      );
    } finally {
      spy.mockRestore();
    }
  });
});

/* =========================================================
   Input independence
========================================================= */

describe("Growth organization preparation immutability", () => {
  it("accepts deeply frozen update requests", () => {
    const candidate = Object.freeze({
      ...updateRequest,
      payload: Object.freeze({
        ...versionedPayload,
        changes: Object.freeze({
          name: "Updated Name",
          description: null,
        }),
      }),
    });

    expect(
      prepareGrowthOrganizationRequest(candidate).request,
    ).toEqual(candidate);
  });

  it("does not normalize fields in the original input", () => {
    const candidate = {
      ...createRequest,
      payload: {
        name: "  Software Development  ",
        order: 0,
      },
    };

    const original = structuredClone(candidate);

    prepareGrowthOrganizationRequest(candidate);

    expect(candidate).toEqual(original);
  });

  it("isolates prepared nested changes from later input mutation", () => {
    const candidate = structuredClone(updateRequest);

    const prepared =
      prepareGrowthOrganizationRequest(candidate);

    const original = structuredClone(prepared.request);

    candidate.payload.changes.name = "Changed Later";

    expect(prepared.request).toEqual(original);
  });

  it("preserves the original fingerprint after input mutation", () => {
    const candidate = structuredClone(createRequest);

    const prepared =
      prepareGrowthOrganizationRequest(candidate);

    const originalFingerprint =
      prepared.requestFingerprint;

    candidate.payload.name = "Changed Later";

    expect(prepared.requestFingerprint)
      .toBe(originalFingerprint);

    expect(fingerprint(prepared.request))
      .toBe(originalFingerprint);

    expect(fingerprint(candidate))
      .not.toBe(originalFingerprint);
  });
});

/* =========================================================
   Compile-time contracts
========================================================= */

describe("Growth prepared organization request contracts", () => {
  it("returns the declared prepared request type", () => {
    expectTypeOf<
      ReturnType<typeof prepareGrowthOrganizationRequest>
    >().toEqualTypeOf<GrowthPreparedOrganizationRequest>();
  });

  it("preserves the complete discriminated request union", () => {
    expectTypeOf<
      GrowthPreparedOrganizationRequest["request"]
    >().toEqualTypeOf<GrowthOrganizationRequest>();
  });

  it("preserves the fingerprint string type", () => {
    expectTypeOf<
      GrowthPreparedOrganizationRequest["requestFingerprint"]
    >().toEqualTypeOf<string>();
  });

  it("preserves operation-specific request narrowing", () => {
    const prepared =
      prepareGrowthOrganizationRequest({
        operationId,
        operationType: "organization.moveCategory",
        payload: {
          ...versionedPayload,
          domainId: "destination-domain",
        },
      });

    if (
      prepared.request.operationType ===
      "organization.moveCategory"
    ) {
      expectTypeOf(prepared.request)
        .toEqualTypeOf<GrowthMoveCategoryRequest>();

      expectTypeOf(prepared.request.payload.domainId)
        .toEqualTypeOf<string>();
    } else {
      throw new Error("Expected category movement request.");
    }
  });
});
