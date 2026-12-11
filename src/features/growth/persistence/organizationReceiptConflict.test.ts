import {
  describe,
  expect,
  it,
} from "vitest";

import {
  prepareGrowthOrganizationRequest,
  prepareGrowthOrganizationRequestFor,
} from "./organizationRequests";

import {
  createGrowthOrganizationReceipt,
} from "./organizationReceipts";

import {
  resolveGrowthOrganizationReceipt,
  resolveGrowthOrganizationReceiptFor,
} from "./organizationReceiptResolution";

import {
  assertNoGrowthOperationReceiptConflict,
} from "./operationReceipts";

/* =========================================================
   Fixtures
========================================================= */

const USER_ID = "user-123";
const OPERATION_ID = "operation-123";
const ENTITY_ID = "entity-123";
const COMPLETED_AT = "2026-12-11T12:00:00.000Z";

const CREATE_OPERATION =
  "organization.createDomain";

const UPDATE_OPERATION =
  "organization.updateDomain";

function createRequest(
  name = "Software Development",
) {
  return {
    operationId: OPERATION_ID,
    operationType: CREATE_OPERATION,
    payload: {
      name,
      order: 0,
    },
  };
}

function updateRequest(
  name = "Updated Domain",
) {
  return {
    operationId: OPERATION_ID,
    operationType: UPDATE_OPERATION,
    payload: {
      entityId: ENTITY_ID,
      expectedVersion: 4,
      changes: {
        name,
      },
    },
  };
}

function prepareCreation(
  name = "Software Development",
) {
  return prepareGrowthOrganizationRequestFor(
    CREATE_OPERATION,
    createRequest(name),
  );
}

function prepareUpdate(
  name = "Updated Domain",
) {
  return prepareGrowthOrganizationRequestFor(
    UPDATE_OPERATION,
    updateRequest(name),
  );
}

function createStoredCreationReceipt() {
  return createGrowthOrganizationReceipt({
    userId: USER_ID,
    prepared: prepareCreation(),
    result: {
      entityId: ENTITY_ID,
      version: 1,
      changed: true,
    },
    completedAt: COMPLETED_AT,
  });
}

function createStoredUpdateReceipt(
  changed = true,
) {
  return createGrowthOrganizationReceipt({
    userId: USER_ID,
    prepared: prepareUpdate(),
    result: {
      entityId: ENTITY_ID,
      version: changed ? 5 : 4,
      changed,
    },
    completedAt: COMPLETED_AT,
  });
}

function expectDomainError(
  execute: () => unknown,
  code: string,
): void {
  try {
    execute();
  } catch (error) {
    expect(error).toMatchObject({
      code,
    });

    return;
  }

  throw new Error(
    `Expected Growth domain error: ${code}`,
  );
}

/* =========================================================
   Dynamic conflict enforcement
========================================================= */

describe(
  "dynamic organization receipt conflict enforcement",
  () => {
    it("allows a missing receipt", () => {
      const resolution =
        resolveGrowthOrganizationReceipt({
          userId: USER_ID,
          prepared: prepareCreation(),
          stored: undefined,
        });

      expect(resolution.state).toBe("not-found");

      expect(() =>
        assertNoGrowthOperationReceiptConflict(
          resolution,
        ),
      ).not.toThrow();
    });

    it("allows a successful creation replay", () => {
      const resolution =
        resolveGrowthOrganizationReceipt({
          userId: USER_ID,
          prepared: prepareCreation(),
          stored: createStoredCreationReceipt(),
        });

      expect(resolution.state).toBe("replay");

      expect(() =>
        assertNoGrowthOperationReceiptConflict(
          resolution,
        ),
      ).not.toThrow();
    });

    it.each([true, false])(
      "allows mutation replay with changed=%s",
      (changed) => {
        const resolution =
          resolveGrowthOrganizationReceipt({
            userId: USER_ID,
            prepared: prepareUpdate(),
            stored:
              createStoredUpdateReceipt(changed),
          });

        expect(resolution.state).toBe("replay");

        expect(() =>
          assertNoGrowthOperationReceiptConflict(
            resolution,
          ),
        ).not.toThrow();
      },
    );

    it("rejects a conflicting creation payload", () => {
      const resolution =
        resolveGrowthOrganizationReceipt({
          userId: USER_ID,
          prepared: prepareCreation(
            "Different Domain",
          ),
          stored: createStoredCreationReceipt(),
        });

      expect(resolution.state).toBe("conflict");

      expectDomainError(
        () =>
          assertNoGrowthOperationReceiptConflict(
            resolution,
          ),
        "OPERATION_ID_CONFLICT",
      );
    });

    it("rejects a conflicting mutation payload", () => {
      const resolution =
        resolveGrowthOrganizationReceipt({
          userId: USER_ID,
          prepared: prepareUpdate(
            "Different Name",
          ),
          stored: createStoredUpdateReceipt(),
        });

      expect(resolution.state).toBe("conflict");

      expectDomainError(
        () =>
          assertNoGrowthOperationReceiptConflict(
            resolution,
          ),
        "OPERATION_ID_CONFLICT",
      );
    });

    it("rejects creation against a stored update", () => {
      const resolution =
        resolveGrowthOrganizationReceipt({
          userId: USER_ID,
          prepared: prepareCreation(),
          stored: createStoredUpdateReceipt(),
        });

      expect(resolution.state).toBe("conflict");

      expectDomainError(
        () =>
          assertNoGrowthOperationReceiptConflict(
            resolution,
          ),
        "OPERATION_ID_CONFLICT",
      );
    });

    it("rejects update against a stored creation", () => {
      const resolution =
        resolveGrowthOrganizationReceipt({
          userId: USER_ID,
          prepared: prepareUpdate(),
          stored: createStoredCreationReceipt(),
        });

      expect(resolution.state).toBe("conflict");

      expectDomainError(
        () =>
          assertNoGrowthOperationReceiptConflict(
            resolution,
          ),
        "OPERATION_ID_CONFLICT",
      );
    });
  },
);

/* =========================================================
   Operation-specific conflict enforcement
========================================================= */

describe(
  "operation-specific organization receipt conflict enforcement",
  () => {
    it("allows a missing creation receipt", () => {
      const resolution =
        resolveGrowthOrganizationReceiptFor(
          CREATE_OPERATION,
          {
            userId: USER_ID,
            prepared: prepareCreation(),
            stored: undefined,
          },
        );

      expect(resolution.state).toBe("not-found");

      expect(() =>
        assertNoGrowthOperationReceiptConflict(
          resolution,
        ),
      ).not.toThrow();
    });

    it("allows a typed creation replay", () => {
      const resolution =
        resolveGrowthOrganizationReceiptFor(
          CREATE_OPERATION,
          {
            userId: USER_ID,
            prepared: prepareCreation(),
            stored: createStoredCreationReceipt(),
          },
        );

      expect(resolution.state).toBe("replay");

      expect(() =>
        assertNoGrowthOperationReceiptConflict(
          resolution,
        ),
      ).not.toThrow();
    });

    it.each([true, false])(
      "allows typed mutation replay with changed=%s",
      (changed) => {
        const resolution =
          resolveGrowthOrganizationReceiptFor(
            UPDATE_OPERATION,
            {
              userId: USER_ID,
              prepared: prepareUpdate(),
              stored:
                createStoredUpdateReceipt(changed),
            },
          );

        expect(resolution.state).toBe("replay");

        expect(() =>
          assertNoGrowthOperationReceiptConflict(
            resolution,
          ),
        ).not.toThrow();
      },
    );

    it("rejects a conflicting typed creation", () => {
      const resolution =
        resolveGrowthOrganizationReceiptFor(
          CREATE_OPERATION,
          {
            userId: USER_ID,
            prepared: prepareCreation(
              "Different Domain",
            ),
            stored: createStoredCreationReceipt(),
          },
        );

      expect(resolution.state).toBe("conflict");

      expectDomainError(
        () =>
          assertNoGrowthOperationReceiptConflict(
            resolution,
          ),
        "OPERATION_ID_CONFLICT",
      );
    });

    it("rejects a conflicting typed update", () => {
      const resolution =
        resolveGrowthOrganizationReceiptFor(
          UPDATE_OPERATION,
          {
            userId: USER_ID,
            prepared: prepareUpdate(
              "Different Name",
            ),
            stored: createStoredUpdateReceipt(),
          },
        );

      expect(resolution.state).toBe("conflict");

      expectDomainError(
        () =>
          assertNoGrowthOperationReceiptConflict(
            resolution,
          ),
        "OPERATION_ID_CONFLICT",
      );
    });

    it("rejects a typed creation against a stored update", () => {
      const resolution =
        resolveGrowthOrganizationReceiptFor(
          CREATE_OPERATION,
          {
            userId: USER_ID,
            prepared: prepareCreation(),
            stored: createStoredUpdateReceipt(false),
          },
        );

      expect(resolution.state).toBe("conflict");

      expectDomainError(
        () =>
          assertNoGrowthOperationReceiptConflict(
            resolution,
          ),
        "OPERATION_ID_CONFLICT",
      );
    });

    it("rejects a typed update against a stored creation", () => {
      const resolution =
        resolveGrowthOrganizationReceiptFor(
          UPDATE_OPERATION,
          {
            userId: USER_ID,
            prepared: prepareUpdate(),
            stored: createStoredCreationReceipt(),
          },
        );

      expect(resolution.state).toBe("conflict");

      expectDomainError(
        () =>
          assertNoGrowthOperationReceiptConflict(
            resolution,
          ),
        "OPERATION_ID_CONFLICT",
      );
    });
  },
);

/* =========================================================
   Integrity error precedence
========================================================= */

describe(
  "organization receipt integrity error precedence",
  () => {
    it("does not classify incorrect ownership as a conflict", () => {
      expectDomainError(
        () =>
          assertNoGrowthOperationReceiptConflict(
            resolveGrowthOrganizationReceipt({
              userId: USER_ID,
              prepared: prepareCreation(
                "Different Domain",
              ),
              stored: {
                ...createStoredCreationReceipt(),
                userId: "different-user",
              },
            }),
          ),
        "INTEGRITY_ERROR",
      );
    });

    it("does not classify incorrect receipt identity as a conflict", () => {
      expectDomainError(
        () =>
          assertNoGrowthOperationReceiptConflict(
            resolveGrowthOrganizationReceipt({
              userId: USER_ID,
              prepared: prepareCreation(
                "Different Domain",
              ),
              stored: {
                ...createStoredCreationReceipt(),
                id: "different-operation",
              },
            }),
          ),
        "INTEGRITY_ERROR",
      );
    });

    it("validates a stored creation result before enforcing a cross-operation conflict", () => {
      expectDomainError(
        () =>
          assertNoGrowthOperationReceiptConflict(
            resolveGrowthOrganizationReceiptFor(
              UPDATE_OPERATION,
              {
                userId: USER_ID,
                prepared: prepareUpdate(),
                stored: {
                  ...createStoredCreationReceipt(),
                  result: {
                    entityId: ENTITY_ID,
                    version: 5,
                    changed: true,
                  },
                },
              },
            ),
          ),
        "INTEGRITY_ERROR",
      );
    });

    it("validates a stored update result before enforcing a cross-operation conflict", () => {
      expectDomainError(
        () =>
          assertNoGrowthOperationReceiptConflict(
            resolveGrowthOrganizationReceiptFor(
              CREATE_OPERATION,
              {
                userId: USER_ID,
                prepared: prepareCreation(),
                stored: {
                  ...createStoredUpdateReceipt(),
                  result: {
                    entityId: ENTITY_ID,
                    version: 0,
                    changed: false,
                  },
                },
              },
            ),
          ),
        "INTEGRITY_ERROR",
      );
    });

    it("rejects an invalid prepared fingerprint before conflict enforcement", () => {
      const prepared =
        prepareGrowthOrganizationRequest(
          createRequest(),
        );

      expectDomainError(
        () =>
          assertNoGrowthOperationReceiptConflict(
            resolveGrowthOrganizationReceipt({
              userId: USER_ID,
              prepared: {
                ...prepared,
                requestFingerprint:
                  "invalid-fingerprint",
              },
              stored: createStoredCreationReceipt(),
            }),
          ),
        "INTEGRITY_ERROR",
      );
    });
  },
);

/* =========================================================
   Typed integrity enforcement
========================================================= */

describe("typed organization receipt integrity enforcement", () => {
  it("rejects incorrect ownership before conflict classification", () => {
    expectDomainError(
      () =>
        resolveGrowthOrganizationReceiptFor(
          CREATE_OPERATION,
          {
            userId: USER_ID,
            prepared: prepareCreation("Different Domain"),
            stored: {
              ...createStoredCreationReceipt(),
              userId: "different-user",
            },
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects incorrect receipt identity before conflict classification", () => {
    expectDomainError(
      () =>
        resolveGrowthOrganizationReceiptFor(
          CREATE_OPERATION,
          {
            userId: USER_ID,
            prepared: prepareCreation("Different Domain"),
            stored: {
              ...createStoredCreationReceipt(),
              id: "different-operation",
            },
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects a tampered prepared fingerprint when no receipt exists", () => {
    expectDomainError(
      () =>
        resolveGrowthOrganizationReceiptFor(
          CREATE_OPERATION,
          {
            userId: USER_ID,
            prepared: {
              ...prepareCreation(),
              requestFingerprint: "invalid-fingerprint",
            },
            stored: undefined,
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects a tampered prepared fingerprint before replay", () => {
    expectDomainError(
      () =>
        resolveGrowthOrganizationReceiptFor(
          CREATE_OPERATION,
          {
            userId: USER_ID,
            prepared: {
              ...prepareCreation(),
              requestFingerprint: "invalid-fingerprint",
            },
            stored: createStoredCreationReceipt(),
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects a tampered prepared fingerprint before conflict", () => {
    expectDomainError(
      () =>
        resolveGrowthOrganizationReceiptFor(
          CREATE_OPERATION,
          {
            userId: USER_ID,
            prepared: {
              ...prepareCreation("Different Domain"),
              requestFingerprint: "invalid-fingerprint",
            },
            stored: createStoredCreationReceipt(),
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects a falsely typed prepared operation", () => {
    const prepared = prepareUpdate() as unknown as
      ReturnType<typeof prepareCreation>;

    expectDomainError(
      () =>
        resolveGrowthOrganizationReceiptFor(
          CREATE_OPERATION,
          {
            userId: USER_ID,
            prepared,
            stored: undefined,
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects a falsely typed operation before stored receipt classification", () => {
    const prepared = prepareUpdate() as unknown as
      ReturnType<typeof prepareCreation>;

    expectDomainError(
      () =>
        resolveGrowthOrganizationReceiptFor(
          CREATE_OPERATION,
          {
            userId: USER_ID,
            prepared,
            stored: createStoredCreationReceipt(),
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects invalid lookup ownership for a missing receipt", () => {
    expectDomainError(
      () =>
        resolveGrowthOrganizationReceiptFor(
          CREATE_OPERATION,
          {
            userId: "",
            prepared: prepareCreation(),
            stored: undefined,
          },
        ),
      "VALIDATION_FAILED",
    );
  });

  it("rejects invalid lookup ownership for an existing receipt", () => {
    expectDomainError(
      () =>
        resolveGrowthOrganizationReceiptFor(
          CREATE_OPERATION,
          {
            userId: "",
            prepared: prepareCreation(),
            stored: createStoredCreationReceipt(),
          },
        ),
      "VALIDATION_FAILED",
    );
  });

  it("does not interpret null as a missing receipt", () => {
    expectDomainError(
      () =>
        resolveGrowthOrganizationReceiptFor(
          CREATE_OPERATION,
          {
            userId: USER_ID,
            prepared: prepareCreation(),
            stored: null,
          },
        ),
      "INTEGRITY_ERROR",
    );
  });
});

/* =========================================================
   Input preservation
========================================================= */

describe("organization receipt resolution input preservation", () => {
  const resolvers = {
    dynamic: resolveGrowthOrganizationReceipt,

    typed: (
      input: {
        userId: string;
        prepared: ReturnType<typeof prepareCreation>;
        stored: unknown;
      },
    ) =>
      resolveGrowthOrganizationReceiptFor(
        CREATE_OPERATION,
        input,
      ),
  };

  for (const [name, resolve] of Object.entries(resolvers)) {
    describe(name, () => {
      it("preserves inputs during missing receipt resolution", () => {
        const input = {
          userId: USER_ID,
          prepared: prepareCreation(),
          stored: undefined,
        };

        const before = structuredClone(input);

        expect(resolve(input)).toEqual({
          state: "not-found",
        });

        expect(input).toEqual(before);
      });

      it("preserves inputs during successful replay", () => {
        const input = {
          userId: USER_ID,
          prepared: prepareCreation(),
          stored: createStoredCreationReceipt(),
        };

        const before = structuredClone(input);

        expect(resolve(input).state).toBe("replay");

        expect(input).toEqual(before);
      });

      it("preserves inputs during conflict classification", () => {
        const input = {
          userId: USER_ID,
          prepared: prepareCreation("Different Domain"),
          stored: createStoredCreationReceipt(),
        };

        const before = structuredClone(input);

        expect(resolve(input)).toEqual({
          state: "conflict",
        });

        expect(input).toEqual(before);
      });

      it("preserves inputs when conflict enforcement throws", () => {
        const input = {
          userId: USER_ID,
          prepared: prepareCreation("Different Domain"),
          stored: createStoredCreationReceipt(),
        };

        const before = structuredClone(input);

        expectDomainError(
          () =>
            assertNoGrowthOperationReceiptConflict(
              resolve(input),
            ),
          "OPERATION_ID_CONFLICT",
        );

        expect(input).toEqual(before);
      });

      it("preserves inputs when integrity verification throws", () => {
        const input = {
          userId: USER_ID,
          prepared: prepareCreation(),
          stored: {
            ...createStoredCreationReceipt(),
            userId: "different-user",
          },
        };

        const before = structuredClone(input);

        expectDomainError(
          () => resolve(input),
          "INTEGRITY_ERROR",
        );

        expect(input).toEqual(before);
      });

      it("accepts frozen prepared requests and stored receipts", () => {
        const prepared = prepareCreation();
        const stored = createStoredCreationReceipt();

        Object.freeze(prepared.request.payload);
        Object.freeze(prepared.request);
        Object.freeze(prepared);

        Object.freeze(stored.result);
        Object.freeze(stored);

        const input = Object.freeze({
          userId: USER_ID,
          prepared,
          stored,
        });

        expect(resolve(input).state).toBe("replay");
      });

      it("returns an independent replay result", () => {
        const stored = createStoredCreationReceipt();

        const resolution = resolve({
          userId: USER_ID,
          prepared: prepareCreation(),
          stored,
        });

        expect(resolution.state).toBe("replay");

        if (resolution.state === "replay") {
          expect(resolution.result).toEqual(stored.result);

          expect(resolution.result).not.toBe(stored.result);
        }
      });

      it("returns independent results for repeated replays", () => {
        const input = {
          userId: USER_ID,
          prepared: prepareCreation(),
          stored: createStoredCreationReceipt(),
        };

        const first = resolve(input);
        const second = resolve(input);

        expect(first).toEqual(second);
        expect(first).not.toBe(second);

        if (
          first.state === "replay" &&
          second.state === "replay"
        ) {
          expect(first.result).not.toBe(second.result);
        }
      });
    });
  }
});
