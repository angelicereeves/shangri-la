export const themes = [
  {
    id: "emerald",
    name: "Emerald Paradise",
    description: "Lush, rejuvenating and full of life.",
    primary: "#047857",
    secondary: "#10b981",
    accent: "#a3e635",
    preview: ["#022c22", "#047857", "#a3e635"],
  },
  {
    id: "orchid",
    name: "Orchid Paradise",
    description: "Elegant, creative and beautifully expressive.",
    primary: "#7e22ce",
    secondary: "#a855f7",
    accent: "#d8b4fe",
    preview: ["#3b0764", "#7e22ce", "#d8b4fe"],
  },
  {
    id: "ocean",
    name: "Ocean Paradise",
    description: "Expansive, confident and endlessly serene.",
    primary: "#1d4ed8",
    secondary: "#3b82f6",
    accent: "#93c5fd",
    preview: ["#172554", "#1d4ed8", "#93c5fd"],
  },
  {
    id: "sakura",
    name: "Sakura Paradise",
    description: "Gentle, romantic and quietly resilient.",
    primary: "#be185d",
    secondary: "#ec4899",
    accent: "#f9a8d4",
    preview: ["#500724", "#be185d", "#f9a8d4"],
  },
  {
    id: "ruby",
    name: "Ruby Paradise",
    description: "Bold, passionate and unapologetically powerful.",
    primary: "#b91c1c",
    secondary: "#ef4444",
    accent: "#fca5a5",
    preview: ["#450a0a", "#b91c1c", "#fca5a5"],
  },
  {
    id: "golden",
    name: "Golden Paradise",
    description: "Radiant, optimistic and naturally energizing.",
    primary: "#9a5d07",
    secondary: "#eab308",
    accent: "#fde047",
    preview: ["#422006", "#ca8a04", "#fde047"],
  },
  {
    id: "lagoon",
    name: "Lagoon Paradise",
    description: "Fresh, tranquil and effortlessly refreshing.",
    primary: "#0e7490",
    secondary: "#14b8a6",
    accent: "#5eead4",
    preview: ["#134e4a", "#0d9488", "#5eead4"],
  },
  {
    id: "midnight",
    name: "Midnight Paradise",
    description: "Minimalist, sophisticated and quietly powerful.",
    primary: "#a1a1aa",
    secondary: "#71717a",
    accent: "#e4e4e7",
    preview: ["#121212", "#52525b", "#e4e4e7"],
  },
] as const;

/* =========================================================
   Theme types
========================================================= */

export type ThemeId = (typeof themes)[number]["id"];

export type Theme = (typeof themes)[number];

/* =========================================================
   Default theme
========================================================= */

export const DEFAULT_THEME: ThemeId = "emerald";

/* =========================================================
   Legacy theme compatibility
========================================================= */

export const LEGACY_THEME_MAP = {
  forest: "ruby",
  celestial: "golden",
  arctic: "lagoon",
} as const satisfies Record<string, ThemeId>;

export type LegacyThemeId = keyof typeof LEGACY_THEME_MAP;

/* =========================================================
   Theme validation
========================================================= */

export function isValidTheme(value: unknown): value is ThemeId {
  return themes.some((theme) => theme.id === value);
}

export function isLegacyTheme(
  value: unknown
): value is LegacyThemeId {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(
      LEGACY_THEME_MAP,
      value
    )
  );
}

/* =========================================================
   Theme normalization
========================================================= */

export function normalizeTheme(value: unknown): ThemeId {
  if (isValidTheme(value)) {
    return value;
  }

  if (isLegacyTheme(value)) {
    return LEGACY_THEME_MAP[value];
  }

  return DEFAULT_THEME;
}

/* =========================================================
   Theme lookup
========================================================= */

export function getTheme(themeId: ThemeId): Theme {
  return (
    themes.find((theme) => theme.id === themeId) ??
    themes[0]
  );
}