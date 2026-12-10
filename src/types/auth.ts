import type { User } from "firebase/auth";

import type {
  EditableProfilePatch,
} from "@/lib/validation/user";

import type {
  UserProfile,
  UserPreferences,
} from "./user";

export interface RegisterCredentials {
  displayName: string;
  email: string;
  password: string;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  preferences: UserPreferences | null;

  loading: boolean;
  initializing: boolean;
  error: string | null;

  isAuthenticated: boolean;
  isOnboarded: boolean;
  isEmailVerified: boolean;

  register: (
    credentials: RegisterCredentials
  ) => Promise<void>;

  login: (
    credentials: LoginCredentials
  ) => Promise<void>;

  logout: () => Promise<void>;

  resetPassword: (
    email: string
  ) => Promise<void>;

  resendVerification: () => Promise<void>;

  refreshUser: () => Promise<void>;

  refreshProfile: () => Promise<void>;

  saveProfile: (
    updates: EditableProfilePatch
  ) => Promise<void>;

  refreshPreferences: () => Promise<void>;

  clearError: () => void;
}
