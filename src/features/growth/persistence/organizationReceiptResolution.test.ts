import {
  describe,
  expect,
  it,
} from "vitest";

import {
  prepareGrowthOrganizationRequest,
} from "./organizationRequests";

import {
  createGrowthOrganizationReceipt,
} from "./organizationReceipts";

import {
  resolveGrowthOrganizationReceipt,
} from "./organizationReceiptResolution";

/* =========================================================
   Test fixtures
========================================================= */

const USER_ID = "user-123";
const OPERATION_ID = "operation-123";
const ENTITY_ID = "entity-123";
const COMPLETED_AT = "2026-12-11T12:00:00.000Z";

function prepareCreation(
  name = "Software Development",
  operationId = OPERATION_ID,
) {
  return prepareGrowthOrganizationRequest({
    operationId,
    operationType: "organization.createDomain",
    payload: {
      name,
      order: 0,
    },
  });
}

function prepareMutation(
  name = "Updated Domain",
  operationId = OPERATION_ID,
) {
  return prepareGrowthOrganizationRequest({
    operationId,
    operationType: "organization.updateDomain",
    payload: {
      entityId: ENTITY_ID,
      expectedVersion: 4,
      changes: {
        name,
      },
    },
  });
}

const creationResult = {
  entityId: ENTITY_ID,
  version: 1,
  changed: true,
} as const;

const changedResult = {
  entityId: ENTITY_ID,
  version: 5,
  changed: true,
} as const;

const unchangedResult = {
  entityId: ENTITY_ID,
  version: 4,
  changed: false,
} as const;

function createStoredCreationReceipt() {
  return createGrowthOrganizationReceipt({
    userId: USER_ID,
    prepared: prepareCreation(),
    result: creationResult,
    completedAt: COMPLETED_AT,
  });
}

function createStoredMutationReceipt(
  changed = true,
) {
  return createGrowthOrganizationReceipt({
    userId: USER_ID,
    prepared: prepareMutation(),
    result: changed
      ? changedResult
      : unchangedResult,
    completedAt: COMPLETED_AT,
  });
}

function expectIntegrityError(
  resolve: () => unknown,
): void {
  try {
    resolve();
  } catch (error) {
    expect(error).toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    return;
  }

  throw new Error(
    "Expected receipt resolution to throw INTEGRITY_ERROR.",
  );
}

/* =========================================================
   Missing receipt resolution
========================================================= */

describe("organization receipt missing resolution", () => {
  it("returns not-found for a missing creation receipt", () => {
    const resolution =
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: prepareCreation(),
        stored: undefined,
      });

    expect(resolution).toMatchObject({
      state: "not-found",
    });
  });

  it("returns not-found for a missing mutation receipt", () => {
    const resolution =
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: prepareMutation(),
        stored: undefined,
      });

    expect(resolution).toMatchObject({
      state: "not-found",
    });
  });
});

/* =========================================================
   Successful replay
========================================================= */

describe("organization receipt successful replay", () => {
  it("replays a successful creation result", () => {
    const resolution =
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: prepareCreation(),
        stored: createStoredCreationReceipt(),
      });

    expect(resolution).toMatchObject({
      state: "replay",
      result: creationResult,
    });
  });

  it("replays a changed mutation result", () => {
    const resolution =
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: prepareMutation(),
        stored: createStoredMutationReceipt(),
      });

    expect(resolution).toMatchObject({
      state: "replay",
      result: changedResult,
    });
  });

  it("replays an unchanged mutation result", () => {
    const resolution =
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: prepareMutation(),
        stored: createStoredMutationReceipt(false),
      });

    expect(resolution).toMatchObject({
      state: "replay",
      result: unchangedResult,
    });
  });

  it("replays an independently prepared equivalent request", () => {
    const stored = createStoredCreationReceipt();

    const prepared = prepareCreation();

    expect(
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared,
        stored,
      }),
    ).toMatchObject({
      state: "replay",
      result: creationResult,
    });
  });

  it("replays a normalized equivalent request", () => {
    const stored = createStoredCreationReceipt();

    const prepared = prepareCreation(
      "  Software Development  ",
    );

    expect(
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared,
        stored,
      }),
    ).toMatchObject({
      state: "replay",
      result: creationResult,
    });
  });

  it("replays a serialized and restored receipt", () => {
    const stored = JSON.parse(
      JSON.stringify(
        createStoredCreationReceipt(),
      ),
    );

    expect(
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: prepareCreation(),
        stored,
      }),
    ).toMatchObject({
      state: "replay",
      result: creationResult,
    });
  });
});

/* =========================================================
   Operation ID conflicts
========================================================= */

describe("organization receipt operation conflicts", () => {
  it("detects a changed creation payload", () => {
    const resolution =
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: prepareCreation(
          "Personal Development",
        ),
        stored: createStoredCreationReceipt(),
      });

    expect(resolution).toMatchObject({
      state: "conflict",
    });
  });

  it("detects a changed mutation payload", () => {
    const resolution =
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: prepareMutation(
          "Different Domain",
        ),
        stored: createStoredMutationReceipt(),
      });

    expect(resolution).toMatchObject({
      state: "conflict",
    });
  });

  it("detects a creation receipt reused for an update", () => {
    const resolution =
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: prepareMutation(),
        stored: createStoredCreationReceipt(),
      });

    expect(resolution).toMatchObject({
      state: "conflict",
    });
  });

  it("detects an update receipt reused for creation", () => {
    const resolution =
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: prepareCreation(),
        stored: createStoredMutationReceipt(),
      });

    expect(resolution).toMatchObject({
      state: "conflict",
    });
  });

  it("validates an unchanged stored mutation using its own schema", () => {
    const resolution =
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: prepareCreation(),
        stored: createStoredMutationReceipt(false),
      });

    expect(resolution).toMatchObject({
      state: "conflict",
    });
  });
});

/* =========================================================
   Receipt ownership and identity
========================================================= */

describe("organization receipt ownership and identity", () => {
  it("rejects a receipt belonging to another user", () => {
    expectIntegrityError(() =>
      resolveGrowthOrganizationReceipt({
        userId: "different-user",
        prepared: prepareCreation(),
        stored: createStoredCreationReceipt(),
      }),
    );
  });

  it("rejects a receipt with modified ownership", () => {
    const stored = {
      ...createStoredCreationReceipt(),
      userId: "different-user",
    };

    expectIntegrityError(() =>
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: prepareCreation(),
        stored,
      }),
    );
  });

  it("rejects a receipt with a modified identifier", () => {
    const stored = {
      ...createStoredCreationReceipt(),
      id: "different-operation",
    };

    expectIntegrityError(() =>
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: prepareCreation(),
        stored,
      }),
    );
  });

  it("rejects a receipt supplied for a different operation ID", () => {
    expectIntegrityError(() =>
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: prepareCreation(
          "Software Development",
          "different-operation",
        ),
        stored: createStoredCreationReceipt(),
      }),
    );
  });
});

/* =========================================================
   Prepared request integrity
========================================================= */

describe("organization receipt prepared request integrity", () => {
  it("rejects an invalid fingerprint before missing receipt resolution", () => {
    const prepared = {
      ...prepareCreation(),
      requestFingerprint: "invalid-fingerprint",
    };

    expectIntegrityError(() =>
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared,
        stored: undefined,
      }),
    );
  });

  it("rejects an invalid fingerprint before replay", () => {
    const prepared = {
      ...prepareCreation(),
      requestFingerprint: "invalid-fingerprint",
    };

    expectIntegrityError(() =>
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared,
        stored: createStoredCreationReceipt(),
      }),
    );
  });

  it("rejects a fingerprint borrowed from another valid request", () => {
    const prepared = {
      ...prepareCreation(),
      requestFingerprint:
        prepareCreation(
          "Personal Development",
        ).requestFingerprint,
    };

    expectIntegrityError(() =>
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared,
        stored: createStoredCreationReceipt(),
      }),
    );
  });

  it("rejects a modified request paired with its original fingerprint", () => {
    const original = prepareCreation();

    const modified = prepareCreation(
      "Personal Development",
    );

    const prepared = {
      ...original,
      request: modified.request,
    };

    expectIntegrityError(() =>
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared,
        stored: createStoredCreationReceipt(),
      }),
    );
  });
});

/* =========================================================
   Malformed stored receipt rejection
========================================================= */

describe("organization receipt malformed stored data", () => {
  const malformedValues = [
    null,
    false,
    true,
    123,
    "invalid-receipt",
    [],
    {},
  ];

  for (const [index, stored] of malformedValues.entries()) {
    it(`rejects malformed stored value ${index + 1}`, () => {
      expectIntegrityError(() =>
        resolveGrowthOrganizationReceipt({
          userId: USER_ID,
          prepared: prepareCreation(),
          stored,
        }),
      );
    });
  }

  it("rejects an invalid stored creation result", () => {
    const stored = {
      ...createStoredCreationReceipt(),
      result: {
        ...creationResult,
        changed: false,
      },
    };

    expectIntegrityError(() =>
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: prepareCreation(),
        stored,
      }),
    );
  });

  it("rejects an invalid stored mutation result", () => {
    const stored = {
      ...createStoredMutationReceipt(),
      result: {
        ...changedResult,
        version: 0,
      },
    };

    expectIntegrityError(() =>
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: prepareMutation(),
        stored,
      }),
    );
  });

  it("rejects malformed stored results before conflict classification", () => {
    const stored = {
      ...createStoredCreationReceipt(),
      result: {
        ...creationResult,
        version: 5,
      },
    };

    expectIntegrityError(() =>
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: prepareMutation(),
        stored,
      }),
    );
  });

  it("rejects an unsupported stored operation", () => {
    const stored = {
      ...createStoredCreationReceipt(),
      operationType: "organization.unsupported",
    };

    expectIntegrityError(() =>
      resolveGrowthOrganizationReceipt({
        userId: USER_ID,
        prepared: prepareCreation(),
        stored,
      }),
    );
  });
});
