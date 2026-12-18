import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  updateDoc: vi.fn(),
  getDoc: vi.fn(),
  serverTimestamp: vi.fn(),
  userPreferencesDocument: vi.fn(),
}));

vi.mock("firebase/firestore", () => ({
  updateDoc: mocks.updateDoc,
  getDoc: mocks.getDoc,
  serverTimestamp: mocks.serverTimestamp,
  Timestamp: class {},
}));

vi.mock("@/lib/firebase/references", () => ({
  userPreferencesDocument: mocks.userPreferencesDocument,
}));

import {
  patchAppearancePreferences,
  patchRegionalPreferences,
  patchWellnessPreferences,
  patchDashboardPreferences,
  patchNotificationPreferences,
  patchPrivacyPreferences,
  patchFeaturePreferences,
  updateUserTheme,
  setFeatureEnabled,
} from "@/services/preferencesService";

import { FEATURE_IDS } from "@/types/features";

const uid = "settings-test-user";

const documentReference = {
  path: `users/${uid}/preferences/general`,
};

const timestamp = {
  type: "server-timestamp",
};

beforeEach(() => {
  vi.resetAllMocks();

  mocks.userPreferencesDocument.mockReturnValue(
    documentReference
  );

  mocks.serverTimestamp.mockReturnValue(timestamp);
  mocks.updateDoc.mockResolvedValue(undefined);
});

function expectWrite(fields: Record<string, unknown>) {
  expect(
    mocks.userPreferencesDocument
  ).toHaveBeenCalledWith(uid);

  expect(mocks.updateDoc).toHaveBeenCalledTimes(1);

  expect(mocks.updateDoc).toHaveBeenCalledWith(
    documentReference,
    {
      ...fields,
      updatedAt: timestamp,
    }
  );
}

describe("Targeted preference service updates", () => {
  it("updates reduced motion without replacing appearance", async () => {
    await patchAppearancePreferences(uid, {
      reducedMotion: true,
    });

    expectWrite({
      "appearance.reducedMotion": true,
    });
  });

  it("updates multiple appearance fields atomically", async () => {
    await patchAppearancePreferences(uid, {
      theme: "emerald",
      mode: "dark",
    });

    expectWrite({
      "appearance.theme": "emerald",
      "appearance.mode": "dark",
    });
  });

  it("updates timezone independently", async () => {
    await patchRegionalPreferences(uid, {
      timezone: "Europe/Tirane",
    });

    expectWrite({
      "regional.timezone": "Europe/Tirane",
    });
  });

  it("updates multiple regional fields atomically", async () => {
    await patchRegionalPreferences(uid, {
      timeFormat: "12-hour",
      weekStartsOn: "sunday",
    });

    expectWrite({
      "regional.timeFormat": "12-hour",
      "regional.weekStartsOn": "sunday",
    });
  });

  it("updates hydration independently", async () => {
    await patchWellnessPreferences(uid, {
      hydrationGoalMl: 2500,
    });

    expectWrite({
      "wellness.hydrationGoalMl": 2500,
    });
  });

  it("preserves a valid zero sleep goal", async () => {
    await patchWellnessPreferences(uid, {
      sleepGoalMinutes: 0,
    });

    expectWrite({
      "wellness.sleepGoalMinutes": 0,
    });
  });

  it("updates dashboard widget visibility independently", async () => {
    await patchDashboardPreferences(uid, {
      showGoals: false,
    });

    expectWrite({
      "dashboard.showGoals": false,
    });
  });

  it("updates notification preferences independently", async () => {
    await patchNotificationPreferences(uid, {
      habitReminders: true,
    });

    expectWrite({
      "notifications.habitReminders": true,
    });
  });

  it("updates privacy preferences independently", async () => {
    await patchPrivacyPreferences(uid, {
      allowConnectionRequests: false,
    });

    expectWrite({
      "privacy.allowConnectionRequests": false,
    });
  });

  it.each(FEATURE_IDS)(
    "updates feature %s independently",
    async (feature) => {
      await patchFeaturePreferences(uid, {
        [feature]: false,
      });

      expectWrite({
        [`features.${feature}`]: false,
      });
    }
  );

  it("updates multiple features in one write", async () => {
    const first = FEATURE_IDS[0];
    const second = FEATURE_IDS[1];

    await patchFeaturePreferences(uid, {
      [first]: false,
      [second]: true,
    });

    expectWrite({
      [`features.${first}`]: false,
      [`features.${second}`]: true,
    });
  });

  it("preserves the existing theme update contract", async () => {
    await updateUserTheme(uid, "emerald");

    expectWrite({
      "appearance.theme": "emerald",
    });
  });

  it("preserves the existing feature toggle contract", async () => {
    const feature = FEATURE_IDS[0];

    await setFeatureEnabled(uid, feature, false);

    expectWrite({
      [`features.${feature}`]: false,
    });
  });

  it("does not mutate the supplied patch", async () => {
    const patch = Object.freeze({
      theme: "emerald",
      reducedMotion: true,
    } as const);

    await patchAppearancePreferences(uid, patch);

    expect(patch).toEqual({
      theme: "emerald",
      reducedMotion: true,
    });
  });

  it("uses separate field paths for concurrent updates", async () => {
    await Promise.all([
      patchRegionalPreferences(uid, {
        timezone: "Europe/Tirane",
      }),
      patchRegionalPreferences(uid, {
        timeFormat: "24-hour",
      }),
    ]);

    expect(mocks.updateDoc).toHaveBeenCalledTimes(2);

    expect(mocks.updateDoc).toHaveBeenCalledWith(
      documentReference,
      {
        "regional.timezone": "Europe/Tirane",
        updatedAt: timestamp,
      }
    );

    expect(mocks.updateDoc).toHaveBeenCalledWith(
      documentReference,
      {
        "regional.timeFormat": "24-hour",
        updatedAt: timestamp,
      }
    );
  });
});

describe("Invalid preference updates", () => {
  it("rejects empty appearance updates before writing", async () => {
    await expect(
      patchAppearancePreferences(uid, {})
    ).rejects.toThrow();

    expect(mocks.updateDoc).not.toHaveBeenCalled();
  });

  it("rejects invalid timezones before writing", async () => {
    await expect(
      patchRegionalPreferences(uid, {
        timezone: "Invalid/Timezone",
      })
    ).rejects.toThrow();

    expect(mocks.updateDoc).not.toHaveBeenCalled();
  });

  it("rejects invalid hydration goals before writing", async () => {
    await expect(
      patchWellnessPreferences(uid, {
        hydrationGoalMl: -100,
      })
    ).rejects.toThrow();

    expect(mocks.updateDoc).not.toHaveBeenCalled();
  });

  it("rejects undefined preference values before writing", async () => {
    const patch = {
      reducedMotion: undefined,
    } as unknown as Parameters<
      typeof patchAppearancePreferences
    >[1];

    await expect(
      patchAppearancePreferences(uid, patch)
    ).rejects.toThrow();

    expect(mocks.updateDoc).not.toHaveBeenCalled();
  });

  it("rejects empty feature updates before writing", async () => {
    await expect(
      patchFeaturePreferences(uid, {})
    ).rejects.toThrow();

    expect(mocks.updateDoc).not.toHaveBeenCalled();
  });

  it("propagates Firestore write failures", async () => {
    mocks.updateDoc.mockRejectedValueOnce(
      new Error("Permission denied")
    );

    await expect(
      patchAppearancePreferences(uid, {
        reducedMotion: true,
      })
    ).rejects.toThrow("Permission denied");
  });
});

describe("Canonical Growth preference persistence", () => {
  it.each([true, false])(
    "updates Growth independently to %s",
    async (enabled) => {
      await setFeatureEnabled(uid, "growth", enabled);

      expectWrite({
        "features.growth": enabled,
      });
    }
  );

  it("patches Growth without replacing the feature map", async () => {
    await patchFeaturePreferences(uid, {
      growth: false,
    });

    expectWrite({
      "features.growth": false,
    });
  });

  it("updates Growth alongside unrelated features atomically", async () => {
    await patchFeaturePreferences(uid, {
      growth: true,
      habits: false,
      goals: true,
    });

    expectWrite({
      "features.growth": true,
      "features.habits": false,
      "features.goals": true,
    });
  });

  it.each([
    "professional-growth",
    "personal-growth",
    "library",
  ])("rejects retired feature toggle %s", async (feature) => {
    await expect(
      setFeatureEnabled(
        uid,
        feature as Parameters<typeof setFeatureEnabled>[1],
        true
      )
    ).rejects.toThrow();

    expect(mocks.updateDoc).not.toHaveBeenCalled();
  });

  it.each([
    "professional-growth",
    "personal-growth",
    "library",
  ])("rejects retired feature patch %s", async (feature) => {
    await expect(
      patchFeaturePreferences(uid, {
        [feature]: true,
      })
    ).rejects.toThrow();

    expect(mocks.updateDoc).not.toHaveBeenCalled();
  });

  it("preserves independent concurrent Growth and Habit updates", async () => {
    await Promise.all([
      patchFeaturePreferences(uid, {
        growth: false,
      }),
      patchFeaturePreferences(uid, {
        habits: true,
      }),
    ]);

    expect(mocks.updateDoc).toHaveBeenCalledTimes(2);

    expect(mocks.updateDoc).toHaveBeenCalledWith(
      documentReference,
      {
        "features.growth": false,
        updatedAt: timestamp,
      }
    );

    expect(mocks.updateDoc).toHaveBeenCalledWith(
      documentReference,
      {
        "features.habits": true,
        updatedAt: timestamp,
      }
    );
  });
});
