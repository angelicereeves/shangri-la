import type {
  GrowthEntityId,
} from "./common";

import type {
  GrowthOrganizationNameScope,
} from "./organization";

/* =========================================================
   Organization name reservation identity
========================================================= */

export interface GrowthOrganizationNameReservationIdentity {
  readonly scope: Readonly<GrowthOrganizationNameScope>;

  readonly normalizedName: string;
}

/* =========================================================
   Organization name reservation document

   Internal server-owned persistence record.
   Reservations are not independently mutable Growth entities.
========================================================= */

export interface GrowthOrganizationNameReservation
  extends GrowthOrganizationNameReservationIdentity {
  readonly id: string;

  readonly userId: string;

  readonly entityId: GrowthEntityId;

  readonly createdAt: string;
}
