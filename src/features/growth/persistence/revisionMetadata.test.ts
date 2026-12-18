import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GROWTH_REVISION_ENTITY_TYPES,
} from "@/types/growth/history";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthRevisionPointerSchema,
} from "@/lib/validation/growth/history";

import {
  createGrowthInitialRevisionMetadata,
  createGrowthSubsequentRevisionMetadata,
  createGrowthRevisionPointer,
  parseGrowthRevisionMetadata,
} from "./revisionMetadata";

const firstTimestamp =
  "2026-12-11T10:00:00.000Z";

const secondTimestamp =
  "2026-12-11T12:00:00.000Z";

const initialInput = {
  documentId: "revision-1",
  userId: "user-1",
  entityType: "skill-assessment" as const,
  entityId: "assessment-1",
  operationId: "operation-1",
  action: "created" as const,
  recordedAt: firstTimestamp,
};

const initial =
  createGrowthInitialRevisionMetadata(initialInput);

const pointer =
  createGrowthRevisionPointer(initial);

const subsequentInput = {
  documentId: "revision-2",
  userId: initialInput.userId,
  entityType: initialInput.entityType,
  entityId: initialInput.entityId,
  operationId: "operation-2",
  action: "corrected" as const,
  recordedAt: secondTimestamp,
  previous: initial,
  currentPointer: pointer,
};

function expectDomainError(
  action: () => unknown,
  code: GrowthDomainError["code"] = "INTEGRITY_ERROR",
): void {
  expect(action).toThrow(GrowthDomainError);

  expect(action).toThrow(
    expect.objectContaining({ code }),
  );
}

/* =========================================================
   Initial revisions
========================================================= */

describe("Growth initial revision metadata", () => {
  it("constructs complete initial revision metadata", () => {
    expect(initial).toStrictEqual({
      id: initialInput.documentId,
      userId: initialInput.userId,
      schemaVersion: GROWTH_SCHEMA_VERSION,
      entityType: initialInput.entityType,
      entityId: initialInput.entityId,
      operationId: initialInput.operationId,
      recordedAt: firstTimestamp,
      action: "created",
      revisionNumber: 1,
    });
  });

  it("does not include a previous revision identifier", () => {
    expect(
      Object.hasOwn(initial, "previousRevisionId"),
    ).toBe(false);
  });

  it.each(GROWTH_REVISION_ENTITY_TYPES)(
    "supports revision entity type %s",
    (entityType) => {
      expect(
        createGrowthInitialRevisionMetadata({
          ...initialInput,
          entityType,
        }).entityType,
      ).toBe(entityType);
    },
  );

  it("preserves an optional reason", () => {
    expect(
      createGrowthInitialRevisionMetadata({
        ...initialInput,
        reason: "Initial assessment",
      }).reason,
    ).toBe("Initial assessment");
  });

  it("normalizes reason whitespace", () => {
    expect(
      createGrowthInitialRevisionMetadata({
        ...initialInput,
        reason: "  Initial assessment  ",
      }).reason,
    ).toBe("Initial assessment");
  });

  it("rejects an oversized reason", () => {
    expectDomainError(() =>
      createGrowthInitialRevisionMetadata({
        ...initialInput,
        reason: "a".repeat(
          GROWTH_VALIDATION_LIMITS.notesLength + 1,
        ),
      }),
    );
  });

  it.each([
    "corrected",
    "voided",
    "restored",
    "invalid",
    undefined,
    null,
  ])("rejects invalid initial action %j", (action) => {
    expectDomainError(() =>
      createGrowthInitialRevisionMetadata({
        ...initialInput,
        action: action as "created",
      }),
    );
  });

  it("uses the trusted clock when recording time is omitted", () => {
    vi.useFakeTimers();

    try {
      vi.setSystemTime(new Date(firstTimestamp));

      expect(
        createGrowthInitialRevisionMetadata({
          ...initialInput,
          recordedAt: undefined,
        }).recordedAt,
      ).toBe(firstTimestamp);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores injected revision metadata", () => {
    const supplied = {
      ...initialInput,
      id: "injected",
      revisionNumber: 999,
      schemaVersion: 999,
      previousRevisionId: "injected-previous",
    };

    const result =
      createGrowthInitialRevisionMetadata(supplied);

    expect(result.id).toBe(initialInput.documentId);
    expect(result.revisionNumber).toBe(1);

    expect(result.schemaVersion)
      .toBe(GROWTH_SCHEMA_VERSION);

    expect(result)
      .not.toHaveProperty("previousRevisionId");
  });
});

/* =========================================================
   Subsequent revisions
========================================================= */

describe("Growth subsequent revision metadata", () => {
  it("constructs a successor revision", () => {
    expect(
      createGrowthSubsequentRevisionMetadata(
        subsequentInput,
      ),
    ).toStrictEqual({
      id: "revision-2",
      userId: initial.userId,
      schemaVersion: GROWTH_SCHEMA_VERSION,
      entityType: initial.entityType,
      entityId: initial.entityId,
      operationId: "operation-2",
      recordedAt: secondTimestamp,
      action: "corrected",
      revisionNumber: 2,
      previousRevisionId: initial.id,
    });
  });

  it.each([
    "corrected",
    "voided",
    "restored",
  ] as const)("supports successor action %s", (action) => {
    expect(
      createGrowthSubsequentRevisionMetadata({
        ...subsequentInput,
        action,
      }).action,
    ).toBe(action);
  });

  it("uses the previous revision identifier", () => {
    expect(
      createGrowthSubsequentRevisionMetadata(
        subsequentInput,
      ),
    ).toHaveProperty(
      "previousRevisionId",
      initial.id,
    );
  });

  it("preserves the authoritative entity identity", () => {
    const result =
      createGrowthSubsequentRevisionMetadata(
        subsequentInput,
      );

    expect(result.entityId).toBe(initial.entityId);
    expect(result.entityType).toBe(initial.entityType);
    expect(result.userId).toBe(initial.userId);
  });

  it("preserves a new operation identifier", () => {
    expect(
      createGrowthSubsequentRevisionMetadata(
        subsequentInput,
      ).operationId,
    ).toBe(subsequentInput.operationId);
  });

  it("permits equal recording timestamps", () => {
    expect(
      createGrowthSubsequentRevisionMetadata({
        ...subsequentInput,
        recordedAt: firstTimestamp,
      }).revisionNumber,
    ).toBe(2);
  });

  it("rejects backward recording timestamps", () => {
    expectDomainError(() =>
      createGrowthSubsequentRevisionMetadata({
        ...subsequentInput,
        recordedAt:
          "2026-12-11T09:59:59.999Z",
      }),
    );
  });

  it("rejects reuse of the previous revision identifier", () => {
    expectDomainError(() =>
      createGrowthSubsequentRevisionMetadata({
        ...subsequentInput,
        documentId: initial.id,
      }),
    );
  });

  it.each([
    "created",
    "invalid",
    undefined,
    null,
  ])("rejects invalid successor action %j", (action) => {
    expectDomainError(() =>
      createGrowthSubsequentRevisionMetadata({
        ...subsequentInput,
        action: action as "corrected",
      }),
    );
  });

  it("ignores injected revision numbers and predecessor IDs", () => {
    const supplied = {
      ...subsequentInput,
      revisionNumber: 999,
      previousRevisionId: "injected",
      schemaVersion: 999,
    };

    const result =
      createGrowthSubsequentRevisionMetadata(supplied);

    expect(result.revisionNumber).toBe(2);

    expect(result)
      .toHaveProperty("previousRevisionId", initial.id);

    expect(result.schemaVersion)
      .toBe(GROWTH_SCHEMA_VERSION);
  });
});

/* =========================================================
   Ownership and entity integrity
========================================================= */

describe("Growth revision ownership integrity", () => {
  it.each([
    { userId: "different-user" },
    { entityId: "different-assessment" },
    { entityType: "practice-session" as const },
    { entityType: "career-history" as const },
  ])("rejects mismatched entity context %j", (overrides) => {
    expectDomainError(() =>
      createGrowthSubsequentRevisionMetadata({
        ...subsequentInput,
        ...overrides,
      }),
    );
  });

  it.each([
    { userId: "different-user" },
    { entityId: "different-assessment" },
    { entityType: "practice-session" },
    { schemaVersion: 999 },
    { recordedAt: "invalid" },
    { revisionNumber: 0 },
    { revisionNumber: 2 },
    { action: "corrected" },
    { previousRevisionId: "unexpected" },
  ])("rejects corrupted predecessor %j", (overrides) => {
    expectDomainError(() =>
      createGrowthSubsequentRevisionMetadata({
        ...subsequentInput,
        previous: {
          ...initial,
          ...overrides,
        },
      }),
    );
  });

  it.each(
    [
      null,
      undefined,
      {},
      [],
      "",
      1,
      true,
    ].map((value) => ({ value })),
  )("rejects invalid predecessor $value", ({ value }) => {
    expectDomainError(() =>
      createGrowthSubsequentRevisionMetadata({
        ...subsequentInput,
        previous: value,
      }),
    );
  });
});

/* =========================================================
   Authoritative revision pointers
========================================================= */

describe("Growth authoritative revision pointers", () => {
  it("constructs an initial revision pointer", () => {
    expect(pointer).toEqual({
      currentRevisionId: initial.id,
      revisionNumber: 1,
    });
  });

  it("constructs a successor revision pointer", () => {
    const successor =
      createGrowthSubsequentRevisionMetadata(
        subsequentInput,
      );

    expect(
      createGrowthRevisionPointer(successor),
    ).toEqual({
      currentRevisionId: successor.id,
      revisionNumber: 2,
    });
  });

  it("produces pointers accepted by the existing schema", () => {
    expect(
      growthRevisionPointerSchema.safeParse(pointer)
        .success,
    ).toBe(true);
  });

  it.each([
    { currentRevisionId: "different-revision" },
    { revisionNumber: 2 },
    { revisionNumber: 100 },
    { revisionNumber: 0 },
    { revisionNumber: -1 },
    { revisionNumber: 1.5 },
    { revisionNumber: Infinity },
    { currentRevisionId: "" },
    { currentRevisionId: "invalid/id" },
    { unexpected: true },
  ])("rejects invalid or mismatched pointer %j", (overrides) => {
    expectDomainError(() =>
      createGrowthSubsequentRevisionMetadata({
        ...subsequentInput,
        currentPointer: {
          ...pointer,
          ...overrides,
        },
      }),
    );
  });

  it.each(
    [
      null,
      undefined,
      {},
      [],
      "",
      1,
      true,
    ].map((value) => ({ value })),
  )("rejects invalid pointer $value", ({ value }) => {
    expectDomainError(() =>
      createGrowthSubsequentRevisionMetadata({
        ...subsequentInput,
        currentPointer: value,
      }),
    );
  });

  it("rejects a stale predecessor after the pointer advances", () => {
    const successor =
      createGrowthSubsequentRevisionMetadata(
        subsequentInput,
      );

    expectDomainError(() =>
      createGrowthSubsequentRevisionMetadata({
        ...subsequentInput,
        documentId: "revision-3",
        currentPointer:
          createGrowthRevisionPointer(successor),
      }),
    );
  });
});

/* =========================================================
   Revision metadata parsing
========================================================= */

describe("Growth revision metadata parsing", () => {
  it("extracts metadata from a complete revision", () => {
    expect(
      parseGrowthRevisionMetadata({
        ...initial,
        snapshot: {
          proficiency: 3,
          notes: "Assessment notes",
        },
      }),
    ).toEqual(initial);
  });

  it("extracts successor metadata", () => {
    const successor =
      createGrowthSubsequentRevisionMetadata(
        subsequentInput,
      );

    expect(
      parseGrowthRevisionMetadata({
        ...successor,
        snapshot: {
          proficiency: 4,
        },
      }),
    ).toEqual(successor);
  });

  it("rejects a self-referencing revision", () => {
    expectDomainError(() =>
      parseGrowthRevisionMetadata({
        ...initial,
        action: "corrected",
        revisionNumber: 2,
        previousRevisionId: initial.id,
      }),
    );
  });

  it("rejects a successor without its predecessor ID", () => {
    expectDomainError(() =>
      parseGrowthRevisionMetadata({
        ...initial,
        action: "corrected",
        revisionNumber: 2,
      }),
    );
  });

  it("rejects an initial revision with a predecessor", () => {
    expectDomainError(() =>
      parseGrowthRevisionMetadata({
        ...initial,
        previousRevisionId: "revision-0",
      }),
    );
  });

  it("rejects a successor using revision number one", () => {
    expectDomainError(() =>
      parseGrowthRevisionMetadata({
        ...initial,
        action: "corrected",
        previousRevisionId: "revision-0",
      }),
    );
  });
});

/* =========================================================
   Revision number boundaries
========================================================= */

describe("Growth revision number boundaries", () => {
  const maximum =
    GROWTH_VALIDATION_LIMITS.maximumVersion;

  function previousAt(revisionNumber: number) {
    return {
      ...initial,
      id: "high-revision",
      action: "corrected",
      revisionNumber,
      previousRevisionId: "earlier-revision",
    };
  }

  it("advances to the maximum supported revision", () => {
    const previous =
      previousAt(maximum - 1);

    expect(
      createGrowthSubsequentRevisionMetadata({
        ...subsequentInput,
        previous,
        currentPointer:
          createGrowthRevisionPointer(previous),
      }).revisionNumber,
    ).toBe(maximum);
  });

  it("rejects revision number exhaustion", () => {
    const previous =
      previousAt(maximum);

    expectDomainError(
      () => createGrowthSubsequentRevisionMetadata({
        ...subsequentInput,
        previous,
        currentPointer:
          createGrowthRevisionPointer(previous),
      }),
      "LIMIT_EXCEEDED",
    );
  });
});

/* =========================================================
   Revision lifecycle
========================================================= */

describe("Growth revision lifecycle", () => {
  it("constructs a complete correction, void and restore chain", () => {
    const corrected =
      createGrowthSubsequentRevisionMetadata(
        subsequentInput,
      );

    const voided =
      createGrowthSubsequentRevisionMetadata({
        ...subsequentInput,
        documentId: "revision-3",
        operationId: "operation-3",
        action: "voided",
        previous: corrected,
        currentPointer:
          createGrowthRevisionPointer(corrected),
      });

    const restored =
      createGrowthSubsequentRevisionMetadata({
        ...subsequentInput,
        documentId: "revision-4",
        operationId: "operation-4",
        action: "restored",
        previous: voided,
        currentPointer:
          createGrowthRevisionPointer(voided),
      });

    expect(
      [initial, corrected, voided, restored]
        .map((revision) => revision.revisionNumber),
    ).toEqual([1, 2, 3, 4]);

    expect(corrected)
      .toHaveProperty("previousRevisionId", initial.id);

    expect(voided)
      .toHaveProperty("previousRevisionId", corrected.id);

    expect(restored)
      .toHaveProperty("previousRevisionId", voided.id);

    expect(
      createGrowthRevisionPointer(restored),
    ).toEqual({
      currentRevisionId: "revision-4",
      revisionNumber: 4,
    });
  });

  it("constructs consecutive revisions without gaps", () => {
    let current = initial;

    for (let index = 2; index <= 100; index++) {
      const next =
        createGrowthSubsequentRevisionMetadata({
          ...subsequentInput,
          documentId: `revision-${index}`,
          operationId: `operation-${index}`,
          previous: current,
          currentPointer:
            createGrowthRevisionPointer(current),
        });

      expect(next.revisionNumber).toBe(index);

      expect(next)
        .toHaveProperty("previousRevisionId", current.id);

      current = next;
    }

    expect(current.revisionNumber).toBe(100);
  });
});

/* =========================================================
   Immutability and determinism
========================================================= */

describe("Growth revision metadata immutability", () => {
  it("does not mutate previous revisions or pointers", () => {
    const frozenPrevious =
      Object.freeze({ ...initial });

    const frozenPointer =
      Object.freeze({ ...pointer });

    createGrowthSubsequentRevisionMetadata({
      ...subsequentInput,
      previous: frozenPrevious,
      currentPointer: frozenPointer,
    });

    expect(frozenPrevious).toEqual(initial);
    expect(frozenPointer).toEqual(pointer);
  });

  it("returns independent revision metadata", () => {
    const first =
      createGrowthSubsequentRevisionMetadata(
        subsequentInput,
      );

    const second =
      createGrowthSubsequentRevisionMetadata(
        subsequentInput,
      );

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });

  it("produces deterministic results with fixed inputs", () => {
    const expected =
      createGrowthSubsequentRevisionMetadata(
        subsequentInput,
      );

    for (let index = 0; index < 100; index++) {
      expect(
        createGrowthSubsequentRevisionMetadata(
          subsequentInput,
        ),
      ).toEqual(expected);
    }
  });
});

/* =========================================================
   Stored revision serialization integrity
========================================================= */

describe("Growth stored revision serialization integrity", () => {
  it.each(
    [
      null,
      undefined,
      [],
      "",
      1,
      true,
      new Date(firstTimestamp),
      new Map(),
      new Set(),
    ].map((value) => ({ value })),
  )("classifies invalid stored root $value as corruption", ({ value }) => {
    expectDomainError(() =>
      parseGrowthRevisionMetadata(value),
    );
  });

  it.each(
    [
      NaN,
      Infinity,
      -Infinity,
      new Date(firstTimestamp),
      new Map(),
      new Set(),
      Symbol("invalid"),
      BigInt(1),
      () => true,
      [["nested"]],
      [undefined],
    ].map((value) => ({ value })),
  )("classifies invalid stored snapshot $value as corruption", ({ value }) => {
    expectDomainError(() =>
      parseGrowthRevisionMetadata({
        ...initial,
        snapshot: {
          invalid: value,
        },
      }),
    );
  });

  it("classifies circular stored data as corruption", () => {
    const snapshot: Record<string, unknown> = {};

    snapshot.circular = snapshot;

    expectDomainError(() =>
      parseGrowthRevisionMetadata({
        ...initial,
        snapshot,
      }),
    );
  });

  it("continues accepting structurally valid snapshots", () => {
    expect(
      parseGrowthRevisionMetadata({
        ...initial,
        snapshot: {
          proficiency: 3,
          notes: "Valid assessment",
          tags: ["learning", "music"],
        },
      }),
    ).toEqual(initial);
  });
});

/* =========================================================
   Optional reason persistence integrity
========================================================= */

describe("Growth optional revision reason integrity", () => {
  it.each(GROWTH_REVISION_ENTITY_TYPES)(
    "omits absent initial revision reasons for %s",
    (entityType) => {
      const result =
        createGrowthInitialRevisionMetadata({
          ...initialInput,
          entityType,
        });

      expect(
        Object.hasOwn(result, "reason"),
      ).toBe(false);

      expect(result).not.toHaveProperty("reason");
    },
  );

  it("omits an explicitly undefined initial reason", () => {
    const result =
      createGrowthInitialRevisionMetadata({
        ...initialInput,
        reason: undefined,
      });

    expect(result).not.toHaveProperty("reason");
    expect(result).toStrictEqual(initial);
  });

  it.each(GROWTH_REVISION_ENTITY_TYPES)(
    "omits absent parsed revision reasons for %s",
    (entityType) => {
      const document =
        createGrowthInitialRevisionMetadata({
          ...initialInput,
          entityType,
        });

      const result =
        parseGrowthRevisionMetadata({
          ...document,
          snapshot: {
            notes: "Historical snapshot",
          },
        });

      expect(result).not.toHaveProperty("reason");
      expect(result).toStrictEqual(document);
    },
  );

  it.each(GROWTH_REVISION_ENTITY_TYPES)(
    "preserves supplied parsed revision reasons for %s",
    (entityType) => {
      const document =
        createGrowthInitialRevisionMetadata({
          ...initialInput,
          entityType,
          reason: "Historical reason",
        });

      const result =
        parseGrowthRevisionMetadata({
          ...document,
          snapshot: {
            notes: "Historical snapshot",
          },
        });

      expect(result).toHaveProperty(
        "reason",
        "Historical reason",
      );

      expect(result).toStrictEqual(document);
    },
  );

  it.each([
    "corrected",
    "voided",
    "restored",
  ] as const)(
    "omits absent reasons for successor action %s",
    (action) => {
      const result =
        createGrowthSubsequentRevisionMetadata({
          ...subsequentInput,
          action,
        });

      expect(result).not.toHaveProperty("reason");

      expect(
        parseGrowthRevisionMetadata(result),
      ).toStrictEqual(result);
    },
  );

  it.each([
    "corrected",
    "voided",
    "restored",
  ] as const)(
    "preserves supplied reasons for successor action %s",
    (action) => {
      const result =
        createGrowthSubsequentRevisionMetadata({
          ...subsequentInput,
          action,
          reason: "  Historical change  ",
        });

      expect(result).toHaveProperty(
        "reason",
        "Historical change",
      );

      expect(
        parseGrowthRevisionMetadata(result),
      ).toStrictEqual(result);
    },
  );

  it("omits an explicitly undefined successor reason", () => {
    const result =
      createGrowthSubsequentRevisionMetadata({
        ...subsequentInput,
        reason: undefined,
      });

    expect(result).not.toHaveProperty("reason");

    expect(result).toStrictEqual(
      createGrowthSubsequentRevisionMetadata(
        subsequentInput,
      ),
    );
  });

  it("does not inherit a predecessor's reason", () => {
    const previous =
      createGrowthInitialRevisionMetadata({
        ...initialInput,
        reason: "Original revision reason",
      });

    const result =
      createGrowthSubsequentRevisionMetadata({
        ...subsequentInput,
        previous,
        currentPointer:
          createGrowthRevisionPointer(previous),
      });

    expect(result).not.toHaveProperty("reason");

    expect(previous).toHaveProperty(
      "reason",
      "Original revision reason",
    );
  });

  it("preserves independent reasons across revisions", () => {
    const previous =
      createGrowthInitialRevisionMetadata({
        ...initialInput,
        reason: "Original revision reason",
      });

    const result =
      createGrowthSubsequentRevisionMetadata({
        ...subsequentInput,
        previous,
        currentPointer:
          createGrowthRevisionPointer(previous),
        reason: "Successor revision reason",
      });

    expect(previous.reason).toBe(
      "Original revision reason",
    );

    expect(result.reason).toBe(
      "Successor revision reason",
    );
  });

  it("preserves reason absence across repeated parsing", () => {
    let result =
      createGrowthInitialRevisionMetadata(initialInput);

    for (let index = 0; index < 10; index++) {
      result = parseGrowthRevisionMetadata(result);

      expect(result).not.toHaveProperty("reason");
      expect(result).toStrictEqual(initial);
    }
  });
});
