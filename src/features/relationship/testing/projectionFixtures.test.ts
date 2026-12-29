import { describe, expect, it } from "vitest";

import {
  validateSharedProjection,
} from "@/lib/validation/relationship/projections/registry";

import {
  sharedProjectionFixtures,
} from "./projectionFixtures";

const fixtures = [
  ["schedule", "template", sharedProjectionFixtures.schedule.template],
  ["schedule", "assignment", sharedProjectionFixtures.schedule.assignment],
  ["schedule", "daily-record", sharedProjectionFixtures.schedule["daily-record"]],

  ["habits", "habit", sharedProjectionFixtures.habits.habit],

  ["goals", "goal", sharedProjectionFixtures.goals.goal],

  ["growth", "skill", sharedProjectionFixtures.growth.skill],
  ["growth", "interest", sharedProjectionFixtures.growth.interest],
  ["growth", "development-area", sharedProjectionFixtures.growth["development-area"]],
  ["growth", "career-direction", sharedProjectionFixtures.growth["career-direction"]],
  ["growth", "career-role", sharedProjectionFixtures.growth["career-role"]],
  ["growth", "learning-item", sharedProjectionFixtures.growth["learning-item"]],
  ["growth", "path", sharedProjectionFixtures.growth.path],
] as const;

/* =========================================================
   Recursive fixture isolation
========================================================= */

function expectIndependentObjects(
  first: unknown,
  second: unknown,
): void {
  if (
    first === null ||
    second === null ||
    typeof first !== "object" ||
    typeof second !== "object"
  ) {
    return;
  }

  expect(first).not.toBe(second);

  for (const key of Object.keys(first)) {
    expectIndependentObjects(
      Reflect.get(first, key),
      Reflect.get(second, key),
    );
  }
}

/* =========================================================
   Registry coverage
========================================================= */

describe("shared projection fixture registry", () => {
  it("contains exactly the four supported modules", () => {
    expect(
      Object.keys(sharedProjectionFixtures).sort(),
    ).toEqual([
      "goals",
      "growth",
      "habits",
      "schedule",
    ]);
  });

  it("contains exactly twelve resource factories", () => {
    const count = Object.values(
      sharedProjectionFixtures,
    ).reduce(
      (total, module) =>
        total + Object.keys(module).length,
      0,
    );

    expect(count).toBe(12);
  });

  it("covers every supported resource exactly once", () => {
    const keys = fixtures.map(
      ([module, resourceType]) =>
        `${module}:${resourceType}`,
    );

    expect(keys).toHaveLength(12);
    expect(new Set(keys).size).toBe(12);

    const registeredKeys = Object.entries(
      sharedProjectionFixtures,
    ).flatMap(([module, resources]) =>
      Object.keys(resources).map(
        (resourceType) => `${module}:${resourceType}`,
      ),
    );

    expect([...keys].sort()).toEqual(
      registeredKeys.sort(),
    );
  });
});

/* =========================================================
   Runtime projection compatibility
========================================================= */

describe("shared projection fixture compatibility", () => {
  it.each(fixtures)(
    "accepts the complete %s/%s projection",
    (module, resourceType, factory) => {
      const content = factory();

      const result = validateSharedProjection(
        { module, resourceType },
        content,
      );

      expect(result).toBe(true);
    },
  );

  it.each(fixtures)(
    "rejects unexpected fields in %s/%s",
    (module, resourceType, factory) => {
      const result = validateSharedProjection(
        { module, resourceType },
        {
          ...factory(),
          unexpectedPrivateField: "private",
        },
      );

      expect(result).toBe(false);
    },
  );

  it.each(fixtures)(
    "rejects empty content for %s/%s",
    (module, resourceType) => {
      const result = validateSharedProjection(
        { module, resourceType },
        {},
      );

      expect(result).toBe(false);
    },
  );

  it.each(fixtures)(
    "rejects null content for %s/%s",
    (module, resourceType) => {
      const result = validateSharedProjection(
        { module, resourceType },
        null,
      );

      expect(result).toBe(false);
    },
  );
});

/* =========================================================
   Fixture determinism and isolation
========================================================= */

describe("shared projection fixture isolation", () => {
  it.each(fixtures)(
    "produces deterministic content for %s/%s",
    (_module, _resourceType, factory) => {
      expect(factory()).toEqual(factory());
    },
  );

  it.each(fixtures)(
    "creates independent nested objects for %s/%s",
    (_module, _resourceType, factory) => {
      const first = factory();
      const second = factory();

      expect(first).toEqual(second);

      expectIndependentObjects(first, second);
    },
  );

  it.each(fixtures)(
    "produces JSON-compatible content for %s/%s",
    (_module, _resourceType, factory) => {
      const content = factory();

      expect(
        JSON.parse(JSON.stringify(content)),
      ).toEqual(content);
    },
  );
});

/* =========================================================
   Cross-module projection isolation
========================================================= */

describe("cross-module projection isolation", () => {
  const crossModuleCases = fixtures.flatMap(
    ([sourceModule, sourceType, factory]) =>
      fixtures
        .filter(
          ([targetModule]) =>
            targetModule !== sourceModule,
        )
        .map(([targetModule, targetType]) => ({
          sourceModule,
          sourceType,
          targetModule,
          targetType,
          factory,
        })),
  );

  it.each(crossModuleCases)(
    "rejects $sourceModule/$sourceType as $targetModule/$targetType",
    ({
      targetModule,
      targetType,
      factory,
    }) => {
      const result = validateSharedProjection(
        {
          module: targetModule,
          resourceType: targetType,
        },
        factory(),
      );

      expect(result).toBe(false);
    },
  );
});
