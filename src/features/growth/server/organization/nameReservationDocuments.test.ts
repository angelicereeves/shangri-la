import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  createGrowthOrganizationNameReservationIdentity,
  deriveGrowthOrganizationNameReservationId,
} from "./nameReservationIdentity";

import {
  prepareGrowthOrganizationNameReservation,
  parseGrowthOrganizationNameReservation,
} from "./nameReservationDocuments";

import type {
  GrowthOrganizationNameScope,
} from "@/types/growth/organization";

const USER_ID = "user-1";
const ENTITY_ID = "entity-1";
const TIMESTAMP = "2026-12-13T12:00:00.000Z";

const scopes = [
  { kind: "domain" },
  { kind: "category", domainId: "domain-1" },
  { kind: "subcategory", categoryId: "category-1" },
  { kind: "tag" },
] as const;

function createFixture(
  scope: GrowthOrganizationNameScope = {
    kind: "domain",
  },
  name = "Development",
) {
  const identity =
    createGrowthOrganizationNameReservationIdentity(
      scope,
      name,
    );

  const documentId =
    deriveGrowthOrganizationNameReservationId(
      identity,
    );

  const input = {
    userId: USER_ID,
    entityId: ENTITY_ID,
    timestamp: TIMESTAMP,
    identity,
  };

  const expectation = {
    documentId,
    userId: USER_ID,
    identity,
  };

  const document =
    prepareGrowthOrganizationNameReservation(input);

  return {
    identity,
    documentId,
    input,
    expectation,
    document,
  };
}

/* =========================================================
   Reservation document preparation
========================================================= */

describe("organization reservation document preparation", () => {
  it.each(scopes)(
    "prepares a canonical $kind reservation",
    (scope) => {
      const fixture = createFixture(scope);

      expect(fixture.document).toEqual({
        id: fixture.documentId,
        userId: USER_ID,
        entityId: ENTITY_ID,
        scope,
        normalizedName: "development",
        createdAt: TIMESTAMP,
      });
    },
  );

  it.each(scopes)(
    "produces a valid round-trip $kind document",
    (scope) => {
      const fixture = createFixture(scope);

      expect(
        parseGrowthOrganizationNameReservation(
          fixture.document,
          fixture.expectation,
        ),
      ).toEqual(fixture.document);
    },
  );

  it("preserves canonical Unicode names", () => {
    const fixture = createFixture(
      { kind: "domain" },
      "CAFE\u0301",
    );

    expect(
      fixture.document.normalizedName,
    ).toBe("café");
  });

  it("produces deterministic documents for identical inputs", () => {
    const fixture = createFixture();

    expect(
      prepareGrowthOrganizationNameReservation(
        fixture.input,
      ),
    ).toEqual(fixture.document);
  });

  it("does not include mutable entity metadata", () => {
    const { document } = createFixture();

    expect(document).not.toHaveProperty("version");
    expect(document).not.toHaveProperty("updatedAt");
    expect(document).not.toHaveProperty("archivedAt");
    expect(document).not.toHaveProperty("schemaVersion");
  });

  it.each([
    { userId: "" },
    { userId: "invalid/user" },
    { entityId: "" },
    { entityId: "invalid/entity" },
    { timestamp: "invalid-timestamp" },
    { timestamp: "2026-12-13" },
  ])("rejects invalid preparation input %#", (changes) => {
    const fixture = createFixture();

    expect(() =>
      prepareGrowthOrganizationNameReservation({
        ...fixture.input,
        ...changes,
      }),
    ).toThrow();
  });

  it("rejects a noncanonical reservation identity", () => {
    const fixture = createFixture();

    expect(() =>
      prepareGrowthOrganizationNameReservation({
        ...fixture.input,
        identity: {
          scope: { kind: "domain" },
          normalizedName: "Development",
        },
      }),
    ).toThrow();
  });

  it("rejects self-parent category reservations", () => {
    const fixture = createFixture();

    expect(() =>
      prepareGrowthOrganizationNameReservation({
        ...fixture.input,
        identity: {
          scope: {
            kind: "category",
            domainId: ENTITY_ID,
          },
          normalizedName: "development",
        },
      }),
    ).toThrow();
  });

  it("rejects self-parent subcategory reservations", () => {
    const fixture = createFixture();

    expect(() =>
      prepareGrowthOrganizationNameReservation({
        ...fixture.input,
        identity: {
          scope: {
            kind: "subcategory",
            categoryId: ENTITY_ID,
          },
          normalizedName: "development",
        },
      }),
    ).toThrow();
  });

  it("does not mutate preparation inputs", () => {
    const fixture = createFixture();

    const original = structuredClone(fixture.input);

    prepareGrowthOrganizationNameReservation(
      fixture.input,
    );

    expect(fixture.input).toEqual(original);
  });
});

/* =========================================================
   Stored reservation integrity
========================================================= */

describe("stored organization reservation integrity", () => {
  it("rejects a mismatched reference identifier", () => {
    const fixture = createFixture();

    expect(() =>
      parseGrowthOrganizationNameReservation(
        fixture.document,
        {
          ...fixture.expectation,
          documentId: "b".repeat(64),
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects a mismatched stored identifier", () => {
    const fixture = createFixture();

    expect(() =>
      parseGrowthOrganizationNameReservation(
        {
          ...fixture.document,
          id: "b".repeat(64),
        },
        fixture.expectation,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects incorrect stored ownership", () => {
    const fixture = createFixture();

    expect(() =>
      parseGrowthOrganizationNameReservation(
        {
          ...fixture.document,
          userId: "another-user",
        },
        fixture.expectation,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects an incorrect normalized name", () => {
    const fixture = createFixture();

    expect(() =>
      parseGrowthOrganizationNameReservation(
        {
          ...fixture.document,
          normalizedName: "programming",
        },
        fixture.expectation,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects an incorrect scope kind", () => {
    const fixture = createFixture();

    expect(() =>
      parseGrowthOrganizationNameReservation(
        {
          ...fixture.document,
          scope: { kind: "tag" },
        },
        fixture.expectation,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects an incorrect category parent", () => {
    const fixture = createFixture({
      kind: "category",
      domainId: "domain-1",
    });

    expect(() =>
      parseGrowthOrganizationNameReservation(
        {
          ...fixture.document,
          scope: {
            kind: "category",
            domainId: "domain-2",
          },
        },
        fixture.expectation,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects an incorrect subcategory parent", () => {
    const fixture = createFixture({
      kind: "subcategory",
      categoryId: "category-1",
    });

    expect(() =>
      parseGrowthOrganizationNameReservation(
        {
          ...fixture.document,
          scope: {
            kind: "subcategory",
            categoryId: "category-2",
          },
        },
        fixture.expectation,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it.each([
    null,
    undefined,
    [],
    {},
    "invalid",
    123,
  ])("rejects malformed stored documents %#", (stored) => {
    const fixture = createFixture();

    expect(() =>
      parseGrowthOrganizationNameReservation(
        stored,
        fixture.expectation,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it.each([
    { entityId: "" },
    { entityId: "invalid/entity" },
    { normalizedName: "Development" },
    { createdAt: "invalid" },
    { unexpected: true },
    { unexpected: undefined },
    { version: 1 },
  ])("rejects invalid stored fields %#", (changes) => {
    const fixture = createFixture();

    expect(() =>
      parseGrowthOrganizationNameReservation(
        {
          ...fixture.document,
          ...changes,
        },
        fixture.expectation,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("accepts a valid reservation held by another entity", () => {
    const fixture = createFixture();

    const stored = {
      ...fixture.document,
      entityId: "another-entity",
    };

    const result =
      parseGrowthOrganizationNameReservation(
        stored,
        fixture.expectation,
      );

    expect(result.entityId).toBe("another-entity");
  });

  it("does not mutate stored documents or expectations", () => {
    const fixture = createFixture();

    const originalDocument =
      structuredClone(fixture.document);

    const originalExpectation =
      structuredClone(fixture.expectation);

    parseGrowthOrganizationNameReservation(
      fixture.document,
      fixture.expectation,
    );

    expect(fixture.document).toEqual(originalDocument);

    expect(fixture.expectation).toEqual(
      originalExpectation,
    );
  });
});

/* =========================================================
   Reservation identity independence
========================================================= */

describe("organization reservation identity independence", () => {
  it("does not include the entity identifier in the key", () => {
    const fixture = createFixture();

    const another =
      prepareGrowthOrganizationNameReservation({
        ...fixture.input,
        entityId: "another-entity",
      });

    expect(another.id).toBe(fixture.document.id);
    expect(another.entityId).not.toBe(
      fixture.document.entityId,
    );
  });

  it("does not include the owner identifier in the key", () => {
    const fixture = createFixture();

    const another =
      prepareGrowthOrganizationNameReservation({
        ...fixture.input,
        userId: "another-user",
      });

    expect(another.id).toBe(fixture.document.id);
    expect(another.userId).not.toBe(
      fixture.document.userId,
    );
  });

  it("does not include the creation timestamp in the key", () => {
    const fixture = createFixture();

    const another =
      prepareGrowthOrganizationNameReservation({
        ...fixture.input,
        timestamp: "2026-12-14T12:00:00.000Z",
      });

    expect(another.id).toBe(fixture.document.id);
    expect(another.createdAt).not.toBe(
      fixture.document.createdAt,
    );
  });
});
