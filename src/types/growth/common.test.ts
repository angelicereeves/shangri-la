import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import type {
  BaseEntity,
  EntityId,
  UserId,
  ISODateTime,
  DateKey,
} from "@/types/common";

import type {
  GrowthEntity,
  GrowthEntityId,
  GrowthOperationId,
  GrowthSchemaVersion,
  GrowthEntityVersion,
  GrowthRevisionNumber,
  GrowthProjectionVersion,
  GrowthEventSequence,
  GrowthArchivableFields,
  GrowthFavoriteFields,
  GrowthOrderedFields,
  GrowthSearchFields,
  GrowthOrganizationReference,
  GrowthOrganizationFields,
  GrowthRegionalDate,
  GrowthRegionalOccurrence,
  GrowthEntityIdentity,
  GrowthVersionExpectation,
  GrowthReferenceSnapshot,
  GrowthProjectionMetadata,
} from "./common";

describe("Growth common contracts", () => {
  it("reuses the existing entity identifier contract", () => {
    expectTypeOf<GrowthEntityId>()
      .toEqualTypeOf<EntityId>();

    expectTypeOf<GrowthOperationId>()
      .toEqualTypeOf<EntityId>();
  });

  it("extends the shared base entity", () => {
    expectTypeOf<GrowthEntity>()
      .toExtend<BaseEntity>();
  });

  it("requires ownership and persistence metadata", () => {
    expectTypeOf<GrowthEntity["userId"]>()
      .toEqualTypeOf<UserId>();

    expectTypeOf<GrowthEntity["schemaVersion"]>()
      .toEqualTypeOf<GrowthSchemaVersion>();

    expectTypeOf<GrowthEntity["version"]>()
      .toEqualTypeOf<GrowthEntityVersion>();
  });

  it("preserves shared timestamp contracts", () => {
    expectTypeOf<GrowthEntity["createdAt"]>()
      .toEqualTypeOf<ISODateTime>();

    expectTypeOf<GrowthEntity["updatedAt"]>()
      .toEqualTypeOf<ISODateTime>();
  });

  it("protects immutable identity fields at compile time", () => {
    const verify = (entity: GrowthEntity) => {
      // @ts-expect-error Identity cannot be reassigned.
      entity.id = "different-id";

      // @ts-expect-error Ownership cannot be reassigned.
      entity.userId = "different-user";

      // @ts-expect-error Creation time cannot be reassigned.
      entity.createdAt = "2026-01-01T00:00:00.000Z";
    };

    expect(typeof verify).toBe("function");
  });

  it("supports mutable concurrency metadata", () => {
    const entity: GrowthEntity = {
      id: "entity-1",
      userId: "user-1",
      schemaVersion: 1,
      version: 1,
      createdAt: "2026-12-11T10:00:00.000Z",
      updatedAt: "2026-12-11T10:00:00.000Z",
    };

    entity.version = 2;
    entity.updatedAt = "2026-12-11T11:00:00.000Z";

    expect(entity.version).toBe(2);
  });

  it("defines numeric version and sequence contracts", () => {
    expectTypeOf<GrowthSchemaVersion>()
      .toEqualTypeOf<number>();

    expectTypeOf<GrowthEntityVersion>()
      .toEqualTypeOf<number>();

    expectTypeOf<GrowthRevisionNumber>()
      .toEqualTypeOf<number>();

    expectTypeOf<GrowthProjectionVersion>()
      .toEqualTypeOf<number>();

    expectTypeOf<GrowthEventSequence>()
      .toEqualTypeOf<number>();
  });

  it("keeps archiving optional", () => {
    expectTypeOf<GrowthArchivableFields["archivedAt"]>()
      .toEqualTypeOf<ISODateTime | undefined>();
  });

  it("requires an explicit favorite state", () => {
    expectTypeOf<GrowthFavoriteFields["favorite"]>()
      .toEqualTypeOf<boolean>();
  });

  it("defines ordering and normalized search fields", () => {
    expectTypeOf<GrowthOrderedFields["order"]>()
      .toEqualTypeOf<number>();

    expectTypeOf<GrowthSearchFields["normalizedTitle"]>()
      .toEqualTypeOf<string>();
  });

  it("supports exactly three organization reference kinds", () => {
    expectTypeOf<GrowthOrganizationReference["kind"]>()
      .toEqualTypeOf<
        "domain" | "category" | "subcategory"
      >();
  });

  it("requires an identifier for organization references", () => {
    expectTypeOf<GrowthOrganizationReference["id"]>()
      .toEqualTypeOf<GrowthEntityId>();
  });

  it("supports optional organization and required tag arrays", () => {
    expectTypeOf<GrowthOrganizationFields["organization"]>()
      .toEqualTypeOf<
        GrowthOrganizationReference | undefined
      >();

    expectTypeOf<GrowthOrganizationFields["tagIds"]>()
      .toEqualTypeOf<GrowthEntityId[]>();
  });

  it("rejects unsupported organization kinds", () => {
    const verify = () => {
      const invalid = {
        kind: "folder",
        id: "folder-1",
      } as const;

      // @ts-expect-error Folders are not supported.
      const reference: GrowthOrganizationReference = invalid;

      return reference;
    };

    expect(typeof verify).toBe("function");
  });

  it("preserves regional date context", () => {
    expectTypeOf<GrowthRegionalDate["dateKey"]>()
      .toEqualTypeOf<DateKey>();

    expectTypeOf<GrowthRegionalDate["timezone"]>()
      .toEqualTypeOf<string>();

    expectTypeOf<GrowthRegionalOccurrence>()
      .toExtend<GrowthRegionalDate>();

    expectTypeOf<GrowthRegionalOccurrence["occurredAt"]>()
      .toEqualTypeOf<ISODateTime>();
  });

  it("defines a minimal entity identity contract", () => {
    expectTypeOf<GrowthEntity>()
      .toExtend<GrowthEntityIdentity>();
  });

  it("defines an explicit expected version", () => {
    expectTypeOf<
      GrowthVersionExpectation["expectedVersion"]
    >().toEqualTypeOf<GrowthEntityVersion>();
  });

  it("preserves historical reference snapshots", () => {
    const verify = (
      snapshot: GrowthReferenceSnapshot,
    ) => {
      // @ts-expect-error Historical identity is immutable.
      snapshot.entityId = "different-id";

      // @ts-expect-error Historical titles are immutable.
      snapshot.titleAtRecording = "Different title";
    };

    expect(typeof verify).toBe("function");
  });

  it("defines independent projection version metadata", () => {
    expectTypeOf<
      GrowthProjectionMetadata["projectionVersion"]
    >().toEqualTypeOf<GrowthProjectionVersion>();
  });

  it("supports composable entity capabilities", () => {
    type OrganizedEntity =
      GrowthEntity &
      GrowthArchivableFields &
      GrowthFavoriteFields &
      GrowthOrganizationFields &
      GrowthSearchFields;

    const entity: OrganizedEntity = {
      id: "entity-1",
      userId: "user-1",
      schemaVersion: 1,
      version: 1,
      createdAt: "2026-12-11T10:00:00.000Z",
      updatedAt: "2026-12-11T10:00:00.000Z",
      favorite: false,
      tagIds: [],
      normalizedTitle: "example",
    };

    expect(entity.archivedAt).toBeUndefined();
    expect(entity.organization).toBeUndefined();
    expect(entity.favorite).toBe(false);
    expect(entity.tagIds).toEqual([]);
  });
});
