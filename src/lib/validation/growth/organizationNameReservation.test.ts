import { describe, expect, it } from "vitest";

import {
  growthOrganizationNameScopeSchema,
  growthOrganizationNameReservationIdSchema,
  growthOrganizationNameReservationIdentitySchema,
  growthOrganizationNameReservationSchema,
} from "./organizationNameReservation";

const validScopes = [
  { kind: "domain" },
  { kind: "category", domainId: "domain-1" },
  { kind: "subcategory", categoryId: "category-1" },
  { kind: "tag" },
] as const;

const validDocument = {
  id: "a".repeat(64),
  userId: "user-1",
  entityId: "entity-1",
  scope: { kind: "domain" },
  normalizedName: "development",
  createdAt: "2026-12-13T12:00:00.000Z",
};

describe("organization name reservation scopes", () => {
  it.each(validScopes)(
    "accepts the $kind scope",
    (scope) => {
      expect(
        growthOrganizationNameScopeSchema.parse(scope),
      ).toEqual(scope);
    },
  );

  it.each([
    null,
    undefined,
    {},
    { kind: "unknown" },
    { kind: "category" },
    { kind: "subcategory" },
    { kind: "domain", domainId: "domain-1" },
    { kind: "tag", categoryId: "category-1" },
    { kind: "category", domainId: "" },
    { kind: "category", domainId: "invalid/id" },
    { kind: "subcategory", categoryId: "" },
    { kind: "subcategory", categoryId: "invalid/id" },
    {
      kind: "category",
      domainId: "domain-1",
      categoryId: "category-1",
    },
  ])("rejects invalid scope %#", (scope) => {
    expect(
      growthOrganizationNameScopeSchema.safeParse(scope)
        .success,
    ).toBe(false);
  });
});

describe("organization name reservation identifiers", () => {
  it.each([
    "a".repeat(64),
    "0".repeat(64),
    "0123456789abcdef".repeat(4),
  ])("accepts valid identifier %#", (id) => {
    expect(
      growthOrganizationNameReservationIdSchema.parse(id),
    ).toBe(id);
  });

  it.each([
    "",
    "a".repeat(63),
    "a".repeat(65),
    "A".repeat(64),
    "g".repeat(64),
    "/".repeat(64),
    " " + "a".repeat(64),
    null,
    undefined,
    123,
  ])("rejects invalid identifier %#", (id) => {
    expect(
      growthOrganizationNameReservationIdSchema
        .safeParse(id).success,
    ).toBe(false);
  });
});

describe("organization name reservation identities", () => {
  it.each(validScopes)(
    "accepts canonical names in the $kind scope",
    (scope) => {
      const identity = {
        scope,
        normalizedName: "development",
      };

      expect(
        growthOrganizationNameReservationIdentitySchema
          .parse(identity),
      ).toEqual(identity);
    },
  );

  it.each([
    "development",
    "personal development",
    "café",
    "学习",
  ])("accepts canonical name %s", (normalizedName) => {
    expect(
      growthOrganizationNameReservationIdentitySchema
        .safeParse({
          scope: { kind: "domain" },
          normalizedName,
        }).success,
    ).toBe(true);
  });

  it.each([
    "",
    " ",
    "Development",
    "DEVELOPMENT",
    " development",
    "development ",
    "cafe\u0301",
    "a".repeat(10000),
    null,
    undefined,
    123,
  ])("rejects noncanonical name %#", (normalizedName) => {
    expect(
      growthOrganizationNameReservationIdentitySchema
        .safeParse({
          scope: { kind: "domain" },
          normalizedName,
        }).success,
    ).toBe(false);
  });

  it("rejects unexpected identity fields", () => {
    expect(
      growthOrganizationNameReservationIdentitySchema
        .safeParse({
          scope: { kind: "domain" },
          normalizedName: "development",
          unexpected: true,
        }).success,
    ).toBe(false);
  });
});

describe("organization name reservation documents", () => {
  it.each(validScopes)(
    "accepts a complete $kind reservation",
    (scope) => {
      const document = {
        ...validDocument,
        scope,
      };

      expect(
        growthOrganizationNameReservationSchema
          .parse(document),
      ).toEqual(document);
    },
  );

  it.each([
    "id",
    "userId",
    "entityId",
    "scope",
    "normalizedName",
    "createdAt",
  ] as const)(
    "rejects a missing %s field",
    (field) => {
      const document = {
        ...validDocument,
        [field]: undefined,
      };

      expect(
        growthOrganizationNameReservationSchema
          .safeParse(document).success,
      ).toBe(false);
    },
  );

  it.each([
    { id: "invalid" },
    { userId: "" },
    { userId: "invalid/user" },
    { entityId: "" },
    { entityId: "invalid/entity" },
    { normalizedName: "Development" },
    { createdAt: "invalid-timestamp" },
    { createdAt: "2026-12-13" },
    { createdAt: null },
    { unexpected: true },
    { version: 1 },
    { archivedAt: "2026-12-13T12:00:00.000Z" },
    {
      scope: {
        kind: "category",
        domainId: "entity-1",
      },
    },
    {
      scope: {
        kind: "subcategory",
        categoryId: "entity-1",
      },
    },
  ])("rejects invalid document %#", (changes) => {
    expect(
      growthOrganizationNameReservationSchema
        .safeParse({
          ...validDocument,
          ...changes,
        }).success,
    ).toBe(false);
  });

  it("does not mutate the supplied document", () => {
    const document = structuredClone(validDocument);
    const original = structuredClone(document);

    growthOrganizationNameReservationSchema.parse(document);

    expect(document).toEqual(original);
  });
});
