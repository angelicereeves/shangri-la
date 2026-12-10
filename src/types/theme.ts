import type { AppearanceMode } from "@/types/user";

import type {
  ResolvedAppearanceMode,
} from "@/lib/appearance/appearanceMode";

import type {
  Theme,
  ThemeId,
} from "@/config/themes";

export interface ThemeContextValue {
  activeTheme: Theme;

  activeThemeId: ThemeId;

  savedThemeId: ThemeId;

  previewThemeId: ThemeId | null;

  isPreviewing: boolean;

  appearanceMode: AppearanceMode;

  resolvedAppearanceMode: ResolvedAppearanceMode;

  reducedMotion: boolean;

  saving: boolean;

  previewTheme: (themeId: ThemeId) => void;

  cancelPreview: () => void;

  saveTheme: (themeId: ThemeId) => Promise<void>;

  saveAppearanceMode: (mode: AppearanceMode) => Promise<void>;

  saveReducedMotion: (enabled: boolean) => Promise<void>;
}