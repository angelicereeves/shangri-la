import {
  describe,
  expect,
  it,
} from "vitest";

import {
  APPEARANCE_MODES,
  DEFAULT_APPEARANCE_MODE,
  SYSTEM_DARK_MODE_QUERY,
  isAppearanceMode,
  normalizeAppearanceMode,
  resolveAppearanceMode,
} from "./appearanceMode";

describe("Appearance mode configuration", () => {
  it("supports three appearance modes", () => {
    expect(APPEARANCE_MODES).toEqual([
      "light",
      "dark",
      "system",
    ]);
  });

  it("defaults to light appearance", () => {
    expect(DEFAULT_APPEARANCE_MODE).toBe("light");
  });

  it("uses the system dark appearance media query", () => {
    expect(SYSTEM_DARK_MODE_QUERY).toBe(
      "(prefers-color-scheme: dark)"
    );
  });
});

describe("Appearance mode validation", () => {
  it.each([
    "light",
    "dark",
    "system",
  ])("accepts %s", (mode) => {
    expect(isAppearanceMode(mode)).toBe(true);
    expect(normalizeAppearanceMode(mode)).toBe(mode);
  });

  it.each([
    undefined,
    null,
    "",
    "automatic",
    "Dark",
    "LIGHT",
    true,
    false,
    0,
    1,
    {},
    [],
  ])("rejects invalid mode %j", (mode) => {
    expect(isAppearanceMode(mode)).toBe(false);
    expect(normalizeAppearanceMode(mode)).toBe("light");
  });
});

describe("Appearance mode resolution", () => {
  it.each([
    ["light", false, "light"],
    ["light", true, "light"],
    ["dark", false, "dark"],
    ["dark", true, "dark"],
    ["system", false, "light"],
    ["system", true, "dark"],
  ] as const)(
    "resolves %s with system dark=%s to %s",
    (mode, systemPrefersDark, expected) => {
      expect(
        resolveAppearanceMode(
          mode,
          systemPrefersDark
        )
      ).toBe(expected);
    }
  );
});
