import {
  describe,
  it,
  expect,
  beforeEach,
} from "vitest";

import {
  ValidatedHabitRevisionCache,
  DEFAULT_REVISION_CACHE_MAX_ENTRIES,
  DEFAULT_REVISION_CACHE_MAX_REVISIONS,
  DEFAULT_REVISION_CACHE_TTL_MS,
  type RevisionCacheVersion,
} from "./revisionCache";

import {
  createTestHabitRevision,
  TEST_USER_ID,
  TEST_HABIT_ID,
  TEST_REVISION_ID,
} from "../testing/fixtures";

function createIdentity(
  overrides: Partial<RevisionCacheVersion> = {}
): RevisionCacheVersion {
  return {
    userId: TEST_USER_ID,
    habitId: TEST_HABIT_ID,
    version: 1,
    currentRevisionId: TEST_REVISION_ID,
    ...overrides,
  };
}

function createHistory(
  identity: RevisionCacheVersion
) {
  return [
    createTestHabitRevision({
      id: identity.currentRevisionId,
      userId: identity.userId,
      habitId: identity.habitId,
      revisionNumber: identity.version,
    }),
  ];
}

describe("ValidatedHabitRevisionCache", () => {
  let currentTime: number;
  let cache: ValidatedHabitRevisionCache;

  beforeEach(() => {
    currentTime = 1000;

    cache = new ValidatedHabitRevisionCache({
      maxEntries: 3,
      maxRevisions: 10,
      ttlMs: 1000,
      now: () => currentTime,
    });
  });

  function store(
    identity = createIdentity()
  ) {
    return cache.set(
      identity,
      createHistory(identity),
      cache.beginWrite(identity)
    );
  }

  describe("configuration", () => {
    it("provides bounded defaults", () => {
      expect(
        DEFAULT_REVISION_CACHE_MAX_ENTRIES
      ).toBe(100);

      expect(
        DEFAULT_REVISION_CACHE_MAX_REVISIONS
      ).toBe(10_000);

      expect(
        DEFAULT_REVISION_CACHE_TTL_MS
      ).toBe(300_000);
    });

    it.each([
      0,
      -1,
      1.5,
      Infinity,
      NaN,
    ])("rejects invalid entry limits: %s", (value) => {
      expect(
        () =>
          new ValidatedHabitRevisionCache({
            maxEntries: value,
          })
      ).toThrow();
    });

    it("rejects invalid revision limits", () => {
      expect(
        () =>
          new ValidatedHabitRevisionCache({
            maxRevisions: 0,
          })
      ).toThrow();
    });

    it("rejects invalid expiration", () => {
      expect(
        () =>
          new ValidatedHabitRevisionCache({
            ttlMs: -1,
          })
      ).toThrow();
    });
  });

  describe("basic operations", () => {
    it("returns null for an uncached habit", () => {
      expect(
        cache.get(createIdentity())
      ).toBeNull();
    });

    it("stores and retrieves revision history", () => {
      const identity = createIdentity();

      expect(store(identity)).toBe(true);

      expect(cache.get(identity)).toEqual(
        createHistory(identity)
      );
    });

    it("replaces an existing entry without increasing entry count", () => {
      const identity = createIdentity();

      store(identity);
      store(identity);

      expect(
        cache.getStatistics().entries
      ).toBe(1);

      expect(
        cache.getStatistics().revisions
      ).toBe(1);
    });

    it("rejects invalid user identities", () => {
      expect(() =>
        cache.beginWrite(
          createIdentity({
            userId: "",
          })
        )
      ).toThrow();
    });

    it("rejects invalid habit identities", () => {
      expect(() =>
        cache.beginWrite(
          createIdentity({
            habitId: "",
          })
        )
      ).toThrow();
    });

    it("rejects invalid habit versions", () => {
      expect(() =>
        cache.get(
          createIdentity({
            version: 0,
          })
        )
      ).toThrow();
    });
  });

  describe("identity isolation", () => {
    it("isolates different users with identical habit IDs", () => {
      const first = createIdentity();

      const second = createIdentity({
        userId: "second-user",
      });

      store(first);

      expect(cache.get(second)).toBeNull();

      store(second);

      expect(cache.get(first)).toEqual(
        createHistory(first)
      );

      expect(cache.get(second)).toEqual(
        createHistory(second)
      );
    });

    it("isolates different habits belonging to the same user", () => {
      const first = createIdentity();

      const second = createIdentity({
        habitId: "second-habit",
      });

      store(first);

      expect(cache.get(second)).toBeNull();

      store(second);

      expect(
        cache.getStatistics().entries
      ).toBe(2);
    });

    it("avoids composite identity collisions", () => {
      const first = createIdentity({
        userId: "a-b",
        habitId: "c",
      });

      const second = createIdentity({
        userId: "a",
        habitId: "b-c",
      });

      store(first);
      store(second);

      expect(cache.get(first)).toEqual(
        createHistory(first)
      );

      expect(cache.get(second)).toEqual(
        createHistory(second)
      );
    });
  });

  describe("version matching", () => {
    it("rejects a mismatched habit version", () => {
      store();

      expect(
        cache.get(
          createIdentity({
            version: 2,
          })
        )
      ).toBeNull();

      expect(
        cache.getStatistics().entries
      ).toBe(0);
    });

    it("rejects a mismatched current revision ID", () => {
      store();

      expect(
        cache.get(
          createIdentity({
            currentRevisionId: "revision-2",
          })
        )
      ).toBeNull();
    });

    it("accepts a newer habit version", () => {
      store();

      const newer = createIdentity({
        version: 2,
        currentRevisionId: "revision-2",
      });

      expect(store(newer)).toBe(true);

      expect(cache.get(newer)).toEqual(
        createHistory(newer)
      );
    });

    it("rejects older writes when a newer version exists", () => {
      const older = createIdentity();

      const olderToken =
        cache.beginWrite(older);

      const newer = createIdentity({
        version: 2,
        currentRevisionId: "revision-2",
      });

      store(newer);

      expect(
        cache.set(
          older,
          createHistory(older),
          olderToken
        )
      ).toBe(false);

      expect(cache.get(newer)).toEqual(
        createHistory(newer)
      );
    });

    it("removes conflicting equal-version entries", () => {
      store();

      const conflicting = createIdentity({
        currentRevisionId:
          "conflicting-revision",
      });

      expect(store(conflicting)).toBe(false);

      expect(
        cache.getStatistics().entries
      ).toBe(0);
    });
  });

  describe("ownership safeguards", () => {
    it("rejects empty revision histories", () => {
      const identity = createIdentity();

      expect(
        cache.set(
          identity,
          [],
          cache.beginWrite(identity)
        )
      ).toBe(false);
    });

    it("rejects revisions belonging to another user", () => {
      const identity = createIdentity();

      const history = createHistory(
        createIdentity({
          userId: "another-user",
        })
      );

      expect(
        cache.set(
          identity,
          history,
          cache.beginWrite(identity)
        )
      ).toBe(false);
    });

    it("rejects revisions belonging to another habit", () => {
      const identity = createIdentity();

      const history = createHistory(
        createIdentity({
          habitId: "another-habit",
        })
      );

      expect(
        cache.set(
          identity,
          history,
          cache.beginWrite(identity)
        )
      ).toBe(false);
    });

    it("rejects histories missing the current revision", () => {
      const identity = createIdentity();

      const history = createHistory(
        createIdentity({
          currentRevisionId: "wrong-revision",
        })
      );

      expect(
        cache.set(
          identity,
          history,
          cache.beginWrite(identity)
        )
      ).toBe(false);
    });
  });

  describe("defensive copying", () => {
    it("protects cached data from mutations to the original history", () => {
      const identity = createIdentity();

      const history = createHistory(identity);

      const expected = structuredClone(history);

      cache.set(
        identity,
        history,
        cache.beginWrite(identity)
      );

      history[0].name = "Modified externally";

      history.length = 0;

      expect(cache.get(identity)).toEqual(
        expected
      );
    });

    it("protects cached data from mutations to returned histories", () => {
      const identity = createIdentity();

      store(identity);

      const retrieved = cache.get(identity)!;

      retrieved[0].name = "Modified result";

      retrieved.length = 0;

      expect(cache.get(identity)).toEqual(
        createHistory(identity)
      );
    });

    it("returns independent nested configuration objects", () => {
      const identity = createIdentity();

      store(identity);

      const first = cache.get(identity)!;

      const second = cache.get(identity)!;

      expect(first).not.toBe(second);

      expect(first[0]).not.toBe(second[0]);

      expect(first[0].tracking).not.toBe(
        second[0].tracking
      );

      expect(first[0].recurrence).not.toBe(
        second[0].recurrence
      );

      expect(first).toEqual(second);
    });
  });

  describe("expiration", () => {
    it("returns entries before expiration", () => {
      store();

      currentTime = 1999;

      expect(
        cache.get(createIdentity())
      ).not.toBeNull();
    });

    it("expires entries at the exact TTL boundary", () => {
      store();

      currentTime = 2000;

      expect(
        cache.get(createIdentity())
      ).toBeNull();

      expect(
        cache.getStatistics().expirations
      ).toBe(1);
    });

    it("does not extend expiration on access", () => {
      store();

      currentTime = 1500;

      expect(
        cache.get(createIdentity())
      ).not.toBeNull();

      currentTime = 2000;

      expect(
        cache.get(createIdentity())
      ).toBeNull();
    });

    it("prunes expired entries", () => {
      store();

      store(
        createIdentity({
          habitId: "second-habit",
        })
      );

      currentTime = 2000;

      expect(cache.pruneExpired()).toBe(2);

      expect(
        cache.getStatistics().entries
      ).toBe(0);

      expect(
        cache.getStatistics().revisions
      ).toBe(0);
    });

    it("preserves entries that have not expired", () => {
      const first = createIdentity();

      const second = createIdentity({
        habitId: "second-habit",
      });

      store(first);

      currentTime = 1500;

      store(second);

      currentTime = 2000;

      expect(cache.pruneExpired()).toBe(1);

      expect(cache.get(first)).toBeNull();

      expect(cache.get(second)).not.toBeNull();
    });
  });

  describe("capacity and eviction", () => {
    it("enforces the maximum number of entries", () => {
      for (let index = 1; index <= 4; index++) {
        store(
          createIdentity({
            habitId: `habit-${index}`,
          })
        );
      }

      expect(
        cache.getStatistics().entries
      ).toBe(3);

      expect(
        cache.getStatistics().evictions
      ).toBe(1);

      expect(
        cache.get(
          createIdentity({
            habitId: "habit-1",
          })
        )
      ).toBeNull();
    });

    it("evicts the least recently used entry", () => {
      const first = createIdentity({
        habitId: "habit-1",
      });

      const second = createIdentity({
        habitId: "habit-2",
      });

      const third = createIdentity({
        habitId: "habit-3",
      });

      const fourth = createIdentity({
        habitId: "habit-4",
      });

      store(first);
      store(second);
      store(third);

      cache.get(first);

      store(fourth);

      expect(cache.get(first)).not.toBeNull();

      expect(cache.get(second)).toBeNull();

      expect(cache.get(third)).not.toBeNull();

      expect(cache.get(fourth)).not.toBeNull();
    });

    it("enforces the total revision capacity", () => {
      cache = new ValidatedHabitRevisionCache({
        maxEntries: 10,
        maxRevisions: 2,
      });

      store(
        createIdentity({
          habitId: "habit-1",
        })
      );

      store(
        createIdentity({
          habitId: "habit-2",
        })
      );

      store(
        createIdentity({
          habitId: "habit-3",
        })
      );

      expect(
        cache.getStatistics().revisions
      ).toBe(2);

      expect(
        cache.getStatistics().entries
      ).toBe(2);

      expect(
        cache.getStatistics().evictions
      ).toBe(1);
    });

    it("rejects a history exceeding the total revision capacity", () => {
      cache = new ValidatedHabitRevisionCache({
        maxRevisions: 1,
      });

      const identity = createIdentity({
        version: 2,
        currentRevisionId: "revision-2",
      });

      const history = [
        createTestHabitRevision({
          id: "revision-1",
          revisionNumber: 1,
        }),
        ...createHistory(identity),
      ];

      expect(
        cache.set(
          identity,
          history,
          cache.beginWrite(identity)
        )
      ).toBe(false);

      expect(
        cache.getStatistics().entries
      ).toBe(0);
    });
  });

  describe("invalidation", () => {
    it("invalidates an individual habit", () => {
      const identity = createIdentity();

      store(identity);

      expect(
        cache.invalidateHabit(identity)
      ).toBe(true);

      expect(cache.get(identity)).toBeNull();
    });

    it("preserves unrelated cached habits", () => {
      const first = createIdentity();

      const second = createIdentity({
        habitId: "second-habit",
      });

      store(first);
      store(second);

      cache.invalidateHabit(first);

      expect(cache.get(first)).toBeNull();

      expect(cache.get(second)).not.toBeNull();
    });

    it("invalidates all habits belonging to a user", () => {
      const first = createIdentity();

      const second = createIdentity({
        habitId: "second-habit",
      });

      const otherUser = createIdentity({
        userId: "another-user",
      });

      store(first);
      store(second);
      store(otherUser);

      expect(
        cache.invalidateUser(TEST_USER_ID)
      ).toBe(2);

      expect(cache.get(first)).toBeNull();

      expect(cache.get(second)).toBeNull();

      expect(
        cache.get(otherUser)
      ).not.toBeNull();
    });

    it("clears all entries", () => {
      store();

      store(
        createIdentity({
          userId: "another-user",
        })
      );

      cache.clear();

      expect(
        cache.getStatistics().entries
      ).toBe(0);

      expect(
        cache.getStatistics().revisions
      ).toBe(0);
    });
  });

  describe("write token safety", () => {
    it("rejects tokens issued before habit invalidation", () => {
      const identity = createIdentity();

      const token = cache.beginWrite(identity);

      cache.invalidateHabit(identity);

      expect(
        cache.set(
          identity,
          createHistory(identity),
          token
        )
      ).toBe(false);
    });

    it("rejects tokens issued before user invalidation", () => {
      const identity = createIdentity();

      const token = cache.beginWrite(identity);

      cache.invalidateUser(identity.userId);

      expect(
        cache.set(
          identity,
          createHistory(identity),
          token
        )
      ).toBe(false);
    });

    it("rejects tokens issued before clearing the cache", () => {
      const identity = createIdentity();

      const token = cache.beginWrite(identity);

      cache.clear();

      expect(
        cache.set(
          identity,
          createHistory(identity),
          token
        )
      ).toBe(false);
    });

    it("accepts fresh tokens after invalidation", () => {
      const identity = createIdentity();

      cache.invalidateHabit(identity);

      expect(store(identity)).toBe(true);
    });

    it("rejects tokens belonging to another habit", () => {
      const identity = createIdentity();

      const token = cache.beginWrite(
        createIdentity({
          habitId: "another-habit",
        })
      );

      expect(
        cache.set(
          identity,
          createHistory(identity),
          token
        )
      ).toBe(false);
    });

    it("rejects tokens belonging to another user", () => {
      const identity = createIdentity();

      const token = cache.beginWrite(
        createIdentity({
          userId: "another-user",
        })
      );

      expect(
        cache.set(
          identity,
          createHistory(identity),
          token
        )
      ).toBe(false);
    });

    it("rejects tokens issued by another cache instance", () => {
      const identity = createIdentity();

      const otherCache =
        new ValidatedHabitRevisionCache();

      const token =
        otherCache.beginWrite(identity);

      expect(
        cache.set(
          identity,
          createHistory(identity),
          token
        )
      ).toBe(false);
    });

    it("rejects manually reconstructed tokens", () => {
      const identity = createIdentity();

      const token = cache.beginWrite(identity);

      const forgedToken = {
        ...token,
      };

      expect(
        cache.set(
          identity,
          createHistory(identity),
          forgedToken
        )
      ).toBe(false);
    });

    it("freezes issued tokens", () => {
      expect(
        Object.isFrozen(
          cache.beginWrite(createIdentity())
        )
      ).toBe(true);
    });

    it("rejects outstanding tokens after a version mismatch", () => {
      const identity = createIdentity();

      store(identity);

      const token = cache.beginWrite(identity);

      cache.get(
        createIdentity({
          version: 2,
        })
      );

      expect(
        cache.set(
          identity,
          createHistory(identity),
          token
        )
      ).toBe(false);
    });
  });

  describe("request cancellation", () => {
    it("does not return cached data to an aborted request", () => {
      const identity = createIdentity();

      store(identity);

      const controller = new AbortController();

      controller.abort();

      expect(
        cache.get(
          identity,
          controller.signal
        )
      ).toBeNull();

      expect(cache.get(identity)).not.toBeNull();
    });

    it("rejects writes from aborted requests", () => {
      const identity = createIdentity();

      const controller = new AbortController();

      const token = cache.beginWrite(identity);

      controller.abort();

      expect(
        cache.set(
          identity,
          createHistory(identity),
          token,
          controller.signal
        )
      ).toBe(false);

      expect(
        cache.getStatistics().entries
      ).toBe(0);
    });

    it("accepts writes from active requests", () => {
      const identity = createIdentity();

      const controller = new AbortController();

      expect(
        cache.set(
          identity,
          createHistory(identity),
          cache.beginWrite(identity),
          controller.signal
        )
      ).toBe(true);
    });
  });

  describe("statistics", () => {
    it("tracks hits, misses and successful writes", () => {
      const identity = createIdentity();

      cache.get(identity);

      store(identity);

      cache.get(identity);
      cache.get(identity);

      expect(cache.getStatistics()).toMatchObject({
        entries: 1,
        revisions: 1,
        hits: 2,
        misses: 1,
        writes: 1,
      });
    });

    it("tracks rejected writes", () => {
      const identity = createIdentity();

      cache.set(
        identity,
        [],
        cache.beginWrite(identity)
      );

      expect(
        cache.getStatistics().rejectedWrites
      ).toBe(1);
    });

    it("tracks invalidation operations", () => {
      cache.invalidateHabit(createIdentity());

      cache.invalidateUser(TEST_USER_ID);

      cache.clear();

      expect(
        cache.getStatistics().invalidations
      ).toBe(3);
    });

    it("resets counters without clearing cached data", () => {
      const identity = createIdentity();

      store(identity);

      cache.get(identity);

      cache.resetStatistics();

      expect(cache.getStatistics()).toEqual({
        entries: 1,
        revisions: 1,
        hits: 0,
        misses: 0,
        writes: 0,
        evictions: 0,
        expirations: 0,
        invalidations: 0,
        rejectedWrites: 0,
      });
    });
  });
});