import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { themes } from "@/config/themes";
import { MIDNIGHT_SURFACES, contrastRatio, type HexColor } from "./accentColor";

const stylesheet = readFileSync(
  new URL("../../styles/themes.css", import.meta.url),
  "utf8"
);

function tokens(selector: string) {
  const block = stylesheet.split(`${selector} {`)[1]?.split("}")[0] ?? "";
  return Object.fromEntries(
    Array.from(block.matchAll(/--([\w-]+): (#[\da-f]{6});/gi), ([, name, color]) => [name, color])
  );
}

describe("theme token contrast", () => {
  const combinations = themes.flatMap(({ id }) =>
    ["light", "dark"].map((mode) => ({ id, mode }))
  );

  it.each(combinations)("$id $mode keeps text legible on all surfaces", ({ id, mode }) => {
    const selector = `[data-theme="${id}"]`;
    const palette = { ...tokens(selector), ...tokens(`${selector}[data-mode="${mode}"]`) };

    if (id === "midnight") {
      expect([palette.background, palette.surface, palette["surface-secondary"]].map((color) => color.toUpperCase()))
        .toEqual(MIDNIGHT_SURFACES[mode === "dark" ? "dark" : "light"]);
    }

    const adaptiveForeground = mode === "dark" ? "#121212" : "#ffffff";
    expect(contrastRatio(palette["primary-dark"] as HexColor, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(palette.primary as HexColor, adaptiveForeground)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(palette.accent as HexColor, "#121212")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(
      (mode === "dark" ? palette.primary : palette["primary-dark"]) as HexColor,
      palette["primary-light"] as HexColor
    )).toBeGreaterThanOrEqual(4.5);

    for (const surface of ["background", "surface", "surface-secondary"]) {
      for (const foreground of ["foreground", "muted", "primary"]) {
        expect(contrastRatio(palette[foreground] as HexColor, palette[surface] as HexColor), `${foreground} on ${surface}`)
          .toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

it("keeps destructive action text readable in light and dark modes", () => {
  const globals = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
  const pair = /--danger: (#[\da-f]{6});\s+--on-danger: (#[\da-f]{6});/gi;
  const colors = Array.from(globals.matchAll(pair));
  expect(colors).toHaveLength(2);
  for (const [, danger, text] of colors) {
    expect(contrastRatio(danger as HexColor, text as HexColor)).toBeGreaterThanOrEqual(4.5);
  }
});
