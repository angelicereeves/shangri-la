import { describe, expectTypeOf, it } from "vitest";

import type { z } from "zod";

import type {
  GrowthEntity,
  GrowthEntityId,
  GrowthArchivableFields,
  GrowthOrderedFields,
  GrowthOrganizationReference,
  GrowthOrganizationFields,
} from "@/types/growth/common";

import type {
  GrowthDomain,
  GrowthCategory,
  GrowthSubcategory,
  GrowthTag,
  GrowthCategoryRecord,
  GrowthOrganizationEntity,
  GrowthOrganizationDefinitionFields,
  GrowthOrganizationSelection,
} from "@/types/growth/organization";

import {
  GROWTH_SCHEMA_VERSION,
} from "@/config/growth";

import type {
  GrowthOrganizationKind,
} from "@/config/growth";

import {
  growthOrganizationKindSchema,
  growthOrganizationEditableSchema,
  growthOrganizationDefinitionSchema,
  growthTagEditableSchema,
  growthTagDefinitionSchema,
} from "./organization";

import {
  growthDomainSchema,
  growthCategorySchema,
  growthSubcategorySchema,
  growthTagSchema,
  growthCategoryRecordSchema,
  growthOrganizationEntitySchema,
} from "./organizationDocuments";

import {
  growthOrganizationReferenceSchema,
  growthOrganizationShape,
} from "./common";

/* =========================================================
   Inferred runtime schema output types
========================================================= */

type DomainOutput =
  z.output<typeof growthDomainSchema>;

type CategoryOutput =
  z.output<typeof growthCategorySchema>;

type SubcategoryOutput =
  z.output<typeof growthSubcategorySchema>;

type TagOutput =
  z.output<typeof growthTagSchema>;

type CategoryRecordOutput =
  z.output<typeof growthCategoryRecordSchema>;

type OrganizationEntityOutput =
  z.output<typeof growthOrganizationEntitySchema>;

type OrganizationDefinitionOutput =
  z.output<typeof growthOrganizationDefinitionSchema>;

type OrganizationEditableOutput =
  z.output<typeof growthOrganizationEditableSchema>;

type TagDefinitionOutput =
  z.output<typeof growthTagDefinitionSchema>;

type TagEditableOutput =
  z.output<typeof growthTagEditableSchema>;

type OrganizationReferenceOutput =
  z.output<typeof growthOrganizationReferenceSchema>;

/* =========================================================
   Expected field contracts
========================================================= */

type ExpectedOrganizationEditable = Omit<
  GrowthOrganizationDefinitionFields,
  "normalizedName" | "archivedAt"
>;

type ExpectedTagDefinition = Pick<
  GrowthTag,
  | "name"
  | "normalizedName"
  | "description"
  | "color"
  | "archivedAt"
>;

type ExpectedTagEditable = Omit<
  ExpectedTagDefinition,
  "normalizedName" | "archivedAt"
>;

/**
 * Domain contracts support numerical schema versions.
 * Runtime schemas validate only the currently supported version.
 *
 * The conditional type preserves individual union members.
 */
type CurrentSchemaVersion<T> =
  T extends { schemaVersion: number }
    ? Omit<T, "schemaVersion"> & {
        schemaVersion: typeof GROWTH_SCHEMA_VERSION;
      }
    : never;

type RequiredKeys<T> = {
  [Key in keyof T]-?:
    object extends Pick<T, Key> ? never : Key;
}[keyof T];

type OptionalKeys<T> = Exclude<
  keyof T,
  RequiredKeys<T>
>;

/* =========================================================
   Complete document compatibility
========================================================= */

describe("Growth organization document compatibility", () => {
  it("matches the domain contract bidirectionally", () => {
    expectTypeOf<DomainOutput>()
      .toExtend<GrowthDomain>();

    expectTypeOf<CurrentSchemaVersion<GrowthDomain>>()
      .toExtend<DomainOutput>();
  });

  it("matches the category contract bidirectionally", () => {
    expectTypeOf<CategoryOutput>()
      .toExtend<GrowthCategory>();

    expectTypeOf<CurrentSchemaVersion<GrowthCategory>>()
      .toExtend<CategoryOutput>();
  });

  it("matches the subcategory contract bidirectionally", () => {
    expectTypeOf<SubcategoryOutput>()
      .toExtend<GrowthSubcategory>();

    expectTypeOf<CurrentSchemaVersion<GrowthSubcategory>>()
      .toExtend<SubcategoryOutput>();
  });

  it("matches the tag contract bidirectionally", () => {
    expectTypeOf<TagOutput>()
      .toExtend<GrowthTag>();

    expectTypeOf<CurrentSchemaVersion<GrowthTag>>()
      .toExtend<TagOutput>();
  });

  it("matches the category record union bidirectionally", () => {
    expectTypeOf<CategoryRecordOutput>()
      .toExtend<GrowthCategoryRecord>();

    expectTypeOf<CurrentSchemaVersion<GrowthCategoryRecord>>()
      .toExtend<CategoryRecordOutput>();
  });

  it("matches the organization union bidirectionally", () => {
    expectTypeOf<OrganizationEntityOutput>()
      .toExtend<GrowthOrganizationEntity>();

    expectTypeOf<CurrentSchemaVersion<GrowthOrganizationEntity>>()
      .toExtend<OrganizationEntityOutput>();
  });
});

/* =========================================================
   Exact property sets
========================================================= */

describe("Growth organization document property sets", () => {
  it("preserves exact domain fields", () => {
    expectTypeOf<keyof DomainOutput>()
      .toEqualTypeOf<keyof GrowthDomain>();
  });

  it("preserves exact category fields", () => {
    expectTypeOf<keyof CategoryOutput>()
      .toEqualTypeOf<keyof GrowthCategory>();
  });

  it("preserves exact subcategory fields", () => {
    expectTypeOf<keyof SubcategoryOutput>()
      .toEqualTypeOf<keyof GrowthSubcategory>();
  });

  it("preserves exact tag fields", () => {
    expectTypeOf<keyof TagOutput>()
      .toEqualTypeOf<keyof GrowthTag>();
  });
});

/* =========================================================
   Required and optional fields
========================================================= */

describe("Growth organization field optionality", () => {
  it("preserves required domain fields", () => {
    expectTypeOf<RequiredKeys<DomainOutput>>()
      .toEqualTypeOf<RequiredKeys<GrowthDomain>>();
  });

  it("preserves optional domain fields", () => {
    expectTypeOf<OptionalKeys<DomainOutput>>()
      .toEqualTypeOf<OptionalKeys<GrowthDomain>>();
  });

  it("preserves required category fields", () => {
    expectTypeOf<RequiredKeys<CategoryOutput>>()
      .toEqualTypeOf<RequiredKeys<GrowthCategory>>();
  });

  it("preserves optional category fields", () => {
    expectTypeOf<OptionalKeys<CategoryOutput>>()
      .toEqualTypeOf<OptionalKeys<GrowthCategory>>();
  });

  it("preserves required subcategory fields", () => {
    expectTypeOf<RequiredKeys<SubcategoryOutput>>()
      .toEqualTypeOf<RequiredKeys<GrowthSubcategory>>();
  });

  it("preserves optional subcategory fields", () => {
    expectTypeOf<OptionalKeys<SubcategoryOutput>>()
      .toEqualTypeOf<OptionalKeys<GrowthSubcategory>>();
  });

  it("preserves required tag fields", () => {
    expectTypeOf<RequiredKeys<TagOutput>>()
      .toEqualTypeOf<RequiredKeys<GrowthTag>>();
  });

  it("preserves optional tag fields", () => {
    expectTypeOf<OptionalKeys<TagOutput>>()
      .toEqualTypeOf<OptionalKeys<GrowthTag>>();
  });
});

/* =========================================================
   Common entity metadata
========================================================= */

describe("Growth organization metadata compatibility", () => {
  it("preserves the general domain schema version contract", () => {
    expectTypeOf<GrowthEntity["schemaVersion"]>()
      .toEqualTypeOf<number>();
  });

  it("restricts validated domains to the current schema version", () => {
    expectTypeOf<DomainOutput["schemaVersion"]>()
      .toEqualTypeOf<typeof GROWTH_SCHEMA_VERSION>();
  });

  it("restricts validated categories to the current schema version", () => {
    expectTypeOf<CategoryOutput["schemaVersion"]>()
      .toEqualTypeOf<typeof GROWTH_SCHEMA_VERSION>();
  });

  it("restricts validated subcategories to the current schema version", () => {
    expectTypeOf<SubcategoryOutput["schemaVersion"]>()
      .toEqualTypeOf<typeof GROWTH_SCHEMA_VERSION>();
  });

  it("restricts validated tags to the current schema version", () => {
    expectTypeOf<TagOutput["schemaVersion"]>()
      .toEqualTypeOf<typeof GROWTH_SCHEMA_VERSION>();
  });

  it("preserves common domain metadata", () => {
    expectTypeOf<DomainOutput>()
      .toExtend<GrowthEntity>();
  });

  it("preserves common category metadata", () => {
    expectTypeOf<CategoryOutput>()
      .toExtend<GrowthEntity>();
  });

  it("preserves common subcategory metadata", () => {
    expectTypeOf<SubcategoryOutput>()
      .toExtend<GrowthEntity>();
  });

  it("preserves common tag metadata", () => {
    expectTypeOf<TagOutput>()
      .toExtend<GrowthEntity>();
  });

  it("preserves organization archival metadata", () => {
    expectTypeOf<OrganizationDefinitionOutput>()
      .toExtend<GrowthArchivableFields>();
  });

  it("preserves tag archival metadata", () => {
    expectTypeOf<TagDefinitionOutput>()
      .toExtend<GrowthArchivableFields>();
  });

  it("preserves organization ordering metadata", () => {
    expectTypeOf<OrganizationDefinitionOutput>()
      .toExtend<GrowthOrderedFields>();
  });
});

/* =========================================================
   Organization discriminators
========================================================= */

describe("Growth organization discriminators", () => {
  it("matches the configured organization kinds", () => {
    expectTypeOf<
      z.output<typeof growthOrganizationKindSchema>
    >().toEqualTypeOf<GrowthOrganizationKind>();
  });

  it("preserves the domain discriminator", () => {
    expectTypeOf<DomainOutput["kind"]>()
      .toEqualTypeOf<"domain">();
  });

  it("preserves the category discriminator", () => {
    expectTypeOf<CategoryOutput["kind"]>()
      .toEqualTypeOf<"category">();
  });

  it("preserves the subcategory discriminator", () => {
    expectTypeOf<SubcategoryOutput["kind"]>()
      .toEqualTypeOf<"subcategory">();
  });

  it("preserves category union discriminators", () => {
    expectTypeOf<CategoryRecordOutput["kind"]>()
      .toEqualTypeOf<"category" | "subcategory">();
  });

  it("preserves organization union discriminators", () => {
    expectTypeOf<OrganizationEntityOutput["kind"]>()
      .toEqualTypeOf<GrowthOrganizationKind>();
  });

  it("does not introduce a tag discriminator", () => {
    expectTypeOf<
      Extract<keyof TagOutput, "kind">
    >().toBeNever();
  });
});

/* =========================================================
   Hierarchy field compatibility
========================================================= */

describe("Growth organization hierarchy compatibility", () => {
  it("requires a category parent domain ID", () => {
    expectTypeOf<CategoryOutput["domainId"]>()
      .toEqualTypeOf<GrowthEntityId>();
  });

  it("requires a subcategory parent category ID", () => {
    expectTypeOf<SubcategoryOutput["categoryId"]>()
      .toEqualTypeOf<GrowthEntityId>();
  });

  it("does not introduce parent fields on domains", () => {
    expectTypeOf<
      Extract<
        keyof DomainOutput,
        "domainId" | "categoryId" | "parentId"
      >
    >().toBeNever();
  });

  it("does not introduce category parents on categories", () => {
    expectTypeOf<
      Extract<
        keyof CategoryOutput,
        "categoryId" | "parentId"
      >
    >().toBeNever();
  });

  it("does not duplicate domain ownership on subcategories", () => {
    expectTypeOf<
      Extract<
        keyof SubcategoryOutput,
        "domainId" | "parentId"
      >
    >().toBeNever();
  });

  it("keeps tags independent of the hierarchy", () => {
    expectTypeOf<
      Extract<
        keyof TagOutput,
        "domainId" | "categoryId" | "parentId"
      >
    >().toBeNever();
  });

  it("keeps tags independent of ordering and icons", () => {
    expectTypeOf<
      Extract<keyof TagOutput, "order" | "icon">
    >().toBeNever();
  });
});

/* =========================================================
   Definition field compatibility
========================================================= */

describe("Growth organization definition compatibility", () => {
  it("matches organization definition fields bidirectionally", () => {
    expectTypeOf<OrganizationDefinitionOutput>()
      .toExtend<GrowthOrganizationDefinitionFields>();

    expectTypeOf<GrowthOrganizationDefinitionFields>()
      .toExtend<OrganizationDefinitionOutput>();
  });

  it("preserves exact organization definition fields", () => {
    expectTypeOf<keyof OrganizationDefinitionOutput>()
      .toEqualTypeOf<
        keyof GrowthOrganizationDefinitionFields
      >();
  });

  it("matches tag definition fields bidirectionally", () => {
    expectTypeOf<TagDefinitionOutput>()
      .toExtend<ExpectedTagDefinition>();

    expectTypeOf<ExpectedTagDefinition>()
      .toExtend<TagDefinitionOutput>();
  });

  it("preserves exact tag definition fields", () => {
    expectTypeOf<keyof TagDefinitionOutput>()
      .toEqualTypeOf<keyof ExpectedTagDefinition>();
  });
});

/* =========================================================
   Editable field compatibility
========================================================= */

describe("Growth editable organization compatibility", () => {
  it("matches editable organization fields bidirectionally", () => {
    expectTypeOf<OrganizationEditableOutput>()
      .toExtend<ExpectedOrganizationEditable>();

    expectTypeOf<ExpectedOrganizationEditable>()
      .toExtend<OrganizationEditableOutput>();
  });

  it("preserves exact editable organization fields", () => {
    expectTypeOf<keyof OrganizationEditableOutput>()
      .toEqualTypeOf<
        keyof ExpectedOrganizationEditable
      >();
  });

  it("matches editable tag fields bidirectionally", () => {
    expectTypeOf<TagEditableOutput>()
      .toExtend<ExpectedTagEditable>();

    expectTypeOf<ExpectedTagEditable>()
      .toExtend<TagEditableOutput>();
  });

  it("preserves exact editable tag fields", () => {
    expectTypeOf<keyof TagEditableOutput>()
      .toEqualTypeOf<keyof ExpectedTagEditable>();
  });

  it("excludes server-controlled organization fields", () => {
    expectTypeOf<
      Extract<
        keyof OrganizationEditableOutput,
        | keyof GrowthEntity
        | "normalizedName"
        | "archivedAt"
        | "kind"
        | "domainId"
        | "categoryId"
      >
    >().toBeNever();
  });

  it("excludes server-controlled tag fields", () => {
    expectTypeOf<
      Extract<
        keyof TagEditableOutput,
        | keyof GrowthEntity
        | "normalizedName"
        | "archivedAt"
        | "kind"
        | "order"
        | "icon"
      >
    >().toBeNever();
  });
});

/* =========================================================
   Organization reference compatibility
========================================================= */

describe("Growth organization reference compatibility", () => {
  it("matches organization references bidirectionally", () => {
    expectTypeOf<OrganizationReferenceOutput>()
      .toExtend<GrowthOrganizationReference>();

    expectTypeOf<GrowthOrganizationReference>()
      .toExtend<OrganizationReferenceOutput>();
  });

  it("preserves organization reference identifiers", () => {
    expectTypeOf<OrganizationReferenceOutput["id"]>()
      .toEqualTypeOf<GrowthEntityId>();
  });

  it("preserves organization reference discriminators", () => {
    expectTypeOf<OrganizationReferenceOutput["kind"]>()
      .toEqualTypeOf<GrowthOrganizationKind>();
  });

  it("preserves exact organization reference fields", () => {
    expectTypeOf<keyof OrganizationReferenceOutput>()
      .toEqualTypeOf<"kind" | "id">();
  });

  it("preserves optional organization selections", () => {
    expectTypeOf<
      z.output<typeof growthOrganizationShape.organization>
    >().toEqualTypeOf<
      GrowthOrganizationSelection["organization"]
    >();
  });

  it("preserves organization selection tag identifiers", () => {
    expectTypeOf<
      z.output<typeof growthOrganizationShape.tagIds>
    >().toEqualTypeOf<
      GrowthOrganizationSelection["tagIds"]
    >();
  });

  it("keeps selection and common organization contracts compatible", () => {
    expectTypeOf<GrowthOrganizationSelection>()
      .toExtend<GrowthOrganizationFields>();

    expectTypeOf<GrowthOrganizationFields>()
      .toExtend<GrowthOrganizationSelection>();
  });
});
