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
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthEntitySchema,
} from "@/lib/validation/growth/common";

import {
  assertGrowthStoredEntityIntegrity,
} from "./entityIntegrity";

import {
  createGrowthEntityMetadata,
  resolveGrowthEntityUpdateMetadata,
} from "./entityMetadata";

const createdAt =
  "2026-12-11T10:00:00.000Z";

const previousUpdatedAt =
  "2026-12-11T11:00:00.000Z";

const timestamp =
  "2026-12-11T12:00:00.000Z";

const stored = {
  id: "skill-1",
  userId: "user-1",
  schemaVersion: GROWTH_SCHEMA_VERSION,
  version: 5,
  createdAt,
  updatedAt: previousUpdatedAt,
  title: "Guitar",
  favorite: false,
};

const input = {
  stored,
  documentId: stored.id,
  userId: stored.userId,
  expectedVersion: stored.version,
  changed: true,
  timestamp,
};

function expectDomainError(
  action: () => unknown,
  code: GrowthDomainError["code"],
): void {
  expect(action).toThrow(GrowthDomainError);

  expect(action).toThrow(
    expect.objectContaining({ code }),
  );
}

/* =========================================================
   State-changing updates
========================================================= */

describe("Growth entity update metadata", () => {
  it("constructs complete updated metadata", () => {
    expect(
      resolveGrowthEntityUpdateMetadata(input),
    ).toEqual({
      id: stored.id,
      userId: stored.userId,
      schemaVersion: stored.schemaVersion,
      version: 6,
      createdAt,
      updatedAt: timestamp,
    });
  });

  it("advances the entity version exactly once", () => {
    expect(
      resolveGrowthEntityUpdateMetadata(input).version,
    ).toBe(stored.version + 1);
  });

  it("preserves the original creation timestamp", () => {
    expect(
      resolveGrowthEntityUpdateMetadata(input).createdAt,
    ).toBe(createdAt);
  });

  it("preserves document identity", () => {
    expect(
      resolveGrowthEntityUpdateMetadata(input).id,
    ).toBe(stored.id);
  });

  it("preserves ownership", () => {
    expect(
      resolveGrowthEntityUpdateMetadata(input).userId,
    ).toBe(stored.userId);
  });

  it("preserves the stored schema version", () => {
    expect(
      resolveGrowthEntityUpdateMetadata(input)
        .schemaVersion,
    ).toBe(stored.schemaVersion);
  });

  it("does not return domain-specific fields", () => {
    expect(
      Object.keys(
        resolveGrowthEntityUpdateMetadata(input),
      ).sort(),
    ).toEqual([
      "createdAt",
      "id",
      "schemaVersion",
      "updatedAt",
      "userId",
      "version",
    ]);
  });

  it("produces valid common entity metadata", () => {
    expect(
      growthEntitySchema.safeParse(
        resolveGrowthEntityUpdateMetadata(input),
      ).success,
    ).toBe(true);
  });

  it("produces valid stored entity metadata", () => {
    expect(() =>
      assertGrowthStoredEntityIntegrity(
        resolveGrowthEntityUpdateMetadata(input),
        {
          documentId: stored.id,
          userId: stored.userId,
        },
      ),
    ).not.toThrow();
  });
});

/* =========================================================
   No-op preservation
========================================================= */

describe("Growth no-op update metadata", () => {
  it("preserves the current version", () => {
    expect(
      resolveGrowthEntityUpdateMetadata({
        ...input,
        changed: false,
      }).version,
    ).toBe(stored.version);
  });

  it("preserves the previous update timestamp", () => {
    expect(
      resolveGrowthEntityUpdateMetadata({
        ...input,
        changed: false,
      }).updatedAt,
    ).toBe(previousUpdatedAt);
  });

  it("preserves all common metadata", () => {
    expect(
      resolveGrowthEntityUpdateMetadata({
        ...input,
        changed: false,
      }),
    ).toEqual({
      id: stored.id,
      userId: stored.userId,
      schemaVersion: stored.schemaVersion,
      version: stored.version,
      createdAt,
      updatedAt: previousUpdatedAt,
    });
  });

  it("does not consume the supplied update timestamp", () => {
    expect(
      resolveGrowthEntityUpdateMetadata({
        ...input,
        changed: false,
        timestamp: "unused",
      }).updatedAt,
    ).toBe(previousUpdatedAt);
  });

  it("preserves metadata through repeated no-ops", () => {
    let current =
      resolveGrowthEntityUpdateMetadata({
        ...input,
        changed: false,
      });

    for (let index = 0; index < 100; index++) {
      current =
        resolveGrowthEntityUpdateMetadata({
          ...input,
          stored: current,
          changed: false,
        });
    }

    expect(current.version).toBe(stored.version);
    expect(current.updatedAt).toBe(previousUpdatedAt);
  });
});

/* =========================================================
   Optimistic concurrency
========================================================= */

describe("Growth update metadata concurrency", () => {
  it.each([1, 2, 3, 4, 6, 100])(
    "rejects mismatched expected version %i",
    (expectedVersion) => {
      expectDomainError(
        () => resolveGrowthEntityUpdateMetadata({
          ...input,
          expectedVersion,
        }),
        "VERSION_CONFLICT",
      );
    },
  );

  it.each([1, 4, 6, 100])(
    "rejects mismatched no-op version %i",
    (expectedVersion) => {
      expectDomainError(
        () => resolveGrowthEntityUpdateMetadata({
          ...input,
          expectedVersion,
          changed: false,
        }),
        "VERSION_CONFLICT",
      );
    },
  );

  it.each([
    undefined,
    null,
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    "5",
    true,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects invalid expected version %j", (value) => {
    expectDomainError(
      () => resolveGrowthEntityUpdateMetadata({
        ...input,
        expectedVersion: value as number,
      }),
      "VALIDATION_FAILED",
    );
  });

  it.each([
    undefined,
    null,
    0,
    1,
    "",
    "false",
    "true",
    {},
    [],
  ])("rejects invalid change indicator %j", (value) => {
    expectDomainError(
      () => resolveGrowthEntityUpdateMetadata({
        ...input,
        changed: value as boolean,
      }),
      "INTEGRITY_ERROR",
    );
  });
});

/* =========================================================
   Timestamp monotonicity
========================================================= */

describe("Growth update metadata timestamps", () => {
  it("accepts a later canonical timestamp", () => {
    expect(
      resolveGrowthEntityUpdateMetadata(input).updatedAt,
    ).toBe(timestamp);
  });

  it("permits updates within the same millisecond", () => {
    const metadata =
      resolveGrowthEntityUpdateMetadata({
        ...input,
        timestamp: previousUpdatedAt,
      });

    expect(metadata.version).toBe(6);

    expect(metadata.updatedAt)
      .toBe(previousUpdatedAt);
  });

  it.each([
    "2026-12-11T10:59:59.999Z",
    "2026-12-11T10:00:00.000Z",
    "2026-12-11T09:00:00.000Z",
    "2000-01-01T00:00:00.000Z",
  ])("rejects backward timestamp %s", (value) => {
    expectDomainError(
      () => resolveGrowthEntityUpdateMetadata({
        ...input,
        timestamp: value,
      }),
      "INTEGRITY_ERROR",
    );
  });

  it.each([
    "",
    "invalid",
    "2026-12-11",
    "2026-12-11T12:00:00Z",
    "2026-12-11T13:00:00.000+01:00",
    "2026-02-30T12:00:00.000Z",
    null,
    123,
    true,
    {},
    [],
    new Date(timestamp),
  ])("rejects invalid update timestamp %s", (value) => {
    expectDomainError(
      () => resolveGrowthEntityUpdateMetadata({
        ...input,
        timestamp: value as string,
      }),
      "INTEGRITY_ERROR",
    );
  });

  it("uses the trusted clock when timestamp is omitted", () => {
    vi.useFakeTimers();

    try {
      vi.setSystemTime(new Date(timestamp));

      expect(
        resolveGrowthEntityUpdateMetadata({
          ...input,
          timestamp: undefined,
        }).updatedAt,
      ).toBe(timestamp);
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects a trusted clock that moves backward", () => {
    vi.useFakeTimers();

    try {
      vi.setSystemTime(new Date(createdAt));

      expectDomainError(
        () => resolveGrowthEntityUpdateMetadata({
          ...input,
          timestamp: undefined,
        }),
        "INTEGRITY_ERROR",
      );
    } finally {
      vi.useRealTimers();
    }
  });
});

/* =========================================================
   Stored metadata integrity
========================================================= */

describe("Growth update stored entity integrity", () => {
  it.each([
    null,
    undefined,
    [],
    "",
    1,
    true,
    {},
  ])("rejects invalid stored document %j", (value) => {
    expectDomainError(
      () => resolveGrowthEntityUpdateMetadata({
        ...input,
        stored: value,
      }),
      "INTEGRITY_ERROR",
    );
  });

  it.each([
    { id: "different-entity" },
    { userId: "different-user" },
    { schemaVersion: 999 },
    { version: 0 },
    { version: -1 },
    { version: 1.5 },
    { version: Infinity },
    { version: "5" },
    { createdAt: "invalid" },
    { updatedAt: "invalid" },
    { createdAt: timestamp },
    { archivedAt: "invalid" },
    { archivedAt: timestamp },
  ])("rejects corrupted stored metadata %j", (overrides) => {
    expectDomainError(
      () => resolveGrowthEntityUpdateMetadata({
        ...input,
        stored: {
          ...stored,
          ...overrides,
        },
      }),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects corrupted metadata even for no-ops", () => {
    expectDomainError(
      () => resolveGrowthEntityUpdateMetadata({
        ...input,
        stored: {
          ...stored,
          version: 0,
        },
        changed: false,
      }),
      "INTEGRITY_ERROR",
    );
  });

  it("verifies ownership before optimistic concurrency", () => {
    expectDomainError(
      () => resolveGrowthEntityUpdateMetadata({
        ...input,
        userId: "different-user",
        expectedVersion: 1,
      }),
      "INTEGRITY_ERROR",
    );
  });
});

/* =========================================================
   Version exhaustion
========================================================= */

describe("Growth update metadata version boundaries", () => {
  const maximum =
    GROWTH_VALIDATION_LIMITS.maximumVersion;

  it("advances to the maximum supported version", () => {
    expect(
      resolveGrowthEntityUpdateMetadata({
        ...input,
        stored: {
          ...stored,
          version: maximum - 1,
        },
        expectedVersion: maximum - 1,
      }).version,
    ).toBe(maximum);
  });

  it("rejects changes at the maximum version", () => {
    expectDomainError(
      () => resolveGrowthEntityUpdateMetadata({
        ...input,
        stored: {
          ...stored,
          version: maximum,
        },
        expectedVersion: maximum,
      }),
      "LIMIT_EXCEEDED",
    );
  });

  it("permits no-ops at the maximum version", () => {
    expect(
      resolveGrowthEntityUpdateMetadata({
        ...input,
        stored: {
          ...stored,
          version: maximum,
        },
        expectedVersion: maximum,
        changed: false,
      }).version,
    ).toBe(maximum);
  });
});

/* =========================================================
   Creation and update lifecycle
========================================================= */

describe("Growth entity metadata lifecycle", () => {
  it("updates newly created metadata", () => {
    const initial =
      createGrowthEntityMetadata({
        documentId: stored.id,
        userId: stored.userId,
        timestamp: createdAt,
      });

    const updated =
      resolveGrowthEntityUpdateMetadata({
        ...input,
        stored: initial,
        expectedVersion: initial.version,
      });

    expect(updated.version).toBe(2);
    expect(updated.createdAt).toBe(createdAt);
    expect(updated.updatedAt).toBe(timestamp);
  });

  it("advances consecutive updates without gaps", () => {
    let current =
      createGrowthEntityMetadata({
        documentId: stored.id,
        userId: stored.userId,
        timestamp: createdAt,
      });

    for (let expected = 2; expected <= 100; expected++) {
      current =
        resolveGrowthEntityUpdateMetadata({
          ...input,
          stored: current,
          expectedVersion: current.version,
        });

      expect(current.version).toBe(expected);
      expect(current.createdAt).toBe(createdAt);
    }
  });

  it("does not advance versions for interleaved no-ops", () => {
    let current =
      createGrowthEntityMetadata({
        documentId: stored.id,
        userId: stored.userId,
        timestamp: createdAt,
      });

    for (const changed of [
      true,
      false,
      true,
      false,
      false,
      true,
    ]) {
      current =
        resolveGrowthEntityUpdateMetadata({
          ...input,
          stored: current,
          expectedVersion: current.version,
          changed,
        });
    }

    expect(current.version).toBe(4);
  });
});

/* =========================================================
   Immutability and determinism
========================================================= */

describe("Growth update metadata immutability", () => {
  it("does not mutate the stored document", () => {
    const frozen = Object.freeze({
      ...stored,
    });

    resolveGrowthEntityUpdateMetadata({
      ...input,
      stored: frozen,
    });

    expect(frozen).toEqual(stored);
  });

  it("does not mutate the supplied input", () => {
    const frozen = Object.freeze({
      ...input,
      stored: Object.freeze({ ...stored }),
    });

    expect(() =>
      resolveGrowthEntityUpdateMetadata(frozen),
    ).not.toThrow();

    expect(frozen).toEqual(input);
  });

  it("returns independent metadata objects", () => {
    const first =
      resolveGrowthEntityUpdateMetadata(input);

    const second =
      resolveGrowthEntityUpdateMetadata(input);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });

  it("produces deterministic results with fixed inputs", () => {
    const expected =
      resolveGrowthEntityUpdateMetadata(input);

    for (let index = 0; index < 100; index++) {
      expect(
        resolveGrowthEntityUpdateMetadata(input),
      ).toEqual(expected);
    }
  });

  it("does not allow injected replacement metadata", () => {
    const supplied = {
      ...input,
      id: "different-entity",
      version: 999,
      schemaVersion: 999,
      createdAt: timestamp,
      updatedAt: createdAt,
    };

    const metadata =
      resolveGrowthEntityUpdateMetadata(supplied);

    expect(metadata.id).toBe(stored.id);
    expect(metadata.version).toBe(6);
    expect(metadata.schemaVersion)
      .toBe(stored.schemaVersion);
    expect(metadata.createdAt).toBe(createdAt);
    expect(metadata.updatedAt).toBe(timestamp);
  });
});
