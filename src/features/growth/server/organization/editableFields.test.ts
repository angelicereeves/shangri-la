import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import type {
  GrowthDomain,
  GrowthCategory,
  GrowthSubcategory,
  GrowthOrganizationEntity,
  GrowthTag,
} from "@/types/growth/organization";

import type {
  GrowthOrganizationChanges,
  GrowthTagChanges,
} from "@/lib/validation/growth/organizationMutations";

import {
  applyGrowthOrganizationChanges,
  applyGrowthTagChanges,
} from "./editableFields";

/* =========================================================
   Fixtures
========================================================= */

const TIMESTAMP = "2026-12-13T12:00:00.000Z";

function createDomain(): GrowthDomain {
  return {
    id: "domain-1",
    userId: "user-1",
    schemaVersion: 1,
    version: 3,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,

    kind: "domain",

    name: "Programming",
    normalizedName: "programming",
    description: "Original description",
    color: "#123456",
    icon: "code",
    order: 4,
  };
}

function createCategory(): GrowthCategory {
  return {
    ...createDomain(),

    id: "category-1",
    kind: "category",
    domainId: "domain-1",
  };
}

function createSubcategory(): GrowthSubcategory {
  return {
    ...createDomain(),

    id: "subcategory-1",
    kind: "subcategory",
    categoryId: "category-1",
  };
}

function createTag(): GrowthTag {
  return {
    id: "tag-1",
    userId: "user-1",
    schemaVersion: 1,
    version: 3,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,

    name: "Programming",
    normalizedName: "programming",
    description: "Original description",
    color: "#123456",
  };
}

/* =========================================================
   Organization editable fields
========================================================= */

describe("applyGrowthOrganizationChanges", () => {
  it.each([
    createDomain,
    createCategory,
    createSubcategory,
  ])(
    "updates editable fields while preserving entity identity",
    (createEntity) => {
      const stored = createEntity();

      const result =
        applyGrowthOrganizationChanges<GrowthOrganizationEntity>(
          stored,
          {
            name: "Software Development",
          description: "Updated description",
          color: "#ABCDEF",
          icon: "book-open",
        },
      );

      expect(result).toEqual({
        candidate: {
          ...stored,
          name: "Software Development",
          normalizedName: "software development",
          description: "Updated description",
          color: "#ABCDEF",
          icon: "book-open",
        },
        changed: true,
        nameChanged: true,
        normalizedNameChanged: true,
        changedFields: [
          "name",
          "description",
          "color",
          "icon",
        ],
      });
    },
  );

  it("preserves omitted fields", () => {
    const stored = createDomain();

    const result = applyGrowthOrganizationChanges(
      stored,
      { name: "Learning" },
    );

    expect(result.candidate).toEqual({
      ...stored,
      name: "Learning",
      normalizedName: "learning",
    });

    expect(result.changedFields).toEqual(["name"]);
  });

  it("treats explicit undefined as omitted", () => {
    const stored = createDomain();

    const result = applyGrowthOrganizationChanges(
      stored,
      {
        name: undefined,
        description: undefined,
        color: "#FFFFFF",
        icon: undefined,
      },
    );

    expect(result.candidate).toEqual({
      ...stored,
      color: "#FFFFFF",
    });

    expect(result.changedFields).toEqual(["color"]);
  });

  it.each([
    "description",
    "color",
    "icon",
  ] as const)(
    "removes an optional %s field",
    (field) => {
      const stored = createDomain();

      const result = applyGrowthOrganizationChanges(
        stored,
        { [field]: null },
      );

      expect(result.changed).toBe(true);
      expect(result.changedFields).toEqual([field]);

      expect(
        Object.hasOwn(result.candidate, field),
      ).toBe(false);

      expect(stored[field]).toBeDefined();
    },
  );

  it.each([
    "description",
    "color",
    "icon",
  ] as const)(
    "treats removal of an absent %s field as a no-op",
    (field) => {
      const stored = createDomain();

      delete stored[field];

      const result = applyGrowthOrganizationChanges(
        stored,
        { [field]: null },
      );

      expect(result.changed).toBe(false);
      expect(result.changedFields).toEqual([]);
      expect(result.candidate).toEqual(stored);
    },
  );

  it("recognizes identical editable values as a no-op", () => {
    const stored = createDomain();

    const result = applyGrowthOrganizationChanges(
      stored,
      {
        name: stored.name,
        description: stored.description,
        color: stored.color,
        icon: stored.icon,
      },
    );

    expect(result).toEqual({
      candidate: stored,
      changed: false,
      nameChanged: false,
      normalizedNameChanged: false,
      changedFields: [],
    });

    expect(result.candidate).not.toBe(stored);
  });

  it("distinguishes capitalization from normalized name changes", () => {
    const stored = createDomain();

    const result = applyGrowthOrganizationChanges(
      stored,
      { name: "PROGRAMMING" },
    );

    expect(result.changed).toBe(true);
    expect(result.nameChanged).toBe(true);
    expect(result.normalizedNameChanged).toBe(false);

    expect(result.candidate.name).toBe("PROGRAMMING");

    expect(result.candidate.normalizedName).toBe(
      "programming",
    );
  });

  it("recognizes canonically equivalent Unicode names", () => {
    const stored = {
      ...createDomain(),
      name: "Café",
      normalizedName: "café",
    };

    const result = applyGrowthOrganizationChanges(
      stored,
      { name: "CAFE\u0301" },
    );

    expect(result.nameChanged).toBe(true);
    expect(result.normalizedNameChanged).toBe(false);

    expect(result.candidate.normalizedName).toBe("café");
  });

  it("does not mutate the stored entity or supplied changes", () => {
    const stored = Object.freeze(createCategory());

    const changes = Object.freeze({
      name: "Learning",
      description: null,
    });

    const original = { ...stored };

    const result = applyGrowthOrganizationChanges(
      stored,
      changes,
    );

    expect(stored).toEqual(original);

    expect(changes).toEqual({
      name: "Learning",
      description: null,
    });

    expect(result.candidate).not.toBe(stored);
  });

  it("preserves archival and revision metadata", () => {
    const stored = {
      ...createDomain(),
      archivedAt: TIMESTAMP,
    };

    const result = applyGrowthOrganizationChanges(
      stored,
      { description: null },
    );

    expect(result.candidate).toMatchObject({
      id: stored.id,
      userId: stored.userId,
      version: stored.version,
      schemaVersion: stored.schemaVersion,
      createdAt: stored.createdAt,
      updatedAt: stored.updatedAt,
      archivedAt: stored.archivedAt,
      order: stored.order,
      kind: stored.kind,
    });
  });

  it.each([
    { id: "replacement" },
    { userId: "other-user" },
    { kind: "category" },
    { domainId: "other-domain" },
    { categoryId: "other-category" },
    { order: 10 },
    { version: 99 },
    { schemaVersion: 99 },
    { createdAt: TIMESTAMP },
    { updatedAt: TIMESTAMP },
    { archivedAt: null },
    { normalizedName: "replacement" },
  ])(
    "rejects controlled-field modification: %j",
    (invalid) => {
      expect(() =>
        applyGrowthOrganizationChanges(
          createDomain(),
          {
            name: "Learning",
            ...invalid,
          } as GrowthOrganizationChanges,
        ),
      ).toThrow(
        "Invalid organization editable fields.",
      );
    },
  );

  it.each([
    {},
    { name: undefined },
    { name: null },
    { name: "" },
    { color: "red" },
    { icon: "Invalid Icon" },
    { description: 123 },
  ])(
    "rejects invalid editable changes: %j",
    (invalid) => {
      expect(() =>
        applyGrowthOrganizationChanges(
          createDomain(),
          invalid as GrowthOrganizationChanges,
        ),
      ).toThrow(
        "Invalid organization editable fields.",
      );
    },
  );
});

/* =========================================================
   Tag editable fields
========================================================= */

describe("applyGrowthTagChanges", () => {
  it("updates all supported tag fields", () => {
    const stored = createTag();

    const result = applyGrowthTagChanges(
      stored,
      {
        name: "Learning",
        description: "Updated",
        color: "#FFFFFF",
      },
    );

    expect(result).toEqual({
      candidate: {
        ...stored,
        name: "Learning",
        normalizedName: "learning",
        description: "Updated",
        color: "#FFFFFF",
      },
      changed: true,
      nameChanged: true,
      normalizedNameChanged: true,
      changedFields: [
        "name",
        "description",
        "color",
      ],
    });
  });

  it("preserves omitted fields", () => {
    const stored = createTag();

    const result = applyGrowthTagChanges(
      stored,
      { color: "#FFFFFF" },
    );

    expect(result.candidate).toEqual({
      ...stored,
      color: "#FFFFFF",
    });

    expect(result.changedFields).toEqual(["color"]);
  });

  it.each([
    "description",
    "color",
  ] as const)(
    "removes an optional %s field",
    (field) => {
      const result = applyGrowthTagChanges(
        createTag(),
        { [field]: null },
      );

      expect(result.changed).toBe(true);

      expect(
        Object.hasOwn(result.candidate, field),
      ).toBe(false);
    },
  );

  it.each([
    "description",
    "color",
  ] as const)(
    "recognizes removal of an absent %s field as a no-op",
    (field) => {
      const stored = createTag();

      delete stored[field];

      const result = applyGrowthTagChanges(
        stored,
        { [field]: null },
      );

      expect(result.changed).toBe(false);
      expect(result.changedFields).toEqual([]);
      expect(result.candidate).toEqual(stored);
    },
  );

  it("recognizes identical values as a no-op", () => {
    const stored = createTag();

    const result = applyGrowthTagChanges(
      stored,
      {
        name: stored.name,
        description: stored.description,
        color: stored.color,
      },
    );

    expect(result.changed).toBe(false);
    expect(result.nameChanged).toBe(false);
    expect(result.normalizedNameChanged).toBe(false);
    expect(result.changedFields).toEqual([]);
  });

  it("distinguishes capitalization from reservation changes", () => {
    const result = applyGrowthTagChanges(
      createTag(),
      { name: "PROGRAMMING" },
    );

    expect(result.changed).toBe(true);
    expect(result.nameChanged).toBe(true);
    expect(result.normalizedNameChanged).toBe(false);
  });

  it("does not mutate the stored tag or supplied changes", () => {
    const stored = Object.freeze(createTag());

    const changes = Object.freeze({
      name: "Learning",
      color: null,
    });

    const original = { ...stored };

    const result = applyGrowthTagChanges(
      stored,
      changes,
    );

    expect(stored).toEqual(original);

    expect(changes).toEqual({
      name: "Learning",
      color: null,
    });

    expect(result.candidate).not.toBe(stored);
  });

  it.each([
    { icon: "code" },
    { order: 2 },
    { kind: "domain" },
    { domainId: "domain-1" },
    { categoryId: "category-1" },
    { id: "replacement" },
    { userId: "other-user" },
    { version: 99 },
    { schemaVersion: 99 },
    { createdAt: TIMESTAMP },
    { updatedAt: TIMESTAMP },
    { archivedAt: null },
    { normalizedName: "replacement" },
  ])(
    "rejects unsupported or controlled fields: %j",
    (invalid) => {
      expect(() =>
        applyGrowthTagChanges(
          createTag(),
          {
            name: "Learning",
            ...invalid,
          } as GrowthTagChanges,
        ),
      ).toThrow("Invalid tag editable fields.");
    },
  );

  it.each([
    {},
    { name: undefined },
    { name: null },
    { name: "" },
    { color: "red" },
    { description: 123 },
  ])(
    "rejects invalid tag changes: %j",
    (invalid) => {
      expect(() =>
        applyGrowthTagChanges(
          createTag(),
          invalid as GrowthTagChanges,
        ),
      ).toThrow("Invalid tag editable fields.");
    },
  );
});
