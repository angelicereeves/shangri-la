import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import type {
  GrowthEntity,
  GrowthEntityId,
} from "./common";

import type {
  GrowthDomain,
  GrowthCategory,
  GrowthSubcategory,
  GrowthCategoryRecord,
  GrowthOrganizationEntity,
  GrowthTag,
  GrowthResolvedOrganization,
  GrowthOrganizationSelection,
  GrowthOrganizationNameScope,
} from "./organization";

describe("Growth organization contracts", () => {
  it("uses common entity metadata", () => {
    expectTypeOf<GrowthDomain>().toExtend<GrowthEntity>();
    expectTypeOf<GrowthCategory>().toExtend<GrowthEntity>();
    expectTypeOf<GrowthSubcategory>().toExtend<GrowthEntity>();
    expectTypeOf<GrowthTag>().toExtend<GrowthEntity>();
  });

  it("defines three organization kinds", () => {
    expectTypeOf<GrowthOrganizationEntity["kind"]>()
      .toEqualTypeOf<
        "domain" | "category" | "subcategory"
      >();
  });

  it("requires a domain for categories", () => {
    expectTypeOf<GrowthCategory["domainId"]>()
      .toEqualTypeOf<GrowthEntityId>();
  });

  it("requires a category for subcategories", () => {
    expectTypeOf<GrowthSubcategory["categoryId"]>()
      .toEqualTypeOf<GrowthEntityId>();
  });

  it("keeps category records separate from domains", () => {
    expectTypeOf<GrowthCategoryRecord>()
      .toEqualTypeOf<GrowthCategory | GrowthSubcategory>();
  });

  it("does not duplicate domain ownership on subcategories", () => {
    expectTypeOf<
      Extract<keyof GrowthSubcategory, "domainId">
    >().toBeNever();
  });

  it("keeps tags independent of the hierarchy", () => {
    expectTypeOf<
      Extract<
        keyof GrowthTag,
        "domainId" | "categoryId" | "parentId"
      >
    >().toBeNever();
  });

  it("supports unorganized entities", () => {
    const selection: GrowthOrganizationSelection = {
      tagIds: [],
    };

    expect(selection.organization).toBeUndefined();
    expect(selection.tagIds).toEqual([]);
  });

  it("requires complete resolved category ancestry", () => {
    type ResolvedCategory = Extract<
      GrowthResolvedOrganization,
      { kind: "category" }
    >;

    expectTypeOf<ResolvedCategory["domain"]>()
      .toEqualTypeOf<GrowthDomain>();

    expectTypeOf<ResolvedCategory["category"]>()
      .toEqualTypeOf<GrowthCategory>();
  });

  it("requires complete resolved subcategory ancestry", () => {
    type ResolvedSubcategory = Extract<
      GrowthResolvedOrganization,
      { kind: "subcategory" }
    >;

    expectTypeOf<ResolvedSubcategory["domain"]>()
      .toEqualTypeOf<GrowthDomain>();

    expectTypeOf<ResolvedSubcategory["category"]>()
      .toEqualTypeOf<GrowthCategory>();

    expectTypeOf<ResolvedSubcategory["subcategory"]>()
      .toEqualTypeOf<GrowthSubcategory>();
  });

  it("scopes category uniqueness to the parent domain", () => {
    expectTypeOf<
      Extract<
        GrowthOrganizationNameScope,
        { kind: "category" }
      >["domainId"]
    >().toEqualTypeOf<GrowthEntityId>();
  });

  it("scopes subcategory uniqueness to the parent category", () => {
    expectTypeOf<
      Extract<
        GrowthOrganizationNameScope,
        { kind: "subcategory" }
      >["categoryId"]
    >().toEqualTypeOf<GrowthEntityId>();
  });

  it("rejects unsupported organization kinds", () => {
    const verify = () => {
      // @ts-expect-error Folders are not supported.
      const kind: GrowthOrganizationEntity["kind"] = "folder";

      return kind;
    };

    expect(typeof verify).toBe("function");
  });
});
