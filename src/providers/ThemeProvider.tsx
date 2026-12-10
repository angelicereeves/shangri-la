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
  themeId?: ThemeId;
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

  const [session, setSession] = useState({ user });
  const [savingSession, setSavingSession] = useState<typeof session | null>(null);
  const mountedSession = useRef<typeof session | null>(null);
  const activeSave = useRef<{ session: typeof session } | null>(null);

  // A reused Firebase User object must not resurrect a preview after sign-out.
  if (session.user !== user) {
    setSession({ user });
    setPreview(null);
    setSavingSession(null);
  }

  useLayoutEffect(() => {
    mountedSession.current = session;
    return () => { mountedSession.current = null; };
  }, [session]);

  const saving = !!user && savingSession === session;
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
      ? preview.themeId ?? null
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
    !!user && preview?.user === user;

  // ========================================
  // APPLY APPEARANCE TO THE DOCUMENT
  // ========================================

  useLayoutEffect(() => {
    const root = document.documentElement;

    const previousTheme = root.getAttribute("data-theme");
    const previousMode = root.getAttribute("data-mode");
    const previousMotion = root.getAttribute("data-reduced-motion");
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

    const previousProperties = accentProperties.map((name) => ({
      name, value: root.style.getPropertyValue(name), priority: root.style.getPropertyPriority(name),
    }));

    if (activeMidnightAccent !== null) {


      const palette = createMidnightAccentPalette(
        activeMidnightAccent,
        resolvedAppearanceMode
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

    const previousThemeColor = themeColorMeta?.content;
    if (themeColorMeta && backgroundColor) {
      themeColorMeta.content = backgroundColor;
    }

    return () => {
      for (const [name, value] of [
        ["data-theme", previousTheme],
        ["data-mode", previousMode],
        ["data-reduced-motion", previousMotion],
      ] as const) {
        if (value === null) root.removeAttribute(name);
        else root.setAttribute(name, value);
      }
      for (const { name, value, priority } of previousProperties) {
        if (value) root.style.setProperty(name, value, priority);
        else root.style.removeProperty(name);
      }
      if (themeColorMeta && previousThemeColor !== undefined) {
        themeColorMeta.content = previousThemeColor;
      }
    };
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
          : { user }),
        midnightAccent: normalized,
      }));
    },
    [user]
  );

  const cancelPreview = useCallback(() => {
    setPreview(null);
  }, []);

  const savePatch = useCallback(async (
    patch: Parameters<typeof patchAppearancePreferences>[1]
  ) => {
    if (!user || !preferences || auth.currentUser !== user || mountedSession.current !== session) {
      throw new Error("User preferences are unavailable.");
    }
    if (activeSave.current?.session === session) {
      throw new Error("An appearance update is already in progress.");
    }

    const operation = { session };
    activeSave.current = operation;
    setSavingSession(session);

    try {
      await patchAppearancePreferences(user.uid, patch);
      if (auth.currentUser === user && mountedSession.current === session) {
        await refreshPreferences().catch(() => {
          // The committed snapshot listener remains authoritative.
        });
        if (mountedSession.current !== session) return;
        setPreview((current) => {
          if (current !== preview || current?.user !== user) return current;

          const { themeId, mode, midnightAccent } = current;
          const remaining = {
            user,
            themeId: patch.theme === undefined && themeId !== savedThemeId ? themeId : undefined,
            mode: patch.mode === undefined ? mode : undefined,
            midnightAccent: patch.midnightAccent === undefined && midnightAccent !== savedMidnightAccent
              ? midnightAccent : undefined,
          };
          return remaining.themeId !== undefined ||
            remaining.mode !== undefined ||
            remaining.midnightAccent !== undefined ? remaining : null;
        });
      }
    } finally {
      if (activeSave.current === operation) {
        activeSave.current = null;
        if (mountedSession.current === session) setSavingSession(null);
      }
    }
  }, [user, preferences, refreshPreferences, preview, savedThemeId, savedMidnightAccent, session]);

  const saveTheme = useCallback(
    (theme: ThemeId) => savePatch({ theme }),
    [savePatch]
  );
  const saveAppearanceMode = useCallback(
    (mode: AppearanceMode) => savePatch({ mode }),
    [savePatch]
  );
  const saveReducedMotion = useCallback(
    (reducedMotion: boolean) => savePatch({ reducedMotion }),
    [savePatch]
  );
  const saveMidnightAccent = useCallback(
    (midnightAccent: HexColor | null) => savePatch({ midnightAccent }),
    [savePatch]
  );
  const resetMidnightAccent = useCallback(
    () => saveMidnightAccent(null),
    [saveMidnightAccent]
  );
  const saveAppearance = useCallback(
    (theme?: ThemeId, midnightAccent?: HexColor | null) => savePatch({
      ...(theme === undefined ? {} : { theme }),
      ...(midnightAccent === undefined ? {} : { midnightAccent }),
    }),
    [savePatch]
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
