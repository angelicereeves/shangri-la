import type {
  GrowthEntity,
  GrowthArchivableFields,
  GrowthFavoriteFields,
  GrowthSearchFields,
  GrowthOrganizationFields,
} from "./common";

/* =========================================================
   Shared personal growth fields
========================================================= */

export interface GrowthPersonalEntity
  extends GrowthEntity,
    GrowthArchivableFields,
    GrowthFavoriteFields,
    GrowthSearchFields,
    GrowthOrganizationFields {
  title: string;

  description?: string;

  motivation?: string;

  notes?: string;
}

/* =========================================================
   Personal interests
========================================================= */

export type GrowthInterest = GrowthPersonalEntity;

/* =========================================================
   Personal development areas
========================================================= */

export interface GrowthDevelopmentArea
  extends GrowthPersonalEntity {
  desiredOutcome?: string;
}
