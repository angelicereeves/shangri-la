"use client";

import {
  createContext,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import type { ReactNode } from "react";

import {
  DEFAULT_THEME,
  getTheme,
  isValidTheme,
  normalizeTheme,
} from "@/config/themes";

import type { ThemeId } from "@/config/themes";

import { useAuth } from "@/hooks/useAuth";

import { auth } from "@/lib/firebase/client";

import {
  updateUserTheme,
  updateAppearancePreferences,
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
  uid: string;
  themeId: ThemeId;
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

  // ========================================
  // RESOLVE CURRENT APPEARANCE
  // ========================================

  const savedThemeId = user
    ? normalizeTheme(
        preferences?.appearance.theme
      )
    : DEFAULT_THEME;

  const previewThemeId =
    user && preview?.uid === user.uid
      ? preview.themeId
      : null;

  const activeThemeId =
    previewThemeId ?? savedThemeId;

  const activeTheme = getTheme(activeThemeId);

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
    reducedMotion,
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

      setPreview({
        uid: user.uid,
        themeId,
      });
    },
    [user]
  );

  // ========================================
  // CANCEL THE CURRENT PREVIEW
  // ========================================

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
        uid,
        themeId,
      });

      try {
        await updateUserTheme(uid, themeId);

        if (auth.currentUser?.uid === uid) {
          await refreshPreferences();
        }

        setPreview((current) =>
          current?.uid === uid &&
          current.themeId === themeId
            ? null
            : current
        );
      } catch (error) {
        setPreview((current) =>
          current?.uid === uid &&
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
        await updateAppearancePreferences(
          uid,
          {
            ...preferences.appearance,
            theme: normalizeTheme(
              preferences.appearance.theme
            ),
            reducedMotion: enabled,
          }
        );

        if (auth.currentUser?.uid === uid) {
          await refreshPreferences();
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

  const value: ThemeContextValue = {
    activeTheme,
    activeThemeId,
    savedThemeId,
    previewThemeId,
    isPreviewing,
    reducedMotion,
    saving,
    previewTheme,
    cancelPreview,
    saveTheme,
    saveReducedMotion,
  };

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}