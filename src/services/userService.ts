import {
  getDoc,
  updateDoc,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";

import type { User } from "firebase/auth";

import { db } from "@/lib/firebase/client";

import {
  userDocument,
  userPreferencesDocument,
} from "@/lib/firebase/references";

import {
  toISOString,
  toOptionalISOString,
} from "@/lib/firebase/timestamps";

import {
  createDefaultPreferences,
} from "@/config/defaultPreferences";

import {
  displayNameSchema,
  userProfileSchema,
  profileUpdateSchema,
  editableProfilePatchSchema,
  type ProfileUpdate,
  type EditableProfilePatch,
} from "@/lib/validation/user";

import type { UserProfile } from "@/types/user";

/**
 * Initialize the user's Firestore documents.
 *
 * Existing profile information and preferences
 * will not be overwritten.
 */
export async function initializeUser(
  user: User,
  requestedDisplayName?: string
): Promise<void> {
  const profileRef = userDocument(user.uid);

  const preferencesRef =
    userPreferencesDocument(user.uid);

  const displayName = displayNameSchema.parse(
    requestedDisplayName?.trim() ||
    user.displayName?.trim() ||
    "Shangri-La Member"
  );

  const firstName =
    displayName.split(/\s+/)[0];

  const defaultPreferences =
    createDefaultPreferences();

  await runTransaction(db, async (transaction) => {
    const profileSnapshot =
      await transaction.get(profileRef);

    const preferencesSnapshot =
      await transaction.get(preferencesRef);

    if (!profileSnapshot.exists()) {
      transaction.set(profileRef, {
        uid: user.uid,

        email: user.email ?? "",

        displayName,
        firstName,

        ...(user.photoURL
          ? { photoURL: user.photoURL }
          : {}),

        role: "user",

        onboardingStatus: "not-started",

        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      });
    }

    if (!preferencesSnapshot.exists()) {
      transaction.set(preferencesRef, {
        ...defaultPreferences,
        updatedAt: serverTimestamp(),
      });
    }
  });
}

/**
 * Retrieve a user's profile.
 */
export async function getUserProfile(
  uid: string
): Promise<UserProfile | null> {
  const snapshot = await getDoc(
    userDocument(uid)
  );

  if (!snapshot.exists()) {
    return null;
  }

  const data = snapshot.data();

  return userProfileSchema.parse({
    ...data,

    createdAt: toISOString(data.createdAt),

    updatedAt: toISOString(data.updatedAt),

    lastLoginAt: toOptionalISOString(
      data.lastLoginAt
    ),
  });
}

/**
 * Update editable profile information.
 */
export async function updateUserProfile(
  uid: string,
  updates: ProfileUpdate
): Promise<void> {
  const validatedUpdates =
    profileUpdateSchema.parse(updates);

  const cleanUpdates = Object.fromEntries(
    Object.entries(validatedUpdates).filter(
      ([, value]) => value !== undefined
    )
  );

  await updateDoc(
    userDocument(uid),
    {
      ...cleanUpdates,
      updatedAt: serverTimestamp(),
    }
  );
}

/**
 * Record a successful login.
 */
export async function recordUserLogin(
  uid: string
): Promise<void> {
  await updateDoc(
    userDocument(uid),
    {
      lastLoginAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }
  );
}

/**
 * Mark onboarding as complete.
 */
export async function completeUserOnboarding(
  uid: string
): Promise<void> {
  await updateUserProfile(uid, {
    onboardingStatus: "completed",
  });
}

/**
 * Update personal information from Settings.
 *
 * Account identity, permissions and onboarding
 * information are excluded from this contract.
 */
export async function updateEditableProfile(
  uid: string,
  updates: EditableProfilePatch
): Promise<void> {
  const validated =
    editableProfilePatchSchema.parse(updates);

  await updateUserProfile(uid, validated);
}
