import {
  describe,
  expect,
  it,
} from "vitest";

import { z } from "zod";

import {
  growthEntityShape,
  growthArchivableShape,
} from "@/lib/validation/growth/common";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthEntityMetadata,
  resolveGrowthEntityUpdateMetadata,
} from "./entityMetadata";

import {
  assertGrowthStoredEntityIntegrity,
} from "./entityIntegrity";

import {
  assertGrowthImmutableMetadata,
  prepareGrowthEntityDocument,
} from "./immutableMetadata";

const identity = {
  documentId: "skill-1",
  userId: "user-1",
};

const createdAt = "2026-12-11T10:00:00.000Z";
const updatedAt = "2026-12-11T11:00:00.000Z";
const archivedAt = "2026-12-11T12:00:00.000Z";
const restoredAt = "2026-12-11T13:00:00.000Z";

const schema = z.strictObject({
  ...growthEntityShape,
  ...growthArchivableShape,

  title: z.string().trim().min(1),

  favorite: z.boolean(),

  notes: z.string().optional(),

  tags: z.array(z.string()),
});

function createEntity() {
  const metadata = createGrowthEntityMetadata({
    ...identity,
    timestamp: createdAt,
  });

  return prepareGrowthEntityDocument(
    {
      ...metadata,
      title: "Guitar",
      favorite: false,
      tags: ["music"],
    },
    schema,
    metadata,
  );
}

function expectDomainError(
  action: () => unknown,
  code: string,
): void {
  expect(action).toThrow(GrowthDomainError);

  expect(action).toThrow(
    expect.objectContaining({ code }),
  );
}

describe("Growth entity persistence lifecycle", () => {
  it("creates a complete validated entity", () => {
    const entity = createEntity();

    expect(entity).toMatchObject({
      id: identity.documentId,
      userId: identity.userId,
      schemaVersion: 1,
      version: 1,
      createdAt,
      updatedAt: createdAt,
      title: "Guitar",
      favorite: false,
      tags: ["music"],
    });

    expect(() =>
      assertGrowthStoredEntityIntegrity(
        entity,
        identity,
      ),
    ).not.toThrow();

    expect(schema.safeParse(entity).success)
      .toBe(true);
  });

  it("updates an entity through the complete preparation pipeline", () => {
    const previous = createEntity();

    const metadata =
      resolveGrowthEntityUpdateMetadata({
        ...identity,
        stored: previous,
        expectedVersion: 1,
        changed: true,
        timestamp: updatedAt,
      });

    const updated =
      prepareGrowthEntityDocument(
        {
          ...previous,
          ...metadata,
          title: "  Acoustic guitar  ",
          favorite: true,
        },
        schema,
        metadata,
      );

    assertGrowthImmutableMetadata(
      previous,
      updated,
      identity.documentId,
      identity.userId,
    );

    expect(updated).toMatchObject({
      version: 2,
      createdAt,
      updatedAt,
      title: "Acoustic guitar",
      favorite: true,
    });

    expect(previous.version).toBe(1);
    expect(previous.title).toBe("Guitar");
    expect(previous.favorite).toBe(false);
  });

  it("preserves metadata during a no-op mutation", () => {
    const previous = createEntity();

    const metadata =
      resolveGrowthEntityUpdateMetadata({
        ...identity,
        stored: previous,
        expectedVersion: 1,
        changed: false,
        timestamp: updatedAt,
      });

    const prepared =
      prepareGrowthEntityDocument(
        {
          ...previous,
          ...metadata,
        },
        schema,
        metadata,
      );

    expect(prepared).toEqual(previous);
    expect(prepared).not.toBe(previous);
    expect(prepared.version).toBe(1);
    expect(prepared.updatedAt).toBe(createdAt);
  });

  it("archives and restores an entity without changing its identity", () => {
    const original = createEntity();

    const archiveMetadata =
      resolveGrowthEntityUpdateMetadata({
        ...identity,
        stored: original,
        expectedVersion: 1,
        changed: true,
        timestamp: archivedAt,
      });

    const archived =
      prepareGrowthEntityDocument(
        {
          ...original,
          ...archiveMetadata,
          archivedAt,
        },
        schema,
        archiveMetadata,
      );

    expect(archived.version).toBe(2);
    expect(archived.archivedAt).toBe(archivedAt);

    const restoreMetadata =
      resolveGrowthEntityUpdateMetadata({
        ...identity,
        stored: archived,
        expectedVersion: 2,
        changed: true,
        timestamp: restoredAt,
      });

    const restored =
      prepareGrowthEntityDocument(
        {
          ...archived,
          ...restoreMetadata,
          archivedAt: undefined,
        },
        schema,
        restoreMetadata,
      );

    expect(restored.version).toBe(3);
    expect(restored.updatedAt).toBe(restoredAt);
    expect(restored).not.toHaveProperty("archivedAt");

    assertGrowthImmutableMetadata(
      original,
      restored,
      identity.documentId,
      identity.userId,
    );
  });

  it("supports consecutive authoritative updates", () => {
    let current = createEntity();

    for (let index = 1; index <= 100; index++) {
      const previous = current;

      const timestamp = new Date(
        Date.parse(createdAt) + index * 1000,
      ).toISOString();

      const metadata =
        resolveGrowthEntityUpdateMetadata({
          ...identity,
          stored: previous,
          expectedVersion: index,
          changed: true,
          timestamp,
        });

      current = prepareGrowthEntityDocument(
        {
          ...previous,
          ...metadata,
          title: `Guitar ${index}`,
        },
        schema,
        metadata,
      );

      assertGrowthImmutableMetadata(
        previous,
        current,
        identity.documentId,
        identity.userId,
      );

      expect(current.version).toBe(index + 1);
      expect(current.updatedAt).toBe(timestamp);
      expect(current.createdAt).toBe(createdAt);
    }

    expect(current.version).toBe(101);
    expect(current.title).toBe("Guitar 100");
  });
});

describe("Growth entity lifecycle integrity failures", () => {
  it.each([2, 10, 100])(
    "rejects mismatched expected version %s",
    (expectedVersion) => {
      const entity = createEntity();

      expectDomainError(
        () =>
          resolveGrowthEntityUpdateMetadata({
            ...identity,
            stored: entity,
            expectedVersion,
            changed: true,
            timestamp: updatedAt,
          }),
        "VERSION_CONFLICT",
      );
    },
  );

  it("rejects stale no-op requests", () => {
    const entity = createEntity();

    expectDomainError(
      () =>
        resolveGrowthEntityUpdateMetadata({
          ...identity,
          stored: entity,
          expectedVersion: 2,
          changed: false,
        }),
      "VERSION_CONFLICT",
    );
  });

  it("rejects cross-user updates", () => {
    const entity = createEntity();

    expectDomainError(
      () =>
        resolveGrowthEntityUpdateMetadata({
          ...identity,
          userId: "user-2",
          stored: entity,
          expectedVersion: 1,
          changed: true,
          timestamp: updatedAt,
        }),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects updates against another document identity", () => {
    const entity = createEntity();

    expectDomainError(
      () =>
        resolveGrowthEntityUpdateMetadata({
          ...identity,
          documentId: "skill-2",
          stored: entity,
          expectedVersion: 1,
          changed: true,
          timestamp: updatedAt,
        }),
      "INTEGRITY_ERROR",
    );
  });

  it.each([
    { id: "skill-2" },
    { userId: "user-2" },
    { schemaVersion: 2 },
    { version: 100 },
    { createdAt: updatedAt },
    { updatedAt: createdAt },
  ])(
    "rejects metadata tampering during preparation: %j",
    (override) => {
      const entity = createEntity();

      const metadata =
        resolveGrowthEntityUpdateMetadata({
          ...identity,
          stored: entity,
          expectedVersion: 1,
          changed: true,
          timestamp: updatedAt,
        });

      expectDomainError(
        () =>
          prepareGrowthEntityDocument(
            {
              ...entity,
              ...metadata,
              ...override,
            },
            schema,
            metadata,
          ),
        "INTEGRITY_ERROR",
      );
    },
  );

  it("rejects an invalid domain mutation", () => {
    const entity = createEntity();

    const metadata =
      resolveGrowthEntityUpdateMetadata({
        ...identity,
        stored: entity,
        expectedVersion: 1,
        changed: true,
        timestamp: updatedAt,
      });

    expectDomainError(
      () =>
        prepareGrowthEntityDocument(
          {
            ...entity,
            ...metadata,
            title: "",
          },
          schema,
          metadata,
        ),
      "INTEGRITY_ERROR",
    );

    expect(entity.version).toBe(1);
    expect(entity.title).toBe("Guitar");
  });

  it("rejects backwards recording time", () => {
    const entity = createEntity();

    expectDomainError(
      () =>
        resolveGrowthEntityUpdateMetadata({
          ...identity,
          stored: entity,
          expectedVersion: 1,
          changed: true,
          timestamp: "2026-12-10T10:00:00.000Z",
        }),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects corrupted authoritative metadata", () => {
    const entity = createEntity();

    expectDomainError(
      () =>
        resolveGrowthEntityUpdateMetadata({
          ...identity,
          stored: {
            ...entity,
            version: 0,
          },
          expectedVersion: 1,
          changed: true,
          timestamp: updatedAt,
        }),
      "INTEGRITY_ERROR",
    );
  });
});

describe("Growth entity lifecycle input immutability", () => {
  it("supports frozen authoritative documents", () => {
    const entity = createEntity();

    Object.freeze(entity.tags);
    Object.freeze(entity);

    const metadata =
      resolveGrowthEntityUpdateMetadata({
        ...identity,
        stored: entity,
        expectedVersion: 1,
        changed: true,
        timestamp: updatedAt,
      });

    const candidate = Object.freeze({
      ...entity,
      ...metadata,
      favorite: true,
    });

    const prepared =
      prepareGrowthEntityDocument(
        candidate,
        schema,
        metadata,
      );

    expect(prepared.favorite).toBe(true);
    expect(entity.favorite).toBe(false);
    expect(entity.version).toBe(1);
    expect(prepared.version).toBe(2);
    expect(prepared.tags).not.toBe(entity.tags);
  });

  it("produces deterministic results from identical inputs", () => {
    const entity = createEntity();

    const input = {
      ...identity,
      stored: entity,
      expectedVersion: 1,
      changed: true,
      timestamp: updatedAt,
    };

    const firstMetadata =
      resolveGrowthEntityUpdateMetadata(input);

    const secondMetadata =
      resolveGrowthEntityUpdateMetadata(input);

    const first = prepareGrowthEntityDocument(
      {
        ...entity,
        ...firstMetadata,
        favorite: true,
      },
      schema,
      firstMetadata,
    );

    const second = prepareGrowthEntityDocument(
      {
        ...entity,
        ...secondMetadata,
        favorite: true,
      },
      schema,
      secondMetadata,
    );

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.tags).not.toBe(second.tags);
  });
});
