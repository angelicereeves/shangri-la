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
  synchronizeAccountEmailViaApi,
} from "@/services/accountEmailApiService";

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
  updateEditableProfile,
} from "@/services/userService";

import type {
  EditableProfilePatch,
} from "@/lib/validation/user";

import {
  getUserPreferences,
  subscribeToUserPreferences,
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

  const preferenceRevision = useRef(0);

  const preferenceRefreshVersion = useRef(0);

  const activeOperation = useRef(false);

  const activeProfileSave = useRef<symbol | null>(null);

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

      // Recover verified email changes completed outside
      // the application, including on another device.
      if (
        currentUser.emailVerified &&
        currentUser.email &&
        currentUser.email !== resolvedProfile.email
      ) {
        try {
          await synchronizeAccountEmailViaApi(
            currentUser.uid
          );

          const synchronizedProfile =
            await getUserProfile(currentUser.uid);

          if (synchronizedProfile) {
            resolvedProfile = synchronizedProfile;
          }
        } catch {
          // A temporary synchronization failure must not
          // prevent access to the user's existing data.
          console.warn(
            "Account email synchronization requires a retry."
          );
        }
      }

      if (
        version !== sessionVersion.current ||
        auth.currentUser !== currentUser
      ) {
        return;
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
    preferenceRevision.current += 1;
    preferenceRefreshVersion.current += 1;

    activeProfileSave.current = null;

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
  // REAL-TIME USER PREFERENCES
  // ========================================

  const preferenceUid = user?.uid;

  useEffect(() => {
    if (!preferenceUid) {
      return;
    }

    const version = sessionVersion.current;
    let active = true;

    const isCurrentSession = () =>
      active &&
      version === sessionVersion.current &&
      auth.currentUser?.uid === preferenceUid;

    const unsubscribe = subscribeToUserPreferences(
      preferenceUid,
      (updatedPreferences) => {
        if (!isCurrentSession()) {
          return;
        }

        preferenceRevision.current += 1;

        setPreferences(updatedPreferences);
      },
      (subscriptionError) => {
        if (!isCurrentSession()) {
          return;
        }

        console.error(
          "Preference synchronization failed.",
          subscriptionError
        );
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [preferenceUid]);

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
      const expectedUser = auth.currentUser;

      if (!expectedUser) {
        return;
      }

      const version = sessionVersion.current;

      const isCurrentSession = () =>
        version === sessionVersion.current &&
        auth.currentUser === expectedUser;

      const currentUser =
        await refreshAuthenticatedUser();

      if (
        !currentUser ||
        currentUser !== expectedUser ||
        !isCurrentSession()
      ) {
        return;
      }

      setUser(currentUser);
      setIsEmailVerified(currentUser.emailVerified);

      let updatedProfile =
        await getUserProfile(currentUser.uid);

      if (!isCurrentSession()) {
        return;
      }

      if (!updatedProfile) {
        throw new Error(
          "Your account profile is unavailable."
        );
      }

      if (
        currentUser.emailVerified &&
        currentUser.email &&
        currentUser.email !== updatedProfile.email
      ) {
        await synchronizeAccountEmailViaApi(
          currentUser.uid
        );

        if (!isCurrentSession()) {
          return;
        }

        updatedProfile =
          await getUserProfile(currentUser.uid);
      }

      if (!isCurrentSession()) {
        return;
      }

      if (!updatedProfile) {
        throw new Error(
          "Unable to retrieve your account profile."
        );
      }

      setProfile(updatedProfile);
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
  // SAVE EDITABLE USER PROFILE
  // ========================================

  const saveProfile = useCallback(
    async (updates: EditableProfilePatch) => {
      const currentUser = auth.currentUser;

      if (!currentUser || user?.uid !== currentUser.uid) {
        throw new Error(
          "You must be signed in to edit your profile."
        );
      }

      if (activeOperation.current) {
        throw new Error(
          "An authentication operation is in progress."
        );
      }

      if (activeProfileSave.current) {
        throw new Error(
          "A profile update is already in progress."
        );
      }

      const uid = currentUser.uid;
      const version = sessionVersion.current;
      const operation = Symbol("profile-save");

      activeProfileSave.current = operation;

      const isCurrentSession = () =>
        version === sessionVersion.current &&
        auth.currentUser?.uid === uid;

      try {
        await updateEditableProfile(uid, updates);

        if (!isCurrentSession()) {
          return;
        }

        const updatedProfile = await getUserProfile(uid);

        if (!isCurrentSession()) {
          return;
        }

        if (!updatedProfile) {
          throw new Error(
            "Unable to retrieve the updated profile."
          );
        }

        setProfile(updatedProfile);
      } finally {
        if (activeProfileSave.current === operation) {
          activeProfileSave.current = null;
        }
      }
    },
    [user]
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
      const revision = preferenceRevision.current;
      const refreshVersion =
        ++preferenceRefreshVersion.current;

      const updatedPreferences =
        await getUserPreferences(currentUser.uid);

      if (
        version === sessionVersion.current &&
        revision === preferenceRevision.current &&
        refreshVersion === preferenceRefreshVersion.current &&
        auth.currentUser?.uid === currentUser.uid
      ) {
        if (!updatedPreferences) {
          throw new Error(
            "User preferences are unavailable."
          );
        }

        preferenceRevision.current += 1;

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
    saveProfile,
    refreshPreferences,

    clearError,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
