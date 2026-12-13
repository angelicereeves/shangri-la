import "server-only";

import type {
  GrowthOrganizationEntity,
  GrowthTag,
} from "@/types/growth/organization";

import {
  growthOrganizationChangesSchema,
  growthTagChangesSchema,
  type GrowthOrganizationChanges,
  type GrowthTagChanges,
} from "@/lib/validation/growth/organizationMutations";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Editable field contracts
========================================================= */

export type GrowthTagEditableField =
  | "name"
  | "description"
  | "color";

export type GrowthOrganizationEditableField =
  | GrowthTagEditableField
  | "icon";

export interface GrowthEditableFieldsResult<
  Entity,
  Field extends GrowthOrganizationEditableField,
> {
  readonly candidate: Entity;

  readonly changed: boolean;

  readonly nameChanged: boolean;

  readonly normalizedNameChanged: boolean;

  readonly changedFields: readonly Field[];
}

/* =========================================================
   Shared editable field application
========================================================= */

interface SharedEditableFields {
  name: string;

  normalizedName: string;

  description?: string;

  color?: string;
}

function applyOptionalField<
  Entity extends SharedEditableFields,
  Field extends "description" | "color",
>(
  candidate: Entity,
  field: Field,
  value: string | null | undefined,
): boolean {
  if (value === undefined) {
    return false;
  }

  if (value === null) {
    if (candidate[field] === undefined) {
      return false;
    }

    delete candidate[field];

    return true;
  }

  if (candidate[field] === value) {
    return false;
  }

  candidate[field] = value;

  return true;
}

function applySharedEditableFields<
  Entity extends SharedEditableFields,
>(
  stored: Readonly<Entity>,
  changes: GrowthTagChanges,
): {
  candidate: Entity;
  changedFields: GrowthTagEditableField[];
} {
  const candidate: Entity = { ...stored };

  const changedFields: GrowthTagEditableField[] = [];

  if (
    changes.name !== undefined &&
    changes.name !== stored.name
  ) {
    candidate.name = changes.name;

    candidate.normalizedName =
      normalizeGrowthText(changes.name);

    changedFields.push("name");
  }

  if (
    applyOptionalField(
      candidate,
      "description",
      changes.description,
    )
  ) {
    changedFields.push("description");
  }

  if (
    applyOptionalField(
      candidate,
      "color",
      changes.color,
    )
  ) {
    changedFields.push("color");
  }

  return {
    candidate,
    changedFields,
  };
}

/* =========================================================
   Organization editable fields
========================================================= */

export function applyGrowthOrganizationChanges<
  Entity extends GrowthOrganizationEntity,
>(
  stored: Readonly<Entity>,
  changes: GrowthOrganizationChanges,
): GrowthEditableFieldsResult<
  Entity,
  GrowthOrganizationEditableField
> {
  const parsed =
    growthOrganizationChangesSchema.safeParse(changes);

  if (!parsed.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid organization editable fields.",
    );
  }

  const shared = applySharedEditableFields<Entity>(
    stored,
    parsed.data,
  );

  const candidate = shared.candidate;

  const changedFields: GrowthOrganizationEditableField[] =
    [...shared.changedFields];

  const icon = parsed.data.icon;

  if (icon === null) {
    if (candidate.icon !== undefined) {
      delete candidate.icon;

      changedFields.push("icon");
    }
  } else if (
    icon !== undefined &&
    icon !== candidate.icon
  ) {
    candidate.icon = icon;

    changedFields.push("icon");
  }

  return {
    candidate,

    changed: changedFields.length > 0,

    nameChanged:
      candidate.name !== stored.name,

    normalizedNameChanged:
      candidate.normalizedName !== stored.normalizedName,

    changedFields,
  };
}

/* =========================================================
   Tag editable fields
========================================================= */

export function applyGrowthTagChanges(
  stored: Readonly<GrowthTag>,
  changes: GrowthTagChanges,
): GrowthEditableFieldsResult<
  GrowthTag,
  GrowthTagEditableField
> {
  const parsed =
    growthTagChangesSchema.safeParse(changes);

  if (!parsed.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid tag editable fields.",
    );
  }

  const {
    candidate,
    changedFields,
  } = applySharedEditableFields<GrowthTag>(
    stored,
    parsed.data,
  );

  return {
    candidate,

    changed: changedFields.length > 0,

    nameChanged:
      candidate.name !== stored.name,

    normalizedNameChanged:
      candidate.normalizedName !== stored.normalizedName,

    changedFields,
  };
}
