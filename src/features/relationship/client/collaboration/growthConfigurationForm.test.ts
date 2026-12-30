import { describe, expect, it } from "vitest";

import {
  buildGrowthConfigurationDraft,
  createInitialGrowthConfigurationForm,
  getGrowthConfigurationUpdates,
  isGrowthConfigurationDirty,
  validateGrowthConfigurationDraft,
} from "./growthConfigurationForm";

const original = {
  title: "Programming",
  description: "Learn programming fundamentals.",
  version: 5,
};

describe("Growth collaboration configuration form", () => {
  it("initializes existing presentation fields", () => {
    expect(
      createInitialGrowthConfigurationForm(original),
    ).toEqual({
      title: original.title,
      description: original.description,
    });
  });

  it("initializes nullable descriptions", () => {
    expect(
      createInitialGrowthConfigurationForm({
        ...original,
        description: null,
      }).description,
    ).toBe("");
  });

  it("recognizes an unchanged form", () => {
    const form =
      createInitialGrowthConfigurationForm(original);

    expect(
      isGrowthConfigurationDirty(form, original),
    ).toBe(false);

    expect(
      validateGrowthConfigurationDraft(form, original).valid,
    ).toBe(false);
  });

  it("builds a title-only mutation", () => {
    expect(
      buildGrowthConfigurationDraft(
        {
          ...createInitialGrowthConfigurationForm(original),
          title: "  TypeScript  ",
        },
        original,
      ),
    ).toEqual({
      operation: "configuration.update",
      payload: {
        expectedVersion: 5,
        updates: {
          title: "TypeScript",
        },
      },
    });
  });

  it("builds a description-only mutation", () => {
    expect(
      getGrowthConfigurationUpdates(
        {
          title: original.title,
          description: "  Updated description  ",
        },
        original,
      ),
    ).toEqual({
      description: "Updated description",
    });
  });

  it("clears an existing description explicitly", () => {
    expect(
      getGrowthConfigurationUpdates(
        {
          title: original.title,
          description: "   ",
        },
        original,
      ),
    ).toEqual({
      description: null,
    });
  });

  it("does not include an unchanged nullable description", () => {
    expect(
      getGrowthConfigurationUpdates(
        {
          title: "Updated title",
          description: "",
        },
        {
          ...original,
          description: null,
        },
      ),
    ).toEqual({
      title: "Updated title",
    });
  });

  it("distinguishes raw draft changes from normalized updates", () => {
    const form = {
      title: ` ${original.title} `,
      description: original.description,
    };

    expect(
      isGrowthConfigurationDirty(form, original),
    ).toBe(true);

    expect(
      getGrowthConfigurationUpdates(form, original),
    ).toEqual({});

    expect(
      validateGrowthConfigurationDraft(form, original).valid,
    ).toBe(false);
  });

  it.each(["", " ", "\n\t"])(
    "rejects an empty title: %j",
    (title) => {
      expect(
        validateGrowthConfigurationDraft(
          {
            title,
            description: original.description,
          },
          original,
        ).valid,
      ).toBe(false);
    },
  );

  it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])(
    "rejects invalid expected version %s",
    (version) => {
      expect(
        validateGrowthConfigurationDraft(
          {
            title: "Updated title",
            description: original.description,
          },
          {
            ...original,
            version,
          },
        ).valid,
      ).toBe(false);
    },
  );

  it("submits both changed fields together", () => {
    expect(
      buildGrowthConfigurationDraft(
        {
          title: "Updated title",
          description: "Updated description",
        },
        original,
      ),
    ).toEqual({
      operation: "configuration.update",
      payload: {
        expectedVersion: 5,
        updates: {
          title: "Updated title",
          description: "Updated description",
        },
      },
    });
  });
});
