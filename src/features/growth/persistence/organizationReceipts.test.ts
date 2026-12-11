import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GrowthOrganizationOperation,
} from "@/types/growth/organizationOperations";

import {
  prepareGrowthOrganizationRequest,
  prepareGrowthOrganizationRequestFor,
  verifyGrowthPreparedOrganizationRequestFor,
} from "./organizationRequests";

import type {
  GrowthPreparedOrganizationRequest,
} from "./organizationRequests";

import {
  createGrowthOrganizationReceipt,
  createGrowthOrganizationReceiptFor,
} from "./organizationReceipts";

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
   Exhaustive organization operation fixtures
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

/* =========================================================
   Fixture utilities
========================================================= */

function createRequest(
  operationType: GrowthOrganizationOperation,
) {
  return {
    operationId: OPERATION_ID,
    operationType,
    payload: operationFixtures[operationType],
  };
}

/* =========================================================
   Fixture completeness
========================================================= */

describe("organization receipt fixture coverage", () => {
  it("covers all 21 organization operations", () => {
    expect(
      Object.keys(operationFixtures),
    ).toHaveLength(21);
  });

  it("covers all four creation operations", () => {
    expect(
      Object.keys(creationFixtures),
    ).toHaveLength(4);
  });

  it("covers all seventeen existing entity mutations", () => {
    expect(
      Object.keys(mutationFixtures),
    ).toHaveLength(17);
  });
});

/* =========================================================
   Successful creation receipts
========================================================= */

describe("successful organization creation receipts", () => {
  for (
    const operationType of Object.keys(
      creationFixtures,
    ) as Array<keyof typeof creationFixtures>
  ) {
    describe(operationType, () => {
      it("constructs a valid dynamic creation receipt", () => {
        const prepared =
          prepareGrowthOrganizationRequest(
            createRequest(operationType),
          );

        const receipt =
          createGrowthOrganizationReceipt({
            userId: USER_ID,
            prepared,
            result: creationResult,
            completedAt: COMPLETED_AT,
          });

        expect(receipt).toMatchObject({
          id: OPERATION_ID,
          userId: USER_ID,
          operationType,
          requestFingerprint:
            prepared.requestFingerprint,
          result: creationResult,
          completedAt: COMPLETED_AT,
        });

        expect(receipt.result.version).toBe(1);
        expect(receipt.result.changed).toBe(true);
      });

      it("constructs a valid typed creation receipt", () => {
        const prepared =
          prepareGrowthOrganizationRequestFor(
            operationType,
            createRequest(operationType),
          );

        const receipt =
          createGrowthOrganizationReceiptFor(
            operationType,
            {
              userId: USER_ID,
              prepared,
              result: creationResult,
              completedAt: COMPLETED_AT,
            },
          );

        expect(receipt.operationType).toBe(
          operationType,
        );

        expect(receipt.result).toEqual(
          creationResult,
        );
      });

      it("produces equivalent dynamic and typed receipts", () => {
        const prepared =
          prepareGrowthOrganizationRequestFor(
            operationType,
            createRequest(operationType),
          );

        const input = {
          userId: USER_ID,
          prepared,
          result: creationResult,
          completedAt: COMPLETED_AT,
        };

        expect(
          createGrowthOrganizationReceiptFor(
            operationType,
            input,
          ),
        ).toEqual(
          createGrowthOrganizationReceipt(input),
        );
      });
    });
  }
});

/* =========================================================
   Successful existing entity mutation receipts
========================================================= */

describe("successful organization mutation receipts", () => {
  for (
    const operationType of Object.keys(
      mutationFixtures,
    ) as Array<keyof typeof mutationFixtures>
  ) {
    describe(operationType, () => {
      it("constructs a valid changed mutation receipt", () => {
        const prepared =
          prepareGrowthOrganizationRequest(
            createRequest(operationType),
          );

        const receipt =
          createGrowthOrganizationReceipt({
            userId: USER_ID,
            prepared,
            result: changedResult,
            completedAt: COMPLETED_AT,
          });

        expect(receipt).toMatchObject({
          id: OPERATION_ID,
          userId: USER_ID,
          operationType,
          requestFingerprint:
            prepared.requestFingerprint,
          result: changedResult,
          completedAt: COMPLETED_AT,
        });

        expect(receipt.result.changed).toBe(true);

        expect(receipt.result.version).toBe(
          EXPECTED_VERSION + 1,
        );
      });

      it("constructs a valid unchanged mutation receipt", () => {
        const prepared =
          prepareGrowthOrganizationRequest(
            createRequest(operationType),
          );

        const receipt =
          createGrowthOrganizationReceipt({
            userId: USER_ID,
            prepared,
            result: unchangedResult,
            completedAt: COMPLETED_AT,
          });

        expect(receipt.result).toEqual(
          unchangedResult,
        );

        expect(receipt.result.changed).toBe(false);

        expect(receipt.result.version).toBe(
          EXPECTED_VERSION,
        );
      });

      it("constructs a valid typed changed receipt", () => {
        const prepared =
          prepareGrowthOrganizationRequestFor(
            operationType,
            createRequest(operationType),
          );

        const receipt =
          createGrowthOrganizationReceiptFor(
            operationType,
            {
              userId: USER_ID,
              prepared,
              result: changedResult,
              completedAt: COMPLETED_AT,
            },
          );

        expect(receipt.operationType).toBe(
          operationType,
        );

        expect(receipt.result).toEqual(
          changedResult,
        );
      });

      it("constructs a valid typed unchanged receipt", () => {
        const prepared =
          prepareGrowthOrganizationRequestFor(
            operationType,
            createRequest(operationType),
          );

        const receipt =
          createGrowthOrganizationReceiptFor(
            operationType,
            {
              userId: USER_ID,
              prepared,
              result: unchangedResult,
              completedAt: COMPLETED_AT,
            },
          );

        expect(receipt.operationType).toBe(
          operationType,
        );

        expect(receipt.result).toEqual(
          unchangedResult,
        );
      });

      it("produces equivalent dynamic and typed changed receipts", () => {
        const prepared =
          prepareGrowthOrganizationRequestFor(
            operationType,
            createRequest(operationType),
          );

        const input = {
          userId: USER_ID,
          prepared,
          result: changedResult,
          completedAt: COMPLETED_AT,
        };

        expect(
          createGrowthOrganizationReceiptFor(
            operationType,
            input,
          ),
        ).toEqual(
          createGrowthOrganizationReceipt(input),
        );
      });

      it("produces equivalent dynamic and typed unchanged receipts", () => {
        const prepared =
          prepareGrowthOrganizationRequestFor(
            operationType,
            createRequest(operationType),
          );

        const input = {
          userId: USER_ID,
          prepared,
          result: unchangedResult,
          completedAt: COMPLETED_AT,
        };

        expect(
          createGrowthOrganizationReceiptFor(
            operationType,
            input,
          ),
        ).toEqual(
          createGrowthOrganizationReceipt(input),
        );
      });
    });
  }
});

/* =========================================================
   Invalid receipt construction utilities
========================================================= */

function createValidCreationInput() {
  return {
    userId: USER_ID,
    prepared: prepareGrowthOrganizationRequest(
      createRequest("organization.createDomain"),
    ),
    result: creationResult,
    completedAt: COMPLETED_AT,
  };
}

function createValidMutationInput() {
  return {
    userId: USER_ID,
    prepared: prepareGrowthOrganizationRequest(
      createRequest("organization.updateDomain"),
    ),
    result: changedResult,
    completedAt: COMPLETED_AT,
  };
}

function expectReceiptIntegrityError(
  construct: () => unknown,
): void {
  expect(construct).toThrow();

  try {
    construct();
  } catch (error) {
    expect(error).toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  }
}

/* =========================================================
   Creation-specific result rejection
========================================================= */

describe("invalid organization creation results", () => {
  for (
    const operationType of Object.keys(
      creationFixtures,
    ) as Array<keyof typeof creationFixtures>
  ) {
    describe(operationType, () => {
      const invalidResults = [
        {
          label: "unchanged creation",
          result: {
            ...creationResult,
            changed: false,
          },
        },
        {
          label: "zero initial version",
          result: {
            ...creationResult,
            version: 0,
          },
        },
        {
          label: "incorrect initial version",
          result: {
            ...creationResult,
            version: 2,
          },
        },
        {
          label: "negative initial version",
          result: {
            ...creationResult,
            version: -1,
          },
        },
        {
          label: "fractional initial version",
          result: {
            ...creationResult,
            version: 1.5,
          },
        },
        {
          label: "string initial version",
          result: {
            ...creationResult,
            version: "1",
          },
        },
      ];

      for (const fixture of invalidResults) {
        it(`rejects ${fixture.label}`, () => {
          const prepared =
            prepareGrowthOrganizationRequest(
              createRequest(operationType),
            );

          expectReceiptIntegrityError(() =>
            createGrowthOrganizationReceipt({
              userId: USER_ID,
              prepared,
              result: fixture.result,
              completedAt: COMPLETED_AT,
            }),
          );
        });
      }
    });
  }
});

/* =========================================================
   Shared invalid result structures
========================================================= */

describe("invalid organization receipt result structures", () => {
  const invalidResults = [
    {
      label: "undefined result",
      result: undefined,
    },
    {
      label: "null result",
      result: null,
    },
    {
      label: "string result",
      result: "success",
    },
    {
      label: "numeric result",
      result: 1,
    },
    {
      label: "boolean result",
      result: true,
    },
    {
      label: "array result",
      result: [creationResult],
    },
    {
      label: "empty result",
      result: {},
    },
    {
      label: "missing entity identifier",
      result: {
        version: 1,
        changed: true,
      },
    },
    {
      label: "missing version",
      result: {
        entityId: ENTITY_ID,
        changed: true,
      },
    },
    {
      label: "missing changed flag",
      result: {
        entityId: ENTITY_ID,
        version: 1,
      },
    },
    {
      label: "empty entity identifier",
      result: {
        ...creationResult,
        entityId: "",
      },
    },
    {
      label: "whitespace entity identifier",
      result: {
        ...creationResult,
        entityId: "   ",
      },
    },
    {
      label: "numeric entity identifier",
      result: {
        ...creationResult,
        entityId: 123,
      },
    },
    {
      label: "null entity identifier",
      result: {
        ...creationResult,
        entityId: null,
      },
    },
    {
      label: "string changed flag",
      result: {
        ...creationResult,
        changed: "true",
      },
    },
    {
      label: "numeric changed flag",
      result: {
        ...creationResult,
        changed: 1,
      },
    },
    {
      label: "null changed flag",
      result: {
        ...creationResult,
        changed: null,
      },
    },
    {
      label: "unexpected result property",
      result: {
        ...creationResult,
        unexpected: true,
      },
    },
    {
      label: "embedded ownership metadata",
      result: {
        ...creationResult,
        userId: USER_ID,
      },
    },
    {
      label: "embedded operation metadata",
      result: {
        ...creationResult,
        operationId: OPERATION_ID,
      },
    },
  ];

  for (const fixture of invalidResults) {
    it(`rejects creation receipt with ${fixture.label}`, () => {
      expectReceiptIntegrityError(() =>
        createGrowthOrganizationReceipt({
          ...createValidCreationInput(),
          result: fixture.result,
        }),
      );
    });

    it(`rejects mutation receipt with ${fixture.label}`, () => {
      expectReceiptIntegrityError(() =>
        createGrowthOrganizationReceipt({
          ...createValidMutationInput(),
          result: fixture.result,
        }),
      );
    });
  }
});

/* =========================================================
   Invalid existing mutation versions
========================================================= */

describe("invalid organization mutation versions", () => {
  const invalidVersions = [
    {
      label: "zero",
      value: 0,
    },
    {
      label: "negative",
      value: -1,
    },
    {
      label: "fractional",
      value: 4.5,
    },
    {
      label: "NaN",
      value: Number.NaN,
    },
    {
      label: "positive infinity",
      value: Number.POSITIVE_INFINITY,
    },
    {
      label: "negative infinity",
      value: Number.NEGATIVE_INFINITY,
    },
    {
      label: "string",
      value: "5",
    },
    {
      label: "null",
      value: null,
    },
    {
      label: "boolean",
      value: true,
    },
  ];

  for (const fixture of invalidVersions) {
    it(`rejects ${fixture.label} changed mutation version`, () => {
      expectReceiptIntegrityError(() =>
        createGrowthOrganizationReceipt({
          ...createValidMutationInput(),
          result: {
            ...changedResult,
            version: fixture.value,
          },
        }),
      );
    });

    it(`rejects ${fixture.label} unchanged mutation version`, () => {
      expectReceiptIntegrityError(() =>
        createGrowthOrganizationReceipt({
          ...createValidMutationInput(),
          result: {
            ...unchangedResult,
            version: fixture.value,
          },
        }),
      );
    });
  }
});

/* =========================================================
   Invalid receipt ownership metadata
========================================================= */

describe("invalid organization receipt ownership", () => {
  const invalidUserIds = [
    "",
    "   ",
  ];

  for (const userId of invalidUserIds) {
    it(`rejects creation receipt ownership ${JSON.stringify(userId)}`, () => {
      expectReceiptIntegrityError(() =>
        createGrowthOrganizationReceipt({
          ...createValidCreationInput(),
          userId,
        }),
      );
    });

    it(`rejects mutation receipt ownership ${JSON.stringify(userId)}`, () => {
      expectReceiptIntegrityError(() =>
        createGrowthOrganizationReceipt({
          ...createValidMutationInput(),
          userId,
        }),
      );
    });
  }
});

/* =========================================================
   Invalid receipt completion metadata
========================================================= */

describe("invalid organization receipt completion timestamps", () => {
  const invalidTimestamps = [
    "",
    "   ",
    "not-a-timestamp",
    "2026-99-99T12:00:00.000Z",
    "2026-12-11T99:00:00.000Z",
    "2026-12-11",
  ];

  for (const completedAt of invalidTimestamps) {
    it(`rejects creation timestamp ${JSON.stringify(completedAt)}`, () => {
      expectReceiptIntegrityError(() =>
        createGrowthOrganizationReceipt({
          ...createValidCreationInput(),
          completedAt,
        }),
      );
    });

    it(`rejects mutation timestamp ${JSON.stringify(completedAt)}`, () => {
      expectReceiptIntegrityError(() =>
        createGrowthOrganizationReceipt({
          ...createValidMutationInput(),
          completedAt,
        }),
      );
    });
  }
});

/* =========================================================
   Prepared request integrity during receipt construction
========================================================= */

describe("organization receipt prepared request integrity", () => {
  const invalidFingerprints = [
    {
      label: "empty fingerprint",
      value: "",
    },
    {
      label: "whitespace fingerprint",
      value: "   ",
    },
    {
      label: "incorrect fingerprint",
      value: "incorrect-fingerprint",
    },
    {
      label: "valid-length incorrect fingerprint",
      value: "0".repeat(64),
    },
  ];

  for (const fixture of invalidFingerprints) {
    it(`rejects dynamic construction with ${fixture.label}`, () => {
      const input = createValidCreationInput();

      expectReceiptIntegrityError(() =>
        createGrowthOrganizationReceipt({
          ...input,
          prepared: {
            ...input.prepared,
            requestFingerprint: fixture.value,
          },
        }),
      );
    });

    it(`rejects typed construction with ${fixture.label}`, () => {
      const prepared =
        prepareGrowthOrganizationRequestFor(
          "organization.createDomain",
          createRequest("organization.createDomain"),
        );

      expectReceiptIntegrityError(() =>
        createGrowthOrganizationReceiptFor(
          "organization.createDomain",
          {
            userId: USER_ID,
            prepared: {
              ...prepared,
              requestFingerprint: fixture.value,
            },
            result: creationResult,
            completedAt: COMPLETED_AT,
          },
        ),
      );
    });
  }

  it("rejects a modified creation payload", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.createDomain",
        createRequest("organization.createDomain"),
      );

    expectReceiptIntegrityError(() =>
      createGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: {
          ...prepared,
          request: {
            ...prepared.request,
            payload: {
              ...prepared.request.payload,
              name: "Modified Domain",
            },
          },
        },
        result: creationResult,
      }),
    );
  });

  it("rejects a modified nested mutation payload", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.updateDomain",
        createRequest("organization.updateDomain"),
      );

    expectReceiptIntegrityError(() =>
      createGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: {
          ...prepared,
          request: {
            ...prepared.request,
            payload: {
              ...prepared.request.payload,
              changes: {
                name: "Modified After Preparation",
              },
            },
          },
        },
        result: changedResult,
      }),
    );
  });

  it("rejects a modified expected version", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.updateDomain",
        createRequest("organization.updateDomain"),
      );

    expectReceiptIntegrityError(() =>
      createGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: {
          ...prepared,
          request: {
            ...prepared.request,
            payload: {
              ...prepared.request.payload,
              expectedVersion: EXPECTED_VERSION + 1,
            },
          },
        },
        result: changedResult,
      }),
    );
  });

  it("rejects a modified target entity identifier", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.archiveDomain",
        createRequest("organization.archiveDomain"),
      );

    expectReceiptIntegrityError(() =>
      createGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: {
          ...prepared,
          request: {
            ...prepared.request,
            payload: {
              ...prepared.request.payload,
              entityId: "different-entity",
            },
          },
        },
        result: changedResult,
      }),
    );
  });

  it("rejects a modified destination parent", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.moveCategory",
        createRequest("organization.moveCategory"),
      );

    expectReceiptIntegrityError(() =>
      createGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: {
          ...prepared,
          request: {
            ...prepared.request,
            payload: {
              ...prepared.request.payload,
              domainId: "different-domain",
            },
          },
        },
        result: changedResult,
      }),
    );
  });

  it("rejects a modified operation with an identical payload structure", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.archiveDomain",
        createRequest("organization.archiveDomain"),
      );

    expectReceiptIntegrityError(() =>
      createGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: {
          ...prepared,
          request: {
            ...prepared.request,
            operationType: "organization.restoreDomain",
          },
        },
        result: changedResult,
      }),
    );
  });

  it("rejects an invalid operation identifier during revalidation", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.createDomain",
        createRequest("organization.createDomain"),
      );

    expectReceiptIntegrityError(() =>
      createGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: {
          ...prepared,
          request: {
            ...prepared.request,
            operationId: "",
          },
        },
        result: creationResult,
      }),
    );
  });

  it("rejects a fingerprint borrowed from another valid operation", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.archiveDomain",
        createRequest("organization.archiveDomain"),
      );

    const other =
      prepareGrowthOrganizationRequestFor(
        "organization.restoreDomain",
        createRequest("organization.restoreDomain"),
      );

    expectReceiptIntegrityError(() =>
      createGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: {
          ...prepared,
          requestFingerprint:
            other.requestFingerprint,
        },
        result: changedResult,
      }),
    );
  });
});

/* =========================================================
   Operation-specific preparation and verification
========================================================= */

describe("operation-specific organization request integrity", () => {
  for (
    const operationType of Object.keys(
      operationFixtures,
    ) as GrowthOrganizationOperation[]
  ) {
    it(`matches dynamic preparation for ${operationType}`, () => {
      const request = createRequest(operationType);

      expect(
        prepareGrowthOrganizationRequestFor(
          operationType,
          request,
        ),
      ).toEqual(
        prepareGrowthOrganizationRequest(request),
      );
    });

    it(`matches the prepared request after typed verification for ${operationType}`, () => {
      const prepared =
        prepareGrowthOrganizationRequest(
          createRequest(operationType),
        );

      const verified =
        verifyGrowthPreparedOrganizationRequestFor(
          operationType,
          prepared,
        );

      expect(verified).toEqual(prepared);

      expect(verified).not.toBe(prepared);

      expect(verified.request).not.toBe(
        prepared.request,
      );

      expect(verified.request.payload).not.toBe(
        prepared.request.payload,
      );
    });
  }

  it("rejects typed preparation for a different operation", () => {
    expect(() =>
      prepareGrowthOrganizationRequestFor(
        "organization.restoreDomain",
        createRequest("organization.archiveDomain"),
      ),
    ).toThrow();
  });

  it("rejects typed verification for a different operation", () => {
    const prepared =
      prepareGrowthOrganizationRequest(
        createRequest("organization.archiveDomain"),
      );

    expectReceiptIntegrityError(() =>
      verifyGrowthPreparedOrganizationRequestFor(
        "organization.restoreDomain",
        prepared,
      ),
    );
  });

  it("rejects typed verification with a modified fingerprint", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.archiveDomain",
        createRequest("organization.archiveDomain"),
      );

    expectReceiptIntegrityError(() =>
      verifyGrowthPreparedOrganizationRequestFor(
        "organization.archiveDomain",
        {
          ...prepared,
          requestFingerprint: "invalid-fingerprint",
        },
      ),
    );
  });
});

/* =========================================================
   Typed receipt operation mismatch
========================================================= */

describe("typed organization receipt operation mismatch", () => {
  const mismatches = [
    {
      actual: "organization.archiveDomain",
      expected: "organization.restoreDomain",
    },
    {
      actual: "organization.archiveCategory",
      expected: "organization.archiveSubcategory",
    },
    {
      actual: "organization.updateDomain",
      expected: "organization.updateCategory",
    },
    {
      actual: "organization.reorderDomain",
      expected: "organization.reorderCategory",
    },
    {
      actual: "organization.restoreTag",
      expected: "organization.archiveTag",
    },
    {
      actual: "organization.moveCategory",
      expected: "organization.moveSubcategory",
    },
  ] as const;

  for (const fixture of mismatches) {
    it(`rejects ${fixture.actual} as ${fixture.expected}`, () => {
      const prepared =
        prepareGrowthOrganizationRequestFor(
          fixture.actual,
          createRequest(fixture.actual),
        );

      /*
       * Intentionally bypass the compile-time operation
       * restriction to verify the runtime boundary.
       */
      const incompatiblePrepared =
        prepared as unknown as
          GrowthPreparedOrganizationRequest<
            typeof fixture.expected
          >;

      expectReceiptIntegrityError(() =>
        createGrowthOrganizationReceiptFor(
          fixture.expected,
          {
            userId: USER_ID,
            prepared: incompatiblePrepared,
            result: changedResult,
            completedAt: COMPLETED_AT,
          },
        ),
      );
    });
  }

  it("rejects a creation request supplied to another creation operation", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.createDomain",
        createRequest("organization.createDomain"),
      );

    const incompatiblePrepared =
      prepared as unknown as
        GrowthPreparedOrganizationRequest<
          "organization.createCategory"
        >;

    expectReceiptIntegrityError(() =>
      createGrowthOrganizationReceiptFor(
        "organization.createCategory",
        {
          userId: USER_ID,
          prepared: incompatiblePrepared,
          result: creationResult,
        },
      ),
    );
  });

  it("rejects a creation request supplied to an existing mutation operation", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.createDomain",
        createRequest("organization.createDomain"),
      );

    const incompatiblePrepared =
      prepared as unknown as
        GrowthPreparedOrganizationRequest<
          "organization.updateDomain"
        >;

    expectReceiptIntegrityError(() =>
      createGrowthOrganizationReceiptFor(
        "organization.updateDomain",
        {
          userId: USER_ID,
          prepared: incompatiblePrepared,
          result: changedResult,
        },
      ),
    );
  });
});

/* =========================================================
   Explicit fingerprint identity boundaries
========================================================= */

describe("organization receipt fingerprint identity boundaries", () => {
  it("derives the receipt identifier from the verified request", () => {
    const input = createValidCreationInput();

    const receipt =
      createGrowthOrganizationReceipt(input);

    expect(receipt.id).toBe(
      input.prepared.request.operationId,
    );
  });

  it("derives the receipt fingerprint from the verified request", () => {
    const input = createValidCreationInput();

    const receipt =
      createGrowthOrganizationReceipt(input);

    expect(receipt.requestFingerprint).toBe(
      input.prepared.requestFingerprint,
    );
  });

  it("preserves fingerprint equivalence across valid operation identifiers", () => {
    const request =
      createRequest("organization.createDomain");

    const first =
      prepareGrowthOrganizationRequest(request);

    const second =
      prepareGrowthOrganizationRequest({
        ...request,
        operationId: "another-operation",
      });

    expect(first.requestFingerprint).toBe(
      second.requestFingerprint,
    );

    const firstReceipt =
      createGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: first,
        result: creationResult,
        completedAt: COMPLETED_AT,
      });

    const secondReceipt =
      createGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: second,
        result: creationResult,
        completedAt: COMPLETED_AT,
      });

    expect(firstReceipt.id).not.toBe(
      secondReceipt.id,
    );

    expect(firstReceipt.requestFingerprint).toBe(
      secondReceipt.requestFingerprint,
    );
  });

  it("keeps ownership independent from request fingerprints", () => {
    const input = createValidCreationInput();

    const first =
      createGrowthOrganizationReceipt(input);

    const second =
      createGrowthOrganizationReceipt({
        ...input,
        userId: "another-user",
      });

    expect(first.userId).not.toBe(second.userId);

    expect(first.requestFingerprint).toBe(
      second.requestFingerprint,
    );
  });
});

/* =========================================================
   Receipt construction input immutability
========================================================= */

describe("organization receipt input immutability", () => {
  it("does not mutate the original creation request", () => {
    const request = {
      operationId: OPERATION_ID,
      operationType: "organization.createDomain",
      payload: {
        name: "Software Development",
        order: 0,
      },
    };

    const original = structuredClone(request);

    const prepared =
      prepareGrowthOrganizationRequest(request);

    createGrowthOrganizationReceipt({
      userId: USER_ID,
      prepared,
      result: creationResult,
      completedAt: COMPLETED_AT,
    });

    expect(request).toEqual(original);
  });

  it("does not mutate the original nested mutation request", () => {
    const request = {
      operationId: OPERATION_ID,
      operationType: "organization.updateDomain",
      payload: {
        entityId: ENTITY_ID,
        expectedVersion: EXPECTED_VERSION,
        changes: {
          name: "Updated Domain",
        },
      },
    };

    const original = structuredClone(request);

    const prepared =
      prepareGrowthOrganizationRequest(request);

    createGrowthOrganizationReceipt({
      userId: USER_ID,
      prepared,
      result: changedResult,
      completedAt: COMPLETED_AT,
    });

    expect(request).toEqual(original);
  });

  it("does not mutate a prepared creation request", () => {
    const input = createValidCreationInput();

    const original = structuredClone(input.prepared);

    createGrowthOrganizationReceipt(input);

    expect(input.prepared).toEqual(original);
  });

  it("does not mutate a prepared mutation request", () => {
    const input = createValidMutationInput();

    const original = structuredClone(input.prepared);

    createGrowthOrganizationReceipt(input);

    expect(input.prepared).toEqual(original);
  });

  it("does not mutate a supplied creation result", () => {
    const result = {
      ...creationResult,
    };

    const original = structuredClone(result);

    createGrowthOrganizationReceipt({
      ...createValidCreationInput(),
      result,
    });

    expect(result).toEqual(original);
  });

  it("does not mutate a supplied changed result", () => {
    const result = {
      ...changedResult,
    };

    const original = structuredClone(result);

    createGrowthOrganizationReceipt({
      ...createValidMutationInput(),
      result,
    });

    expect(result).toEqual(original);
  });

  it("does not mutate a supplied unchanged result", () => {
    const result = {
      ...unchangedResult,
    };

    const original = structuredClone(result);

    createGrowthOrganizationReceipt({
      ...createValidMutationInput(),
      result,
    });

    expect(result).toEqual(original);
  });

  it("does not mutate the complete construction input", () => {
    const input = createValidMutationInput();

    const original = structuredClone(input);

    createGrowthOrganizationReceipt(input);

    expect(input).toEqual(original);
  });

  it("does not mutate the complete typed construction input", () => {
    const input = {
      userId: USER_ID,
      prepared: prepareGrowthOrganizationRequestFor(
        "organization.updateDomain",
        createRequest("organization.updateDomain"),
      ),
      result: {
        ...changedResult,
      },
      completedAt: COMPLETED_AT,
    };

    const original = structuredClone(input);

    createGrowthOrganizationReceiptFor(
      "organization.updateDomain",
      input,
    );

    expect(input).toEqual(original);
  });

  it("does not mutate inputs when construction fails", () => {
    const input = {
      ...createValidCreationInput(),
      result: {
        ...creationResult,
        changed: false,
      },
    };

    const original = structuredClone(input);

    expectReceiptIntegrityError(() =>
      createGrowthOrganizationReceipt(input),
    );

    expect(input).toEqual(original);
  });
});

/* =========================================================
   Frozen input compatibility
========================================================= */

describe("organization receipt frozen input compatibility", () => {
  it("accepts a frozen construction input", () => {
    const input = Object.freeze(
      createValidCreationInput(),
    );

    expect(
      createGrowthOrganizationReceipt(input).result,
    ).toEqual(creationResult);
  });

  it("accepts a frozen prepared request wrapper", () => {
    const input = createValidCreationInput();

    Object.freeze(input.prepared);

    expect(
      createGrowthOrganizationReceipt(input).result,
    ).toEqual(creationResult);
  });

  it("accepts a frozen request envelope", () => {
    const input = createValidCreationInput();

    Object.freeze(input.prepared.request);

    expect(
      createGrowthOrganizationReceipt(input).result,
    ).toEqual(creationResult);
  });

  it("accepts a frozen creation payload", () => {
    const input = createValidCreationInput();

    Object.freeze(input.prepared.request.payload);

    expect(
      createGrowthOrganizationReceipt(input).result,
    ).toEqual(creationResult);
  });

  it("accepts a fully frozen creation input", () => {
    const input = createValidCreationInput();

    Object.freeze(input.prepared.request.payload);
    Object.freeze(input.prepared.request);
    Object.freeze(input.prepared);
    Object.freeze(input.result);
    Object.freeze(input);

    expect(
      createGrowthOrganizationReceipt(input).result,
    ).toEqual(creationResult);
  });

  it("accepts a fully frozen nested mutation input", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.updateDomain",
        createRequest("organization.updateDomain"),
      );

    Object.freeze(prepared.request.payload.changes);
    Object.freeze(prepared.request.payload);
    Object.freeze(prepared.request);
    Object.freeze(prepared);

    const input = Object.freeze({
      userId: USER_ID,
      prepared,
      result: Object.freeze({
        ...changedResult,
      }),
      completedAt: COMPLETED_AT,
    });

    expect(
      createGrowthOrganizationReceiptFor(
        "organization.updateDomain",
        input,
      ).result,
    ).toEqual(changedResult);
  });
});

/* =========================================================
   Independent receipt result objects
========================================================= */

describe("organization receipt result reference independence", () => {
  it("does not retain the supplied creation result reference", () => {
    const result = {
      ...creationResult,
    };

    const receipt =
      createGrowthOrganizationReceipt({
        ...createValidCreationInput(),
        result,
      });

    expect(receipt.result).toEqual(result);
    expect(receipt.result).not.toBe(result);
  });

  it("does not retain the supplied mutation result reference", () => {
    const result = {
      ...changedResult,
    };

    const receipt =
      createGrowthOrganizationReceipt({
        ...createValidMutationInput(),
        result,
      });

    expect(receipt.result).toEqual(result);
    expect(receipt.result).not.toBe(result);
  });

  it("remains unchanged after the supplied result is modified", () => {
    const result = {
      entityId: ENTITY_ID,
      version: EXPECTED_VERSION + 1,
      changed: true,
    };

    const receipt =
      createGrowthOrganizationReceipt({
        ...createValidMutationInput(),
        result,
      });

    result.entityId = "modified-entity";
    result.version = 100;
    result.changed = false;

    expect(receipt.result).toEqual(changedResult);
  });

  it("returns independent receipt objects across repeated construction", () => {
    const input = createValidCreationInput();

    const first =
      createGrowthOrganizationReceipt(input);

    const second =
      createGrowthOrganizationReceipt(input);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });

  it("returns independent result objects across repeated construction", () => {
    const input = createValidMutationInput();

    const first =
      createGrowthOrganizationReceipt(input);

    const second =
      createGrowthOrganizationReceipt(input);

    expect(first.result).toEqual(second.result);

    expect(first.result).not.toBe(
      second.result,
    );
  });

  it("does not share result references between typed and dynamic receipts", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.createDomain",
        createRequest("organization.createDomain"),
      );

    const input = {
      userId: USER_ID,
      prepared,
      result: creationResult,
      completedAt: COMPLETED_AT,
    };

    const dynamic =
      createGrowthOrganizationReceipt(input);

    const typed =
      createGrowthOrganizationReceiptFor(
        "organization.createDomain",
        input,
      );

    expect(dynamic).toEqual(typed);

    expect(dynamic.result).not.toBe(
      typed.result,
    );
  });
});

/* =========================================================
   Receipt serialization compatibility
========================================================= */

describe("organization receipt serialization compatibility", () => {
  for (
    const operationType of Object.keys(
      operationFixtures,
    ) as GrowthOrganizationOperation[]
  ) {
    it(`preserves ${operationType} through JSON serialization`, () => {
      const prepared =
        prepareGrowthOrganizationRequest(
          createRequest(operationType),
        );

      const result =
        Object.prototype.hasOwnProperty.call(
          creationFixtures,
          operationType,
        )
          ? creationResult
          : changedResult;

      const receipt =
        createGrowthOrganizationReceipt({
          userId: USER_ID,
          prepared,
          result,
          completedAt: COMPLETED_AT,
        });

      const serialized = JSON.stringify(receipt);

      const restored = JSON.parse(serialized);

      expect(restored).toEqual(receipt);
    });
  }

  it("preserves unchanged mutation results through JSON serialization", () => {
    const receipt =
      createGrowthOrganizationReceipt({
        ...createValidMutationInput(),
        result: unchangedResult,
      });

    expect(
      JSON.parse(JSON.stringify(receipt)),
    ).toEqual(receipt);
  });

  it("does not persist the original request payload", () => {
    const receipt =
      createGrowthOrganizationReceipt(
        createValidCreationInput(),
      );

    expect(receipt).not.toHaveProperty("request");
    expect(receipt).not.toHaveProperty("payload");
    expect(receipt).not.toHaveProperty("prepared");
  });

  it("does not persist mutation execution input metadata", () => {
    const receipt =
      createGrowthOrganizationReceipt(
        createValidMutationInput(),
      );

    expect(receipt).not.toHaveProperty(
      "expectedVersion",
    );

    expect(receipt).not.toHaveProperty("changes");

    expect(receipt.result).not.toHaveProperty(
      "expectedVersion",
    );
  });

  it("contains only the canonical receipt fields", () => {
    const receipt =
      createGrowthOrganizationReceipt(
        createValidCreationInput(),
      );

    expect(
      Object.keys(receipt).sort(),
    ).toEqual(
      [
        "id",
        "userId",
        "schemaVersion",
        "operationType",
        "requestFingerprint",
        "result",
        "completedAt",
      ].sort(),
    );
  });

  it("contains only the canonical organization result fields", () => {
    const receipt =
      createGrowthOrganizationReceipt(
        createValidMutationInput(),
      );

    expect(
      Object.keys(receipt.result).sort(),
    ).toEqual(
      [
        "entityId",
        "version",
        "changed",
      ].sort(),
    );
  });
});

/* =========================================================
   Completion timestamp behavior
========================================================= */

describe("organization receipt completion timestamps", () => {
  it("preserves an explicit creation completion timestamp", () => {
    const receipt =
      createGrowthOrganizationReceipt(
        createValidCreationInput(),
      );

    expect(receipt.completedAt).toBe(
      COMPLETED_AT,
    );
  });

  it("preserves an explicit mutation completion timestamp", () => {
    const receipt =
      createGrowthOrganizationReceipt(
        createValidMutationInput(),
      );

    expect(receipt.completedAt).toBe(
      COMPLETED_AT,
    );
  });

  it("generates a canonical timestamp when omitted", () => {
    const before = Date.now();

    const receipt =
      createGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared:
          prepareGrowthOrganizationRequest(
            createRequest("organization.createDomain"),
          ),
        result: creationResult,
      });

    const after = Date.now();

    const completedAt = Date.parse(
      receipt.completedAt,
    );

    expect(Number.isFinite(completedAt)).toBe(true);

    expect(completedAt).toBeGreaterThanOrEqual(
      before,
    );

    expect(completedAt).toBeLessThanOrEqual(
      after,
    );

    expect(
      new Date(completedAt).toISOString(),
    ).toBe(receipt.completedAt);
  });

  it("generates a canonical timestamp for typed construction", () => {
    const prepared =
      prepareGrowthOrganizationRequestFor(
        "organization.updateDomain",
        createRequest("organization.updateDomain"),
      );

    const before = Date.now();

    const receipt =
      createGrowthOrganizationReceiptFor(
        "organization.updateDomain",
        {
          userId: USER_ID,
          prepared,
          result: changedResult,
        },
      );

    const after = Date.now();

    const completedAt = Date.parse(
      receipt.completedAt,
    );

    expect(Number.isFinite(completedAt)).toBe(true);

    expect(completedAt).toBeGreaterThanOrEqual(
      before,
    );

    expect(completedAt).toBeLessThanOrEqual(
      after,
    );

    expect(
      new Date(completedAt).toISOString(),
    ).toBe(receipt.completedAt);
  });
});

/* =========================================================
   Deterministic receipt construction
========================================================= */

describe("deterministic organization receipt construction", () => {
  it("produces identical creation receipts for identical inputs", () => {
    const input = createValidCreationInput();

    expect(
      createGrowthOrganizationReceipt(input),
    ).toEqual(
      createGrowthOrganizationReceipt(input),
    );
  });

  it("produces identical changed receipts for identical inputs", () => {
    const input = createValidMutationInput();

    expect(
      createGrowthOrganizationReceipt(input),
    ).toEqual(
      createGrowthOrganizationReceipt(input),
    );
  });

  it("produces identical unchanged receipts for identical inputs", () => {
    const input = {
      ...createValidMutationInput(),
      result: unchangedResult,
    };

    expect(
      createGrowthOrganizationReceipt(input),
    ).toEqual(
      createGrowthOrganizationReceipt(input),
    );
  });

  it("produces identical receipts from independently prepared equivalent requests", () => {
    const first =
      prepareGrowthOrganizationRequest(
        createRequest("organization.createDomain"),
      );

    const second =
      prepareGrowthOrganizationRequest(
        createRequest("organization.createDomain"),
      );

    const firstReceipt =
      createGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: first,
        result: creationResult,
        completedAt: COMPLETED_AT,
      });

    const secondReceipt =
      createGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: second,
        result: creationResult,
        completedAt: COMPLETED_AT,
      });

    expect(firstReceipt).toEqual(secondReceipt);
  });

  it("preserves the fingerprint when only completion time changes", () => {
    const input = createValidCreationInput();

    const first =
      createGrowthOrganizationReceipt(input);

    const second =
      createGrowthOrganizationReceipt({
        ...input,
        completedAt: "2026-12-11T13:00:00.000Z",
      });

    expect(first.completedAt).not.toBe(
      second.completedAt,
    );

    expect(first.requestFingerprint).toBe(
      second.requestFingerprint,
    );

    expect(first.result).toEqual(second.result);
  });
});
