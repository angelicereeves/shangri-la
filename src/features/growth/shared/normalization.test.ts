import { describe, expect, it } from "vitest";

import {
  normalizeGrowthText,
} from "./normalization";

describe("Growth text normalization", () => {
  it.each([
    ["JavaScript", "javascript"],
    ["  Guitar  ", "guitar"],
    ["CUSTOMER SUPPORT", "customer support"],
    ["Éducation", "éducation"],
    ["C++", "c++"],
    ["  React.js  ", "react.js"],
    ["", ""],
    ["   ", ""],
    ["A  B", "a  b"],
    ["SHQIPËRI", "shqipëri"],
  ])(
    "normalizes %s",
    (input, expected) => {
      expect(
        normalizeGrowthText(input),
      ).toBe(expected);
    },
  );

  it("normalizes canonically equivalent Unicode", () => {
    expect(
      normalizeGrowthText("Cafe\u0301"),
    ).toBe(
      normalizeGrowthText("Café"),
    );
  });

  it("preserves meaningful accent differences", () => {
    expect(
      normalizeGrowthText("café"),
    ).not.toBe(
      normalizeGrowthText("cafe"),
    );
  });

  it("preserves punctuation differences", () => {
    expect(
      normalizeGrowthText("C++"),
    ).not.toBe(
      normalizeGrowthText("C"),
    );
  });

  it("is idempotent", () => {
    const normalized =
      normalizeGrowthText("  ÉDUCATION  ");

    expect(
      normalizeGrowthText(normalized),
    ).toBe(normalized);
  });
});
