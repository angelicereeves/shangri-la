export type HexColor = `#${string}`;

export const MIDNIGHT_ACCENT_PRESETS = [
  { id: "emerald", name: "Emerald", color: "#10B981" },
  { id: "violet", name: "Violet", color: "#8B5CF6" },
  { id: "ocean", name: "Ocean", color: "#38BDF8" },
  { id: "rose", name: "Rose", color: "#F472B6" },
  { id: "amber", name: "Amber", color: "#F59E0B" },
  { id: "crimson", name: "Crimson", color: "#EF4444" },
  { id: "teal", name: "Teal", color: "#14B8A6" },
] as const;

export const MIDNIGHT_SURFACES = {
  dark: ["#121212", "#1C1C1C", "#272727"],
  light: ["#F4F4F5", "#FFFFFF", "#E9E9EC"],
} as const;

export interface AccentPalette {
  primary: HexColor;
  primaryDark: HexColor;
  primaryLight: HexColor;
  primarySoft: HexColor;
  secondary: HexColor;
  accent: HexColor;
  onPrimary: HexColor;
  onAccent: HexColor;
}

const BLACK = "#000000";
const WHITE = "#FFFFFF";

export function isHexColor(
  value: unknown
): value is HexColor {
  return (
    typeof value === "string" &&
    value.length === 7 &&
    /^#[0-9a-fA-F]{6}$/.test(value)
  );
}

export function normalizeAccentColor(
  value: unknown
): HexColor | null {
  return isHexColor(value)
    ? (value.toUpperCase() as HexColor)
    : null;
}

function toRgb(color: HexColor): number[] {
  if (!isHexColor(color)) {
    throw new Error("Invalid hexadecimal color.");
  }

  return [1, 3, 5].map((offset) =>
    Number.parseInt(
      color.slice(offset, offset + 2),
      16
    )
  );
}

export function mixColors(
  first: HexColor,
  second: HexColor,
  amount: number
): HexColor {
  if (!Number.isFinite(amount) || amount < 0 || amount > 1) {
    throw new Error("Invalid color mixing amount.");
  }

  const a = toRgb(first);
  const b = toRgb(second);

  return (
    "#" +
    a.map((channel, index) =>
      Math.round(
        channel + (b[index] - channel) * amount
      )
        .toString(16)
        .padStart(2, "0")
    ).join("")
  ).toUpperCase() as HexColor;
}

export function relativeLuminance(
  color: HexColor
): number {
  const channels = toRgb(color).map((value) => {
    const channel = value / 255;

    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });

  return (
    channels[0] * 0.2126 +
    channels[1] * 0.7152 +
    channels[2] * 0.0722
  );
}

export function contrastRatio(
  first: HexColor,
  second: HexColor
): number {
  const a = relativeLuminance(first);
  const b = relativeLuminance(second);

  return (
    (Math.max(a, b) + 0.05) /
    (Math.min(a, b) + 0.05)
  );
}

export function readableForeground(
  background: HexColor
): HexColor {
  return contrastRatio(BLACK, background) >=
    contrastRatio(WHITE, background)
    ? BLACK
    : WHITE;
}

export function ensureColorContrast(
  color: HexColor,
  backgrounds: readonly HexColor[],
  direction: "lighter" | "darker",
  minimum = 4.5
): HexColor {
  if (
    !Number.isFinite(minimum) ||
    minimum < 1 ||
    minimum > 21
  ) {
    throw new Error("Invalid minimum contrast ratio.");
  }

  const target =
    direction === "lighter" ? WHITE : BLACK;

  for (let step = 0; step <= 100; step++) {
    const candidate = mixColors(
      color,
      target,
      step / 100
    );

    if (
      backgrounds.every(
        (background) =>
          contrastRatio(candidate, background) >= minimum
      )
    ) {
      return candidate;
    }
  }

  throw new Error(
    "Unable to generate a color meeting the requested contrast."
  );
}

export function createMidnightAccentPalette(
  color: HexColor,
  mode: "light" | "dark",
  surfaces: readonly HexColor[] = MIDNIGHT_SURFACES[mode]
): AccentPalette {
  const normalized = normalizeAccentColor(color);

  if (!normalized) {
    throw new Error("Invalid accent color.");
  }

  const dark = mode === "dark";

  const primary = ensureColorContrast(
    normalized,
    surfaces,
    dark ? "lighter" : "darker"
  );

  const primaryDark = mixColors(
    primary,
    BLACK,
    0.18
  );

  const primaryLight = mixColors(
    primary,
    dark ? BLACK : WHITE,
    0.85
  );

  const primarySoft = mixColors(
    primary,
    dark ? BLACK : WHITE,
    0.65
  );

  const accent = mixColors(
    normalized,
    WHITE,
    0.25
  );

  return {
    primary,
    primaryDark,
    primaryLight,
    primarySoft,
    secondary: primary,
    accent,
    onPrimary: readableForeground(primary),
    onAccent: readableForeground(accent),
  };
}
