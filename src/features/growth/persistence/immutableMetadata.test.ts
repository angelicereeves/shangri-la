import {
  describe,
  expect,
  it,
} from "vitest";

import { z } from "zod";

import {
  growthEntityShape,
} from "@/lib/validation/growth/common";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthEntityMetadata,
  resolveGrowthEntityUpdateMetadata,
} from "./entityMetadata";

import {
  assertGrowthImmutableMetadata,
  assertGrowthControlledMetadata,
  prepareGrowthEntityDocument,
} from "./immutableMetadata";

const createdAt =
  "2026-12-11T10:00:00.000Z";

const updatedAt =
  "2026-12-11T12:00:00.000Z";

const metadata =
  createGrowthEntityMetadata({
    documentId: "skill-1",
    userId: "user-1",
    timestamp: createdAt,
  });

const document = {
  ...metadata,
  title: "Guitar",
  favorite: false,
  tags: ["music"],
};

const schema = z.strictObject({
  ...growthEntityShape,
  title: z.string().min(1),
  favorite: z.boolean(),
  tags: z.array(z.string()),
  archivedAt: z.string().optional(),
});

const updatedMetadata =
  resolveGrowthEntityUpdateMetadata({
    stored: document,
    documentId: document.id,
    userId: document.userId,
    expectedVersion: document.version,
    changed: true,
    timestamp: updatedAt,
  });

const updatedDocument = {
  ...document,
  ...updatedMetadata,
  title: "Acoustic guitar",
  favorite: true,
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
   Immutable identity enforcement
========================================================= */

describe("Growth immutable entity metadata", () => {
  it("accepts unchanged documents", () => {
    expect(() =>
      assertGrowthImmutableMetadata(
        document,
        document,
        document.id,
        document.userId,
      ),
    ).not.toThrow();
  });

  it("accepts valid domain and version changes", () => {
    expect(() =>
      assertGrowthImmutableMetadata(
        document,
        updatedDocument,
        document.id,
        document.userId,
      ),
    ).not.toThrow();
  });

  it.each([
    { id: "different-entity" },
    { userId: "different-user" },
    { schemaVersion: 999 },
    { createdAt: "2020-01-01T00:00:00.000Z" },
  ])("rejects changed immutable metadata %j", (overrides) => {
    expectIntegrityError(() =>
      assertGrowthImmutableMetadata(
        document,
        {
          ...updatedDocument,
          ...overrides,
        },
        document.id,
        document.userId,
      ),
    );
  });

  it.each([
    "id",
    "userId",
    "schemaVersion",
    "createdAt",
  ])("rejects missing immutable field %s", (field) => {
    const candidate: Record<string, unknown> = {
      ...updatedDocument,
    };

    delete candidate[field];

    expectIntegrityError(() =>
      assertGrowthImmutableMetadata(
        document,
        candidate,
        document.id,
        document.userId,
      ),
    );
  });

  it("rejects matching documents belonging to another user", () => {
    const foreign = {
      ...document,
      userId: "foreign-user",
    };

    expectIntegrityError(() =>
      assertGrowthImmutableMetadata(
        foreign,
        foreign,
        document.id,
        document.userId,
      ),
    );
  });

  it("rejects matching documents with incorrect identity", () => {
    const foreign = {
      ...document,
      id: "different-entity",
    };

    expectIntegrityError(() =>
      assertGrowthImmutableMetadata(
        foreign,
        foreign,
        document.id,
        document.userId,
      ),
    );
  });

  it("rejects corrupted previous metadata", () => {
    expectIntegrityError(() =>
      assertGrowthImmutableMetadata(
        {
          ...document,
          version: 0,
        },
        updatedDocument,
        document.id,
        document.userId,
      ),
    );
  });

  it("rejects corrupted candidate metadata", () => {
    expectIntegrityError(() =>
      assertGrowthImmutableMetadata(
        document,
        {
          ...updatedDocument,
          updatedAt: "invalid",
        },
        document.id,
        document.userId,
      ),
    );
  });

  it("permits archive state changes", () => {
    expect(() =>
      assertGrowthImmutableMetadata(
        document,
        {
          ...updatedDocument,
          archivedAt: updatedAt,
        },
        document.id,
        document.userId,
      ),
    ).not.toThrow();
  });
});

/* =========================================================
   Controlled metadata enforcement
========================================================= */

describe("Growth controlled entity metadata", () => {
  it("accepts trusted creation metadata", () => {
    expect(() =>
      assertGrowthControlledMetadata(
        document,
        metadata,
      ),
    ).not.toThrow();
  });

  it("accepts trusted update metadata", () => {
    expect(() =>
      assertGrowthControlledMetadata(
        updatedDocument,
        updatedMetadata,
      ),
    ).not.toThrow();
  });

  it.each([
    { id: "different-entity" },
    { userId: "different-user" },
    { schemaVersion: 999 },
    { version: 1 },
    { version: 3 },
    { version: 100 },
    { createdAt: "2020-01-01T00:00:00.000Z" },
    { updatedAt: createdAt },
    { updatedAt: "2026-12-11T13:00:00.000Z" },
  ])("rejects unexpected metadata %j", (overrides) => {
    expectIntegrityError(() =>
      assertGrowthControlledMetadata(
        {
          ...updatedDocument,
          ...overrides,
        },
        updatedMetadata,
      ),
    );
  });

  it.each([
    "id",
    "userId",
    "schemaVersion",
    "version",
    "createdAt",
    "updatedAt",
  ])("rejects missing controlled field %s", (field) => {
    const candidate: Record<string, unknown> = {
      ...updatedDocument,
    };

    delete candidate[field];

    expectIntegrityError(() =>
      assertGrowthControlledMetadata(
        candidate,
        updatedMetadata,
      ),
    );
  });

  it.each([
    null,
    undefined,
    [],
    {},
    "",
    1,
    true,
  ])("rejects invalid candidate %j", (candidate) => {
    expectIntegrityError(() =>
      assertGrowthControlledMetadata(
        candidate,
        metadata,
      ),
    );
  });

  it("rejects corrupted expected metadata", () => {
    expectIntegrityError(() =>
      assertGrowthControlledMetadata(
        document,
        {
          ...metadata,
          version: 0,
        },
      ),
    );
  });

  it("allows unrelated domain fields", () => {
    expect(() =>
      assertGrowthControlledMetadata(
        {
          ...document,
          additionalDomainField: true,
        },
        metadata,
      ),
    ).not.toThrow();
  });
});

/* =========================================================
   Complete document preparation
========================================================= */

describe("Growth entity document preparation", () => {
  it("prepares a complete new entity", () => {
    expect(
      prepareGrowthEntityDocument(
        document,
        schema,
        metadata,
      ),
    ).toEqual(document);
  });

  it("prepares a complete updated entity", () => {
    expect(
      prepareGrowthEntityDocument(
        updatedDocument,
        schema,
        updatedMetadata,
      ),
    ).toEqual(updatedDocument);
  });

  it("rejects incorrect metadata before schema parsing", () => {
    let parsed = false;

    const trackingSchema = schema.transform(
      (value) => {
        parsed = true;
        return value;
      },
    );

    expectIntegrityError(() =>
      prepareGrowthEntityDocument(
        {
          ...document,
          version: 100,
        },
        trackingSchema,
        metadata,
      ),
    );

    expect(parsed).toBe(false);
  });

  it("rejects invalid domain-specific fields", () => {
    expectIntegrityError(() =>
      prepareGrowthEntityDocument(
        {
          ...document,
          title: "",
        },
        schema,
        metadata,
      ),
    );
  });

  it("rejects unknown domain-specific fields", () => {
    expectIntegrityError(() =>
      prepareGrowthEntityDocument(
        {
          ...document,
          unexpected: true,
        },
        schema,
        metadata,
      ),
    );
  });

  it("permits stable domain normalization", () => {
    const normalizedSchema = schema.extend({
      title: z.string().trim().min(1),
    });

    expect(
      prepareGrowthEntityDocument(
        {
          ...document,
          title: "  Guitar  ",
        },
        normalizedSchema,
        metadata,
      ),
    ).toEqual(document);
  });

  it.each([
    { id: "different-entity" },
    { userId: "different-user" },
    { version: 100 },
    { createdAt: "2020-01-01T00:00:00.000Z" },
    { updatedAt: updatedAt },
  ])("rejects schema-transformed metadata %j", (overrides) => {
    const transformedSchema = schema.transform(
      (value) => ({
        ...value,
        ...overrides,
      }),
    );

    expectIntegrityError(() =>
      prepareGrowthEntityDocument(
        document,
        transformedSchema,
        metadata,
      ),
    );
  });

  it("rejects schemas that remove controlled metadata", () => {
    const transformedSchema = schema.transform(
      (value) => {
        const remaining = { ...value };
        Reflect.deleteProperty(remaining, "version");
        return remaining;
      },
    );

    expectIntegrityError(() =>
      prepareGrowthEntityDocument(
        document,
        transformedSchema,
        metadata,
      ),
    );
  });

  it("removes undefined optional properties", () => {
    const prepared =
      prepareGrowthEntityDocument(
        {
          ...document,
          archivedAt: undefined,
        },
        schema,
        metadata,
      );

    expect(
      Object.hasOwn(prepared, "archivedAt"),
    ).toBe(false);
  });

  it("preserves valid archive metadata", () => {
    const archived = {
      ...updatedDocument,
      archivedAt: updatedAt,
    };

    expect(
      prepareGrowthEntityDocument(
        archived,
        schema,
        updatedMetadata,
      ),
    ).toEqual(archived);
  });
});

/* =========================================================
   Complete entity lifecycle
========================================================= */

describe("Growth protected entity lifecycle", () => {
  it("preserves identity across consecutive updates", () => {
    let current =
      prepareGrowthEntityDocument(
        document,
        schema,
        metadata,
      );

    for (let index = 2; index <= 100; index++) {
      const nextMetadata =
        resolveGrowthEntityUpdateMetadata({
          stored: current,
          documentId: document.id,
          userId: document.userId,
          expectedVersion: index - 1,
          changed: true,
          timestamp: updatedAt,
        });

      const next =
        prepareGrowthEntityDocument(
          {
            ...current,
            ...nextMetadata,
            title: `Skill ${index}`,
          },
          schema,
          nextMetadata,
        );

      assertGrowthImmutableMetadata(
        current,
        next,
        document.id,
        document.userId,
      );

      expect(next.version).toBe(index);
      expect(next.createdAt).toBe(createdAt);

      current = next;
    }

    expect(current.version).toBe(100);
    expect(current.id).toBe(document.id);
    expect(current.userId).toBe(document.userId);
  });

  it("preserves controlled metadata through no-ops", () => {
    const unchanged =
      resolveGrowthEntityUpdateMetadata({
        stored: document,
        documentId: document.id,
        userId: document.userId,
        expectedVersion: document.version,
        changed: false,
        timestamp: updatedAt,
      });

    expect(
      prepareGrowthEntityDocument(
        document,
        schema,
        unchanged,
      ),
    ).toEqual(document);
  });
});

/* =========================================================
   Immutability and determinism
========================================================= */

describe("Growth protected document immutability", () => {
  it("does not mutate source documents or metadata", () => {
    const frozenDocument = Object.freeze({
      ...document,
      tags: Object.freeze([...document.tags]),
    });

    const frozenMetadata =
      Object.freeze({ ...metadata });

    expect(
      prepareGrowthEntityDocument(
        frozenDocument,
        schema,
        frozenMetadata,
      ),
    ).toEqual(document);

    expect(frozenDocument).toEqual(document);
    expect(frozenMetadata).toEqual(metadata);
  });

  it("returns independent prepared documents", () => {
    const first =
      prepareGrowthEntityDocument(
        document,
        schema,
        metadata,
      );

    const second =
      prepareGrowthEntityDocument(
        document,
        schema,
        metadata,
      );

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.tags).not.toBe(second.tags);
  });

  it("produces deterministic repeated results", () => {
    for (let index = 0; index < 100; index++) {
      expect(
        prepareGrowthEntityDocument(
          document,
          schema,
          metadata,
        ),
      ).toEqual(document);
    }
  });
});
