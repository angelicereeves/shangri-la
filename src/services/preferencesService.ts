import {
  getDoc,
  updateDoc,
  serverTimestamp,
} from "firebase/firestore";

import {
  userPreferencesDocument,
} from "@/lib/firebase/references";

import {
  toISOString,
} from "@/lib/firebase/timestamps";

import {
  userPreferencesSchema,
  appearancePreferencesSchema,
  regionalPreferencesSchema,
  wellnessPreferencesSchema,
  dashboardPreferencesSchema,
  notificationPreferencesSchema,
  privacyPreferencesSchema,
  featurePreferencesSchema,
} from "@/lib/validation/preferences";

import type {
  UserPreferences,
  AppearancePreferences,
  RegionalPreferences,
  WellnessPreferences,
  DashboardPreferences,
  NotificationPreferences,
  PrivacyPreferences,
} from "@/types/user";

import type {
  FeaturePreferences,
  FeatureId,
} from "@/types/features";

import { FEATURE_IDS } from "@/types/features";

import type { ThemeId } from "@/config/themes";

import { isValidTheme } from "@/config/themes";

/**
 * Retrieve all user preferences.
 */
export async function getUserPreferences(
  uid: string
): Promise<UserPreferences | null> {
  const snapshot = await getDoc(
    userPreferencesDocument(uid)
  );

  if (!snapshot.exists()) {
    return null;
  }

  const data = snapshot.data();

  return userPreferencesSchema.parse({
    ...data,
    updatedAt: toISOString(data.updatedAt),
  });
}

/**
 * Update individual preference fields
 * without replacing unrelated settings.
 */
async function updatePreferenceFields(
  uid: string,
  fields: Record<string, unknown>
): Promise<void> {
  await updateDoc(
    userPreferencesDocument(uid),
    {
      ...fields,
      updatedAt: serverTimestamp(),
    }
  );
}

/**
 * Update appearance preferences.
 */
export async function updateAppearancePreferences(
  uid: string,
  appearance: AppearancePreferences
): Promise<void> {
  const validated =
    appearancePreferencesSchema.parse(appearance);

  await updatePreferenceFields(uid, {
    appearance: validated,
  });
}

/**
 * Change the active theme.
 */
export async function updateUserTheme(
  uid: string,
  theme: ThemeId
): Promise<void> {
  if (!isValidTheme(theme)) {
    throw new Error("Invalid theme.");
  }

  await updatePreferenceFields(uid, {
    "appearance.theme": theme,
  });
}

/**
 * Update regional preferences.
 */
export async function updateRegionalPreferences(
  uid: string,
  regional: RegionalPreferences
): Promise<void> {
  const validated =
    regionalPreferencesSchema.parse(regional);

  await updatePreferenceFields(uid, {
    regional: validated,
  });
}

/**
 * Update wellness preferences.
 */
export async function updateWellnessPreferences(
  uid: string,
  wellness: WellnessPreferences
): Promise<void> {
  const validated =
    wellnessPreferencesSchema.parse(wellness);

  await updatePreferenceFields(uid, {
    wellness: validated,
  });
}

/**
 * Update dashboard preferences.
 */
export async function updateDashboardPreferences(
  uid: string,
  dashboard: DashboardPreferences
): Promise<void> {
  const validated =
    dashboardPreferencesSchema.parse(dashboard);

  await updatePreferenceFields(uid, {
    dashboard: validated,
  });
}

/**
 * Update notification preferences.
 */
export async function updateNotificationPreferences(
  uid: string,
  notifications: NotificationPreferences
): Promise<void> {
  const validated =
    notificationPreferencesSchema.parse(notifications);

  await updatePreferenceFields(uid, {
    notifications: validated,
  });
}

/**
 * Update privacy preferences.
 */
export async function updatePrivacyPreferences(
  uid: string,
  privacy: PrivacyPreferences
): Promise<void> {
  const validated =
    privacyPreferencesSchema.parse(privacy);

  await updatePreferenceFields(uid, {
    privacy: validated,
  });
}

/**
 * Update all feature preferences.
 */
export async function updateFeaturePreferences(
  uid: string,
  features: FeaturePreferences
): Promise<void> {
  const validated =
    featurePreferencesSchema.parse(features);

  await updatePreferenceFields(uid, {
    features: validated,
  });
}

/**
 * Enable or disable an individual feature.
 */
export async function setFeatureEnabled(
  uid: string,
  feature: FeatureId,
  enabled: boolean
): Promise<void> {
  if (
    !FEATURE_IDS.includes(feature) ||
    typeof enabled !== "boolean"
  ) {
    throw new Error("Invalid feature preference.");
  }

  await updatePreferenceFields(uid, {
    [`features.${feature}`]: enabled,
  });
}