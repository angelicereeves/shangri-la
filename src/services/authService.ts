import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  reload,
  setPersistence,
  browserLocalPersistence,
} from "firebase/auth";

import type {
  User,
} from "firebase/auth";

import { FirebaseError } from "firebase/app";

import { auth } from "@/lib/firebase/client";

import {
  registerSchema,
  loginSchema,
  resetPasswordSchema,
} from "@/lib/validation/auth";

import {
  initializeUser,
  recordUserLogin,
} from "@/services/userService";

import type {
  RegisterCredentials,
  LoginCredentials,
} from "@/types/auth";

/**
 * Create a Firebase Authentication account.
 */
export async function registerAccount(
  credentials: RegisterCredentials
): Promise<User> {
  const validated =
    registerSchema.parse(credentials);

  await setPersistence(
    auth,
    browserLocalPersistence
  );

  const result =
    await createUserWithEmailAndPassword(
      auth,
      validated.email,
      validated.password
    );

  const user = result.user;

  await updateProfile(user, {
    displayName: validated.displayName,
  });

  await initializeUser(
    user,
    validated.displayName
  );

  return user;
}

/**
 * Sign in to an existing account.
 */
export async function loginAccount(
  credentials: LoginCredentials
): Promise<User> {
  const validated =
    loginSchema.parse(credentials);

  await setPersistence(
    auth,
    browserLocalPersistence
  );

  const result =
    await signInWithEmailAndPassword(
      auth,
      validated.email,
      validated.password
    );

  await initializeUser(result.user);

  await recordUserLogin(result.user.uid);

  return result.user;
}

/**
 * Sign out of the current account.
 */
export async function logoutAccount():
  Promise<void> {
  await signOut(auth);
}

/**
 * Send a password recovery email.
 */
export async function sendPasswordRecovery(
  email: string
): Promise<void> {
  const validated =
    resetPasswordSchema.parse({ email });

  try {
    await sendPasswordResetEmail(
      auth,
      validated.email
    );
  } catch (error) {
    // Do not reveal whether an account exists.
    if (
      error instanceof FirebaseError &&
      error.code === "auth/user-not-found"
    ) {
      return;
    }

    throw error;
  }
}

/**
 * Send an email verification message.
 */
export async function sendAccountVerification():
  Promise<void> {
  const user = auth.currentUser;

  if (!user) {
    throw new Error(
      "No authenticated user."
    );
  }

  if (user.emailVerified) {
    return;
  }

  await sendEmailVerification(user);
}

/**
 * Refresh the authenticated user's information.
 */
export async function refreshAuthenticatedUser():
  Promise<User | null> {
  const user = auth.currentUser;

  if (!user) {
    return null;
  }

  await reload(user);

  await user.getIdToken(true);

  return auth.currentUser;
}