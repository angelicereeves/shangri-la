import {
  getDoc,
  getDocFromServer,
  updateDoc,
  serverTimestamp,
  onSnapshot,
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
  appearancePreferencePatchSchema,
  regionalPreferencePatchSchema,
  wellnessPreferencePatchSchema,
  dashboardPreferencePatchSchema,
  notificationPreferencePatchSchema,
  privacyPreferencePatchSchema,
  featurePreferencePatchSchema,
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

  return parsePreferenceDocument(
    snapshot.data({ serverTimestamps: "estimate" })
  );
}

/**
 * Refresh from Firestore without adopting a local pending write.
 */
export async function getCommittedUserPreferences(
  uid: string
): Promise<UserPreferences | null> {
  const snapshot = await getDocFromServer(userPreferencesDocument(uid));

  if (snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) {
    throw new Error("Committed preferences are unavailable. Try again after reconnecting.");
  }

  return snapshot.exists() ? parsePreferenceDocument(snapshot.data()) : null;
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

  await updatePreferenceCategoryFields(
    uid,
    "appearance",
    Object.fromEntries(
      Object.entries(validated).filter(
        ([, value]) => value !== undefined
      )
    )
  );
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

/* =========================================================
   Targeted preference updates
========================================================= */

type PreferenceCategory =
  | "appearance"
  | "regional"
  | "wellness"
  | "dashboard"
  | "notifications"
  | "privacy"
  | "features";

/**
 * Convert a validated preference patch into Firestore
 * field-path updates without replacing its parent map.
 */
async function updatePreferenceCategoryFields(
  uid: string,
  category: PreferenceCategory,
  patch: object
): Promise<void> {
  const fields: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(patch)) {
    fields[`${category}.${key}`] = value;
  }

  await updatePreferenceFields(uid, fields);
}

export async function patchAppearancePreferences(
  uid: string,
  patch: Partial<AppearancePreferences>
): Promise<void> {
  const validated =
    appearancePreferencePatchSchema.parse(patch);

  await updatePreferenceCategoryFields(
    uid,
    "appearance",
    validated
  );
}

export async function patchRegionalPreferences(
  uid: string,
  patch: Partial<RegionalPreferences>
): Promise<void> {
  const validated =
    regionalPreferencePatchSchema.parse(patch);

  await updatePreferenceCategoryFields(
    uid,
    "regional",
    validated
  );
}

export async function patchWellnessPreferences(
  uid: string,
  patch: Partial<WellnessPreferences>
): Promise<void> {
  const validated =
    wellnessPreferencePatchSchema.parse(patch);

  await updatePreferenceCategoryFields(
    uid,
    "wellness",
    validated
  );
}

export async function patchDashboardPreferences(
  uid: string,
  patch: Partial<DashboardPreferences>
): Promise<void> {
  const validated =
    dashboardPreferencePatchSchema.parse(patch);

  await updatePreferenceCategoryFields(
    uid,
    "dashboard",
    validated
  );
}

export async function patchNotificationPreferences(
  uid: string,
  patch: Partial<NotificationPreferences>
): Promise<void> {
  const validated =
    notificationPreferencePatchSchema.parse(patch);

  await updatePreferenceCategoryFields(
    uid,
    "notifications",
    validated
  );
}

export async function patchPrivacyPreferences(
  uid: string,
  patch: Partial<PrivacyPreferences>
): Promise<void> {
  const validated =
    privacyPreferencePatchSchema.parse(patch);

  await updatePreferenceCategoryFields(
    uid,
    "privacy",
    validated
  );
}

export async function patchFeaturePreferences(
  uid: string,
  patch: Partial<FeaturePreferences>
): Promise<void> {
  const validated =
    featurePreferencePatchSchema.parse(patch);

  await updatePreferenceCategoryFields(
    uid,
    "features",
    validated
  );
}

/* =========================================================
   Real-time preference synchronization
========================================================= */

function parsePreferenceDocument(
  data: Record<string, unknown>
): UserPreferences {
  return userPreferencesSchema.parse({
    ...data,
    updatedAt: toISOString(data.updatedAt),
  });
}

/**
 * Subscribe to committed preference changes.
 *
 * Pending local writes are ignored until acknowledged,
 * preventing unresolved timestamps and rejected writes
 * from becoming authoritative application state.
 */
export function subscribeToUserPreferences(
  uid: string,
  onPreferences: (preferences: UserPreferences) => void,
  onError: (error: Error) => void
): () => void {
  let active = true;

  const unsubscribe = onSnapshot(
    userPreferencesDocument(uid),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (
        !active ||
        snapshot.metadata.hasPendingWrites ||
        snapshot.metadata.fromCache
      ) {
        return;
      }

      if (!snapshot.exists()) {
        onError(
          new Error("User preferences are unavailable.")
        );

        return;
      }

      let preferences: UserPreferences;

      try {
        preferences = parsePreferenceDocument(
          snapshot.data()
        );
      } catch (error) {
        onError(
          error instanceof Error
            ? error
            : new Error("Invalid user preferences.")
        );

        return;
      }

      onPreferences(preferences);
    },
    (error) => {
      if (active) {
        onError(error);
      }
    }
  );

  return () => {
    if (!active) {
      return;
    }

    active = false;
    unsubscribe();
  };
}
