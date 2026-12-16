import {
  describe,
  expect,
  it,
} from "vitest";

import {
  assertGrowthPracticeSessionFilter,
  buildGrowthPracticeSessionsSnapshot,
  buildGrowthPracticeSessionRevisionSnapshot,
  assertGrowthPracticeSessionRevisionConsistency,
  buildGrowthPracticeTimerSnapshot,
} from "./practiceSnapshot";

import type {
  GrowthPracticeSessionFilter,
} from "./practiceSnapshot";

const USER = "user-001";
const SESSION = "session-001";

const STARTED = "2026-12-16T10:00:00.000Z";
const ENDED = "2026-12-16T11:00:00.000Z";
const CREATED = "2026-12-16T12:00:00.000Z";
const LATER = "2026-12-16T13:00:00.000Z";
const LATEST = "2026-12-16T14:00:00.000Z";

const INTEGRITY_ERROR = expect.objectContaining({
  code: "INTEGRITY_ERROR",
});

function metadata(id: string) {
  return {
    id,
    userId: USER,
    schemaVersion: 1,
    version: 1,
    createdAt: CREATED,
    updatedAt: CREATED,
  };
}

function snapshot(
  changes: Record<string, unknown> = {},
) {
  return {
    title: "Guitar practice",
    tagIds: [],
    skillIds: [],
    source: "manual",
    startedAt: STARTED,
    endedAt: ENDED,
    durationMs: 3600000,
    status: "recorded",
    ...changes,
  };
}

function session(
  id = SESSION,
  changes: Record<string, unknown> = {},
) {
  return {
    id,
    data: {
      ...metadata(id),
      ...snapshot(),
      currentRevisionId: "revision-001",
      revisionNumber: 1,
      ...changes,
    },
  };
}

function revision(
  id = "revision-001",
  changes: Record<string, unknown> = {},
) {
  return {
    id,
    data: {
      id,
      userId: USER,
      schemaVersion: 1,
      entityType: "practice-session",
      entityId: SESSION,
      operationId: `operation-${id}`,
      recordedAt: CREATED,
      revisionNumber: 1,
      action: "created",
      snapshot: snapshot(),
      ...changes,
    },
  };
}

function corrected(
  changes: Record<string, unknown> = {},
) {
  return revision("revision-002", {
    revisionNumber: 2,
    previousRevisionId: "revision-001",
    recordedAt: LATER,
    action: "corrected",
    snapshot: snapshot({
      title: "Fingerstyle practice",
    }),
    ...changes,
  });
}

function voided(
  changes: Record<string, unknown> = {},
) {
  return revision("revision-002", {
    revisionNumber: 2,
    previousRevisionId: "revision-001",
    recordedAt: LATER,
    action: "voided",
    snapshot: snapshot({
      status: "voided",
    }),
    ...changes,
  });
}

function restored(
  changes: Record<string, unknown> = {},
) {
  return revision("revision-003", {
    revisionNumber: 3,
    previousRevisionId: "revision-002",
    recordedAt: LATEST,
    action: "restored",
    snapshot: snapshot(),
    ...changes,
  });
}

function timer(
  changes: Record<string, unknown> = {},
) {
  return {
    id: "current",
    data: {
      ...metadata("current"),
      timerId: "timer-001",
      title: "Guitar practice",
      tagIds: [],
      skillIds: [],
      startedAt: CREATED,
      status: "running",
      runningSince: CREATED,
      accumulatedDurationMs: 0,
      ...changes,
    },
  };
}

function history(
  documents = [revision()],
) {
  return buildGrowthPracticeSessionRevisionSnapshot(
    USER,
    SESSION,
    documents,
  );
}

function currentSession(
  changes: Record<string, unknown> = {},
) {
  return buildGrowthPracticeSessionsSnapshot(
    USER,
    [session(SESSION, changes)],
  )[0];
}

/* =========================================================
   Session filters
========================================================= */

describe("Practice session filters", () => {
  it.each([
    "all",
    "recorded",
    "voided",
  ] as const)("accepts %s", (filter) => {
    expect(() =>
      assertGrowthPracticeSessionFilter(filter),
    ).not.toThrow();
  });

  it.each([
    "",
    "active",
    "archived",
    "completed",
    "unknown",
    null,
    undefined,
    1,
    {},
  ])("rejects invalid filter %j", (filter) => {
    expect(() =>
      assertGrowthPracticeSessionFilter(
        filter as GrowthPracticeSessionFilter,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "VALIDATION_FAILED",
      }),
    );
  });
});

/* =========================================================
   Current session snapshots
========================================================= */

describe("Practice session snapshots", () => {
  it("returns an empty collection", () => {
    expect(
      buildGrowthPracticeSessionsSnapshot(USER, []),
    ).toEqual([]);
  });

  it("returns a valid manual session", () => {
    expect(currentSession()).toEqual(
      session().data,
    );
  });

  it("returns timer-generated practice", () => {
    expect(currentSession({
      source: "timer",
      timerId: "timer-001",
      durationMs: 1800000,
    })).toMatchObject({
      source: "timer",
      timerId: "timer-001",
      durationMs: 1800000,
    });
  });

  it("preserves optional session fields", () => {
    const changes = {
      organization: {
        kind: "category",
        id: "category-001",
      },
      tagIds: ["tag-001"],
      skillIds: ["skill-001"],
      learningItemId: "learning-001",
      notes: "Practice notes",
      reflection: "Improved accuracy",
    };

    expect(currentSession(changes))
      .toMatchObject(changes);
  });

  it("sorts by newest start time", () => {
    const result =
      buildGrowthPracticeSessionsSnapshot(USER, [
        session("older"),
        session("newer", {
          startedAt: ENDED,
          endedAt: CREATED,
        }),
      ]);

    expect(result.map((entry) => entry.id))
      .toEqual(["newer", "older"]);
  });

  it("breaks start-time ties using end time", () => {
    const result =
      buildGrowthPracticeSessionsSnapshot(USER, [
        session("shorter", {
          durationMs: 1800000,
          endedAt: "2026-12-16T10:30:00.000Z",
        }),
        session("longer"),
      ]);

    expect(result.map((entry) => entry.id))
      .toEqual(["longer", "shorter"]);
  });

  it("breaks interval ties using creation time", () => {
    const result =
      buildGrowthPracticeSessionsSnapshot(USER, [
        session("older"),
        session("newer", {
          createdAt: LATER,
          updatedAt: LATER,
        }),
      ]);

    expect(result.map((entry) => entry.id))
      .toEqual(["newer", "older"]);
  });

  it("breaks remaining ties using descending identifiers", () => {
    const result =
      buildGrowthPracticeSessionsSnapshot(USER, [
        session("session-a"),
        session("session-c"),
        session("session-b"),
      ]);

    expect(result.map((entry) => entry.id))
      .toEqual([
        "session-c",
        "session-b",
        "session-a",
      ]);
  });

  it.each([
    ["all", ["voided", "recorded"]],
    ["recorded", ["recorded"]],
    ["voided", ["voided"]],
  ] as const)(
    "applies the %s status filter",
    (filter, expected) => {
      const result =
        buildGrowthPracticeSessionsSnapshot(
          USER,
          [
            session("recorded"),
            session("voided", {
              status: "voided",
            }),
          ],
          filter,
        );

      expect(result.map((entry) => entry.id))
        .toEqual(expected);
    },
  );

  it("validates documents before filtering", () => {
    expect(() =>
      buildGrowthPracticeSessionsSnapshot(
        USER,
        [
          session("recorded"),
          session("voided", {
            status: "voided",
            userId: "foreign-user",
          }),
        ],
        "recorded",
      ),
    ).toThrow(INTEGRITY_ERROR);
  });

  it("rejects duplicate documents", () => {
    expect(() =>
      buildGrowthPracticeSessionsSnapshot(
        USER,
        [session(), session()],
      ),
    ).toThrow(INTEGRITY_ERROR);
  });

  it.each([
    { id: "different-id" },
    { userId: "foreign-user" },
    { schemaVersion: 0 },
    { version: 0 },
    { updatedAt: STARTED },
    { title: "" },
    { durationMs: 0 },
    { durationMs: -1 },
    { durationMs: 1.5 },
    { durationMs: 3600001 },
    { endedAt: STARTED },
    { startedAt: ENDED },
    { endedAt: LATER },
    { source: "timer" },
    { timerId: "timer-001" },
    { source: "unknown" },
    { status: "archived" },
    { currentRevisionId: "" },
    { revisionNumber: 0 },
    { revisionNumber: 1.5 },
    { tagIds: ["tag-001", "tag-001"] },
    { skillIds: ["skill-001", "skill-001"] },
    { organization: { kind: "unknown", id: "org" } },
    { organization: { kind: "domain", id: "" } },
    { unexpectedField: true },
  ])("rejects invalid session %j", (changes) => {
    expect(() =>
      currentSession(changes),
    ).toThrow(INTEGRITY_ERROR);
  });

  it("does not mutate source documents", () => {
    const documents = [
      session("session-a"),
      session("session-b"),
    ];

    const before = structuredClone(documents);

    buildGrowthPracticeSessionsSnapshot(
      USER,
      documents,
    );

    expect(documents).toEqual(before);
  });
});

/* =========================================================
   Immutable revision history
========================================================= */

describe("Practice session revision snapshots", () => {
  it("returns an empty history", () => {
    expect(history([])).toEqual([]);
  });

  it("accepts an initial creation revision", () => {
    expect(history()).toEqual([revision().data]);
  });

  it("returns revisions newest first", () => {
    expect(
      history([revision(), corrected()])
        .map((entry) => entry.id),
    ).toEqual([
      "revision-002",
      "revision-001",
    ]);
  });

  it("accepts unordered revision documents", () => {
    expect(
      history([restored(), revision(), voided()])
        .map((entry) => entry.action),
    ).toEqual([
      "restored",
      "voided",
      "created",
    ]);
  });

  it("allows revisions recorded at the same timestamp", () => {
    expect(history([
      revision(),
      corrected({ recordedAt: CREATED }),
    ])).toHaveLength(2);
  });

  it("accepts correction reasons", () => {
    expect(history([
      revision(),
      corrected({ reason: "Corrected title" }),
    ])[0].reason).toBe("Corrected title");
  });

  it.each([
    { title: "Fingerstyle practice" },
    { tagIds: ["tag-001"] },
    { skillIds: ["skill-001"] },
    { organization: { kind: "domain", id: "org-001" } },
    { organization: { kind: "category", id: "org-001" } },
    { organization: { kind: "subcategory", id: "org-001" } },
    { learningItemId: "learning-001" },
    { notes: "New notes" },
    { reflection: "New reflection" },
    { durationMs: 1800000 },
    {
      startedAt: "2026-12-16T09:00:00.000Z",
    },
    {
      endedAt: "2026-12-16T11:30:00.000Z",
    },
  ])("accepts correction of %j", (changes) => {
    expect(history([
      revision(),
      corrected({
        snapshot: snapshot(changes),
      }),
    ])).toHaveLength(2);
  });

  it("accepts removal of optional fields", () => {
    expect(history([
      revision("revision-001", {
        snapshot: snapshot({
          notes: "Old notes",
          reflection: "Old reflection",
          organization: {
            kind: "domain",
            id: "org-001",
          },
          learningItemId: "learning-001",
        }),
      }),
      corrected({
        snapshot: snapshot(),
      }),
    ])).toHaveLength(2);
  });

  it.each([
    { kind: "category", id: "org-001" },
    { kind: "domain", id: "org-002" },
  ])("accepts changed organization %j", (organization) => {
    expect(history([
      revision("revision-001", {
        snapshot: snapshot({
          organization: {
            kind: "domain",
            id: "org-001",
          },
        }),
      }),
      corrected({
        snapshot: snapshot({ organization }),
      }),
    ])).toHaveLength(2);
  });

  it("rejects an unchanged correction", () => {
    expect(() => history([
      revision(),
      corrected({
        snapshot: snapshot(),
      }),
    ])).toThrow(INTEGRITY_ERROR);
  });

  it("compares organization references by value", () => {
    const organization = {
      kind: "domain",
      id: "org-001",
    };

    expect(() => history([
      revision("revision-001", {
        snapshot: snapshot({
          organization: { ...organization },
        }),
      }),
      corrected({
        snapshot: snapshot({
          organization: { ...organization },
        }),
      }),
    ])).toThrow(INTEGRITY_ERROR);
  });

  it("compares association arrays by value", () => {
    expect(() => history([
      revision("revision-001", {
        snapshot: snapshot({
          tagIds: ["tag-001"],
          skillIds: ["skill-001"],
        }),
      }),
      corrected({
        snapshot: snapshot({
          tagIds: ["tag-001"],
          skillIds: ["skill-001"],
        }),
      }),
    ])).toThrow(INTEGRITY_ERROR);
  });

  it("rejects changing manual provenance to timer", () => {
    expect(() => history([
      revision(),
      corrected({
        snapshot: snapshot({
          source: "timer",
          timerId: "timer-001",
        }),
      }),
    ])).toThrow(INTEGRITY_ERROR);
  });

  it("rejects changing timer provenance to manual", () => {
    expect(() => history([
      revision("revision-001", {
        snapshot: snapshot({
          source: "timer",
          timerId: "timer-001",
        }),
      }),
      corrected(),
    ])).toThrow(INTEGRITY_ERROR);
  });

  it("rejects changing the original timer identity", () => {
    expect(() => history([
      revision("revision-001", {
        snapshot: snapshot({
          source: "timer",
          timerId: "timer-001",
        }),
      }),
      corrected({
        snapshot: snapshot({
          source: "timer",
          timerId: "timer-002",
        }),
      }),
    ])).toThrow(INTEGRITY_ERROR);
  });

  it("allows timer session corrections preserving provenance", () => {
    expect(history([
      revision("revision-001", {
        snapshot: snapshot({
          source: "timer",
          timerId: "timer-001",
        }),
      }),
      corrected({
        snapshot: snapshot({
          source: "timer",
          timerId: "timer-001",
          durationMs: 1800000,
        }),
      }),
    ])).toHaveLength(2);
  });

  it("accepts a void followed by restoration", () => {
    expect(history([
      revision(),
      voided(),
      restored(),
    ]).map((entry) => entry.snapshot.status))
      .toEqual([
        "recorded",
        "voided",
        "recorded",
      ]);
  });

  it("rejects restoration without a preceding void", () => {
    expect(() => history([
      revision(),
      corrected({
        action: "restored",
        snapshot: snapshot(),
      }),
    ])).toThrow(INTEGRITY_ERROR);
  });

  it("rejects correcting a voided session", () => {
    expect(() => history([
      revision(),
      voided(),
      restored({
        action: "corrected",
        snapshot: snapshot({
          title: "Changed title",
        }),
      }),
    ])).toThrow(INTEGRITY_ERROR);
  });

  it("rejects voiding an already voided session", () => {
    expect(() => history([
      revision(),
      voided(),
      restored({
        action: "voided",
        snapshot: snapshot({
          status: "voided",
        }),
      }),
    ])).toThrow(INTEGRITY_ERROR);
  });

  it.each([
    { title: "Changed title" },
    { notes: "Changed notes" },
    { reflection: "Changed reflection" },
    { durationMs: 1800000 },
    { tagIds: ["tag-001"] },
    { skillIds: ["skill-001"] },
    { learningItemId: "learning-001" },
    { organization: { kind: "domain", id: "org-001" } },
  ])("rejects lifecycle field changes %j", (changes) => {
    expect(() => history([
      revision(),
      voided({
        snapshot: snapshot({
          status: "voided",
          ...changes,
        }),
      }),
    ])).toThrow(INTEGRITY_ERROR);

    expect(() => history([
      revision(),
      voided(),
      restored({
        snapshot: snapshot(changes),
      }),
    ])).toThrow(INTEGRITY_ERROR);
  });

  it("rejects duplicate revision identifiers", () => {
    expect(() =>
      history([revision(), revision()]),
    ).toThrow(INTEGRITY_ERROR);
  });

  it("rejects a missing initial revision", () => {
    expect(() =>
      history([corrected()]),
    ).toThrow(INTEGRITY_ERROR);
  });

  it("rejects missing intermediate revisions", () => {
    expect(() =>
      history([revision(), restored()]),
    ).toThrow(INTEGRITY_ERROR);
  });

  it("rejects repeated revision numbers", () => {
    expect(() => history([
      revision(),
      revision("another-revision"),
    ])).toThrow(INTEGRITY_ERROR);
  });

  it.each([
    { id: "wrong-id" },
    { userId: "foreign-user" },
    { entityId: "foreign-session" },
    { entityType: "skill-assessment" },
    { operationId: "" },
    { schemaVersion: 0 },
    { revisionNumber: 0 },
    { revisionNumber: 2 },
    { previousRevisionId: "unexpected" },
    { recordedAt: "invalid-timestamp" },
    { action: "unknown" },
    { snapshot: snapshot({ durationMs: 0 }) },
    { snapshot: snapshot({ status: "voided" }) },
    { unexpectedField: true },
  ])("rejects invalid initial revision %j", (changes) => {
    expect(() => history([
      revision("revision-001", changes),
    ])).toThrow(INTEGRITY_ERROR);
  });

  it.each([
    { previousRevisionId: "wrong-revision" },
    { recordedAt: ENDED },
    { revisionNumber: 3 },
    { action: "created" },
    { entityId: "foreign-session" },
    { userId: "foreign-user" },
    { snapshot: snapshot({ status: "voided" }) },
  ])("rejects invalid subsequent revision %j", (changes) => {
    expect(() => history([
      revision(),
      corrected(changes),
    ])).toThrow(INTEGRITY_ERROR);
  });

  it("does not mutate revision documents", () => {
    const documents = [
      corrected(),
      revision(),
    ];

    const before = structuredClone(documents);

    history(documents);

    expect(documents).toEqual(before);
  });
});

/* =========================================================
   Current projection consistency
========================================================= */

describe("Practice session revision consistency", () => {
  it("accepts a matching initial revision", () => {
    expect(() =>
      assertGrowthPracticeSessionRevisionConsistency(
        currentSession(),
        history(),
      ),
    ).not.toThrow();
  });

  it("accepts a matching corrected projection", () => {
    expect(() =>
      assertGrowthPracticeSessionRevisionConsistency(
        currentSession({
          title: "Fingerstyle practice",
          currentRevisionId: "revision-002",
          revisionNumber: 2,
          version: 2,
          updatedAt: LATER,
        }),
        history([revision(), corrected()]),
      ),
    ).not.toThrow();
  });

  it("accepts a matching voided projection", () => {
    expect(() =>
      assertGrowthPracticeSessionRevisionConsistency(
        currentSession({
          status: "voided",
          currentRevisionId: "revision-002",
          revisionNumber: 2,
          version: 2,
          updatedAt: LATER,
        }),
        history([revision(), voided()]),
      ),
    ).not.toThrow();
  });

  it("accepts a matching restored projection", () => {
    expect(() =>
      assertGrowthPracticeSessionRevisionConsistency(
        currentSession({
          currentRevisionId: "revision-003",
          revisionNumber: 3,
          version: 3,
          updatedAt: LATEST,
        }),
        history([revision(), voided(), restored()]),
      ),
    ).not.toThrow();
  });

  it("rejects an empty revision history", () => {
    expect(() =>
      assertGrowthPracticeSessionRevisionConsistency(
        currentSession(),
        [],
      ),
    ).toThrow(INTEGRITY_ERROR);
  });

  it.each([
    { currentRevisionId: "wrong-revision" },
    { revisionNumber: 2 },
    { updatedAt: LATER },
    { title: "Different title" },
    { notes: "Different notes" },
    { reflection: "Different reflection" },
    { tagIds: ["tag-001"] },
    { skillIds: ["skill-001"] },
    { organization: { kind: "domain", id: "org-001" } },
    { learningItemId: "learning-001" },
    { durationMs: 1800000 },
    { startedAt: "2026-12-16T09:00:00.000Z" },
    { endedAt: "2026-12-16T11:30:00.000Z" },
    { source: "timer", timerId: "timer-001" },
    { status: "voided" },
  ])("rejects inconsistent projection %j", (changes) => {
    expect(() =>
      assertGrowthPracticeSessionRevisionConsistency(
        currentSession(changes),
        history(),
      ),
    ).toThrow(INTEGRITY_ERROR);
  });

  it("accepts matching organization references", () => {
    const organization = {
      kind: "category",
      id: "org-001",
    };

    expect(() =>
      assertGrowthPracticeSessionRevisionConsistency(
        currentSession({
          organization: { ...organization },
        }),
        history([
          revision("revision-001", {
            snapshot: snapshot({
              organization: { ...organization },
            }),
          }),
        ]),
      ),
    ).not.toThrow();
  });

  it.each([
    { kind: "domain", id: "org-001" },
    { kind: "category", id: "org-002" },
    undefined,
  ])("rejects mismatched organization %j", (organization) => {
    expect(() =>
      assertGrowthPracticeSessionRevisionConsistency(
        currentSession({ organization }),
        history([
          revision("revision-001", {
            snapshot: snapshot({
              organization: {
                kind: "category",
                id: "org-001",
              },
            }),
          }),
        ]),
      ),
    ).toThrow(INTEGRITY_ERROR);
  });

  it("rejects a creation revision recorded after creation", () => {
    expect(() =>
      assertGrowthPracticeSessionRevisionConsistency(
        currentSession({
          updatedAt: LATER,
        }),
        history([
          revision("revision-001", {
            recordedAt: LATER,
          }),
        ]),
      ),
    ).toThrow(INTEGRITY_ERROR);
  });

  it("rejects incomplete history with a matching latest pointer", () => {
    const revisions = history([
      revision(),
      corrected(),
    ]);

    expect(() =>
      assertGrowthPracticeSessionRevisionConsistency(
        currentSession({
          title: "Fingerstyle practice",
          currentRevisionId: "revision-002",
          revisionNumber: 2,
          version: 2,
          updatedAt: LATER,
        }),
        [revisions[0]],
      ),
    ).toThrow(INTEGRITY_ERROR);
  });

  it("rejects foreign revision metadata", () => {
    const revisions = history().map((entry) => ({
      ...entry,
      userId: "foreign-user",
    }));

    expect(() =>
      assertGrowthPracticeSessionRevisionConsistency(
        currentSession(),
        revisions,
      ),
    ).toThrow(INTEGRITY_ERROR);
  });

  it("rejects reversed revision ordering", () => {
    const revisions = history([
      revision(),
      corrected(),
    ]).reverse();

    expect(() =>
      assertGrowthPracticeSessionRevisionConsistency(
        currentSession({
          title: "Fingerstyle practice",
          currentRevisionId: "revision-002",
          revisionNumber: 2,
          version: 2,
          updatedAt: LATER,
        }),
        revisions,
      ),
    ).toThrow(INTEGRITY_ERROR);
  });
});

/* =========================================================
   Singleton timer snapshots
========================================================= */

describe("Practice timer snapshots", () => {
  it("returns undefined when no timer exists", () => {
    expect(
      buildGrowthPracticeTimerSnapshot(
        USER,
        undefined,
      ),
    ).toBeUndefined();
  });

  it("returns a running timer", () => {
    expect(
      buildGrowthPracticeTimerSnapshot(USER, timer()),
    ).toEqual(timer().data);
  });

  it("returns a paused timer", () => {
    const document = timer({
      status: "paused",
      runningSince: undefined,
      accumulatedDurationMs: 1800000,
      updatedAt: LATER,
      version: 2,
    });

    expect(
      buildGrowthPracticeTimerSnapshot(
        USER,
        document,
      ),
    ).toMatchObject({
      status: "paused",
      accumulatedDurationMs: 1800000,
      version: 2,
    });
  });

  it("accepts a paused timer with zero accumulated time", () => {
    expect(
      buildGrowthPracticeTimerSnapshot(
        USER,
        timer({
          status: "paused",
          runningSince: undefined,
        }),
      )?.accumulatedDurationMs,
    ).toBe(0);
  });

  it("returns a resumed timer", () => {
    expect(
      buildGrowthPracticeTimerSnapshot(
        USER,
        timer({
          updatedAt: LATEST,
          runningSince: LATER,
          accumulatedDurationMs: 1800000,
          version: 3,
        }),
      ),
    ).toMatchObject({
      status: "running",
      runningSince: LATER,
      accumulatedDurationMs: 1800000,
    });
  });

  it("preserves optional timer associations", () => {
    const changes = {
      organization: {
        kind: "subcategory",
        id: "org-001",
      },
      tagIds: ["tag-001"],
      skillIds: ["skill-001"],
      learningItemId: "learning-001",
    };

    expect(
      buildGrowthPracticeTimerSnapshot(
        USER,
        timer(changes),
      ),
    ).toMatchObject(changes);
  });

  it("rejects a non-singleton document path", () => {
    expect(() =>
      buildGrowthPracticeTimerSnapshot(USER, {
        ...timer(),
        id: "another-timer",
      }),
    ).toThrow(INTEGRITY_ERROR);
  });

  it.each([
    { id: "another-timer" },
    { userId: "foreign-user" },
    { schemaVersion: 0 },
    { version: 0 },
    { timerId: "" },
    { title: "" },
    { status: "finished" },
    { status: "paused" },
    { runningSince: undefined },
    { runningSince: STARTED },
    { runningSince: LATER },
    { startedAt: STARTED },
    { startedAt: LATER },
    { updatedAt: STARTED },
    { accumulatedDurationMs: -1 },
    { accumulatedDurationMs: 0.5 },
    { accumulatedDurationMs: 1 },
    {
      status: "paused",
      runningSince: undefined,
      accumulatedDurationMs: 1,
    },
    {
      updatedAt: LATER,
      runningSince: LATER,
      accumulatedDurationMs: 3600001,
    },
    { tagIds: ["tag-001", "tag-001"] },
    { skillIds: ["skill-001", "skill-001"] },
    { unexpectedField: true },
  ])("rejects invalid timer %j", (changes) => {
    expect(() =>
      buildGrowthPracticeTimerSnapshot(
        USER,
        timer(changes),
      ),
    ).toThrow(INTEGRITY_ERROR);
  });

  it("does not mutate the source timer", () => {
    const document = timer();
    const before = structuredClone(document);

    buildGrowthPracticeTimerSnapshot(
      USER,
      document,
    );

    expect(document).toEqual(before);
  });
});
