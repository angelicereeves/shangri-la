import {
  describe,
  expect,
  it,
} from "vitest";

import {
  createItemColorPalette,
} from "./itemColor";

import {
  contrastRatio,
  isHexColor,
} from "./accentColor";

import type {
  HexColor,
} from "./accentColor";

const colors: HexColor[] = [
  "#000000",
  "#FFFFFF",
  "#FF0000",
  "#00FF00",
  "#0000FF",
  "#FFFF00",
  "#8B43D6",
  "#10B981",
];

describe("createItemColorPalette", () => {
  it.each(colors)(
    "generates accessible light and dark palettes for %s",
    (color) => {
      for (const mode of ["light", "dark"] as const) {
        const palette = createItemColorPalette(
          color,
          mode,
        );

        expect(palette.hex).toBe(color);

        expect(isHexColor(palette.background)).toBe(true);
        expect(isHexColor(palette.foreground)).toBe(true);
        expect(isHexColor(palette.border)).toBe(true);

        expect(
          contrastRatio(
            palette.foreground,
            palette.background,
          ),
        ).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it("rejects malformed hexadecimal colors", () => {
    expect(() =>
      createItemColorPalette("#invalid"),
    ).toThrow("Invalid item color.");
  });

  it("produces different light and dark backgrounds", () => {
    const light = createItemColorPalette(
      "#8B43D6",
      "light",
    );

    const dark = createItemColorPalette(
      "#8B43D6",
      "dark",
    );

    expect(light.background).not.toBe(dark.background);
  });
});
