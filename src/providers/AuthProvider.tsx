"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import type { ReactNode } from "react";

import { onAuthStateChanged, updateProfile } from "firebase/auth";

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
  recordUserLogin,
} from "@/services/userService";

import type {
  EditableProfilePatch,
} from "@/lib/validation/user";

import {
  getUserPreferences,
  getCommittedUserPreferences,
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
  const profileRequest = useRef(0);
  const reconcileSession = useRef<(currentUser: User | null) => Promise<void>>(null);

  const activeProfileSave = useRef<symbol | null>(null);

  // ========================================
  // LOAD USER DATA
  // ========================================

  const loadUserData = useCallback(
    async (currentUser: User) => {
      if (!reconcileSession.current) return;
      const version = ++sessionVersion.current;

      const [
        userProfile,
        userPreferences,
      ] = await Promise.all([
        getUserProfile(currentUser.uid),
        getUserPreferences(currentUser.uid),
      ]);

      if (version !== sessionVersion.current || auth.currentUser !== currentUser) {
        return;
      }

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
        auth.currentUser !== currentUser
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

    async function synchronize(currentUser: User | null) {
      if (!mounted || auth.currentUser !== currentUser) return;

      setLoading(true);
      setError(null);
      clearSession();
      const work = currentUser ? loadUserData(currentUser) : Promise.resolve();
      const version = sessionVersion.current;
      const isCurrentSession = () =>
        mounted && version === sessionVersion.current && auth.currentUser === currentUser;

      try {
        await work;
      } catch (authError) {
        if (isCurrentSession()) setError(getAuthErrorMessage(authError));
      } finally {
        if (isCurrentSession()) {
          setLoading(false);
          setInitializing(false);
        }
      }
    }

    reconcileSession.current = synchronize;
    const unsubscribe = onAuthStateChanged(
      auth,
      (currentUser) => {
        if (!activeOperation.current) void synchronize(currentUser);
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
      reconcileSession.current = null;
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

  useEffect(() => {
    if (!user) {
      return;
    }

    const version = sessionVersion.current;
    let active = true;

    const isCurrentSession = () =>
      active &&
      version === sessionVersion.current &&
      auth.currentUser === user;

    const unsubscribe = subscribeToUserPreferences(
      user.uid,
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
  }, [user]);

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

      let attemptUser: User | null = null;
      let loaded = false;
      try {
        attemptUser = await registerAccount(credentials);
        if (!reconcileSession.current || auth.currentUser !== attemptUser) return;
        await updateProfile(attemptUser, { displayName: credentials.displayName.trim() });
        if (auth.currentUser !== attemptUser) return;
        await initializeUser(attemptUser, credentials.displayName);
        if (auth.currentUser === attemptUser) {
          await loadUserData(attemptUser);
          loaded = true;
        }
      } catch (authError) {
        if (reconcileSession.current) setError(getAuthErrorMessage(authError));
        throw authError;
      } finally {
        activeOperation.current = false;
        if (reconcileSession.current) {
          const currentUser = auth.currentUser;
          if (currentUser && (!loaded || currentUser !== attemptUser)) {
            await reconcileSession.current(currentUser);
          } else {
            if (!currentUser && attemptUser) clearSession();
            setLoading(false);
            setInitializing(false);
          }
        }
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

      let attemptUser: User | null = null;
      let loaded = false;
      try {
        attemptUser = await loginAccount(credentials);
        if (!reconcileSession.current || auth.currentUser !== attemptUser) return;
        await initializeUser(attemptUser);
        if (auth.currentUser !== attemptUser) return;
        await recordUserLogin(attemptUser.uid);
        if (auth.currentUser === attemptUser) {
          await loadUserData(attemptUser);
          loaded = true;
        }
      } catch (authError) {
        if (reconcileSession.current) setError(getAuthErrorMessage(authError));
        throw authError;
      } finally {
        activeOperation.current = false;
        if (reconcileSession.current) {
          const currentUser = auth.currentUser;
          if (currentUser && (!loaded || currentUser !== attemptUser)) {
            await reconcileSession.current(currentUser);
          } else {
            if (!currentUser && attemptUser) clearSession();
            setLoading(false);
            setInitializing(false);
          }
        }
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

      const previousUser = auth.currentUser;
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

        const currentUser = auth.currentUser;
        if (currentUser && currentUser !== previousUser && reconcileSession.current) {
          await reconcileSession.current(currentUser);
        } else if (reconcileSession.current) {
          setLoading(false);
          setInitializing(false);
        }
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

      const request = ++profileRequest.current;
      const updatedProfile =
        await getUserProfile(currentUser.uid);

      if (
        version === sessionVersion.current &&
        request === profileRequest.current &&
        auth.currentUser === currentUser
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

      if (!currentUser || user !== currentUser) {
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
        auth.currentUser === currentUser;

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
        await getCommittedUserPreferences(currentUser.uid);

      if (
        version === sessionVersion.current &&
        revision === preferenceRevision.current &&
        refreshVersion === preferenceRefreshVersion.current &&
        auth.currentUser === currentUser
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
