import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_INITIAL_ENTITY_VERSION,
} from "@/config/growth";

import {
  isCanonicalGrowthTimestamp,
} from "@/lib/firebase/growthTimestamps";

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
} from "./entityMetadata";

const timestamp =
  "2026-12-11T12:00:00.000Z";

const input = {
  documentId: "skill-1",
  userId: "user-1",
  timestamp,
};

function expectIntegrityError(
  action: () => unknown,
): void {
  expect(action).toThrow(GrowthDomainError);

  expect(action).toThrow(
    expect.objectContaining({
      code: "INTEGRITY_ERROR",
    }),
  );
}

/* =========================================================
   Initial metadata construction
========================================================= */

describe("Growth entity creation metadata", () => {
  it("constructs complete initial metadata", () => {
    expect(
      createGrowthEntityMetadata(input),
    ).toEqual({
      id: "skill-1",
      userId: "user-1",
      schemaVersion: GROWTH_SCHEMA_VERSION,
      version: GROWTH_INITIAL_ENTITY_VERSION,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  });

  it("uses the current application schema version", () => {
    expect(
      createGrowthEntityMetadata(input).schemaVersion,
    ).toBe(GROWTH_SCHEMA_VERSION);
  });

  it("uses the configured initial entity version", () => {
    expect(
      createGrowthEntityMetadata(input).version,
    ).toBe(GROWTH_INITIAL_ENTITY_VERSION);
  });

  it("assigns the same creation and update timestamps", () => {
    const metadata =
      createGrowthEntityMetadata(input);

    expect(metadata.createdAt)
      .toBe(metadata.updatedAt);
  });

  it("does not create an archive timestamp", () => {
    const metadata =
      createGrowthEntityMetadata(input);

    expect(
      Object.hasOwn(metadata, "archivedAt"),
    ).toBe(false);
  });

  it("does not introduce domain-specific fields", () => {
    const metadata =
      createGrowthEntityMetadata(input);

    expect(Object.keys(metadata).sort()).toEqual([
      "createdAt",
      "id",
      "schemaVersion",
      "updatedAt",
      "userId",
      "version",
    ]);
  });

  it("produces metadata accepted by the common schema", () => {
    expect(
      growthEntitySchema.safeParse(
        createGrowthEntityMetadata(input),
      ).success,
    ).toBe(true);
  });

  it("produces metadata accepted by stored entity integrity", () => {
    expect(() =>
      assertGrowthStoredEntityIntegrity(
        createGrowthEntityMetadata(input),
        {
          documentId: input.documentId,
          userId: input.userId,
        },
      ),
    ).not.toThrow();
  });
});

/* =========================================================
   Trusted clock behavior
========================================================= */

describe("Growth entity creation timestamps", () => {
  it("generates a canonical timestamp when omitted", () => {
    const metadata =
      createGrowthEntityMetadata({
        documentId: input.documentId,
        userId: input.userId,
      });

    expect(
      isCanonicalGrowthTimestamp(metadata.createdAt),
    ).toBe(true);

    expect(metadata.updatedAt)
      .toBe(metadata.createdAt);
  });

  it("uses the trusted current clock", () => {
    vi.useFakeTimers();

    try {
      vi.setSystemTime(new Date(timestamp));

      const metadata =
        createGrowthEntityMetadata({
          documentId: input.documentId,
          userId: input.userId,
        });

      expect(metadata.createdAt).toBe(timestamp);
      expect(metadata.updatedAt).toBe(timestamp);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    "0001-01-01T00:00:00.000Z",
    "2000-02-29T12:00:00.000Z",
    "2026-12-11T12:00:00.000Z",
    "9999-12-31T23:59:59.999Z",
  ])("accepts canonical timestamp %s", (value) => {
    const metadata =
      createGrowthEntityMetadata({
        ...input,
        timestamp: value,
      });

    expect(metadata.createdAt).toBe(value);
    expect(metadata.updatedAt).toBe(value);
  });

  it.each([
    "",
    "invalid",
    "2026-12-11",
    "2026-12-11T12:00:00Z",
    "2026-12-11T12:00:00.00Z",
    "2026-12-11T13:00:00.000+01:00",
    "2026-02-30T12:00:00.000Z",
    "2026-13-01T12:00:00.000Z",
    "0000-01-01T00:00:00.000Z",
    "+010000-01-01T00:00:00.000Z",
    null,
    123,
    true,
    {},
    [],
    new Date(timestamp),
  ])("rejects invalid trusted timestamp %s", (value) => {
    expectIntegrityError(() =>
      createGrowthEntityMetadata({
        ...input,
        timestamp: value as string,
      }),
    );
  });
});

/* =========================================================
   Identity enforcement
========================================================= */

describe("Growth entity creation identity", () => {
  const invalidIdentifiers = [
    "",
    " ",
    " skill-1",
    "skill-1 ",
    "invalid/id",
    ".",
    "..",
    "__reserved__",
    "invalid\u0000id",
    "a".repeat(151),
    undefined,
    null,
    123,
    true,
    {},
    [],
  ];

  it.each(invalidIdentifiers)(
    "rejects invalid document identifier %s",
    (value) => {
      expectIntegrityError(() =>
        createGrowthEntityMetadata({
          ...input,
          documentId: value as string,
        }),
      );
    },
  );

  it.each(invalidIdentifiers)(
    "rejects invalid user identifier %s",
    (value) => {
      expectIntegrityError(() =>
        createGrowthEntityMetadata({
          ...input,
          userId: value as string,
        }),
      );
    },
  );

  it("preserves valid document identifiers", () => {
    expect(
      createGrowthEntityMetadata({
        ...input,
        documentId: "learning-item_123",
      }).id,
    ).toBe("learning-item_123");
  });

  it("preserves valid user identifiers", () => {
    expect(
      createGrowthEntityMetadata({
        ...input,
        userId: "firebase-user_123",
      }).userId,
    ).toBe("firebase-user_123");
  });
});

/* =========================================================
   Server-owned metadata
========================================================= */

describe("Growth server-owned creation metadata", () => {
  it("does not accept injected version values", () => {
    const supplied = {
      ...input,
      version: 999,
      schemaVersion: 999,
    };

    const metadata =
      createGrowthEntityMetadata(supplied);

    expect(metadata.version)
      .toBe(GROWTH_INITIAL_ENTITY_VERSION);

    expect(metadata.schemaVersion)
      .toBe(GROWTH_SCHEMA_VERSION);
  });

  it("does not accept injected entity identifiers", () => {
    const supplied = {
      ...input,
      id: "different-entity",
    };

    expect(
      createGrowthEntityMetadata(supplied).id,
    ).toBe(input.documentId);
  });

  it("does not accept injected creation timestamps", () => {
    const supplied = {
      ...input,
      createdAt: "2000-01-01T00:00:00.000Z",
      updatedAt: "2001-01-01T00:00:00.000Z",
    };

    const metadata =
      createGrowthEntityMetadata(supplied);

    expect(metadata.createdAt).toBe(timestamp);
    expect(metadata.updatedAt).toBe(timestamp);
  });

  it("does not accept injected archive metadata", () => {
    const supplied = {
      ...input,
      archivedAt: timestamp,
    };

    expect(
      Object.hasOwn(
        createGrowthEntityMetadata(supplied),
        "archivedAt",
      ),
    ).toBe(false);
  });
});

/* =========================================================
   Immutability and determinism
========================================================= */

describe("Growth creation metadata immutability", () => {
  it("does not mutate the supplied input", () => {
    const frozen = Object.freeze({
      ...input,
    });

    expect(() =>
      createGrowthEntityMetadata(frozen),
    ).not.toThrow();

    expect(frozen).toEqual(input);
  });

  it("returns independent metadata objects", () => {
    const first =
      createGrowthEntityMetadata(input);

    const second =
      createGrowthEntityMetadata(input);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });

  it("produces deterministic metadata with a fixed timestamp", () => {
    const expected =
      createGrowthEntityMetadata(input);

    for (let index = 0; index < 100; index++) {
      expect(
        createGrowthEntityMetadata(input),
      ).toEqual(expected);
    }
  });

  it("keeps metadata independent across different entities", () => {
    const first =
      createGrowthEntityMetadata(input);

    const second =
      createGrowthEntityMetadata({
        ...input,
        documentId: "skill-2",
        userId: "user-2",
      });

    expect(first.id).toBe("skill-1");
    expect(first.userId).toBe("user-1");

    expect(second.id).toBe("skill-2");
    expect(second.userId).toBe("user-2");
  });
});
