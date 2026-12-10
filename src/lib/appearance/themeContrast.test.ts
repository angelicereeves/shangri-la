import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { themes } from "@/config/themes";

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

function luminance(color: string) {
  const channels = [1, 3, 5].map((offset) => {
    const channel = Number.parseInt(color.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function contrast(first: string, second: string) {
  const values = [luminance(first), luminance(second)];
  return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
}

describe("theme token contrast", () => {
  const combinations = themes.flatMap(({ id }) =>
    ["light", "dark"].map((mode) => ({ id, mode }))
  );

  it.each(combinations)("$id $mode keeps text legible on all surfaces", ({ id, mode }) => {
    const selector = `[data-theme="${id}"]`;
    const palette = { ...tokens(selector), ...tokens(`${selector}[data-mode="${mode}"]`) };

    for (const surface of ["background", "surface", "surface-secondary"]) {
      for (const foreground of ["foreground", "muted", "primary"]) {
        expect(contrast(palette[foreground], palette[surface]), `${foreground} on ${surface}`)
          .toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
