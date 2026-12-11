import { describe, expect, it } from "vitest";

import {
  growthOrganizationColorSchema,
  growthOrganizationIconSchema,
  growthOrganizationKindSchema,
  growthOrganizationEditableSchema,
  growthOrganizationDefinitionSchema,
  growthTagEditableSchema,
  growthTagDefinitionSchema,
} from "./organization";

const timestamp = "2026-12-11T10:00:00.000Z";

const organization = {
  name: "Software Development",
  description: "Programming and software engineering.",
  color: "#10B981",
  icon: "code",
  order: 0,
};

const tag = {
  name: "Frontend",
  description: "Frontend development topics.",
  color: "#10B981",
};

/* =========================================================
   Color validation
========================================================= */

describe("growthOrganizationColorSchema", () => {
  it.each([
    "#000000",
    "#FFFFFF",
    "#ffffff",
    "#10B981",
    "#a1B2c3",
  ])("accepts valid color %s", (value) => {
    expect(
      growthOrganizationColorSchema.safeParse(value).success,
    ).toBe(true);
  });

  it.each([
    "",
    "#FFF",
    "#FFFF",
    "#FFFFFFFF",
    "FFFFFF",
    "#GGGGGG",
    "red",
    "transparent",
    "rgb(0, 0, 0)",
    " #FFFFFF",
    "#FFFFFF ",
    null,
    undefined,
    123456,
    {},
    [],
  ])("rejects invalid color %j", (value) => {
    expect(
      growthOrganizationColorSchema.safeParse(value).success,
    ).toBe(false);
  });
});

/* =========================================================
   Icon validation
========================================================= */

describe("growthOrganizationIconSchema", () => {
  it.each([
    "book",
    "book-open",
    "graduation-cap",
    "code",
    "music",
    "chart-no-axes-column",
    "circle-1",
    "a",
    "a".repeat(100),
  ])("accepts valid icon %s", (value) => {
    expect(
      growthOrganizationIconSchema.safeParse(value).success,
    ).toBe(true);
  });

  it.each([
    "",
    "BookOpen",
    "BOOK",
    "book_open",
    "book open",
    "-book",
    "book-",
    "book--open",
    "1book",
    "book/open",
    "book.open",
    " book",
    "book ",
    "a".repeat(101),
    null,
    undefined,
    123,
    {},
    [],
  ])("rejects invalid icon %j", (value) => {
    expect(
      growthOrganizationIconSchema.safeParse(value).success,
    ).toBe(false);
  });
});

/* =========================================================
   Organization kind validation
========================================================= */

describe("growthOrganizationKindSchema", () => {
  it.each([
    "domain",
    "category",
    "subcategory",
  ])("accepts organization kind %s", (value) => {
    expect(
      growthOrganizationKindSchema.safeParse(value).success,
    ).toBe(true);
  });

  it.each([
    "tag",
    "Domain",
    "Category",
    "sub-category",
    "organization",
    "",
    null,
    undefined,
    1,
    {},
  ])("rejects unsupported kind %j", (value) => {
    expect(
      growthOrganizationKindSchema.safeParse(value).success,
    ).toBe(false);
  });
});

/* =========================================================
   Editable organization fields
========================================================= */

describe("growthOrganizationEditableSchema", () => {
  it("accepts a complete organization definition", () => {
    expect(
      growthOrganizationEditableSchema.parse(organization),
    ).toEqual(organization);
  });

  it("accepts the minimum required fields", () => {
    expect(
      growthOrganizationEditableSchema.parse({
        name: "Technology",
        order: 0,
      }),
    ).toEqual({
      name: "Technology",
      order: 0,
    });
  });

  it("normalizes surrounding name whitespace", () => {
    const result = growthOrganizationEditableSchema.parse({
      name: "  Technology  ",
      order: 0,
    });

    expect(result.name).toBe("Technology");
  });

  it.each([
    "A",
    "A".repeat(100),
  ])("accepts valid name boundaries", (name) => {
    expect(
      growthOrganizationEditableSchema.safeParse({
        ...organization,
        name,
      }).success,
    ).toBe(true);
  });

  it.each([
    "",
    "   ",
    "A".repeat(101),
    null,
    undefined,
    123,
  ])("rejects invalid names %j", (name) => {
    expect(
      growthOrganizationEditableSchema.safeParse({
        ...organization,
        name,
      }).success,
    ).toBe(false);
  });

  it.each([
    0,
    1,
    100,
    Number.MAX_SAFE_INTEGER,
  ])("accepts valid order %s", (order) => {
    expect(
      growthOrganizationEditableSchema.safeParse({
        ...organization,
        order,
      }).success,
    ).toBe(true);
  });

  it.each([
    -1,
    0.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    "1",
    null,
    undefined,
  ])("rejects invalid order %j", (order) => {
    expect(
      growthOrganizationEditableSchema.safeParse({
        ...organization,
        order,
      }).success,
    ).toBe(false);
  });

  it("accepts the maximum description length", () => {
    expect(
      growthOrganizationEditableSchema.safeParse({
        ...organization,
        description: "A".repeat(5000),
      }).success,
    ).toBe(true);
  });

  it("rejects excessive description length", () => {
    expect(
      growthOrganizationEditableSchema.safeParse({
        ...organization,
        description: "A".repeat(5001),
      }).success,
    ).toBe(false);
  });

  it.each([
    ["color", "green"],
    ["icon", "BookOpen"],
    ["description", 123],
    ["description", null],
    ["color", null],
    ["icon", null],
  ])("rejects invalid optional field %s", (field, value) => {
    expect(
      growthOrganizationEditableSchema.safeParse({
        ...organization,
        [field as string]: value,
      }).success,
    ).toBe(false);
  });

  it.each([
    "id",
    "userId",
    "schemaVersion",
    "version",
    "createdAt",
    "updatedAt",
    "archivedAt",
    "normalizedName",
    "domainId",
    "categoryId",
    "unexpected",
  ])("rejects non-editable field %s", (field) => {
    expect(
      growthOrganizationEditableSchema.safeParse({
        ...organization,
        [field]: "unexpected-value",
      }).success,
    ).toBe(false);
  });

  it("does not mutate the supplied input", () => {
    const input = Object.freeze({
      ...organization,
      name: "  Technology  ",
    });

    const result =
      growthOrganizationEditableSchema.parse(input);

    expect(input.name).toBe("  Technology  ");
    expect(result.name).toBe("Technology");
  });
});

/* =========================================================
   Stored organization definition fields
========================================================= */

describe("growthOrganizationDefinitionSchema", () => {
  const definition = {
    ...organization,
    normalizedName: "software development",
  };

  it("accepts an active definition", () => {
    expect(
      growthOrganizationDefinitionSchema.parse(definition),
    ).toEqual(definition);
  });

  it("accepts an archived definition", () => {
    expect(
      growthOrganizationDefinitionSchema.parse({
        ...definition,
        archivedAt: timestamp,
      }),
    ).toEqual({
      ...definition,
      archivedAt: timestamp,
    });
  });

  it.each([
    "",
    "   ",
    null,
    undefined,
    123,
  ])("rejects invalid normalized names %j", (normalizedName) => {
    expect(
      growthOrganizationDefinitionSchema.safeParse({
        ...definition,
        normalizedName,
      }).success,
    ).toBe(false);
  });

  it.each([
    "",
    "invalid",
    "2026-12-11",
    "2026-12-11T10:00:00Z",
    "2026-12-11T11:00:00.000+01:00",
    "2026-02-30T10:00:00.000Z",
    null,
    123,
  ])("rejects invalid archival timestamps %j", (archivedAt) => {
    expect(
      growthOrganizationDefinitionSchema.safeParse({
        ...definition,
        archivedAt,
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected definition fields", () => {
    expect(
      growthOrganizationDefinitionSchema.safeParse({
        ...definition,
        unexpected: true,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Editable tag fields
========================================================= */

describe("growthTagEditableSchema", () => {
  it("accepts a complete tag definition", () => {
    expect(
      growthTagEditableSchema.parse(tag),
    ).toEqual(tag);
  });

  it("accepts a name-only tag", () => {
    expect(
      growthTagEditableSchema.parse({
        name: "Frontend",
      }),
    ).toEqual({
      name: "Frontend",
    });
  });

  it("trims surrounding name whitespace", () => {
    expect(
      growthTagEditableSchema.parse({
        name: "  Frontend  ",
      }).name,
    ).toBe("Frontend");
  });

  it.each([
    "A",
    "A".repeat(50),
  ])("accepts valid tag name boundaries", (name) => {
    expect(
      growthTagEditableSchema.safeParse({
        ...tag,
        name,
      }).success,
    ).toBe(true);
  });

  it.each([
    "",
    "   ",
    "A".repeat(51),
    null,
    undefined,
    123,
  ])("rejects invalid tag names %j", (name) => {
    expect(
      growthTagEditableSchema.safeParse({
        ...tag,
        name,
      }).success,
    ).toBe(false);
  });

  it("accepts the maximum description length", () => {
    expect(
      growthTagEditableSchema.safeParse({
        ...tag,
        description: "A".repeat(5000),
      }).success,
    ).toBe(true);
  });

  it("rejects excessive description length", () => {
    expect(
      growthTagEditableSchema.safeParse({
        ...tag,
        description: "A".repeat(5001),
      }).success,
    ).toBe(false);
  });

  it.each([
    "icon",
    "order",
    "domainId",
    "categoryId",
    "parentId",
    "kind",
    "id",
    "userId",
    "version",
    "schemaVersion",
    "normalizedName",
    "archivedAt",
    "createdAt",
    "updatedAt",
  ])("rejects unsupported tag field %s", (field) => {
    expect(
      growthTagEditableSchema.safeParse({
        ...tag,
        [field]: "unexpected-value",
      }).success,
    ).toBe(false);
  });

  it.each([
    ["color", "green"],
    ["color", null],
    ["description", 123],
    ["description", null],
  ])("rejects invalid optional field %s", (field, value) => {
    expect(
      growthTagEditableSchema.safeParse({
        ...tag,
        [field as string]: value,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Stored tag definition fields
========================================================= */

describe("growthTagDefinitionSchema", () => {
  const definition = {
    ...tag,
    normalizedName: "frontend",
  };

  it("accepts an active tag definition", () => {
    expect(
      growthTagDefinitionSchema.parse(definition),
    ).toEqual(definition);
  });

  it("accepts an archived tag definition", () => {
    expect(
      growthTagDefinitionSchema.parse({
        ...definition,
        archivedAt: timestamp,
      }),
    ).toEqual({
      ...definition,
      archivedAt: timestamp,
    });
  });

  it.each([
    "",
    "   ",
    "A".repeat(51),
    null,
    undefined,
    123,
  ])("rejects invalid normalized tag names %j", (normalizedName) => {
    expect(
      growthTagDefinitionSchema.safeParse({
        ...definition,
        normalizedName,
      }).success,
    ).toBe(false);
  });

  it.each([
    "",
    "invalid",
    "2026-12-11",
    "2026-12-11T10:00:00Z",
    "2026-12-11T11:00:00.000+01:00",
    "2026-02-30T10:00:00.000Z",
    null,
    123,
  ])("rejects invalid archival timestamps %j", (archivedAt) => {
    expect(
      growthTagDefinitionSchema.safeParse({
        ...definition,
        archivedAt,
      }).success,
    ).toBe(false);
  });

  it.each([
    "icon",
    "order",
    "domainId",
    "categoryId",
    "unexpected",
  ])("rejects unsupported definition field %s", (field) => {
    expect(
      growthTagDefinitionSchema.safeParse({
        ...definition,
        [field]: "unexpected-value",
      }).success,
    ).toBe(false);
  });
});
