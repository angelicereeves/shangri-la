import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import {
  GROWTH_REFERENCE_ENTITY_TYPES,
  GROWTH_GOAL_REFERENCE_TYPES,
  GROWTH_ASSOCIATION_INTENTS,
} from "./associations";

import type {
  GrowthInternalReference,
  GrowthExternalReference,
  GrowthEntityReference,
  GrowthGoalReference,
  GrowthHistoricalAssociation,
} from "./associations";

describe("Growth association contracts", () => {
  it("defines unique internal reference targets", () => {
    expect(
      new Set(GROWTH_REFERENCE_ENTITY_TYPES).size,
    ).toBe(GROWTH_REFERENCE_ENTITY_TYPES.length);
  });

  it("supports narrowly typed internal references", () => {
    expectTypeOf<
      GrowthInternalReference<"skill">["entityType"]
    >().toEqualTypeOf<"skill">();
  });

  it("identifies Growth as the internal reference owner", () => {
    expectTypeOf<GrowthInternalReference["module"]>()
      .toEqualTypeOf<"growth">();
  });

  it("supports the authoritative Goals reference types", () => {
    expect(GROWTH_GOAL_REFERENCE_TYPES).toEqual([
      "goal",
      "value",
      "vision",
      "aspiration",
    ]);
  });

  it("limits external references to supported modules", () => {
    expectTypeOf<GrowthExternalReference["module"]>()
      .toEqualTypeOf<"goals" | "habits" | "journal">();
  });

  it("combines internal and external references", () => {
    expectTypeOf<GrowthEntityReference>()
      .toEqualTypeOf<
        GrowthInternalReference | GrowthExternalReference
      >();
  });

  it("rejects invalid module and entity combinations", () => {
    const verify = () => {
      const invalid = {
        module: "goals",
        entityType: "skill",
        entityId: "skill-1",
      } as const;

      // @ts-expect-error Skills are owned by Growth.
      const reference: GrowthEntityReference = invalid;

      return reference;
    };

    expect(typeof verify).toBe("function");
  });

  it("rejects incompatible narrowly typed references", () => {
    const verify = () => {
      const invalid = {
        module: "growth",
        entityType: "resource",
        entityId: "resource-1",
      } as const;

      // @ts-expect-error This reference requires a skill.
      const reference: GrowthInternalReference<"skill"> =
        invalid;

      return reference;
    };

    expect(typeof verify).toBe("function");
  });

  it("preserves typed historical associations", () => {
    expectTypeOf<
      GrowthHistoricalAssociation<GrowthGoalReference>["reference"]
    >().toEqualTypeOf<Readonly<GrowthGoalReference>>();
  });

  it("protects historical association fields", () => {
    const verify = (
      association: GrowthHistoricalAssociation,
    ) => {
      // @ts-expect-error Historical title is immutable.
      association.titleAtRecording = "Changed";

      // @ts-expect-error Historical reference is immutable.
      association.reference.entityId = "changed";
    };

    expect(typeof verify).toBe("function");
  });

  it("distinguishes reference and mutation intent", () => {
    expect(GROWTH_ASSOCIATION_INTENTS).toEqual([
      "reference",
      "navigation",
      "coordinated-mutation",
    ]);
  });
});
