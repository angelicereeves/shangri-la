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

  reducedMotion: boolean;

  saving: boolean;

  previewTheme: (themeId: ThemeId) => void;

  cancelPreview: () => void;

  saveTheme: (themeId: ThemeId) => Promise<void>;

  saveReducedMotion: (enabled: boolean) => Promise<void>;
}