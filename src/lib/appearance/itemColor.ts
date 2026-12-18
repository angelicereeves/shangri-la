import {
  isHexColor,
  mixColors,
  ensureColorContrast,
} from "@/lib/appearance/accentColor";

import type {
  HexColor,
} from "@/lib/appearance/accentColor";

export interface ItemColorPalette {
  hex: HexColor;
  background: HexColor;
  foreground: HexColor;
  border: HexColor;
}

export function createItemColorPalette(
  color: HexColor,
  mode: "light" | "dark" = "light",
): ItemColorPalette {
  if (!isHexColor(color)) {
    throw new Error("Invalid item color.");
  }

  const dark = mode === "dark";

  const background = mixColors(
    color,
    dark ? "#121212" : "#FFFFFF",
    0.85,
  );

  const foreground = ensureColorContrast(
    color,
    [background],
    dark ? "lighter" : "darker",
    4.5,
  );

  const border = mixColors(
    color,
    dark ? "#121212" : "#FFFFFF",
    0.4,
  );

  return {
    hex: color,
    background,
    foreground,
    border,
  };
}
