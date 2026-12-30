import {
  describe,
  expect,
  it,
} from "vitest";

import {
  getSharedProjectionSchema,
  isSupportedSharedProjection,
  listSupportedSharedProjections,
  sharedProjectionSchemas,
  validateSharedProjection,
} from "./registry";

const supportedResources = [
  ["schedule", "template"],
  ["schedule", "assignment"],
  ["schedule", "daily-record"],
  ["habits", "habit"],
  ["goals", "goal"],
  ["growth", "skill"],
  ["growth", "interest"],
  ["growth", "development-area"],
  ["growth", "career-direction"],
  ["growth", "career-role"],
  ["growth", "learning-item"],
  ["growth", "path"],
] as const;

describe("shared projection registry", () => {
  it("registers exactly twelve resource types", () => {
    expect(listSupportedSharedProjections()).toHaveLength(12);
  });

  it("registers exactly four supported modules", () => {
    expect(Object.keys(sharedProjectionSchemas).sort())
      .toEqual([
        "goals",
        "growth",
        "habits",
        "schedule",
      ]);
  });

  it("does not contain duplicate resource references", () => {
    const keys = listSupportedSharedProjections().map(
      ({ module, resourceType }) =>
        `${module}:${resourceType}`,
    );

    expect(new Set(keys).size).toBe(keys.length);
  });

  it.each(supportedResources)(
    "resolves %s/%s",
    (module, resourceType) => {
      const reference = { module, resourceType };

      expect(getSharedProjectionSchema(reference))
        .toBeDefined();

      expect(isSupportedSharedProjection(reference))
        .toBe(true);
    },
  );

  it.each(supportedResources)(
    "rejects empty content for %s/%s",
    (module, resourceType) => {
      expect(
        validateSharedProjection(
          { module, resourceType },
          {},
        ),
      ).toBe(false);
    },
  );

  it.each(supportedResources)(
    "rejects null content for %s/%s",
    (module, resourceType) => {
      expect(
        validateSharedProjection(
          { module, resourceType },
          null,
        ),
      ).toBe(false);
    },
  );

  it.each(supportedResources)(
    "rejects array content for %s/%s",
    (module, resourceType) => {
      expect(
        validateSharedProjection(
          { module, resourceType },
          [],
        ),
      ).toBe(false);
    },
  );

  it.each([
    ["journal", "entry"],
    ["journal", "journal"],
    ["wellness", "record"],
    ["unknown", "unknown"],
    ["schedule", "habit"],
    ["habits", "goal"],
    ["goals", "skill"],
    ["growth", "template"],
    ["growth", "unknown"],
    ["Growth", "skill"],
    ["growth", "Skill"],
    ["", ""],
    ["__proto__", "skill"],
    ["constructor", "skill"],
    ["toString", "skill"],
    ["growth", "__proto__"],
    ["growth", "constructor"],
    ["growth", "toString"],
    ["growth", "hasOwnProperty"],
  ])(
    "rejects unsupported reference %s/%s",
    (module, resourceType) => {
      const reference = { module, resourceType };

      expect(getSharedProjectionSchema(reference))
        .toBeUndefined();

      expect(isSupportedSharedProjection(reference))
        .toBe(false);

      expect(validateSharedProjection(reference, {}))
        .toBe(false);
    },
  );

  it("freezes the root registry", () => {
    expect(Object.isFrozen(sharedProjectionSchemas))
      .toBe(true);
  });

  it("freezes every module registry", () => {
    for (
      const schemas of Object.values(
        sharedProjectionSchemas,
      )
    ) {
      expect(Object.isFrozen(schemas)).toBe(true);
    }
  });
});

describe("canonical Growth resource compatibility", () => {
  it("registers exactly the canonical Growth resource identifiers", async () => {
    const { GROWTH_RESOURCE_DEFINITIONS } = await import(
      "@/features/relationship/shared/resources/growthResourceDefinitions"
    );

    const expected = Object.values(
      GROWTH_RESOURCE_DEFINITIONS,
    ).map(
      (definition) => definition.resourceType,
    );

    const actual = listSupportedSharedProjections()
      .filter(
        (reference) => reference.module === "growth",
      )
      .map(
        (reference) => reference.resourceType,
      );

    expect(actual.sort()).toEqual(expected.sort());
  });

  it.each([
    "learning",
    "development-path",
  ])(
    "rejects noncanonical Growth identifier %s",
    (resourceType) => {
      const reference = {
        module: "growth",
        resourceType,
      };

      expect(
        getSharedProjectionSchema(reference),
      ).toBeUndefined();

      expect(
        isSupportedSharedProjection(reference),
      ).toBe(false);

      expect(
        validateSharedProjection(reference, {}),
      ).toBe(false);
    },
  );
});
