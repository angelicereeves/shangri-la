import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  onSnapshot: vi.fn(),
  unsubscribe: vi.fn(),
  getDoc: vi.fn(),
  getDocFromServer: vi.fn(),
  updateDoc: vi.fn(),
  serverTimestamp: vi.fn(),
  userPreferencesDocument: vi.fn(),
}));

vi.mock("firebase/firestore", () => ({
  onSnapshot: mocks.onSnapshot,
  getDoc: mocks.getDoc,
  getDocFromServer: mocks.getDocFromServer,
  updateDoc: mocks.updateDoc,
  serverTimestamp: mocks.serverTimestamp,
  Timestamp: class {},
}));

vi.mock("@/lib/firebase/references", () => ({
  userPreferencesDocument: mocks.userPreferencesDocument,
}));

import {
  getCommittedUserPreferences,
  subscribeToUserPreferences,
} from "@/services/preferencesService";

import { FEATURE_IDS } from "@/types/features";

const uid = "subscription-test-user";

const documentReference = {
  path: `users/${uid}/preferences/general`,
};

function createPreferences() {
  return {
    appearance: {
      theme: "emerald",
      mode: "light",
      reducedMotion: false,
    },
    regional: {
      timezone: "Europe/Tirane",
      locale: "en-US",
      timeFormat: "12-hour",
      measurementSystem: "metric",
      weekStartsOn: "monday",
    },
    wellness: {
      hydrationGoalMl: 2000,
      sleepGoalMinutes: 480,
    },
    dashboard: {
      showSchedule: true,
      showHydration: true,
      showMoodCheckIn: true,
      showPriorities: true,
      showHabits: true,
      showGoals: true,
      showDailyReflection: true,
      showSanctuaryOverview: true,
      showModuleDirectory: true,
      showAppearanceShortcut: true,
      showClosingMessage: true,
    },
    notifications: {
      enabled: false,
      scheduleReminders: false,
      habitReminders: false,
      hydrationReminders: false,
      journalReminders: false,
      weeklyReviewReminders: false,
      relationshipNotifications: true,
      sharingNotifications: true,
    },
    privacy: {
      allowConnectionRequests: false,
    },
    features: Object.fromEntries(
      FEATURE_IDS.map((feature) => [feature, true])
    ),
    updatedAt: "2026-12-10T12:00:00.000Z",
  };
}

function createSnapshot(
  data: unknown = createPreferences(),
  options: {
    pending?: boolean;
    cached?: boolean;
    exists?: boolean;
  } = {}
) {
  return {
    metadata: {
      hasPendingWrites: options.pending ?? false,
      fromCache: options.cached ?? false,
    },
    exists: () => options.exists ?? true,
    data: () => data,
  };
}

function startSubscription() {
  const onPreferences = vi.fn();
  const onError = vi.fn();

  const unsubscribe = subscribeToUserPreferences(
    uid,
    onPreferences,
    onError
  );

  const call = mocks.onSnapshot.mock.calls[0];

  return {
    onPreferences,
    onError,
    unsubscribe,
    emit: call[2],
    emitError: call[3],
  };
}

beforeEach(() => {
  vi.resetAllMocks();

  mocks.userPreferencesDocument.mockReturnValue(
    documentReference
  );

  mocks.onSnapshot.mockReturnValue(
    mocks.unsubscribe
  );
});

describe("Real-time preference subscriptions", () => {
  it("subscribes to the correct user document", () => {
    startSubscription();

    expect(
      mocks.userPreferencesDocument
    ).toHaveBeenCalledWith(uid);

    expect(mocks.onSnapshot).toHaveBeenCalledWith(
      documentReference,
      { includeMetadataChanges: true },
      expect.any(Function),
      expect.any(Function)
    );
  });

  it("delivers valid committed preferences", () => {
    const subscription = startSubscription();
    const preferences = createPreferences();

    subscription.emit(createSnapshot(preferences));

    expect(
      subscription.onPreferences
    ).toHaveBeenCalledWith(preferences);

    expect(subscription.onError).not.toHaveBeenCalled();
  });

  it("delivers subsequent committed changes", () => {
    const subscription = startSubscription();

    const initial = createPreferences();

    const updated = {
      ...initial,
      appearance: {
        ...initial.appearance,
        reducedMotion: true,
      },
    };

    subscription.emit(createSnapshot(initial));
    subscription.emit(createSnapshot(updated));

    expect(
      subscription.onPreferences
    ).toHaveBeenCalledTimes(2);

    expect(
      subscription.onPreferences
    ).toHaveBeenLastCalledWith(updated);
  });

  it("ignores pending local writes", () => {
    const subscription = startSubscription();

    subscription.emit(
      createSnapshot(createPreferences(), {
        pending: true,
      })
    );

    expect(
      subscription.onPreferences
    ).not.toHaveBeenCalled();

    expect(subscription.onError).not.toHaveBeenCalled();
  });

  it("ignores cached snapshots", () => {
    const subscription = startSubscription();

    subscription.emit(
      createSnapshot(createPreferences(), {
        cached: true,
      })
    );

    expect(
      subscription.onPreferences
    ).not.toHaveBeenCalled();
  });

  it("accepts a write after server acknowledgment", () => {
    const subscription = startSubscription();

    const preferences = createPreferences();

    subscription.emit(
      createSnapshot(preferences, {
        pending: true,
      })
    );

    subscription.emit(
      createSnapshot(preferences)
    );

    expect(
      subscription.onPreferences
    ).toHaveBeenCalledTimes(1);

    expect(
      subscription.onPreferences
    ).toHaveBeenCalledWith(preferences);
  });

  it("rejects malformed preference documents", () => {
    const subscription = startSubscription();

    subscription.emit(
      createSnapshot({
        appearance: {},
      })
    );

    expect(
      subscription.onPreferences
    ).not.toHaveBeenCalled();

    expect(
      subscription.onError
    ).toHaveBeenCalledWith(expect.any(Error));
  });

  it("rejects invalid timestamps", () => {
    const subscription = startSubscription();

    subscription.emit(
      createSnapshot({
        ...createPreferences(),
        updatedAt: null,
      })
    );

    expect(
      subscription.onPreferences
    ).not.toHaveBeenCalled();

    expect(
      subscription.onError
    ).toHaveBeenCalledWith(expect.any(Error));
  });

  it("reports missing preference documents", () => {
    const subscription = startSubscription();

    subscription.emit(
      createSnapshot(undefined, {
        exists: false,
      })
    );

    expect(
      subscription.onPreferences
    ).not.toHaveBeenCalled();

    expect(
      subscription.onError
    ).toHaveBeenCalledWith(expect.any(Error));
  });

  it("normalizes historical Library preferences", () => {
    const subscription = startSubscription();
    const preferences = createPreferences();

    subscription.emit(
      createSnapshot({
        ...preferences,
        features: {
          ...preferences.features,
          library: true,
        },
      })
    );

    expect(
      subscription.onPreferences
    ).toHaveBeenCalledWith(preferences);
  });

  it("reports Firestore listener errors", () => {
    const subscription = startSubscription();

    const error = new Error("Permission denied");

    subscription.emitError(error);

    expect(
      subscription.onError
    ).toHaveBeenCalledWith(error);
  });

  it("unsubscribes from Firestore", () => {
    const subscription = startSubscription();

    subscription.unsubscribe();

    expect(
      mocks.unsubscribe
    ).toHaveBeenCalledTimes(1);
  });

  it("supports repeated cleanup safely", () => {
    const subscription = startSubscription();

    subscription.unsubscribe();
    subscription.unsubscribe();

    expect(
      mocks.unsubscribe
    ).toHaveBeenCalledTimes(1);
  });

  it("ignores snapshots after cleanup", () => {
    const subscription = startSubscription();

    subscription.unsubscribe();

    subscription.emit(createSnapshot());

    expect(
      subscription.onPreferences
    ).not.toHaveBeenCalled();
  });

  it("ignores listener errors after cleanup", () => {
    const subscription = startSubscription();

    subscription.unsubscribe();

    subscription.emitError(
      new Error("Outdated listener")
    );

    expect(
      subscription.onError
    ).not.toHaveBeenCalled();
  });
});

describe("committed preference refresh", () => {
  it.each([{ cached: true }, { pending: true }])(
    "rejects a non-authoritative snapshot with metadata %o",
    async (options) => {
      mocks.getDocFromServer.mockResolvedValue(createSnapshot(createPreferences(), options));
      await expect(getCommittedUserPreferences(uid)).rejects.toThrow("Committed preferences");
      expect(mocks.getDoc).not.toHaveBeenCalled();
    }
  );

  it("returns committed preferences from the server", async () => {
    mocks.getDocFromServer.mockResolvedValue(createSnapshot());
    await expect(getCommittedUserPreferences(uid)).resolves.toMatchObject({
      appearance: { theme: "emerald" },
    });
    expect(mocks.getDocFromServer).toHaveBeenCalledWith(documentReference);
  });
});

describe("Historical Growth preference subscriptions", () => {
  it.each([
    [true, true, true],
    [true, false, true],
    [false, true, true],
    [false, false, false],
  ])(
    "normalizes professional=%s personal=%s to Growth=%s",
    (professional, personal, expected) => {
      const subscription = startSubscription();
      const preferences = createPreferences();

      const historical = {
        ...preferences.features,
      };

      delete historical.growth;

      historical["professional-growth"] = professional;
      historical["personal-growth"] = personal;

      subscription.emit(
        createSnapshot({
          ...preferences,
          features: historical,
        })
      );

      expect(subscription.onPreferences).toHaveBeenCalledWith({
        ...preferences,
        features: {
          ...preferences.features,
          growth: expected,
        },
      });

      expect(subscription.onError).not.toHaveBeenCalled();
    }
  );

  it("prioritizes canonical Growth in mixed documents", () => {
    const subscription = startSubscription();
    const preferences = createPreferences();

    subscription.emit(
      createSnapshot({
        ...preferences,
        features: {
          ...preferences.features,
          growth: false,
          "professional-growth": true,
          "personal-growth": true,
        },
      })
    );

    expect(subscription.onPreferences).toHaveBeenCalledWith({
      ...preferences,
      features: {
        ...preferences.features,
        growth: false,
      },
    });

    expect(subscription.onError).not.toHaveBeenCalled();
  });

  it("rejects malformed historical Growth values", () => {
    const subscription = startSubscription();
    const preferences = createPreferences();

    subscription.emit(
      createSnapshot({
        ...preferences,
        features: {
          ...preferences.features,
          "professional-growth": "true",
        },
      })
    );

    expect(subscription.onPreferences).not.toHaveBeenCalled();
    expect(subscription.onError).toHaveBeenCalledWith(
      expect.any(Error)
    );
  });

  it("normalizes historical Growth on committed refresh", async () => {
    const preferences = createPreferences();

    const historical = {
      ...preferences.features,
    };

    delete historical.growth;

    historical["professional-growth"] = false;
    historical["personal-growth"] = false;

    mocks.getDocFromServer.mockResolvedValue(
      createSnapshot({
        ...preferences,
        features: historical,
      })
    );

    await expect(
      getCommittedUserPreferences(uid)
    ).resolves.toEqual({
      ...preferences,
      features: {
        ...preferences.features,
        growth: false,
      },
    });
  });
});
