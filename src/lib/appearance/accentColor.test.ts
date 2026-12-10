import { describe, expect, it } from "vitest";

import {
  MIDNIGHT_ACCENT_PRESETS,
  isHexColor,
  normalizeAccentColor,
  mixColors,
  contrastRatio,
  readableForeground,
  ensureColorContrast,
  createMidnightAccentPalette,
} from "./accentColor";

import type { HexColor } from "./accentColor";

describe("accent color validation", () => {
  it.each([
    "#000000",
    "#FFFFFF",
    "#abcdef",
    "#10B981",
  ])("accepts %s", (color) => {
    expect(isHexColor(color)).toBe(true);
  });

  it.each([
    null,
    undefined,
    "",
    "red",
    "#123",
    "#12345678",
    "#GGGGGG",
    "123456",
    123,
  ])("rejects invalid value %s", (color) => {
    expect(isHexColor(color)).toBe(false);
    expect(normalizeAccentColor(color)).toBeNull();
  });

  it("normalizes valid colors", () => {
    expect(normalizeAccentColor("#abcdef"))
      .toBe("#ABCDEF");
  });
});

describe("color calculations", () => {
  it("mixes black and white", () => {
    expect(mixColors("#000000", "#FFFFFF", 0.5))
      .toBe("#808080");
  });

  it("preserves mixing endpoints", () => {
    expect(mixColors("#123456", "#FFFFFF", 0))
      .toBe("#123456");

    expect(mixColors("#123456", "#FFFFFF", 1))
      .toBe("#FFFFFF");
  });

  it("rejects invalid mixing amounts", () => {
    expect(() =>
      mixColors("#000000", "#FFFFFF", -1)
    ).toThrow();

    expect(() =>
      mixColors("#000000", "#FFFFFF", NaN)
    ).toThrow();
  });

  it("calculates maximum contrast", () => {
    expect(contrastRatio("#000000", "#FFFFFF"))
      .toBeCloseTo(21);
  });

  it("calculates identical color contrast", () => {
    expect(contrastRatio("#123456", "#123456"))
      .toBeCloseTo(1);
  });

  it("selects readable foreground colors", () => {
    expect(readableForeground("#FFFFFF"))
      .toBe("#000000");

    expect(readableForeground("#000000"))
      .toBe("#FFFFFF");
  });

  it("rejects impossible contrast requirements", () => {
    expect(() =>
      ensureColorContrast(
        "#808080",
        ["#000000", "#FFFFFF"],
        "lighter",
        21
      )
    ).toThrow();
  });
});

describe("Midnight accent palettes", () => {
  const colors: HexColor[] = [
    ...MIDNIGHT_ACCENT_PRESETS.map(
      (preset) => preset.color
    ),
    "#000000",
    "#FFFFFF",
    "#808080",
    "#FFFF00",
    "#0000FF",
    "#FF0000",
    "#00FF00",
  ];

  const surfaces = {
    light: [
      "#F4F4F5",
      "#FFFFFF",
      "#E9E9EC",
    ],
    dark: [
      "#09090B",
      "#18181B",
      "#27272A",
    ],
  } as const;

  const combinations = colors.flatMap((color) =>
    (["light", "dark"] as const).map((mode) => ({
      color,
      mode,
    }))
  );

  it.each(combinations)(
    "$color in $mode mode generates accessible primary colors",
    ({ color, mode }) => {
      const palette = createMidnightAccentPalette(
        color,
        mode,
        surfaces[mode]
      );

      for (const surface of surfaces[mode]) {
        expect(
          contrastRatio(palette.primary, surface)
        ).toBeGreaterThanOrEqual(4.5);
      }

      expect(
        contrastRatio(
          palette.primary,
          palette.onPrimary
        )
      ).toBeGreaterThanOrEqual(4.5);

      expect(
        contrastRatio(
          palette.accent,
          palette.onAccent
        )
      ).toBeGreaterThanOrEqual(4.5);

      for (const value of Object.values(palette)) {
        expect(isHexColor(value)).toBe(true);
      }
    }
  );
});
