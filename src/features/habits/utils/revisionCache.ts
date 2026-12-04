import type { HabitRevision } from "@/types/habits";

/* =========================================================
   Default configuration
========================================================= */

export const DEFAULT_REVISION_CACHE_MAX_ENTRIES = 100;

export const DEFAULT_REVISION_CACHE_MAX_REVISIONS = 10_000;

export const DEFAULT_REVISION_CACHE_TTL_MS =
  5 * 60 * 1000;

/* =========================================================
   Public types
========================================================= */

export interface RevisionCacheOptions {
  maxEntries?: number;
  maxRevisions?: number;
  ttlMs?: number;
  now?: () => number;
}

export interface RevisionCacheIdentity {
  userId: string;
  habitId: string;
}

export interface RevisionCacheVersion
  extends RevisionCacheIdentity {
  version: number;
  currentRevisionId: string;
}

export interface RevisionCacheWriteToken {
  readonly userId: string;
  readonly habitId: string;
  readonly generation: number;
}

export interface RevisionCacheStatistics {
  entries: number;
  revisions: number;
  hits: number;
  misses: number;
  writes: number;
  evictions: number;
  expirations: number;
  invalidations: number;
  rejectedWrites: number;
}

/* =========================================================
   Internal types
========================================================= */

interface RevisionCacheEntry {
  identity: RevisionCacheVersion;
  revisions: HabitRevision[];
  expiresAt: number;
}

/* =========================================================
   Configuration validation
========================================================= */

function assertPositiveSafeInteger(
  value: number,
  name: string
): void {
  if (
    !Number.isSafeInteger(value) ||
    value <= 0
  ) {
    throw new Error(
      `${name} must be a positive safe integer.`
    );
  }
}

/* =========================================================
   Cache identity
========================================================= */

function assertValidIdentity(
  identity: RevisionCacheIdentity
): void {
  if (
    typeof identity.userId !== "string" ||
    identity.userId.trim().length === 0
  ) {
    throw new Error(
      "A valid user ID is required."
    );
  }

  if (
    typeof identity.habitId !== "string" ||
    identity.habitId.trim().length === 0
  ) {
    throw new Error(
      "A valid habit ID is required."
    );
  }
}

function assertValidVersion(
  identity: RevisionCacheVersion
): void {
  assertValidIdentity(identity);

  assertPositiveSafeInteger(
    identity.version,
    "Habit version"
  );

  if (
    typeof identity.currentRevisionId !==
      "string" ||
    identity.currentRevisionId.trim().length ===
      0
  ) {
    throw new Error(
      "A valid current revision ID is required."
    );
  }
}

function createCacheKey(
  identity: RevisionCacheIdentity
): string {
  return JSON.stringify([
    identity.userId,
    identity.habitId,
  ]);
}

function matchesVersion(
  first: RevisionCacheVersion,
  second: RevisionCacheVersion
): boolean {
  return (
    first.userId === second.userId &&
    first.habitId === second.habitId &&
    first.version === second.version &&
    first.currentRevisionId ===
      second.currentRevisionId
  );
}

/* =========================================================
   Defensive copying
========================================================= */

function cloneRevisionHistory(
  revisions: readonly HabitRevision[]
): HabitRevision[] {
  return structuredClone([...revisions]);
}

/* =========================================================
   Basic revision ownership safeguards

   Complete revision validation remains the responsibility
   of the existing revision service.

   The cache independently rejects histories that do not
   belong to the requested user and habit.
========================================================= */

function belongsToIdentity(
  identity: RevisionCacheVersion,
  revisions: readonly HabitRevision[]
): boolean {
  if (revisions.length === 0) {
    return false;
  }

  let containsCurrentRevision = false;

  for (const revision of revisions) {
    if (
      revision.userId !== identity.userId ||
      revision.habitId !== identity.habitId
    ) {
      return false;
    }

    if (
      revision.id === identity.currentRevisionId
    ) {
      containsCurrentRevision = true;
    }
  }

  return containsCurrentRevision;
}

/* =========================================================
   Validated revision cache
========================================================= */

export class ValidatedHabitRevisionCache {
  private readonly entries =
    new Map<string, RevisionCacheEntry>();

  private readonly maxEntries: number;

  private readonly maxRevisions: number;

  private readonly ttlMs: number;

  private readonly now: () => number;

  private revisionCount = 0;

  /*
   * A global generation counter conservatively invalidates
   * outstanding write tokens after explicit invalidation.
   *
   * This avoids retaining an unbounded collection of
   * per-habit generation records.
   */

  private generation = 0;

  private readonly issuedTokens =
    new WeakSet<RevisionCacheWriteToken>();

  private hits = 0;

  private misses = 0;

  private writes = 0;

  private evictions = 0;

  private expirations = 0;

  private invalidations = 0;

  private rejectedWrites = 0;

  constructor(
    options: RevisionCacheOptions = {}
  ) {
    this.maxEntries =
      options.maxEntries ??
      DEFAULT_REVISION_CACHE_MAX_ENTRIES;

    this.maxRevisions =
      options.maxRevisions ??
      DEFAULT_REVISION_CACHE_MAX_REVISIONS;

    this.ttlMs =
      options.ttlMs ??
      DEFAULT_REVISION_CACHE_TTL_MS;

    this.now = options.now ?? Date.now;

    assertPositiveSafeInteger(
      this.maxEntries,
      "Maximum cache entries"
    );

    assertPositiveSafeInteger(
      this.maxRevisions,
      "Maximum cached revisions"
    );

    assertPositiveSafeInteger(
      this.ttlMs,
      "Cache expiration"
    );
  }

  /* =======================================================
     Internal entry removal
  ======================================================= */

  private removeEntry(
    key: string
  ): boolean {
    const entry = this.entries.get(key);

    if (!entry) {
      return false;
    }

    this.entries.delete(key);

    this.revisionCount -=
      entry.revisions.length;

    return true;
  }

  /* =======================================================
     Generation management
  ======================================================= */

  private advanceGeneration(): void {
    if (
      this.generation >=
      Number.MAX_SAFE_INTEGER
    ) {
      throw new Error(
        "Revision cache generation exceeds the supported range."
      );
    }

    this.generation += 1;
  }

  /* =======================================================
     Expiration
  ======================================================= */

  private removeExpiredEntries(
    currentTime: number
  ): number {
    let removed = 0;

    for (const [key, entry] of this.entries) {
      if (
        entry.expiresAt <= currentTime
      ) {
        if (this.removeEntry(key)) {
          removed += 1;
        }
      }
    }

    this.expirations += removed;

    return removed;
  }

  pruneExpired(): number {
    return this.removeExpiredEntries(
      this.now()
    );
  }

  /* =======================================================
     Least recently used eviction
  ======================================================= */

  private enforceCapacity(): void {
    while (
      this.entries.size > this.maxEntries ||
      this.revisionCount > this.maxRevisions
    ) {
      const oldest =
        this.entries.keys().next();

      if (oldest.done) {
        break;
      }

      if (
        this.removeEntry(oldest.value)
      ) {
        this.evictions += 1;
      }
    }
  }

  /* =======================================================
     Begin a potential cache write

     The token must be captured before asynchronous
     revision retrieval begins.
  ======================================================= */

  beginWrite(
    identity: RevisionCacheIdentity
  ): RevisionCacheWriteToken {
    assertValidIdentity(identity);

    const token = Object.freeze({
      userId: identity.userId,
      habitId: identity.habitId,
      generation: this.generation,
    });

    this.issuedTokens.add(token);

    return token;
  }

  /* =======================================================
     Retrieve a version-matched history

     The caller must obtain the identity from a fresh,
     authoritative habit read before using this method.

     Expiration alone does not establish freshness.
  ======================================================= */

  get(
    identity: RevisionCacheVersion,
    signal?: AbortSignal
  ): HabitRevision[] | null {
    assertValidVersion(identity);

    if (signal?.aborted) {
      return null;
    }

    const key = createCacheKey(identity);

    const entry = this.entries.get(key);

    if (!entry) {
      this.misses += 1;

      return null;
    }

    if (
      entry.expiresAt <= this.now()
    ) {
      this.removeEntry(key);

      this.expirations += 1;

      this.misses += 1;

      return null;
    }

    if (
      !matchesVersion(
        entry.identity,
        identity
      )
    ) {
      this.removeEntry(key);

      this.advanceGeneration();

      this.misses += 1;

      return null;
    }

    const revisions = cloneRevisionHistory(
      entry.revisions
    );

    /*
     * Moving the entry to the end of the Map marks it
     * as the most recently used entry.
     *
     * Access does not extend its expiration.
     */

    this.entries.delete(key);

    this.entries.set(key, entry);

    this.hits += 1;

    return revisions;
  }

  /* =======================================================
     Store a successfully validated history

     Returns false when the write is rejected.

     The cache must only receive histories that have
     already passed complete revision validation.
  ======================================================= */

  set(
    identity: RevisionCacheVersion,
    revisions: readonly HabitRevision[],
    token: RevisionCacheWriteToken,
    signal?: AbortSignal
  ): boolean {
    assertValidVersion(identity);

    if (signal?.aborted) {
      this.rejectedWrites += 1;

      return false;
    }

    if (
      !this.issuedTokens.has(token) ||
      token.userId !== identity.userId ||
      token.habitId !== identity.habitId ||
      token.generation !== this.generation
    ) {
      this.rejectedWrites += 1;

      return false;
    }

    if (
      revisions.length >
      this.maxRevisions
    ) {
      this.rejectedWrites += 1;

      return false;
    }

    if (
      !belongsToIdentity(
        identity,
        revisions
      )
    ) {
      this.rejectedWrites += 1;

      return false;
    }

    const currentTime = this.now();

    this.removeExpiredEntries(currentTime);

    const key = createCacheKey(identity);

    const existing = this.entries.get(key);

    /*
     * An older asynchronous request must not replace
     * an already cached newer habit version.
     */

    if (
      existing &&
      existing.identity.version >
        identity.version
    ) {
      this.rejectedWrites += 1;

      return false;
    }

    /*
     * Equal versions with different revision identities
     * represent a consistency conflict.
     *
     * Reject the write and remove the conflicting entry.
     */

    if (
      existing &&
      existing.identity.version ===
        identity.version &&
      existing.identity.currentRevisionId !==
        identity.currentRevisionId
    ) {
      this.removeEntry(key);

      this.advanceGeneration();

      this.rejectedWrites += 1;

      return false;
    }

    const copiedRevisions =
      cloneRevisionHistory(revisions);

    const entry: RevisionCacheEntry = {
      identity: {
        userId: identity.userId,
        habitId: identity.habitId,
        version: identity.version,
        currentRevisionId:
          identity.currentRevisionId,
      },

      revisions: copiedRevisions,

      expiresAt:
        currentTime + this.ttlMs,
    };

    this.removeEntry(key);

    this.entries.set(key, entry);

    this.revisionCount +=
      copiedRevisions.length;

    this.writes += 1;

    this.enforceCapacity();

    return this.entries.has(key);
  }

  /* =======================================================
     Invalidate an individual habit

     Advance the generation even when the entry does not
     exist, preventing outstanding requests from writing
     previously retrieved data into the cache.
  ======================================================= */

  invalidateHabit(
    identity: RevisionCacheIdentity
  ): boolean {
    assertValidIdentity(identity);

    this.advanceGeneration();

    this.invalidations += 1;

    return this.removeEntry(
      createCacheKey(identity)
    );
  }

  /* =======================================================
     Invalidate all entries belonging to a user
  ======================================================= */

  invalidateUser(
    userId: string
  ): number {
    if (
      typeof userId !== "string" ||
      userId.trim().length === 0
    ) {
      throw new Error(
        "A valid user ID is required."
      );
    }

    this.advanceGeneration();

    this.invalidations += 1;

    let removed = 0;

    for (const [key, entry] of this.entries) {
      if (
        entry.identity.userId === userId
      ) {
        if (this.removeEntry(key)) {
          removed += 1;
        }
      }
    }

    return removed;
  }

  /* =======================================================
     Clear all cached histories

     Intended for authentication changes, logout and
     explicit session cleanup.
  ======================================================= */

  clear(): void {
    this.advanceGeneration();

    this.entries.clear();

    this.revisionCount = 0;

    this.invalidations += 1;
  }

  /* =======================================================
     Cache statistics
  ======================================================= */

  getStatistics(): RevisionCacheStatistics {
    this.pruneExpired();

    return {
      entries: this.entries.size,
      revisions: this.revisionCount,
      hits: this.hits,
      misses: this.misses,
      writes: this.writes,
      evictions: this.evictions,
      expirations: this.expirations,
      invalidations: this.invalidations,
      rejectedWrites: this.rejectedWrites,
    };
  }

  resetStatistics(): void {
    this.hits = 0;

    this.misses = 0;

    this.writes = 0;

    this.evictions = 0;

    this.expirations = 0;

    this.invalidations = 0;

    this.rejectedWrites = 0;
  }
}