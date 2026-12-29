import {
  describe,
  expect,
  it,
} from "vitest";

import {
  relationshipApiRequestSchema,
} from "@/lib/validation/relationship/api";

import {
  relationshipResponseSchemas,
} from "./relationshipResponseRegistry";

import {
  relationshipContextualResponseFactories,
} from "./relationshipContextualResponseRegistry";

describe("Relationship contextual response registry", () => {
  const structuralOperations =
    Object.keys(relationshipResponseSchemas).sort();

  const contextualOperations =
    Object.keys(
      relationshipContextualResponseFactories,
    ).sort();

  const requestOperations =
    relationshipApiRequestSchema.options
      .map((schema) =>
        schema.shape.operation.value,
      )
      .sort();

  it("covers all 33 Relationship API operations", () => {
    expect(structuralOperations).toHaveLength(33);
    expect(contextualOperations).toHaveLength(33);
    expect(requestOperations).toHaveLength(33);
  });

  it("matches the structural response registry exactly", () => {
    expect(contextualOperations).toEqual(
      structuralOperations,
    );
  });

  it("matches the API request schema exactly", () => {
    expect(contextualOperations).toEqual(
      requestOperations,
    );
  });

  it("contains no duplicate request operations", () => {
    expect(
      new Set(requestOperations).size,
    ).toBe(requestOperations.length);
  });

  it("protects the contextual registry from mutation", () => {
    expect(
      Object.isFrozen(
        relationshipContextualResponseFactories,
      ),
    ).toBe(true);
  });

  it("protects the structural registry from mutation", () => {
    expect(
      Object.isFrozen(
        relationshipResponseSchemas,
      ),
    ).toBe(true);
  });

  it.each(structuralOperations)(
    "provides a contextual factory for %s",
    (operation) => {
      expect(
        Reflect.get(
          relationshipContextualResponseFactories,
          operation,
        ),
      ).toBeTypeOf("function");
    },
  );

  it.each(contextualOperations)(
    "provides a structural response schema for %s",
    (operation) => {
      expect(
        Reflect.get(
          relationshipResponseSchemas,
          operation,
        ).safeParse,
      ).toBeTypeOf("function");
    },
  );
});
