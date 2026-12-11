import { describe, expect, it } from "vitest";

import {
  growthDomainSchema,
  growthCategorySchema,
  growthSubcategorySchema,
  growthTagSchema,
  growthCategoryRecordSchema,
  growthOrganizationEntitySchema,
} from "./organizationDocuments";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

const createdAt = "2026-12-11T08:00:00.000Z";
const updatedAt = "2026-12-11T10:00:00.000Z";
const archivedAt = "2026-12-11T09:00:00.000Z";

const metadata = {
  userId: "user-1",
  schemaVersion: 1,
  version: 1,
  createdAt,
  updatedAt,
};

const domain = {
  ...metadata,
  id: "domain-1",
  kind: "domain",
  name: "Technology",
  normalizedName: "technology",
  description: "Technology-related development.",
  color: "#10B981",
  icon: "code",
  order: 0,
};

const category = {
  ...metadata,
  id: "category-1",
  kind: "category",
  domainId: domain.id,
  name: "Software Development",
  normalizedName: "software development",
  order: 0,
};

const subcategory = {
  ...metadata,
  id: "subcategory-1",
  kind: "subcategory",
  categoryId: category.id,
  name: "Frontend Development",
  normalizedName: "frontend development",
  order: 0,
};

const tag = {
  ...metadata,
  id: "tag-1",
  name: "JavaScript",
  normalizedName: "javascript",
  color: "#F7DF1E",
};

const documentCases = [
  {
    label: "domain",
    schema: growthDomainSchema,
    document: domain,
  },
  {
    label: "category",
    schema: growthCategorySchema,
    document: category,
  },
  {
    label: "subcategory",
    schema: growthSubcategorySchema,
    document: subcategory,
  },
  {
    label: "tag",
    schema: growthTagSchema,
    document: tag,
  },
];

/* =========================================================
   Shared document integrity
========================================================= */

describe.each(documentCases)(
  "$label document integrity",
  ({ schema, document }) => {
    it("accepts a complete active document", () => {
      expect(schema.parse(document)).toEqual(document);
    });

    it("accepts a complete archived document", () => {
      const input = {
        ...document,
        archivedAt,
      };

      expect(schema.parse(input)).toEqual(input);
    });

    it.each([
      "id",
      "userId",
      "schemaVersion",
      "version",
      "createdAt",
      "updatedAt",
      "name",
      "normalizedName",
    ])("rejects missing required field %s", (field) => {
      const input: Record<string, unknown> = {
        ...document,
      };

      delete input[field];

      expect(schema.safeParse(input).success).toBe(false);
    });

    it.each([
      "",
      " ",
      ".",
      "..",
      "invalid/id",
      " invalid-id",
      "invalid-id ",
      "a".repeat(151),
      null,
      123,
    ])("rejects invalid document ID %j", (id) => {
      expect(
        schema.safeParse({
          ...document,
          id,
        }).success,
      ).toBe(false);
    });

    it.each([
      "",
      " ",
      ".",
      "..",
      "invalid/user",
      " user-1",
      "user-1 ",
      null,
      123,
    ])("rejects invalid user ID %j", (userId) => {
      expect(
        schema.safeParse({
          ...document,
          userId,
        }).success,
      ).toBe(false);
    });

    it.each([
      0,
      -1,
      1.5,
      NaN,
      Infinity,
      Number.MAX_SAFE_INTEGER + 1,
      "1",
      null,
    ])("rejects invalid entity version %j", (version) => {
      expect(
        schema.safeParse({
          ...document,
          version,
        }).success,
      ).toBe(false);
    });

    it.each([
      0,
      -1,
      1.5,
      "1",
      null,
    ])(
      "rejects invalid schema version %j",
      (schemaVersion) => {
        expect(
          schema.safeParse({
            ...document,
            schemaVersion,
          }).success,
        ).toBe(false);
      },
    );

    it.each([
      "",
      "invalid",
      "2026-12-11",
      "2026-12-11T08:00:00Z",
      "2026-12-11T09:00:00.000+01:00",
      "2026-02-30T08:00:00.000Z",
      null,
      123,
    ])("rejects invalid creation timestamp %j", (value) => {
      expect(
        schema.safeParse({
          ...document,
          createdAt: value,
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
    ])("rejects invalid update timestamp %j", (value) => {
      expect(
        schema.safeParse({
          ...document,
          updatedAt: value,
        }).success,
      ).toBe(false);
    });

    it("rejects updates preceding creation", () => {
      expect(
        schema.safeParse({
          ...document,
          updatedAt: "2026-12-11T07:59:59.999Z",
        }).success,
      ).toBe(false);
    });

    it("accepts identical creation and update timestamps", () => {
      expect(
        schema.safeParse({
          ...document,
          updatedAt: createdAt,
        }).success,
      ).toBe(true);
    });

    it("rejects archival preceding creation", () => {
      expect(
        schema.safeParse({
          ...document,
          archivedAt: "2026-12-11T07:59:59.999Z",
        }).success,
      ).toBe(false);
    });

    it("rejects archival following the latest update", () => {
      expect(
        schema.safeParse({
          ...document,
          archivedAt: "2026-12-11T10:00:00.001Z",
        }).success,
      ).toBe(false);
    });

    it("accepts archival at creation", () => {
      expect(
        schema.safeParse({
          ...document,
          archivedAt: createdAt,
        }).success,
      ).toBe(true);
    });

    it("accepts archival at the latest update", () => {
      expect(
        schema.safeParse({
          ...document,
          archivedAt: updatedAt,
        }).success,
      ).toBe(true);
    });

    it.each([
      "",
      "invalid",
      "2026-12-11",
      "2026-12-11T09:00:00Z",
      "2026-12-11T10:00:00.000+01:00",
      null,
      123,
    ])("rejects invalid archival timestamp %j", (value) => {
      expect(
        schema.safeParse({
          ...document,
          archivedAt: value,
        }).success,
      ).toBe(false);
    });

    it("rejects mismatched normalized names", () => {
      expect(
        schema.safeParse({
          ...document,
          normalizedName: "unrelated name",
        }).success,
      ).toBe(false);
    });

    it.each([
      "Example Name",
      "EXAMPLE NAME",
      "example name",
      "  Example Name  ",
      "Example   Name",
      "Café",
      "Éducation",
      "日本語",
    ])("accepts correctly normalized name %s", (name) => {
      expect(
        schema.safeParse({
          ...document,
          name,
          normalizedName: normalizeGrowthText(name),
        }).success,
      ).toBe(true);
    });

    it("rejects an unrelated normalized name after renaming", () => {
      expect(
        schema.safeParse({
          ...document,
          name: "Completely Different Name",
        }).success,
      ).toBe(false);
    });

    it("accepts a correctly normalized rename", () => {
      const name = "Updated Name";

      expect(
        schema.safeParse({
          ...document,
          name,
          normalizedName: normalizeGrowthText(name),
        }).success,
      ).toBe(true);
    });

    it.each([
      "unexpected",
      "ownerId",
      "deletedAt",
      "parentId",
      "operationId",
      "projectionVersion",
      "revisionNumber",
      "currentRevisionId",
    ])("rejects unexpected field %s", (field) => {
      expect(
        schema.safeParse({
          ...document,
          [field]: "unexpected-value",
        }).success,
      ).toBe(false);
    });

    it.each([
      null,
      undefined,
      "",
      123,
      [],
      {},
    ])("rejects invalid root document %j", (value) => {
      expect(schema.safeParse(value).success).toBe(false);
    });

    it("preserves frozen input documents", () => {
      const input = Object.freeze({
        ...document,
      });

      const original = { ...input };

      expect(schema.parse(input)).toEqual(original);
      expect(input).toEqual(original);
    });

    it("returns independent parsed documents", () => {
      const first = schema.parse(document);
      const second = schema.parse(document);

      expect(first).toEqual(second);
      expect(first).not.toBe(second);
      expect(first).not.toBe(document);
    });
  },
);

/* =========================================================
   Domain structure
========================================================= */

describe("growthDomainSchema", () => {
  it.each([
    "category",
    "subcategory",
    "tag",
    "",
    null,
    undefined,
  ])("rejects invalid domain kind %j", (kind) => {
    expect(
      growthDomainSchema.safeParse({
        ...domain,
        kind,
      }).success,
    ).toBe(false);
  });

  it.each([
    "domainId",
    "categoryId",
    "subcategoryId",
    "parentId",
  ])("rejects parent field %s", (field) => {
    expect(
      growthDomainSchema.safeParse({
        ...domain,
        [field]: "parent-1",
      }).success,
    ).toBe(false);
  });

  it("accepts minimum domain fields", () => {
    expect(
      growthDomainSchema.safeParse({
        ...metadata,
        id: "domain-minimum",
        kind: "domain",
        name: "Technology",
        normalizedName: "technology",
        order: 0,
      }).success,
    ).toBe(true);
  });

  it("requires an explicit order", () => {
    expect(
      growthDomainSchema.safeParse({
        ...domain,
        order: undefined,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Category structure
========================================================= */

describe("growthCategorySchema", () => {
  it.each([
    "domain",
    "subcategory",
    "tag",
    "",
    null,
    undefined,
  ])("rejects invalid category kind %j", (kind) => {
    expect(
      growthCategorySchema.safeParse({
        ...category,
        kind,
      }).success,
    ).toBe(false);
  });

  it.each([
    "",
    " ",
    ".",
    "..",
    "invalid/domain",
    " domain-1",
    null,
    undefined,
    123,
  ])("rejects invalid parent domain ID %j", (domainId) => {
    expect(
      growthCategorySchema.safeParse({
        ...category,
        domainId,
      }).success,
    ).toBe(false);
  });

  it("rejects direct self-parenting", () => {
    expect(
      growthCategorySchema.safeParse({
        ...category,
        domainId: category.id,
      }).success,
    ).toBe(false);
  });

  it.each([
    "categoryId",
    "subcategoryId",
    "parentId",
  ])("rejects unrelated parent field %s", (field) => {
    expect(
      growthCategorySchema.safeParse({
        ...category,
        [field]: "parent-1",
      }).success,
    ).toBe(false);
  });

  it("accepts a structurally valid new parent ID", () => {
    expect(
      growthCategorySchema.safeParse({
        ...category,
        domainId: "domain-2",
      }).success,
    ).toBe(true);
  });

  it("requires an explicit order", () => {
    expect(
      growthCategorySchema.safeParse({
        ...category,
        order: undefined,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Subcategory structure
========================================================= */

describe("growthSubcategorySchema", () => {
  it.each([
    "domain",
    "category",
    "tag",
    "",
    null,
    undefined,
  ])("rejects invalid subcategory kind %j", (kind) => {
    expect(
      growthSubcategorySchema.safeParse({
        ...subcategory,
        kind,
      }).success,
    ).toBe(false);
  });

  it.each([
    "",
    " ",
    ".",
    "..",
    "invalid/category",
    " category-1",
    null,
    undefined,
    123,
  ])(
    "rejects invalid parent category ID %j",
    (categoryId) => {
      expect(
        growthSubcategorySchema.safeParse({
          ...subcategory,
          categoryId,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects direct self-parenting", () => {
    expect(
      growthSubcategorySchema.safeParse({
        ...subcategory,
        categoryId: subcategory.id,
      }).success,
    ).toBe(false);
  });

  it.each([
    "domainId",
    "subcategoryId",
    "parentId",
  ])("rejects unrelated parent field %s", (field) => {
    expect(
      growthSubcategorySchema.safeParse({
        ...subcategory,
        [field]: "parent-1",
      }).success,
    ).toBe(false);
  });

  it("accepts a structurally valid new parent ID", () => {
    expect(
      growthSubcategorySchema.safeParse({
        ...subcategory,
        categoryId: "category-2",
      }).success,
    ).toBe(true);
  });

  it("requires an explicit order", () => {
    expect(
      growthSubcategorySchema.safeParse({
        ...subcategory,
        order: undefined,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Tag structure
========================================================= */

describe("growthTagSchema", () => {
  it.each([
    "kind",
    "icon",
    "order",
    "domainId",
    "categoryId",
    "subcategoryId",
    "parentId",
  ])("rejects unsupported tag field %s", (field) => {
    expect(
      growthTagSchema.safeParse({
        ...tag,
        [field]: "unexpected-value",
      }).success,
    ).toBe(false);
  });

  it("accepts minimum tag fields", () => {
    expect(
      growthTagSchema.safeParse({
        ...metadata,
        id: "tag-minimum",
        name: "JavaScript",
        normalizedName: "javascript",
      }).success,
    ).toBe(true);
  });

  it("accepts the maximum tag name length", () => {
    const name = "A".repeat(50);

    expect(
      growthTagSchema.safeParse({
        ...tag,
        name,
        normalizedName: normalizeGrowthText(name),
      }).success,
    ).toBe(true);
  });

  it("rejects excessive tag name length", () => {
    const name = "A".repeat(51);

    expect(
      growthTagSchema.safeParse({
        ...tag,
        name,
        normalizedName: normalizeGrowthText(name),
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Category record union
========================================================= */

describe("growthCategoryRecordSchema", () => {
  it("accepts categories", () => {
    expect(
      growthCategoryRecordSchema.parse(category),
    ).toEqual(category);
  });

  it("accepts subcategories", () => {
    expect(
      growthCategoryRecordSchema.parse(subcategory),
    ).toEqual(subcategory);
  });

  it("rejects domains", () => {
    expect(
      growthCategoryRecordSchema.safeParse(domain).success,
    ).toBe(false);
  });

  it("rejects tags", () => {
    expect(
      growthCategoryRecordSchema.safeParse(tag).success,
    ).toBe(false);
  });

  it("rejects mixed category and subcategory fields", () => {
    expect(
      growthCategoryRecordSchema.safeParse({
        ...category,
        categoryId: "category-2",
      }).success,
    ).toBe(false);
  });

  it("preserves category refinements", () => {
    expect(
      growthCategoryRecordSchema.safeParse({
        ...category,
        domainId: category.id,
      }).success,
    ).toBe(false);
  });

  it("preserves subcategory refinements", () => {
    expect(
      growthCategoryRecordSchema.safeParse({
        ...subcategory,
        categoryId: subcategory.id,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Organization entity union
========================================================= */

describe("growthOrganizationEntitySchema", () => {
  it.each([
    domain,
    category,
    subcategory,
  ])("accepts $kind documents", (document) => {
    expect(
      growthOrganizationEntitySchema.parse(document),
    ).toEqual(document);
  });

  it("rejects tags", () => {
    expect(
      growthOrganizationEntitySchema.safeParse(tag).success,
    ).toBe(false);
  });

  it.each([
    "",
    "tag",
    "organization",
    "unknown",
    null,
    undefined,
  ])("rejects unsupported discriminator %j", (kind) => {
    expect(
      growthOrganizationEntitySchema.safeParse({
        ...domain,
        kind,
      }).success,
    ).toBe(false);
  });

  it.each([
    domain,
    category,
    subcategory,
  ])(
    "preserves normalized name integrity for $kind",
    (document) => {
      expect(
        growthOrganizationEntitySchema.safeParse({
          ...document,
          normalizedName: "incorrect",
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    domain,
    category,
    subcategory,
  ])(
    "preserves timestamp integrity for $kind",
    (document) => {
      expect(
        growthOrganizationEntitySchema.safeParse({
          ...document,
          updatedAt: "2026-12-11T07:00:00.000Z",
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    domain,
    category,
    subcategory,
  ])("accepts archived $kind documents", (document) => {
    expect(
      growthOrganizationEntitySchema.safeParse({
        ...document,
        archivedAt,
      }).success,
    ).toBe(true);
  });

  it("rejects category documents without a domain ID", () => {
    expect(
      growthOrganizationEntitySchema.safeParse({
        ...category,
        domainId: undefined,
      }).success,
    ).toBe(false);
  });

  it("rejects subcategories without a category ID", () => {
    expect(
      growthOrganizationEntitySchema.safeParse({
        ...subcategory,
        categoryId: undefined,
      }).success,
    ).toBe(false);
  });
});
