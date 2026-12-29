import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import { createHash } from "node:crypto";

import { COLLECTIONS } from "@/config/database";

import {
  GROWTH_COLLECTION_NAMES,
  type GrowthCollectionName,
} from "@/config/growthPersistence";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthEntityIdSchema,
  growthOperationIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  relationshipIdentifierSchema,
} from "@/lib/validation/relationship/connections";

import {
  growthDocumentPathString,
} from "@/lib/firebase/growthPaths";

import {
  createCollaborativeReceiptId,
} from "../mutationIdentity";

import {
  createGrowthCollaborativeMutationIdentity,
  type GrowthCollaborativeMutationIdentityInput,
  type GrowthCollaborativeDocumentAllocation,
} from "./growthMutationIdentity";

/* =========================================================
   Fixtures
========================================================= */

const BASE_INPUT = Object.freeze({
  actorUserId: "collaborator-a",
  ownerUserId: "owner-a",
  mutationId: "mutation-a",
});

const BASE_ALLOCATION = Object.freeze({
  collection: COLLECTIONS.GROWTH_LEARNING_UNITS,
  purpose: "learning-unit",
  index: 0,
});

function createIdentity(
  overrides: Partial<
    GrowthCollaborativeMutationIdentityInput
  > = {},
) {
  return createGrowthCollaborativeMutationIdentity({
    ...BASE_INPUT,
    ...overrides,
  });
}

function allocateDocument(
  overrides: Partial<
    GrowthCollaborativeDocumentAllocation
  > = {},
): string {
  return createIdentity().allocateDocumentId({
    ...BASE_ALLOCATION,
    ...overrides,
  });
}

function expectIdentityFailure(
  action: () => unknown,
): void {
  let capturedError: unknown;

  try {
    action();
  } catch (error) {
    capturedError = error;
  }

  expect(capturedError)
    .toBeInstanceOf(GrowthDomainError);

  expect(capturedError).toMatchObject({
    code: "INTEGRITY_ERROR",
    message:
      "Invalid collaborative Growth mutation identity.",
  });
}

function referenceHash(
  components: readonly (string | number)[],
): string {
  return createHash("sha256")
    .update(JSON.stringify(components), "utf8")
    .digest("hex");
}

/* =========================================================
   Persistence identity contract
========================================================= */

describe("Collaborative Growth identity contract", () => {
  it("uses the established Relationship receipt identity", () => {
    const identity = createIdentity();

    expect(identity.relationshipReceiptId)
      .toBe(
        createCollaborativeReceiptId(
          BASE_INPUT.actorUserId,
          BASE_INPUT.mutationId,
        ),
      );
  });

  it("preserves the versioned operation identity contract", () => {
    const identity = createIdentity();

    const expectedReceiptId = referenceHash([
      "collaborative-mutation-receipt-v1",
      BASE_INPUT.actorUserId,
      BASE_INPUT.mutationId,
    ]);

    const expectedOperationId = referenceHash([
      "growth-collaborative-operation-v1",
      BASE_INPUT.ownerUserId,
      expectedReceiptId,
    ]);

    expect(identity.relationshipReceiptId)
      .toBe(expectedReceiptId);

    expect(identity.operationId)
      .toBe(expectedOperationId);
  });

  it("preserves the versioned document identity contract", () => {
    const identity = createIdentity();

    const expectedDocumentId = referenceHash([
      "growth-collaborative-document-v1",
      identity.operationId,
      BASE_ALLOCATION.collection,
      BASE_ALLOCATION.purpose,
      BASE_ALLOCATION.index,
    ]);

    expect(
      identity.allocateDocumentId(BASE_ALLOCATION),
    ).toBe(expectedDocumentId);
  });

  it("generates lowercase hexadecimal SHA-256 identifiers", () => {
    const identity = createIdentity();

    const identifiers = [
      identity.relationshipReceiptId,
      identity.operationId,
      identity.allocateDocumentId(BASE_ALLOCATION),
    ];

    for (const identifier of identifiers) {
      expect(identifier).toMatch(/^[a-f0-9]{64}$/);
      expect(identifier).toHaveLength(64);
    }
  });

  it("separates receipt, operation and document identities", () => {
    const identity = createIdentity();

    const identifiers = new Set([
      identity.relationshipReceiptId,
      identity.operationId,
      identity.allocateDocumentId(BASE_ALLOCATION),
    ]);

    expect(identifiers.size).toBe(3);
  });

  it("returns an immutable identity object", () => {
    expect(Object.isFrozen(createIdentity()))
      .toBe(true);
  });
});

/* =========================================================
   Determinism and retry stability
========================================================= */

describe("Collaborative Growth identity determinism", () => {
  it("produces identical identities across independent executions", () => {
    const first = createIdentity();
    const second = createIdentity();

    expect(first.relationshipReceiptId)
      .toBe(second.relationshipReceiptId);

    expect(first.operationId)
      .toBe(second.operationId);

    expect(
      first.allocateDocumentId(BASE_ALLOCATION),
    ).toBe(
      second.allocateDocumentId(BASE_ALLOCATION),
    );
  });

  it("remains stable across repeated transaction attempts", () => {
    const results = Array.from(
      { length: 100 },
      () => {
        const identity = createIdentity();

        return [
          identity.relationshipReceiptId,
          identity.operationId,
          identity.allocateDocumentId(BASE_ALLOCATION),
        ];
      },
    );

    for (const result of results) {
      expect(result).toEqual(results[0]);
    }
  });

  it("does not depend on allocation order", () => {
    const first = createIdentity();
    const second = createIdentity();

    const allocationA = {
      ...BASE_ALLOCATION,
      index: 0,
    };

    const allocationB = {
      ...BASE_ALLOCATION,
      index: 1,
    };

    const firstA =
      first.allocateDocumentId(allocationA);

    const firstB =
      first.allocateDocumentId(allocationB);

    const secondB =
      second.allocateDocumentId(allocationB);

    const secondA =
      second.allocateDocumentId(allocationA);

    expect(firstA).toBe(secondA);
    expect(firstB).toBe(secondB);
    expect(firstA).not.toBe(firstB);
  });

  it("does not maintain a mutable allocation counter", () => {
    const identity = createIdentity();

    const original =
      identity.allocateDocumentId(BASE_ALLOCATION);

    for (let index = 1; index <= 100; index++) {
      identity.allocateDocumentId({
        ...BASE_ALLOCATION,
        index,
      });
    }

    expect(
      identity.allocateDocumentId(BASE_ALLOCATION),
    ).toBe(original);
  });

  it("does not depend on later mutation of the input object", () => {
    const input: {
      actorUserId: string;
      ownerUserId: string;
      mutationId: string;
    } = {
      ...BASE_INPUT,
    };

    const identity =
      createGrowthCollaborativeMutationIdentity(input);

    const originalOperationId =
      identity.operationId;

    const originalDocumentId =
      identity.allocateDocumentId(BASE_ALLOCATION);

    input.actorUserId = "different-actor";
    input.ownerUserId = "different-owner";
    input.mutationId = "different-mutation";

    expect(identity.operationId)
      .toBe(originalOperationId);

    expect(
      identity.allocateDocumentId(BASE_ALLOCATION),
    ).toBe(originalDocumentId);
  });
});

/* =========================================================
   Account and mutation isolation
========================================================= */

describe("Collaborative Growth identity isolation", () => {
  it("isolates different collaborators", () => {
    const first = createIdentity();

    const second = createIdentity({
      actorUserId: "collaborator-b",
    });

    expect(first.relationshipReceiptId)
      .not.toBe(second.relationshipReceiptId);

    expect(first.operationId)
      .not.toBe(second.operationId);

    expect(
      first.allocateDocumentId(BASE_ALLOCATION),
    ).not.toBe(
      second.allocateDocumentId(BASE_ALLOCATION),
    );
  });

  it("isolates different owners", () => {
    const first = createIdentity();

    const second = createIdentity({
      ownerUserId: "owner-b",
    });

    expect(first.relationshipReceiptId)
      .toBe(second.relationshipReceiptId);

    expect(first.operationId)
      .not.toBe(second.operationId);

    expect(
      first.allocateDocumentId(BASE_ALLOCATION),
    ).not.toBe(
      second.allocateDocumentId(BASE_ALLOCATION),
    );
  });

  it("isolates different submitted mutations", () => {
    const first = createIdentity();

    const second = createIdentity({
      mutationId: "mutation-b",
    });

    expect(first.relationshipReceiptId)
      .not.toBe(second.relationshipReceiptId);

    expect(first.operationId)
      .not.toBe(second.operationId);

    expect(
      first.allocateDocumentId(BASE_ALLOCATION),
    ).not.toBe(
      second.allocateDocumentId(BASE_ALLOCATION),
    );
  });

  it("distinguishes reversed actor and owner roles", () => {
    const first = createIdentity();

    const reversed = createIdentity({
      actorUserId: BASE_INPUT.ownerUserId,
      ownerUserId: BASE_INPUT.actorUserId,
    });

    expect(first.operationId)
      .not.toBe(reversed.operationId);
  });

  it("avoids ambiguous concatenation of identity components", () => {
    const first = createIdentity({
      actorUserId: "ab",
      mutationId: "c",
    });

    const second = createIdentity({
      actorUserId: "a",
      mutationId: "bc",
    });

    expect(first.relationshipReceiptId)
      .not.toBe(second.relationshipReceiptId);

    expect(first.operationId)
      .not.toBe(second.operationId);
  });

  it("supports valid Unicode account and mutation identifiers", () => {
    const first = createIdentity({
      actorUserId: "bashkëpunëtor",
      ownerUserId: "pronari",
      mutationId: "ndryshim-你好",
    });

    const second = createIdentity({
      actorUserId: "bashkëpunëtor",
      ownerUserId: "pronari",
      mutationId: "ndryshim-你好",
    });

    expect(first.operationId)
      .toBe(second.operationId);

    expect(first.operationId)
      .toMatch(/^[a-f0-9]{64}$/);
  });

  it("does not embed readable account or mutation identifiers", () => {
    const identity = createIdentity();

    const identifiers = [
      identity.relationshipReceiptId,
      identity.operationId,
      identity.allocateDocumentId(BASE_ALLOCATION),
    ];

    for (const identifier of identifiers) {
      expect(identifier)
        .not.toContain(BASE_INPUT.actorUserId);

      expect(identifier)
        .not.toContain(BASE_INPUT.ownerUserId);

      expect(identifier)
        .not.toContain(BASE_INPUT.mutationId);
    }
  });
});

/* =========================================================
   Document allocation isolation
========================================================= */

describe("Collaborative Growth document allocation", () => {
  it("isolates different collections", () => {
    const first = allocateDocument();

    const second = allocateDocument({
      collection: COLLECTIONS.GROWTH_PATH_STEPS,
    });

    expect(first).not.toBe(second);
  });

  it("isolates different allocation purposes", () => {
    const first = allocateDocument({
      purpose: "child",
    });

    const second = allocateDocument({
      purpose: "event",
    });

    expect(first).not.toBe(second);
  });

  it("isolates different allocation indices", () => {
    const identifiers = Array.from(
      { length: 100 },
      (_, index) => allocateDocument({ index }),
    );

    expect(new Set(identifiers).size)
      .toBe(100);
  });

  it("supports the maximum safe allocation index", () => {
    expect(
      allocateDocument({
        index: Number.MAX_SAFE_INTEGER,
      }),
    ).toMatch(/^[a-f0-9]{64}$/);
  });

  it("supports single-character allocation purposes", () => {
    expect(
      allocateDocument({ purpose: "a" }),
    ).toMatch(/^[a-f0-9]{64}$/);
  });

  it("supports the maximum allocation purpose length", () => {
    expect(
      allocateDocument({
        purpose: "a".repeat(64),
      }),
    ).toMatch(/^[a-f0-9]{64}$/);
  });

  it.each(GROWTH_COLLECTION_NAMES)(
    "supports canonical Growth collection %s",
    (collection) => {
      expect(
        allocateDocument({ collection }),
      ).toMatch(/^[a-f0-9]{64}$/);
    },
  );

  it("isolates allocations across every Growth collection", () => {
    const identifiers =
      GROWTH_COLLECTION_NAMES.map(
        (collection) =>
          allocateDocument({ collection }),
      );

    expect(new Set(identifiers).size)
      .toBe(GROWTH_COLLECTION_NAMES.length);
  });
});

/* =========================================================
   Canonical schema compatibility
========================================================= */

describe("Collaborative Growth identifier compatibility", () => {
  it("satisfies existing identifier validation schemas", () => {
    const identity = createIdentity();

    const identifiers = [
      identity.relationshipReceiptId,
      identity.operationId,
      identity.allocateDocumentId(BASE_ALLOCATION),
    ];

    for (const identifier of identifiers) {
      expect(
        growthEntityIdSchema.safeParse(identifier).success,
      ).toBe(true);

      expect(
        growthOperationIdSchema.safeParse(identifier).success,
      ).toBe(true);

      expect(
        relationshipIdentifierSchema.safeParse(identifier).success,
      ).toBe(true);
    }
  });

  it.each(GROWTH_COLLECTION_NAMES)(
    "produces a valid owner-scoped document path for %s",
    (collection) => {
      const identifier =
        allocateDocument({ collection });

      const path = growthDocumentPathString(
        BASE_INPUT.ownerUserId,
        collection,
        identifier,
      );

      expect(path.split("/")).toEqual([
        COLLECTIONS.USERS,
        BASE_INPUT.ownerUserId,
        collection,
        identifier,
      ]);
    },
  );

  it("supports maximum-length Relationship identifiers", () => {
    const identity = createIdentity({
      actorUserId: "a".repeat(128),
      ownerUserId: "b".repeat(128),
      mutationId: "m".repeat(128),
    });

    expect(identity.operationId)
      .toMatch(/^[a-f0-9]{64}$/);
  });
});

/* =========================================================
   Invalid mutation identities
========================================================= */

const INVALID_IDENTIFIERS = [
  "",
  " ",
  " leading",
  "trailing ",
  "invalid/path",
  ".",
  "..",
  "__reserved__",
  "control\u0000character",
  "control\u001fcharacter",
  "control\u007fcharacter",
  "a".repeat(129),
  null,
  undefined,
  123,
  {},
  [],
];

describe("Collaborative Growth invalid mutation identities", () => {
  const fields = [
    "actorUserId",
    "ownerUserId",
    "mutationId",
  ] as const;

  describe.each(fields)(
    "invalid %s",
    (field) => {
      it.each(INVALID_IDENTIFIERS)(
        "rejects invalid identifier %s",
        (value) => {
          expectIdentityFailure(() =>
            createIdentity({
              [field]: value as string,
            }),
          );
        },
      );
    },
  );

  it("rejects collaboration between the same account", () => {
    expectIdentityFailure(() =>
      createIdentity({
        actorUserId: "same-user",
        ownerUserId: "same-user",
      }),
    );
  });
});

/* =========================================================
   Invalid document allocations
========================================================= */

describe("Collaborative Growth invalid document allocations", () => {
  it.each([
    "",
    "unknown-collection",
    "users",
    "__proto__",
    "constructor",
    "toString",
    null,
    undefined,
    123,
  ])(
    "rejects invalid collection %s",
    (collection) => {
      expectIdentityFailure(() =>
        allocateDocument({
          collection:
            collection as GrowthCollectionName,
        }),
      );
    },
  );

  it.each([
    "",
    " ",
    " leading",
    "trailing ",
    "Uppercase",
    "123",
    "-leading",
    "with_underscore",
    "with/slash",
    "with.period",
    "with space",
    "unicode-ë",
    "a".repeat(65),
    null,
    undefined,
    123,
  ])(
    "rejects invalid allocation purpose %s",
    (purpose) => {
      expectIdentityFailure(() =>
        allocateDocument({
          purpose: purpose as string,
        }),
      );
    },
  );

  it.each([
    -1,
    -0,
    -100,
    0.5,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    "0",
    null,
    undefined,
    true,
  ])(
    "rejects invalid allocation index %s",
    (index) => {
      expectIdentityFailure(() =>
        allocateDocument({
          index: index as number,
        }),
      );
    },
  );
});

/* =========================================================
   Failure isolation
========================================================= */

describe("Collaborative Growth identity failure isolation", () => {
  it("does not alter valid identities after a rejected allocation", () => {
    const identity = createIdentity();

    const original =
      identity.allocateDocumentId(BASE_ALLOCATION);

    expectIdentityFailure(() =>
      identity.allocateDocumentId({
        ...BASE_ALLOCATION,
        index: -1,
      }),
    );

    expect(
      identity.allocateDocumentId(BASE_ALLOCATION),
    ).toBe(original);
  });

  it("does not expose invalid private identifiers in errors", () => {
    const privateIdentifier =
      "private-owner-secret/invalid";

    let capturedError: unknown;

    try {
      createIdentity({
        ownerUserId: privateIdentifier,
      });
    } catch (error) {
      capturedError = error;
    }

    expect(capturedError)
      .toBeInstanceOf(GrowthDomainError);

    expect(
      (capturedError as GrowthDomainError).message,
    ).not.toContain(privateIdentifier);
  });

  it("does not affect independently created identities", () => {
    const first = createIdentity();
    const second = createIdentity();

    expectIdentityFailure(() =>
      first.allocateDocumentId({
        ...BASE_ALLOCATION,
        purpose: "invalid purpose",
      }),
    );

    expect(
      first.allocateDocumentId(BASE_ALLOCATION),
    ).toBe(
      second.allocateDocumentId(BASE_ALLOCATION),
    );
  });
});
