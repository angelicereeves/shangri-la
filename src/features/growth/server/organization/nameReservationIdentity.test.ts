import { createHash } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  createGrowthOrganizationNameReservationIdentity,
  deriveGrowthOrganizationNameReservationId,
} from "./nameReservationIdentity";

import type {
  GrowthOrganizationNameScope,
} from "@/types/growth/organization";

function deriveId(
  scope: GrowthOrganizationNameScope,
  name: string,
): string {
  return deriveGrowthOrganizationNameReservationId(
    createGrowthOrganizationNameReservationIdentity(
      scope,
      name,
    ),
  );
}

const scopes = [
  { kind: "domain" },
  { kind: "category", domainId: "domain-1" },
  { kind: "subcategory", categoryId: "category-1" },
  { kind: "tag" },
] as const;

describe("organization reservation identity creation", () => {
  it.each(scopes)(
    "creates a canonical $kind identity",
    (scope) => {
      expect(
        createGrowthOrganizationNameReservationIdentity(
          scope,
          "  Development  ",
        ),
      ).toEqual({
        scope,
        normalizedName: "development",
      });
    },
  );

  it("normalizes canonically equivalent Unicode", () => {
    expect(
      createGrowthOrganizationNameReservationIdentity(
        { kind: "domain" },
        "CAFE\u0301",
      ),
    ).toEqual({
      scope: { kind: "domain" },
      normalizedName: "café",
    });
  });

  it.each([
    "",
    " ",
    "\t\n",
    "a".repeat(10000),
  ])("rejects invalid names %#", (name) => {
    expect(() =>
      createGrowthOrganizationNameReservationIdentity(
        { kind: "domain" },
        name,
      ),
    ).toThrow();
  });

  it("does not mutate the supplied scope", () => {
    const scope = Object.freeze({
      kind: "category" as const,
      domainId: "domain-1",
    });

    const identity =
      createGrowthOrganizationNameReservationIdentity(
        scope,
        "Programming",
      );

    expect(scope).toEqual({
      kind: "category",
      domainId: "domain-1",
    });

    expect(identity.scope).not.toBe(scope);
  });
});

describe("deterministic organization reservation identifiers", () => {
  it.each(scopes)(
    "produces a valid SHA-256 identifier for $kind",
    (scope) => {
      expect(
        deriveId(scope, "Development"),
      ).toMatch(/^[a-f0-9]{64}$/);
    },
  );

  it.each(scopes)(
    "is deterministic for $kind",
    (scope) => {
      const expected = deriveId(scope, "Development");

      for (let index = 0; index < 20; index += 1) {
        expect(
          deriveId(scope, "Development"),
        ).toBe(expected);
      }
    },
  );

  it.each(scopes)(
    "normalizes equivalent names for $kind",
    (scope) => {
      const expected = deriveId(scope, "development");

      for (const name of [
        "Development",
        "DEVELOPMENT",
        " development ",
        "\tDevelopment\n",
      ]) {
        expect(deriveId(scope, name)).toBe(expected);
      }
    },
  );

  it.each(scopes)(
    "normalizes equivalent Unicode names for $kind",
    (scope) => {
      expect(
        deriveId(scope, "CAFÉ"),
      ).toBe(
        deriveId(scope, "cafe\u0301"),
      );
    },
  );

  it.each(scopes)(
    "distinguishes different names for $kind",
    (scope) => {
      expect(
        deriveId(scope, "Development"),
      ).not.toBe(
        deriveId(scope, "Programming"),
      );
    },
  );

  it("isolates all four uniqueness scopes", () => {
    const identifiers = scopes.map((scope) =>
      deriveId(scope, "Development"),
    );

    expect(new Set(identifiers).size).toBe(4);
  });

  it("isolates categories belonging to different domains", () => {
    expect(
      deriveId(
        { kind: "category", domainId: "domain-1" },
        "Programming",
      ),
    ).not.toBe(
      deriveId(
        { kind: "category", domainId: "domain-2" },
        "Programming",
      ),
    );
  });

  it("isolates subcategories belonging to different categories", () => {
    expect(
      deriveId(
        {
          kind: "subcategory",
          categoryId: "category-1",
        },
        "Programming",
      ),
    ).not.toBe(
      deriveId(
        {
          kind: "subcategory",
          categoryId: "category-2",
        },
        "Programming",
      ),
    );
  });

  it("distinguishes category and subcategory scopes with identical parent IDs", () => {
    expect(
      deriveId(
        { kind: "category", domainId: "parent-1" },
        "Programming",
      ),
    ).not.toBe(
      deriveId(
        {
          kind: "subcategory",
          categoryId: "parent-1",
        },
        "Programming",
      ),
    );
  });

  it("does not depend on scope property insertion order", () => {
    expect(
      deriveId(
        { kind: "category", domainId: "domain-1" },
        "Programming",
      ),
    ).toBe(
      deriveId(
        { domainId: "domain-1", kind: "category" },
        "Programming",
      ),
    );
  });

  it("rejects a noncanonical identity", () => {
    expect(() =>
      deriveGrowthOrganizationNameReservationId({
        scope: { kind: "domain" },
        normalizedName: "Development",
      }),
    ).toThrow();
  });

  it("does not mutate the supplied identity", () => {
    const identity = Object.freeze({
      scope: Object.freeze({
        kind: "domain" as const,
      }),
      normalizedName: "development",
    });

    const original = structuredClone(identity);

    deriveGrowthOrganizationNameReservationId(identity);

    expect(identity).toEqual(original);
  });
});

describe("organization reservation persistence format", () => {
  const fixtures = [
    {
      scope: { kind: "domain" } as const,
      serialized:
        '["growth.organization.name.v1","domain","development"]',
    },
    {
      scope: {
        kind: "category",
        domainId: "domain-1",
      } as const,
      serialized:
        '["growth.organization.name.v1","category","domain-1","development"]',
    },
    {
      scope: {
        kind: "subcategory",
        categoryId: "category-1",
      } as const,
      serialized:
        '["growth.organization.name.v1","subcategory","category-1","development"]',
    },
    {
      scope: { kind: "tag" } as const,
      serialized:
        '["growth.organization.name.v1","tag","development"]',
    },
  ];

  it.each(fixtures)(
    "preserves the $scope.kind serialization format",
    ({ scope, serialized }) => {
      const expected = createHash("sha256")
        .update(serialized, "utf8")
        .digest("hex");

      expect(
        deriveId(scope, "Development"),
      ).toBe(expected);
    },
  );
});
