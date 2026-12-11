import {
  describe,
  expect,
  it,
} from "vitest";

import {
  assertGrowthStoredEntityIntegrity,
} from "./entityIntegrity";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

const expectation = {
  documentId: "skill-1",
  userId: "user-1",
};

const entity = {
  id: "skill-1",
  userId: "user-1",
  schemaVersion: 1,
  version: 1,
  createdAt: "2026-12-11T10:00:00.000Z",
  updatedAt: "2026-12-11T12:00:00.000Z",
};

function assertIntegrity(value: unknown): void {
  assertGrowthStoredEntityIntegrity(
    value,
    expectation,
  );
}

function expectIntegrityFailure(value: unknown): void {
  expect(() => assertIntegrity(value)).toThrow(
    GrowthDomainError,
  );

  expect(() => assertIntegrity(value)).toThrow(
    expect.objectContaining({
      code: "INTEGRITY_ERROR",
    }),
  );
}

describe("Growth stored entity integrity", () => {
  it("accepts valid stored entity metadata", () => {
    expect(() => assertIntegrity(entity))
      .not.toThrow();
  });

  it("accepts domain-specific entity fields", () => {
    expect(() =>
      assertIntegrity({
        ...entity,
        title: "Guitar",
        proficiency: 3,
        favorite: false,
      }),
    ).not.toThrow();
  });

  it.each([
    null,
    undefined,
    [],
    "entity",
    123,
    true,
  ])("rejects invalid entity value %s", (value) => {
    expectIntegrityFailure(value);
  });

  it.each([
    "id",
    "userId",
    "schemaVersion",
    "version",
    "createdAt",
    "updatedAt",
  ])("rejects missing metadata field %s", (field) => {
    const incomplete: Record<string, unknown> = {
      ...entity,
    };

    delete incomplete[field];

    expectIntegrityFailure(incomplete);
  });

  it("rejects document identifier mismatches", () => {
    expectIntegrityFailure({
      ...entity,
      id: "skill-2",
    });
  });

  it("rejects ownership mismatches", () => {
    expectIntegrityFailure({
      ...entity,
      userId: "user-2",
    });
  });

  it.each([
    0,
    -1,
    2,
    "1",
    null,
  ])("rejects unsupported schema version %s", (value) => {
    expectIntegrityFailure({
      ...entity,
      schemaVersion: value,
    });
  });

  it.each([
    0,
    -1,
    1.5,
    Infinity,
    NaN,
    Number.MAX_SAFE_INTEGER + 1,
    "1",
  ])("rejects invalid entity version %s", (value) => {
    expectIntegrityFailure({
      ...entity,
      version: value,
    });
  });

  it("accepts the maximum supported version", () => {
    expect(() =>
      assertIntegrity({
        ...entity,
        version: Number.MAX_SAFE_INTEGER,
      }),
    ).not.toThrow();
  });

  it("rejects updates preceding creation", () => {
    expectIntegrityFailure({
      ...entity,
      updatedAt: "2026-12-10T12:00:00.000Z",
    });
  });

  it("accepts equal creation and update times", () => {
    expect(() =>
      assertIntegrity({
        ...entity,
        updatedAt: entity.createdAt,
      }),
    ).not.toThrow();
  });

  it.each([
    "createdAt",
    "updatedAt",
  ])("rejects noncanonical %s", (field) => {
    expectIntegrityFailure({
      ...entity,
      [field]: "2026-12-11T11:00:00.000+01:00",
    });
  });
});

describe("Growth stored archive integrity", () => {
  it("accepts an active entity", () => {
    expect(() => assertIntegrity(entity))
      .not.toThrow();
  });

  it("accepts an absent optional archive timestamp", () => {
    expect(() =>
      assertIntegrity({
        ...entity,
        archivedAt: undefined,
      }),
    ).not.toThrow();
  });

  it.each([
    "2026-12-11T10:00:00.000Z",
    "2026-12-11T11:00:00.000Z",
    "2026-12-11T12:00:00.000Z",
  ])("accepts valid archive timestamp %s", (archivedAt) => {
    expect(() =>
      assertIntegrity({
        ...entity,
        archivedAt,
      }),
    ).not.toThrow();
  });

  it.each([
    null,
    123,
    "",
    "invalid",
    "2026-12-11T11:00:00.000+01:00",
    "2026-02-30T11:00:00.000Z",
  ])("rejects invalid archive timestamp %s", (archivedAt) => {
    expectIntegrityFailure({
      ...entity,
      archivedAt,
    });
  });

  it("rejects archiving before creation", () => {
    expectIntegrityFailure({
      ...entity,
      archivedAt: "2026-12-11T09:00:00.000Z",
    });
  });

  it("rejects archiving after the last update", () => {
    expectIntegrityFailure({
      ...entity,
      archivedAt: "2026-12-11T13:00:00.000Z",
    });
  });
});

describe("Growth stored identity expectations", () => {
  it.each([
    { documentId: "", userId: "user-1" },
    { documentId: "skill-1", userId: "" },
    { documentId: "invalid/id", userId: "user-1" },
    { documentId: "skill-1", userId: "invalid/id" },
  ])("rejects invalid expectations %j", (invalid) => {
    expect(() =>
      assertGrowthStoredEntityIntegrity(
        entity,
        invalid,
      ),
    ).toThrow(GrowthDomainError);
  });
});

describe("Growth stored entity immutability", () => {
  it("does not mutate the supplied entity", () => {
    const frozen = Object.freeze({
      ...entity,
      archivedAt: entity.updatedAt,
    });

    const original = { ...frozen };

    expect(() => assertIntegrity(frozen))
      .not.toThrow();

    expect(frozen).toEqual(original);
  });

  it("does not mutate the supplied expectation", () => {
    const frozen = Object.freeze({
      ...expectation,
    });

    expect(() =>
      assertGrowthStoredEntityIntegrity(
        entity,
        frozen,
      ),
    ).not.toThrow();

    expect(frozen).toEqual(expectation);
  });
});
