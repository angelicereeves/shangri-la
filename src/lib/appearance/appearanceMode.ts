import type { AppearanceMode } from "@/types/user";

export type ResolvedAppearanceMode =
  "light" | "dark";

export const DEFAULT_APPEARANCE_MODE: AppearanceMode =
  "light";

export const APPEARANCE_MODES = [
  "light",
  "dark",
  "system",
] as const satisfies readonly AppearanceMode[];

export const SYSTEM_DARK_MODE_QUERY =
  "(prefers-color-scheme: dark)";

export function isAppearanceMode(
  value: unknown
): value is AppearanceMode {
  return APPEARANCE_MODES.some(
    (mode) => mode === value
  );
}

export function normalizeAppearanceMode(
  value: unknown
): AppearanceMode {
  return isAppearanceMode(value)
    ? value
    : DEFAULT_APPEARANCE_MODE;
}

export function resolveAppearanceMode(
  mode: AppearanceMode,
  systemPrefersDark: boolean
): ResolvedAppearanceMode {
  if (mode === "system") {
    return systemPrefersDark
      ? "dark"
      : "light";
  }

  return mode;
}
