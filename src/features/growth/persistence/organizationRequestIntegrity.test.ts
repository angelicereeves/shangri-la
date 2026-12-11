import {
  describe,
  expect,
  it,
} from "vitest";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  prepareGrowthOrganizationRequest,
  verifyGrowthPreparedOrganizationRequest,
} from "./organizationRequests";

import type {
  GrowthPreparedOrganizationRequest,
} from "./organizationRequests";

/* =========================================================
   Fixtures
========================================================= */

const createRequest = {
  operationId: "operation-123",
  operationType: "organization.createDomain",
  payload: {
    name: "Software Development",
    order: 0,
  },
};

const updateRequest = {
  operationId: "operation-456",
  operationType: "organization.updateDomain",
  payload: {
    entityId: "domain-123",
    expectedVersion: 4,
    changes: {
      name: "Updated Domain",
      description: null,
    },
  },
};

function createPrepared() {
  return prepareGrowthOrganizationRequest(createRequest);
}

function updatePrepared() {
  return prepareGrowthOrganizationRequest(updateRequest);
}

function verify(value: unknown) {
  return verifyGrowthPreparedOrganizationRequest(
    value as GrowthPreparedOrganizationRequest,
  );
}

function expectIntegrityError(value: unknown): void {
  expect(() => verify(value))
    .toThrow(GrowthDomainError);

  expect(() => verify(value))
    .toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
}

/* =========================================================
   Successful verification
========================================================= */

describe("Growth prepared organization request verification", () => {
  it("accepts valid prepared creation requests", () => {
    const prepared = createPrepared();

    expect(verify(prepared)).toEqual(prepared);
  });

  it("accepts valid prepared update requests", () => {
    const prepared = updatePrepared();

    expect(verify(prepared)).toEqual(prepared);
  });

  it("returns independently validated prepared data", () => {
    const prepared = createPrepared();
    const verified = verify(prepared);

    expect(verified).toEqual(prepared);
    expect(verified).not.toBe(prepared);
    expect(verified.request).not.toBe(prepared.request);

    expect(verified.request.payload)
      .not.toBe(prepared.request.payload);
  });

  it("returns independent nested update data", () => {
    const prepared = updatePrepared();
    const verified = verify(prepared);

    if (
      prepared.request.operationType !==
        "organization.updateDomain" ||
      verified.request.operationType !==
        "organization.updateDomain"
    ) {
      throw new Error("Expected domain update requests.");
    }

    expect(verified.request.payload.changes)
      .not.toBe(prepared.request.payload.changes);
  });

  it("supports repeated verification", () => {
    const prepared = createPrepared();

    let current = prepared;

    for (let index = 0; index < 100; index++) {
      current = verify(current);

      expect(current).toEqual(prepared);
    }
  });

  it("preserves the original request fingerprint", () => {
    const prepared = createPrepared();

    expect(verify(prepared).requestFingerprint)
      .toBe(prepared.requestFingerprint);
  });
});

/* =========================================================
   Fingerprint integrity
========================================================= */

describe("Growth prepared organization fingerprint integrity", () => {
  it.each([
    "",
    "invalid",
    "a".repeat(63),
    "a".repeat(65),
    "A".repeat(64),
    null,
    undefined,
    123,
    {},
  ])("rejects malformed fingerprints %j", (value) => {
    expectIntegrityError({
      ...createPrepared(),
      requestFingerprint: value,
    });
  });

  it("rejects validly formatted but incorrect fingerprints", () => {
    const prepared = createPrepared();

    const incorrect =
      prepared.requestFingerprint === "a".repeat(64)
        ? "b".repeat(64)
        : "a".repeat(64);

    expectIntegrityError({
      ...prepared,
      requestFingerprint: incorrect,
    });
  });

  it("rejects fingerprints belonging to another request", () => {
    expectIntegrityError({
      ...createPrepared(),
      requestFingerprint:
        updatePrepared().requestFingerprint,
    });
  });

  it("rejects changed creation names", () => {
    expectIntegrityError({
      ...createPrepared(),
      request: {
        ...createRequest,
        payload: {
          ...createRequest.payload,
          name: "Personal Development",
        },
      },
    });
  });

  it("rejects changed ordering values", () => {
    expectIntegrityError({
      ...createPrepared(),
      request: {
        ...createRequest,
        payload: {
          ...createRequest.payload,
          order: 10,
        },
      },
    });
  });

  it("rejects changed entity identifiers", () => {
    expectIntegrityError({
      ...updatePrepared(),
      request: {
        ...updateRequest,
        payload: {
          ...updateRequest.payload,
          entityId: "domain-456",
        },
      },
    });
  });

  it("rejects changed expected versions", () => {
    expectIntegrityError({
      ...updatePrepared(),
      request: {
        ...updateRequest,
        payload: {
          ...updateRequest.payload,
          expectedVersion: 5,
        },
      },
    });
  });

  it("rejects changed nested update values", () => {
    expectIntegrityError({
      ...updatePrepared(),
      request: {
        ...updateRequest,
        payload: {
          ...updateRequest.payload,
          changes: {
            ...updateRequest.payload.changes,
            name: "Another Name",
          },
        },
      },
    });
  });

  it("rejects removal of an intentional null field", () => {
    expectIntegrityError({
      ...updatePrepared(),
      request: {
        ...updateRequest,
        payload: {
          ...updateRequest.payload,
          changes: {
            name: "Updated Domain",
          },
        },
      },
    });
  });

  it("rejects changed operation types with compatible payloads", () => {
    expectIntegrityError({
      ...updatePrepared(),
      request: {
        ...updateRequest,
        operationType: "organization.updateCategory",
      },
    });
  });
});

/* =========================================================
   Invalid prepared requests
========================================================= */

describe("Growth prepared organization validation boundaries", () => {
  it.each([
    null,
    undefined,
    "",
    123,
    true,
    [],
    {},
  ])("rejects malformed prepared values %j", (value) => {
    expectIntegrityError(value);
  });

  it.each([
    null,
    undefined,
    "",
    123,
    [],
    {},
  ])("rejects malformed nested requests %j", (value) => {
    expectIntegrityError({
      ...createPrepared(),
      request: value,
    });
  });

  it("rejects unsupported operation types", () => {
    expectIntegrityError({
      ...createPrepared(),
      request: {
        ...createRequest,
        operationType: "organization.deleteDomain",
      },
    });
  });

  it("rejects invalid operation identifiers", () => {
    expectIntegrityError({
      ...createPrepared(),
      request: {
        ...createRequest,
        operationId: "invalid/id",
      },
    });
  });

  it("rejects injected request ownership", () => {
    expectIntegrityError({
      ...createPrepared(),
      request: {
        ...createRequest,
        userId: "another-user",
      },
    });
  });

  it("rejects injected request metadata", () => {
    expectIntegrityError({
      ...createPrepared(),
      request: {
        ...createRequest,
        completedAt: "2026-12-11T12:00:00.000Z",
      },
    });
  });

  it("rejects invalid creation payloads", () => {
    expectIntegrityError({
      ...createPrepared(),
      request: {
        ...createRequest,
        payload: {},
      },
    });
  });

  it("rejects invalid nested update changes", () => {
    expectIntegrityError({
      ...updatePrepared(),
      request: {
        ...updateRequest,
        payload: {
          ...updateRequest.payload,
          changes: {},
        },
      },
    });
  });
});

/* =========================================================
   Canonical equivalence
========================================================= */

describe("Growth prepared organization canonical equivalence", () => {
  it("accepts equivalent normalized creation fields", () => {
    const prepared = createPrepared();

    expect(
      verify({
        ...prepared,
        request: {
          ...createRequest,
          payload: {
            name: "  Software Development  ",
            order: 0,
          },
        },
      }),
    ).toEqual(prepared);
  });

  it("accepts equivalent normalized update fields", () => {
    const prepared = updatePrepared();

    expect(
      verify({
        ...prepared,
        request: {
          ...updateRequest,
          payload: {
            ...updateRequest.payload,
            changes: {
              name: "  Updated Domain  ",
              description: null,
            },
          },
        },
      }),
    ).toEqual(prepared);
  });

  it("accepts reordered request properties", () => {
    const prepared = createPrepared();

    expect(
      verify({
        ...prepared,
        request: {
          payload: {
            order: 0,
            name: "Software Development",
          },
          operationType: "organization.createDomain",
          operationId: "operation-123",
        },
      }),
    ).toEqual(prepared);
  });

  it("accepts equivalent undefined optional fields", () => {
    const prepared = createPrepared();

    expect(
      verify({
        ...prepared,
        request: {
          ...createRequest,
          payload: {
            ...createRequest.payload,
            description: undefined,
          },
        },
      }).requestFingerprint,
    ).toBe(prepared.requestFingerprint);
  });
});

/* =========================================================
   Input independence
========================================================= */

describe("Growth prepared organization verification immutability", () => {
  it("does not mutate prepared inputs", () => {
    const prepared = updatePrepared();
    const original = structuredClone(prepared);

    verify(prepared);

    expect(prepared).toEqual(original);
  });

  it("accepts deeply frozen prepared inputs", () => {
    const prepared = createPrepared();

    Object.freeze(prepared.request.payload);
    Object.freeze(prepared.request);
    Object.freeze(prepared);

    expect(verify(prepared)).toEqual(prepared);
  });

  it("does not mutate inputs when verification fails", () => {
    const candidate = {
      ...createPrepared(),
      requestFingerprint: "invalid",
    };

    const original = structuredClone(candidate);

    expectIntegrityError(candidate);

    expect(candidate).toEqual(original);
  });

  it("isolates verified output from later input mutation", () => {
    const prepared = updatePrepared();
    const verified = verify(prepared);
    const original = structuredClone(verified);

    if (
      prepared.request.operationType !==
      "organization.updateDomain"
    ) {
      throw new Error("Expected domain update request.");
    }

    prepared.request.payload.changes.name =
      "Modified After Verification";

    expect(verified).toEqual(original);

    expectIntegrityError(prepared);

    expect(verify(verified)).toEqual(original);
  });
});

/* =========================================================
   Explicit integrity boundary limitations
========================================================= */

describe("Growth prepared organization identity boundaries", () => {
  it("does not bind operation identifiers to fingerprints", () => {
    const prepared = createPrepared();

    const verified = verify({
      ...prepared,
      request: {
        ...createRequest,
        operationId: "operation-789",
      },
    });

    expect(verified.request.operationId)
      .toBe("operation-789");

    expect(verified.requestFingerprint)
      .toBe(prepared.requestFingerprint);
  });

  it("accepts independently prepared consistent request pairs", () => {
    const replacement =
      prepareGrowthOrganizationRequest({
        ...createRequest,
        payload: {
          ...createRequest.payload,
          name: "Another Domain",
        },
      });

    expect(verify(replacement)).toEqual(replacement);
  });
});
