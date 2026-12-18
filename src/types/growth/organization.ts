import type {
  GrowthEntity,
  GrowthEntityId,
  GrowthArchivableFields,
  GrowthOrderedFields,
  GrowthOrganizationReference,
} from "./common";

/* =========================================================
   Common organization fields
========================================================= */

export interface GrowthOrganizationDefinitionFields
  extends GrowthArchivableFields,
    GrowthOrderedFields {
  name: string;

  normalizedName: string;

  description?: string;

  color?: string;

  icon?: string;
}

/* =========================================================
   Domains
========================================================= */

export interface GrowthDomain
  extends GrowthEntity,
    GrowthOrganizationDefinitionFields {
  readonly kind: "domain";
}

/* =========================================================
   Categories
========================================================= */

export interface GrowthCategory
  extends GrowthEntity,
    GrowthOrganizationDefinitionFields {
  readonly kind: "category";

  domainId: GrowthEntityId;
}

/* =========================================================
   Subcategories
========================================================= */

export interface GrowthSubcategory
  extends GrowthEntity,
    GrowthOrganizationDefinitionFields {
  readonly kind: "subcategory";

  categoryId: GrowthEntityId;
}

/* =========================================================
   Organization unions
========================================================= */

export type GrowthCategoryRecord =
  | GrowthCategory
  | GrowthSubcategory;

export type GrowthOrganizationEntity =
  | GrowthDomain
  | GrowthCategory
  | GrowthSubcategory;

/* =========================================================
   Tags
========================================================= */

export interface GrowthTag
  extends GrowthEntity,
    GrowthArchivableFields {
  name: string;

  normalizedName: string;

  description?: string;

  color?: string;
}

/* =========================================================
   Resolved organization hierarchy
========================================================= */

export type GrowthResolvedOrganization =
  | {
      kind: "domain";

      domain: GrowthDomain;
    }
  | {
      kind: "category";

      domain: GrowthDomain;

      category: GrowthCategory;
    }
  | {
      kind: "subcategory";

      domain: GrowthDomain;

      category: GrowthCategory;

      subcategory: GrowthSubcategory;
    };

/* =========================================================
   Organization selection
========================================================= */

export interface GrowthOrganizationSelection {
  organization?: GrowthOrganizationReference;

  tagIds: GrowthEntityId[];
}

/* =========================================================
   Organization uniqueness scopes
========================================================= */

export type GrowthOrganizationNameScope =
  | {
      kind: "domain";
    }
  | {
      kind: "category";

      domainId: GrowthEntityId;
    }
  | {
      kind: "subcategory";

      categoryId: GrowthEntityId;
    }
  | {
      kind: "tag";
    };
