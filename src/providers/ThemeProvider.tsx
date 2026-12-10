"use client";

import {
  createContext,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import type { ReactNode } from "react";
import type { User } from "firebase/auth";

import {
  DEFAULT_THEME,
  getTheme,
  isValidTheme,
  normalizeTheme,
} from "@/config/themes";

import type { ThemeId } from "@/config/themes";

import type { AppearanceMode } from "@/types/user";

import {
  DEFAULT_APPEARANCE_MODE,
  SYSTEM_DARK_MODE_QUERY,
  isAppearanceMode,
  normalizeAppearanceMode,
  resolveAppearanceMode,
} from "@/lib/appearance/appearanceMode";

import {
  createMidnightAccentPalette,
  normalizeAccentColor,
  readableForeground,
  type HexColor,
} from "@/lib/appearance/accentColor";

import { useAuth } from "@/hooks/useAuth";

import { auth } from "@/lib/firebase/client";

import {
  updateUserTheme,
  patchAppearancePreferences,
} from "@/services/preferencesService";

import type {
  ThemeContextValue,
} from "@/types/theme";

export const ThemeContext =
  createContext<ThemeContextValue | undefined>(
    undefined
  );

interface ThemeProviderProps {
  children: ReactNode;
}

interface ThemePreview {
  user: User;
  themeId: ThemeId;
  mode?: AppearanceMode;
  midnightAccent?: HexColor | null;
}

/* =========================================================
   System appearance subscription
========================================================= */

function subscribeToSystemAppearance(
  onChange: () => void
): () => void {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return () => {};
  }

  const media = window.matchMedia(
    SYSTEM_DARK_MODE_QUERY
  );

  media.addEventListener("change", onChange);

  return () => {
    media.removeEventListener("change", onChange);
  };
}

function getSystemAppearanceSnapshot(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia(SYSTEM_DARK_MODE_QUERY).matches
  );
}

function getServerAppearanceSnapshot(): boolean {
  return false;
}

export function ThemeProvider({
  children,
}: ThemeProviderProps) {
  const {
    user,
    preferences,
    refreshPreferences,
  } = useAuth();

  // ========================================
  // STATE
  // ========================================

  const [preview, setPreview] =
    useState<ThemePreview | null>(null);

  const [saving, setSaving] =
    useState(false);

  const activeSave = useRef(false);

  const systemPrefersDark = useSyncExternalStore(
    subscribeToSystemAppearance,
    getSystemAppearanceSnapshot,
    getServerAppearanceSnapshot
  );

  // ========================================
  // RESOLVE CURRENT APPEARANCE
  // ========================================

  const savedThemeId = user
    ? normalizeTheme(
        preferences?.appearance.theme
      )
    : DEFAULT_THEME;

  const previewThemeId =
    user && preview?.user === user
      ? preview.themeId
      : null;

  const activeThemeId =
    previewThemeId ?? savedThemeId;

  const activeTheme = getTheme(activeThemeId);

  const savedAppearanceMode = user
    ? normalizeAppearanceMode(
        preferences?.appearance.mode
      )
    : DEFAULT_APPEARANCE_MODE;

  const previewAppearanceMode =
    user && preview?.user === user
      ? preview.mode
      : undefined;

  const appearanceMode =
    previewAppearanceMode ?? savedAppearanceMode;

  const resolvedAppearanceMode =
    resolveAppearanceMode(
      appearanceMode,
      systemPrefersDark
    );

  const savedMidnightAccent = user
    ? normalizeAccentColor(
        preferences?.appearance.midnightAccent
      )
    : null;

  const previewMidnightAccentValue =
    user && preview?.user === user
      ? preview.midnightAccent
      : undefined;

  const midnightAccent =
    previewMidnightAccentValue !== undefined
      ? previewMidnightAccentValue
      : savedMidnightAccent;

  const activeMidnightAccent =
    activeThemeId === "midnight"
      ? midnightAccent
      : null;

  const reducedMotion =
    user
      ? preferences?.appearance.reducedMotion ?? false
      : false;

  const isPreviewing =
    previewThemeId !== null;

  // ========================================
  // APPLY APPEARANCE TO THE DOCUMENT
  // ========================================

  useLayoutEffect(() => {
    const root = document.documentElement;

    root.dataset.theme = activeThemeId;

    root.dataset.mode = resolvedAppearanceMode;

    const accentProperties = [
      "--primary",
      "--primary-dark",
      "--primary-light",
      "--primary-soft",
      "--secondary",
      "--accent",
      "--on-primary",
      "--on-accent",
      "--button-primary-foreground",
      "--button-primary-hover-foreground",
      "--badge-foreground",
    ];

    for (const property of accentProperties) {
      root.style.removeProperty(property);
    }

    if (activeMidnightAccent !== null) {
      const surfaces: readonly HexColor[] =
        resolvedAppearanceMode === "dark"
          ? ["#121212", "#1C1C1C", "#272727"]
          : ["#F4F4F5", "#FFFFFF", "#E9E9EC"];

      const palette = createMidnightAccentPalette(
        activeMidnightAccent,
        resolvedAppearanceMode,
        surfaces
      );

      const properties = {
        "--primary": palette.primary,
        "--primary-dark": palette.primaryDark,
        "--primary-light": palette.primaryLight,
        "--primary-soft": palette.primarySoft,
        "--secondary": palette.secondary,
        "--accent": palette.accent,
        "--on-primary": palette.onPrimary,
        "--on-accent": palette.onAccent,
        "--button-primary-foreground":
          readableForeground(palette.primaryDark),
        "--button-primary-hover-foreground":
          palette.onPrimary,
        "--badge-foreground":
          readableForeground(palette.primaryLight),
      };

      for (const [property, value] of Object.entries(properties)) {
        root.style.setProperty(property, value);
      }
    }

    root.dataset.reducedMotion =
      reducedMotion ? "true" : "false";

    // Match supported mobile browser chrome
    // to the current theme's background.
    const backgroundColor =
      getComputedStyle(root)
        .getPropertyValue("--background")
        .trim();

    const themeColorMeta =
      document.querySelector<HTMLMetaElement>(
        'meta[name="theme-color"]'
      );

    if (themeColorMeta && backgroundColor) {
      themeColorMeta.content = backgroundColor;
    }
  }, [
    activeThemeId,
    resolvedAppearanceMode,
    reducedMotion,
    activeMidnightAccent,
  ]);

  // ========================================
  // PREVIEW A THEME
  // ========================================

  const previewTheme = useCallback(
    (themeId: ThemeId) => {
      if (!user) {
        return;
      }

      if (!isValidTheme(themeId)) {
        throw new Error("Invalid theme.");
      }

      if (auth.currentUser !== user) {
        return;
      }

      setPreview((current) => ({
        ...(current?.user === user ? current : { user }),
        themeId,
      }));
    },
    [user]
  );

  // ========================================
  // CANCEL THE CURRENT PREVIEW
  // ========================================

  const previewAppearance = useCallback(
    (
      themeId: ThemeId,
      mode?: AppearanceMode,
      midnightAccent?: HexColor | null
    ) => {
      if (!user || auth.currentUser !== user) {
        return;
      }

      if (!isValidTheme(themeId)) {
        throw new Error("Invalid theme.");
      }

      if (mode !== undefined && !isAppearanceMode(mode)) {
        throw new Error("Invalid appearance mode.");
      }

      const normalizedAccent =
        normalizeAccentColor(midnightAccent);

      if (
        midnightAccent !== undefined &&
        midnightAccent !== null &&
        normalizedAccent === null
      ) {
        throw new Error("Invalid Midnight accent color.");
      }

      setPreview({
        user,
        themeId,
        mode,
        midnightAccent:
          midnightAccent === undefined
            ? undefined
            : normalizedAccent,
      });
    },
    [user]
  );

  const previewMidnightAccent = useCallback(
    (color: HexColor | null) => {
      if (!user || auth.currentUser !== user) {
        return;
      }

      const normalized = normalizeAccentColor(color);

      if (color !== null && normalized === null) {
        throw new Error("Invalid Midnight accent color.");
      }

      setPreview((current) => ({
        ...(current?.user === user
          ? current
          : { user, themeId: savedThemeId }),
        midnightAccent: normalized,
      }));
    },
    [user, savedThemeId]
  );

  const cancelPreview = useCallback(() => {
    setPreview(null);
  }, []);

  // ========================================
  // PERMANENTLY SAVE A THEME
  // ========================================

  const saveTheme = useCallback(
    async (themeId: ThemeId) => {
      if (!user) {
        throw new Error(
          "You must be signed in to save a theme."
        );
      }

      if (!isValidTheme(themeId)) {
        throw new Error("Invalid theme.");
      }

      if (activeSave.current) {
        throw new Error(
          "An appearance update is already in progress."
        );
      }

      const uid = user.uid;

      activeSave.current = true;

      setSaving(true);

      setPreview({
        user,
        themeId,
      });

      try {
        await updateUserTheme(uid, themeId);

        if (auth.currentUser === user) {
          await refreshPreferences().catch(() => {
            // The committed snapshot listener still applies an acknowledged write.
          });
        }

        setPreview((current) =>
          current?.user === user &&
          current.themeId === themeId
            ? null
            : current
        );
      } catch (error) {
        setPreview((current) =>
          current?.user === user &&
          current.themeId === themeId
            ? null
            : current
        );

        throw error;
      } finally {
        activeSave.current = false;

        setSaving(false);
      }
    },
    [
      user,
      refreshPreferences,
    ]
  );

  // ========================================
  // SAVE REDUCED-MOTION PREFERENCE
  // ========================================

  const saveReducedMotion = useCallback(
    async (enabled: boolean) => {
      if (!user || !preferences) {
        throw new Error(
          "User preferences are unavailable."
        );
      }

      if (activeSave.current) {
        throw new Error(
          "An appearance update is already in progress."
        );
      }

      const uid = user.uid;

      activeSave.current = true;

      setSaving(true);

      try {
        await patchAppearancePreferences(uid, {
          reducedMotion: enabled,
        });

        if (auth.currentUser === user) {
          await refreshPreferences().catch(() => {
            // The committed snapshot listener still applies an acknowledged write.
          });
        }
      } finally {
        activeSave.current = false;

        setSaving(false);
      }
    },
    [
      user,
      preferences,
      refreshPreferences,
    ]
  );

  // ========================================
  // CONTEXT
  // ========================================

  /* =========================================================
     Save appearance mode
  ========================================================= */

  const saveAppearanceMode = useCallback(
    async (mode: AppearanceMode) => {
      if (
        !user ||
        !preferences ||
        auth.currentUser?.uid !== user.uid
      ) {
        throw new Error(
          "User preferences are unavailable."
        );
      }

      if (!isAppearanceMode(mode)) {
        throw new Error("Invalid appearance mode.");
      }

      if (activeSave.current) {
        throw new Error(
          "An appearance update is already in progress."
        );
      }

      const uid = user.uid;

      activeSave.current = true;
      setSaving(true);

      try {
        await patchAppearancePreferences(uid, {
          mode,
        });

        if (auth.currentUser === user) {
          await refreshPreferences().catch(() => {
            // The committed snapshot listener still applies an acknowledged write.
          });
        }
      } finally {
        activeSave.current = false;
        setSaving(false);
      }
    },
    [
      user,
      preferences,
      refreshPreferences,
    ]
  );

  const saveMidnightAccent = useCallback(
    async (color: HexColor | null) => {
      if (
        !user ||
        !preferences ||
        auth.currentUser !== user
      ) {
        throw new Error("User preferences are unavailable.");
      }

      const normalized = normalizeAccentColor(color);

      if (color !== null && normalized === null) {
        throw new Error("Invalid Midnight accent color.");
      }

      if (activeSave.current) {
        throw new Error(
          "An appearance update is already in progress."
        );
      }

      activeSave.current = true;
      setSaving(true);

      try {
        await patchAppearancePreferences(user.uid, {
          midnightAccent: normalized,
        });

        if (auth.currentUser === user) {
          await refreshPreferences().catch(() => {
            // The committed snapshot listener remains authoritative.
          });
        }

        setPreview((current) => {
          if (
            current?.user !== user ||
            current.midnightAccent !== normalized
          ) {
            return current;
          }

          return {
            ...current,
            midnightAccent: undefined,
          };
        });
      } finally {
        activeSave.current = false;
        setSaving(false);
      }
    },
    [user, preferences, refreshPreferences]
  );

  const saveAppearance = useCallback(
    async (
      themeId: ThemeId,
      color: HexColor | null
    ) => {
      if (
        !user ||
        !preferences ||
        auth.currentUser !== user
      ) {
        throw new Error("User preferences are unavailable.");
      }

      if (!isValidTheme(themeId)) {
        throw new Error("Invalid theme.");
      }

      const normalized = normalizeAccentColor(color);

      if (color !== null && normalized === null) {
        throw new Error("Invalid Midnight accent color.");
      }

      if (activeSave.current) {
        throw new Error(
          "An appearance update is already in progress."
        );
      }

      activeSave.current = true;
      setSaving(true);

      try {
        await patchAppearancePreferences(user.uid, {
          theme: themeId,
          midnightAccent: normalized,
        });

        if (auth.currentUser === user) {
          await refreshPreferences().catch(() => {
            // The committed snapshot listener remains authoritative.
          });
        }

        setPreview((current) =>
          current?.user === user &&
          current.themeId === themeId &&
          (
            current.midnightAccent === undefined ||
            current.midnightAccent === normalized
          )
            ? null
            : current
        );
      } finally {
        activeSave.current = false;
        setSaving(false);
      }
    },
    [user, preferences, refreshPreferences]
  );

  const resetMidnightAccent = useCallback(
    () => saveMidnightAccent(null),
    [saveMidnightAccent]
  );

  const value: ThemeContextValue = {
    activeTheme,
    activeThemeId,
    savedThemeId,
    previewThemeId,
    isPreviewing,
    savedMidnightAccent,
    midnightAccent,
    activeMidnightAccent,
    appearanceMode,
    resolvedAppearanceMode,
    reducedMotion,
    saving,
    previewTheme,
    previewAppearance,
    previewMidnightAccent,
    saveMidnightAccent,
    resetMidnightAccent,
    cancelPreview,
    saveTheme,
    saveAppearance,
    saveAppearanceMode,
    saveReducedMotion,
  };

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}
