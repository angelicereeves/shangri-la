import type { AppearanceMode } from "@/types/user";
import type { HexColor } from "@/lib/appearance/accentColor";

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

  savedMidnightAccent: HexColor | null;

  midnightAccent: HexColor | null;

  activeMidnightAccent: HexColor | null;

  saving: boolean;

  previewTheme: (themeId: ThemeId) => void;

  previewAppearance: (
    themeId: ThemeId,
    mode?: AppearanceMode,
    midnightAccent?: HexColor | null
  ) => void;

  previewMidnightAccent: (color: HexColor | null) => void;

  saveMidnightAccent: (color: HexColor | null) => Promise<void>;

  resetMidnightAccent: () => Promise<void>;

  cancelPreview: () => void;

  saveTheme: (themeId: ThemeId) => Promise<void>;

  saveAppearance: (
    themeId?: ThemeId,
    midnightAccent?: HexColor | null
  ) => Promise<void>;

  saveAppearanceMode: (mode: AppearanceMode) => Promise<void>;

  saveReducedMotion: (enabled: boolean) => Promise<void>;
}