"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import type { ReactNode } from "react";

import { onAuthStateChanged } from "firebase/auth";

import type { User } from "firebase/auth";

import { auth } from "@/lib/firebase/client";

import {
  getAuthErrorMessage,
} from "@/lib/firebase/authErrors";

import {
  registerAccount,
  loginAccount,
  logoutAccount,
  sendPasswordRecovery,
  sendAccountVerification,
  refreshAuthenticatedUser,
} from "@/services/authService";

import {
  initializeUser,
  getUserProfile,
} from "@/services/userService";

import {
  getUserPreferences,
} from "@/services/preferencesService";

import type {
  AuthContextValue,
  RegisterCredentials,
  LoginCredentials,
} from "@/types/auth";

import type {
  UserProfile,
  UserPreferences,
} from "@/types/user";

import {
  CURRENT_ONBOARDING_VERSION,
} from "@/config/onboarding";

export const AuthContext =
  createContext<AuthContextValue | undefined>(
    undefined
  );

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({
  children,
}: AuthProviderProps) {
  // ========================================
  // AUTHENTICATION STATE
  // ========================================

  const [user, setUser] =
    useState<User | null>(null);

  const [profile, setProfile] =
    useState<UserProfile | null>(null);

  const [preferences, setPreferences] =
    useState<UserPreferences | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [initializing, setInitializing] =
    useState(true);

  const [error, setError] =
    useState<string | null>(null);

  const [isEmailVerified, setIsEmailVerified] =
    useState(false);

  const sessionVersion = useRef(0);

  const activeOperation = useRef(false);

  // ========================================
  // LOAD USER DATA
  // ========================================

  const loadUserData = useCallback(
    async (currentUser: User) => {
      const version = ++sessionVersion.current;

      const [
        userProfile,
        userPreferences,
      ] = await Promise.all([
        getUserProfile(currentUser.uid),
        getUserPreferences(currentUser.uid),
      ]);

      let resolvedProfile = userProfile;
      let resolvedPreferences = userPreferences;

      // Recover incomplete account initialization.
      if (
        !resolvedProfile ||
        !resolvedPreferences
      ) {
        await initializeUser(currentUser);

        [
          resolvedProfile,
          resolvedPreferences,
        ] = await Promise.all([
          getUserProfile(currentUser.uid),
          getUserPreferences(currentUser.uid),
        ]);
      }

      // Prevent outdated requests from modifying
      // the current user's session.
      if (
        version !== sessionVersion.current ||
        auth.currentUser?.uid !== currentUser.uid
      ) {
        return;
      }

      if (
        !resolvedProfile ||
        !resolvedPreferences
      ) {
        throw new Error(
          "Unable to initialize user data."
        );
      }

      setUser(currentUser);
      setProfile(resolvedProfile);
      setPreferences(resolvedPreferences);

      setIsEmailVerified(
        currentUser.emailVerified
      );
    },
    []
  );

  // ========================================
  // CLEAR SESSION
  // ========================================

  const clearSession = useCallback(() => {
    sessionVersion.current += 1;

    setUser(null);
    setProfile(null);
    setPreferences(null);
    setIsEmailVerified(false);
  }, []);

  // ========================================
  // FIREBASE AUTHENTICATION LISTENER
  // ========================================

  useEffect(() => {
    let mounted = true;

    const unsubscribe = onAuthStateChanged(
      auth,

      async (currentUser) => {
        if (!mounted) {
          return;
        }

        // Registration and login manage their own
        // initialization to avoid duplicate writes.
        if (activeOperation.current) {
          return;
        }

        setLoading(true);
        setError(null);

        clearSession();

        try {
          if (currentUser) {
            await loadUserData(currentUser);
          }
        } catch (authError) {
          if (
            mounted &&
            auth.currentUser?.uid ===
              currentUser?.uid
          ) {
            setError(
              getAuthErrorMessage(authError)
            );
          }
        } finally {
          if (
            mounted &&
            !activeOperation.current &&
            auth.currentUser?.uid ===
              currentUser?.uid
          ) {
            setLoading(false);
            setInitializing(false);
          }
        }
      },

      (authError) => {
        if (mounted) {
          clearSession();

          setError(
            getAuthErrorMessage(authError)
          );

          setLoading(false);
          setInitializing(false);
        }
      }
    );

    return () => {
      mounted = false;
      sessionVersion.current += 1;
      unsubscribe();
    };
  }, [
    clearSession,
    loadUserData,
  ]);

  // ========================================
  // REGISTER
  // ========================================

  const register = useCallback(
    async (
      credentials: RegisterCredentials
    ) => {
      if (activeOperation.current) {
        throw new Error(
          "An authentication operation is already in progress."
        );
      }

      activeOperation.current = true;

      setLoading(true);
      setError(null);

      clearSession();

      try {
        const newUser =
          await registerAccount(credentials);

        await loadUserData(newUser);
      } catch (authError) {
        // Firebase account creation and Firestore
        // initialization are separate operations.
        if (auth.currentUser) {
          await logoutAccount().catch(() => {});
        }

        clearSession();

        setError(
          getAuthErrorMessage(authError)
        );

        throw authError;
      } finally {
        activeOperation.current = false;

        setLoading(false);
        setInitializing(false);
      }
    },
    [
      clearSession,
      loadUserData,
    ]
  );

  // ========================================
  // LOGIN
  // ========================================

  const login = useCallback(
    async (
      credentials: LoginCredentials
    ) => {
      if (activeOperation.current) {
        throw new Error(
          "An authentication operation is already in progress."
        );
      }

      activeOperation.current = true;

      setLoading(true);
      setError(null);

      clearSession();

      try {
        const currentUser =
          await loginAccount(credentials);

        await loadUserData(currentUser);
      } catch (authError) {
        if (auth.currentUser) {
          await logoutAccount().catch(() => {});
        }

        clearSession();

        setError(
          getAuthErrorMessage(authError)
        );

        throw authError;
      } finally {
        activeOperation.current = false;

        setLoading(false);
        setInitializing(false);
      }
    },
    [
      clearSession,
      loadUserData,
    ]
  );

  // ========================================
  // LOGOUT
  // ========================================

  const logout = useCallback(
    async () => {
      if (activeOperation.current) {
        throw new Error(
          "An authentication operation is already in progress."
        );
      }

      activeOperation.current = true;

      setLoading(true);
      setError(null);

      try {
        await logoutAccount();

        clearSession();
      } catch (authError) {
        setError(
          getAuthErrorMessage(authError)
        );

        throw authError;
      } finally {
        activeOperation.current = false;

        setLoading(false);
        setInitializing(false);
      }
    },
    [clearSession]
  );

  // ========================================
  // PASSWORD RECOVERY
  // ========================================

  const resetPassword = useCallback(
    async (email: string) => {
      setError(null);

      try {
        await sendPasswordRecovery(email);
      } catch (authError) {
        setError(
          getAuthErrorMessage(authError)
        );

        throw authError;
      }
    },
    []
  );

  // ========================================
  // EMAIL VERIFICATION
  // ========================================

  const resendVerification = useCallback(
    async () => {
      setError(null);

      try {
        await sendAccountVerification();
      } catch (authError) {
        setError(
          getAuthErrorMessage(authError)
        );

        throw authError;
      }
    },
    []
  );

  // ========================================
  // REFRESH AUTHENTICATED USER
  // ========================================

  const refreshUser = useCallback(
    async () => {
      const currentUser =
        await refreshAuthenticatedUser();

      if (
        currentUser &&
        auth.currentUser?.uid === currentUser.uid
      ) {
        setUser(currentUser);

        setIsEmailVerified(
          currentUser.emailVerified
        );
      }
    },
    []
  );

  // ========================================
  // REFRESH USER PROFILE
  // ========================================

  const refreshProfile = useCallback(
    async () => {
      const currentUser = auth.currentUser;

      if (!currentUser) {
        return;
      }

      const version = sessionVersion.current;

      const updatedProfile =
        await getUserProfile(currentUser.uid);

      if (
        version === sessionVersion.current &&
        auth.currentUser?.uid === currentUser.uid
      ) {
        setProfile(updatedProfile);
      }
    },
    []
  );

  // ========================================
  // REFRESH USER PREFERENCES
  // ========================================

  const refreshPreferences = useCallback(
    async () => {
      const currentUser = auth.currentUser;

      if (!currentUser) {
        return;
      }

      const version = sessionVersion.current;

      const updatedPreferences =
        await getUserPreferences(currentUser.uid);

      if (
        version === sessionVersion.current &&
        auth.currentUser?.uid === currentUser.uid
      ) {
        setPreferences(updatedPreferences);
      }
    },
    []
  );

  // ========================================
  // CLEAR ERRORS
  // ========================================

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  // ========================================
  // AUTHENTICATION CONTEXT
  // ========================================

  const value: AuthContextValue = {
    user,
    profile,
    preferences,

    loading,
    initializing,
    error,

    isAuthenticated: Boolean(user),

    isOnboarded:
  profile?.onboardingStatus === "completed" &&
  profile?.onboardingVersion ===
    CURRENT_ONBOARDING_VERSION,

    isEmailVerified,

    register,
    login,
    logout,

    resetPassword,
    resendVerification,

    refreshUser,
    refreshProfile,
    refreshPreferences,

    clearError,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}