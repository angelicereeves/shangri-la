import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { COLLECTIONS } from "@/config/database";

import {
  RequestCancelledError,
} from "@/lib/utils/requestCancellation";

import type {
  GrowthPracticeSessionFilter,
} from "./practiceSnapshot";

const mocks = vi.hoisted(() => ({
  growthCollection: vi.fn(),
  growthDocument: vi.fn(),
  growthCurrentTimerDocument: vi.fn(),
  getDocsFromServer: vi.fn(),
  getDocFromServer: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
}));

vi.mock("@/lib/firebase/growthReferences", () => ({
  growthCollection: mocks.growthCollection,
  growthDocument: mocks.growthDocument,
  growthCurrentTimerDocument:
    mocks.growthCurrentTimerDocument,
}));

vi.mock("firebase/firestore", () => ({
  getDocsFromServer: mocks.getDocsFromServer,
  getDocFromServer: mocks.getDocFromServer,
  query: mocks.query,
  where: mocks.where,
}));

import {
  GROWTH_PRACTICE_DETAIL_MAX_ATTEMPTS,
  readGrowthPracticeSessions,
  readGrowthPracticeSession,
  readGrowthPracticeSessionRevisions,
  readGrowthPracticeSessionDetail,
  readGrowthPracticeTimer,
} from "./practiceReadService";

/* =========================================================
   Fixtures
========================================================= */

const USER = "user-001";
const SESSION = "session-001";

const STARTED = "2026-12-16T10:00:00.000Z";
const ENDED = "2026-12-16T11:00:00.000Z";
const CREATED = "2026-12-16T12:00:00.000Z";
const LATER = "2026-12-16T13:00:00.000Z";
const LATEST = "2026-12-16T14:00:00.000Z";

const INTEGRITY_ERROR = {
  code: "INTEGRITY_ERROR",
};

const VALIDATION_ERROR = {
  code: "VALIDATION_FAILED",
};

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

function activity(
  changes: Record<string, unknown> = {},
) {
  return {
    title: "Guitar practice",
    tagIds: [],
    skillIds: [],
    ...changes,
  };
}

function sessionFields(
  changes: Record<string, unknown> = {},
) {
  return {
    ...activity(),
    source: "manual",
    startedAt: STARTED,
    endedAt: ENDED,
    durationMs: 3600000,
    status: "recorded",
    ...changes,
  };
}

function sessionData(
  id = SESSION,
  changes: Record<string, unknown> = {},
) {
  return {
    ...metadata(id),
    ...sessionFields(),
    currentRevisionId: "revision-001",
    revisionNumber: 1,
    ...changes,
  };
}

function document(
  id: string,
  data: Record<string, unknown>,
) {
  return {
    id,
    data: () => structuredClone(data),
  };
}

function sessionDocument(
  id = SESSION,
  changes: Record<string, unknown> = {},
) {
  return document(id, sessionData(id, changes));
}

function sessionSnapshot(
  changes: Record<string, unknown> = {},
) {
  return {
    ...sessionDocument(SESSION, changes),
    exists: () => true,
  };
}

function missingSnapshot(id = SESSION) {
  return {
    id,
    exists: () => false,
    data: () => undefined,
  };
}

function revision(
  id = "revision-001",
  changes: Record<string, unknown> = {},
) {
  return document(id, {
    id,
    userId: USER,
    schemaVersion: 1,
    entityType: "practice-session",
    entityId: SESSION,
    operationId: `operation-${id}`,
    recordedAt: CREATED,
    revisionNumber: 1,
    action: "created",
    snapshot: sessionFields(),
    ...changes,
  });
}

function correctedRevision(
  changes: Record<string, unknown> = {},
) {
  return revision("revision-002", {
    revisionNumber: 2,
    previousRevisionId: "revision-001",
    recordedAt: LATER,
    action: "corrected",
    snapshot: sessionFields({
      title: "Fingerstyle practice",
    }),
    ...changes,
  });
}

function correctedSession(
  changes: Record<string, unknown> = {},
) {
  return sessionSnapshot({
    title: "Fingerstyle practice",
    currentRevisionId: "revision-002",
    revisionNumber: 2,
    version: 2,
    updatedAt: LATER,
    ...changes,
  });
}

function voidedRevision() {
  return revision("revision-002", {
    revisionNumber: 2,
    previousRevisionId: "revision-001",
    recordedAt: LATER,
    action: "voided",
    snapshot: sessionFields({
      status: "voided",
    }),
  });
}

function restoredRevision() {
  return revision("revision-003", {
    revisionNumber: 3,
    previousRevisionId: "revision-002",
    recordedAt: LATEST,
    action: "restored",
    snapshot: sessionFields(),
  });
}

function timerData(
  changes: Record<string, unknown> = {},
) {
  return {
    ...metadata("current"),
    ...activity(),
    timerId: "timer-001",
    startedAt: CREATED,
    status: "running",
    runningSince: CREATED,
    accumulatedDurationMs: 0,
    ...changes,
  };
}

function timerSnapshot(
  changes: Record<string, unknown> = {},
) {
  return {
    ...document("current", timerData(changes)),
    exists: () => true,
  };
}

function mockHistory(
  documents: ReturnType<typeof revision>[] = [
    revision(),
  ],
) {
  mocks.getDocsFromServer.mockResolvedValue({
    docs: documents,
  });
}

/* =========================================================
   Mock initialization
========================================================= */

beforeEach(() => {
  vi.resetAllMocks();

  mocks.growthCollection.mockImplementation(
    (userId, collectionName) => ({
      userId,
      collectionName,
    }),
  );

  mocks.growthDocument.mockImplementation(
    (userId, collectionName, documentId) => ({
      userId,
      collectionName,
      documentId,
    }),
  );

  mocks.growthCurrentTimerDocument.mockImplementation(
    (userId) => ({
      userId,
      collectionName:
        COLLECTIONS.GROWTH_PRACTICE_TIMERS,
      documentId: "current",
    }),
  );

  mocks.where.mockImplementation(
    (field, operator, value) => ({
      field,
      operator,
      value,
    }),
  );

  mocks.query.mockImplementation(
    (reference, ...constraints) => ({
      reference,
      constraints,
    }),
  );

  mocks.getDocsFromServer.mockResolvedValue({
    docs: [],
  });

  mocks.getDocFromServer.mockResolvedValue(
    sessionSnapshot(),
  );
});

/* =========================================================
   Session collection retrieval
========================================================= */

describe("Growth practice session collection", () => {
  it("retrieves only the owner's session collection", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [sessionDocument()],
    });

    expect(
      await readGrowthPracticeSessions(USER),
    ).toEqual([sessionData()]);

    expect(mocks.growthCollection)
      .toHaveBeenCalledExactlyOnceWith(
        USER,
        COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
      );

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledExactlyOnceWith({
        userId: USER,
        collectionName:
          COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
      });

    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.getDocFromServer)
      .not.toHaveBeenCalled();
  });

  it("returns an empty collection", async () => {
    expect(
      await readGrowthPracticeSessions(USER),
    ).toEqual([]);
  });

  it("includes voided sessions by default", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [
        sessionDocument("recorded"),
        sessionDocument("voided", {
          status: "voided",
        }),
      ],
    });

    expect(
      await readGrowthPracticeSessions(USER),
    ).toHaveLength(2);
  });

  it.each([
    ["all", ["voided", "recorded"]],
    ["recorded", ["recorded"]],
    ["voided", ["voided"]],
  ] as const)(
    "applies %s filtering after retrieval",
    async (status, expected) => {
      mocks.getDocsFromServer.mockResolvedValueOnce({
        docs: [
          sessionDocument("recorded"),
          sessionDocument("voided", {
            status: "voided",
          }),
        ],
      });

      const result =
        await readGrowthPracticeSessions(
          USER,
          { status },
        );

      expect(result.map((entry) => entry.id))
        .toEqual(expected);

      expect(mocks.where).not.toHaveBeenCalled();
    },
  );

  it("preserves deterministic session ordering", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [
        sessionDocument("session-a"),
        sessionDocument("session-c"),
        sessionDocument("session-b"),
      ],
    });

    const result =
      await readGrowthPracticeSessions(USER);

    expect(result.map((entry) => entry.id))
      .toEqual([
        "session-c",
        "session-b",
        "session-a",
      ]);
  });

  it("validates voided sessions before filtering", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [
        sessionDocument("recorded"),
        sessionDocument("voided", {
          status: "voided",
          userId: "foreign-user",
        }),
      ],
    });

    await expect(
      readGrowthPracticeSessions(
        USER,
        { status: "recorded" },
      ),
    ).rejects.toMatchObject(INTEGRITY_ERROR);
  });

  it("rejects duplicate session documents", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [
        sessionDocument(),
        sessionDocument(),
      ],
    });

    await expect(
      readGrowthPracticeSessions(USER),
    ).rejects.toMatchObject(INTEGRITY_ERROR);
  });

  it.each([
    "",
    "active",
    "archived",
    "RECORDED",
    null,
    1,
    {},
  ])("rejects invalid status filter %j", async (status) => {
    await expect(
      readGrowthPracticeSessions(USER, {
        status: status as GrowthPracticeSessionFilter,
      }),
    ).rejects.toMatchObject(VALIDATION_ERROR);

    expect(mocks.growthCollection)
      .not.toHaveBeenCalled();

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();
  });
});

/* =========================================================
   Individual session retrieval
========================================================= */

describe("Growth individual practice session", () => {
  it("retrieves the requested owner-scoped document", async () => {
    expect(
      await readGrowthPracticeSession(USER, SESSION),
    ).toEqual(sessionData());

    expect(mocks.growthDocument)
      .toHaveBeenCalledExactlyOnceWith(
        USER,
        COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
        SESSION,
      );

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledExactlyOnceWith({
        userId: USER,
        collectionName:
          COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
        documentId: SESSION,
      });

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();
  });

  it("returns null for a missing session", async () => {
    mocks.getDocFromServer.mockResolvedValueOnce(
      missingSnapshot(),
    );

    expect(
      await readGrowthPracticeSession(USER, SESSION),
    ).toBeNull();
  });

  it("returns voided sessions", async () => {
    mocks.getDocFromServer.mockResolvedValueOnce(
      sessionSnapshot({ status: "voided" }),
    );

    expect(
      await readGrowthPracticeSession(USER, SESSION),
    ).toMatchObject({
      status: "voided",
    });
  });

  it("rejects an unexpected document path", async () => {
    mocks.getDocFromServer.mockResolvedValueOnce({
      ...sessionSnapshot(),
      id: "another-session",
    });

    await expect(
      readGrowthPracticeSession(USER, SESSION),
    ).rejects.toMatchObject(INTEGRITY_ERROR);
  });

  it.each([
    { id: "another-session" },
    { userId: "foreign-user" },
    { revisionNumber: 0 },
    { durationMs: 0 },
    { unexpectedField: true },
  ])("rejects invalid stored session %j", async (changes) => {
    mocks.getDocFromServer.mockResolvedValueOnce(
      sessionSnapshot(changes),
    );

    await expect(
      readGrowthPracticeSession(USER, SESSION),
    ).rejects.toMatchObject(INTEGRITY_ERROR);
  });
});

/* =========================================================
   Revision history retrieval
========================================================= */

describe("Growth practice revision retrieval", () => {
  it("scopes history by owner, entity type and identifier", async () => {
    mockHistory();

    expect(
      await readGrowthPracticeSessionRevisions(
        USER,
        SESSION,
      ),
    ).toEqual([revision().data()]);

    expect(mocks.growthCollection)
      .toHaveBeenCalledExactlyOnceWith(
        USER,
        COLLECTIONS.GROWTH_RECORD_REVISIONS,
      );

    expect(mocks.where.mock.calls).toEqual([
      ["entityType", "==", "practice-session"],
      ["entityId", "==", SESSION],
    ]);

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledExactlyOnceWith({
        reference: {
          userId: USER,
          collectionName:
            COLLECTIONS.GROWTH_RECORD_REVISIONS,
        },
        constraints: [
          {
            field: "entityType",
            operator: "==",
            value: "practice-session",
          },
          {
            field: "entityId",
            operator: "==",
            value: SESSION,
          },
        ],
      });

    expect(mocks.getDocFromServer)
      .not.toHaveBeenCalled();
  });

  it("returns empty standalone history", async () => {
    expect(
      await readGrowthPracticeSessionRevisions(
        USER,
        SESSION,
      ),
    ).toEqual([]);
  });

  it("returns revisions newest first", async () => {
    mockHistory([
      revision(),
      correctedRevision(),
    ]);

    const result =
      await readGrowthPracticeSessionRevisions(
        USER,
        SESSION,
      );

    expect(result.map((entry) => entry.revisionNumber))
      .toEqual([2, 1]);
  });

  it("returns lifecycle history", async () => {
    mockHistory([
      restoredRevision(),
      revision(),
      voidedRevision(),
    ]);

    const result =
      await readGrowthPracticeSessionRevisions(
        USER,
        SESSION,
      );

    expect(result.map((entry) => entry.action))
      .toEqual(["restored", "voided", "created"]);
  });

  it("rejects incomplete revision history", async () => {
    mockHistory([correctedRevision()]);

    await expect(
      readGrowthPracticeSessionRevisions(
        USER,
        SESSION,
      ),
    ).rejects.toMatchObject(INTEGRITY_ERROR);
  });

  it.each([
    { userId: "foreign-user" },
    { entityId: "foreign-session" },
    { entityType: "skill-assessment" },
    { id: "wrong-revision" },
    { revisionNumber: 0 },
  ])("rejects invalid historical metadata %j", async (changes) => {
    mockHistory([
      revision("revision-001", changes),
    ]);

    await expect(
      readGrowthPracticeSessionRevisions(
        USER,
        SESSION,
      ),
    ).rejects.toMatchObject(INTEGRITY_ERROR);
  });
});

/* =========================================================
   Consistent session detail retrieval
========================================================= */

describe("Growth practice session detail", () => {
  it("returns a stable complete detail snapshot", async () => {
    mockHistory();

    expect(
      await readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      ),
    ).toEqual({
      session: sessionData(),
      revisions: [revision().data()],
    });

    expect(mocks.growthDocument.mock.calls).toEqual([
      [
        USER,
        COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
        SESSION,
      ],
      [
        USER,
        COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
        SESSION,
      ],
    ]);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(2);

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(1);
  });

  it("brackets history retrieval with session reads", async () => {
    mockHistory();

    await readGrowthPracticeSessionDetail(
      USER,
      SESSION,
    );

    const sessionCalls =
      mocks.getDocFromServer.mock.invocationCallOrder;

    const historyCalls =
      mocks.getDocsFromServer.mock.invocationCallOrder;

    expect(sessionCalls[0])
      .toBeLessThan(historyCalls[0]);

    expect(sessionCalls[1])
      .toBeGreaterThan(historyCalls[0]);
  });

  it("returns null without reading history for a missing session", async () => {
    mocks.getDocFromServer.mockResolvedValueOnce(
      missingSnapshot(),
    );

    expect(
      await readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      ),
    ).toBeNull();

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(1);

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();
  });

  it("returns corrected session details", async () => {
    mocks.getDocFromServer.mockResolvedValue(
      correctedSession(),
    );

    mockHistory([
      revision(),
      correctedRevision(),
    ]);

    const result =
      await readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      );

    expect(result?.session.title)
      .toBe("Fingerstyle practice");

    expect(result?.revisions.map(
      (entry) => entry.revisionNumber,
    )).toEqual([2, 1]);
  });

  it("returns consistent voided session details", async () => {
    mocks.getDocFromServer.mockResolvedValue(
      sessionSnapshot({
        status: "voided",
        currentRevisionId: "revision-002",
        revisionNumber: 2,
        version: 2,
        updatedAt: LATER,
      }),
    );

    mockHistory([
      revision(),
      voidedRevision(),
    ]);

    const result =
      await readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      );

    expect(result?.session.status).toBe("voided");
    expect(result?.revisions[0].action).toBe("voided");
  });

  it("returns consistent restored session details", async () => {
    mocks.getDocFromServer.mockResolvedValue(
      sessionSnapshot({
        currentRevisionId: "revision-003",
        revisionNumber: 3,
        version: 3,
        updatedAt: LATEST,
      }),
    );

    mockHistory([
      revision(),
      voidedRevision(),
      restoredRevision(),
    ]);

    const result =
      await readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      );

    expect(result?.session.status).toBe("recorded");
    expect(result?.revisions[0].action).toBe("restored");
  });

  it("rejects a session disappearing during retrieval", async () => {
    mocks.getDocFromServer
      .mockResolvedValueOnce(sessionSnapshot())
      .mockResolvedValueOnce(missingSnapshot());

    mockHistory();

    await expect(
      readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      ),
    ).rejects.toMatchObject(INTEGRITY_ERROR);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(2);

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(1);
  });

  it("rejects malformed initial sessions before reading history", async () => {
    mocks.getDocFromServer.mockResolvedValueOnce(
      sessionSnapshot({
        userId: "foreign-user",
      }),
    );

    await expect(
      readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      ),
    ).rejects.toMatchObject(INTEGRITY_ERROR);

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();
  });

  it("rejects malformed final sessions without retrying", async () => {
    mocks.getDocFromServer
      .mockResolvedValueOnce(sessionSnapshot())
      .mockResolvedValueOnce(
        sessionSnapshot({
          userId: "foreign-user",
        }),
      );

    mockHistory();

    await expect(
      readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      ),
    ).rejects.toMatchObject(INTEGRITY_ERROR);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(2);
  });
});

/* =========================================================
   Projection integrity
========================================================= */

describe("Growth practice detail integrity", () => {
  it("rejects missing history without retrying", async () => {
    await expect(
      readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      ),
    ).rejects.toMatchObject(INTEGRITY_ERROR);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(2);

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(1);
  });

  it.each([
    { currentRevisionId: "wrong-revision" },
    { revisionNumber: 2 },
    { title: "Different title" },
    { notes: "Different notes" },
    { updatedAt: LATER },
    { durationMs: 1800000 },
    { status: "voided" },
    { skillIds: ["skill-001"] },
    { source: "timer", timerId: "timer-001" },
  ])("rejects inconsistent projection %j", async (changes) => {
    mocks.getDocFromServer.mockResolvedValue(
      sessionSnapshot(changes),
    );

    mockHistory();

    await expect(
      readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      ),
    ).rejects.toMatchObject(INTEGRITY_ERROR);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(2);

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(1);
  });

  it("rejects corrupted history before the final session read", async () => {
    mockHistory([
      revision("revision-001", {
        userId: "foreign-user",
      }),
    ]);

    await expect(
      readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      ),
    ).rejects.toMatchObject(INTEGRITY_ERROR);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Concurrent session mutations
========================================================= */

describe("Growth practice detail concurrency", () => {
  it("retries after a concurrent correction", async () => {
    const changed = correctedSession();

    mocks.getDocFromServer
      .mockResolvedValueOnce(sessionSnapshot())
      .mockResolvedValueOnce(changed)
      .mockResolvedValueOnce(changed)
      .mockResolvedValueOnce(changed);

    mocks.getDocsFromServer
      .mockResolvedValueOnce({
        docs: [revision()],
      })
      .mockResolvedValueOnce({
        docs: [revision(), correctedRevision()],
      });

    const result =
      await readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      );

    expect(result?.session.version).toBe(2);

    expect(result?.revisions.map(
      (entry) => entry.revisionNumber,
    )).toEqual([2, 1]);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(4);

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(2);
  });

  it("retries when history already contains the concurrent revision", async () => {
    const changed = correctedSession();

    mocks.getDocFromServer
      .mockResolvedValueOnce(sessionSnapshot())
      .mockResolvedValueOnce(changed)
      .mockResolvedValueOnce(changed)
      .mockResolvedValueOnce(changed);

    mockHistory([
      revision(),
      correctedRevision(),
    ]);

    const result =
      await readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      );

    expect(result?.session.revisionNumber).toBe(2);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(4);
  });

  it.each([
    { version: 2 },
    { updatedAt: LATER },
    { revisionNumber: 2 },
    { currentRevisionId: "revision-002" },
    {
      createdAt: LATER,
      updatedAt: LATER,
    },
  ])("detects changed session metadata %j", async (changes) => {
    mocks.getDocFromServer
      .mockResolvedValueOnce(sessionSnapshot())
      .mockResolvedValueOnce(
        sessionSnapshot(changes),
      )
      .mockResolvedValueOnce(sessionSnapshot())
      .mockResolvedValueOnce(sessionSnapshot());

    mockHistory();

    expect(
      await readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      ),
    ).toEqual({
      session: sessionData(),
      revisions: [revision().data()],
    });

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(4);
  });

  it("can succeed on the final permitted attempt", async () => {
    const second = sessionSnapshot({
      version: 2,
    });

    const third = sessionSnapshot({
      version: 3,
    });

    mocks.getDocFromServer
      .mockResolvedValueOnce(sessionSnapshot())
      .mockResolvedValueOnce(second)
      .mockResolvedValueOnce(second)
      .mockResolvedValueOnce(third)
      .mockResolvedValueOnce(third)
      .mockResolvedValueOnce(third);

    mockHistory();

    const result =
      await readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      );

    expect(result?.session.version).toBe(3);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(
        GROWTH_PRACTICE_DETAIL_MAX_ATTEMPTS * 2,
      );

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(
        GROWTH_PRACTICE_DETAIL_MAX_ATTEMPTS,
      );
  });

  it("bounds retries during continuous changes", async () => {
    let version = 0;

    mocks.getDocFromServer.mockImplementation(
      async () => sessionSnapshot({
        version: ++version,
      }),
    );

    mockHistory();

    await expect(
      readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      ),
    ).rejects.toMatchObject({
      code: "TEMPORARILY_UNAVAILABLE",
    });

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(
        GROWTH_PRACTICE_DETAIL_MAX_ATTEMPTS * 2,
      );

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(
        GROWTH_PRACTICE_DETAIL_MAX_ATTEMPTS,
      );
  });

  it("validates projection integrity after a retry", async () => {
    const changed = correctedSession();

    mocks.getDocFromServer
      .mockResolvedValueOnce(sessionSnapshot())
      .mockResolvedValueOnce(changed)
      .mockResolvedValueOnce(changed)
      .mockResolvedValueOnce(changed);

    mockHistory();

    await expect(
      readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      ),
    ).rejects.toMatchObject(INTEGRITY_ERROR);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(4);
  });
});

/* =========================================================
   Persistent singleton timer retrieval
========================================================= */

describe("Growth practice timer retrieval", () => {
  it("uses only the explicit owner-scoped singleton", async () => {
    mocks.getDocFromServer.mockResolvedValueOnce(
      timerSnapshot(),
    );

    expect(
      await readGrowthPracticeTimer(USER),
    ).toEqual(timerData());

    expect(mocks.growthCurrentTimerDocument)
      .toHaveBeenCalledExactlyOnceWith(USER);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledExactlyOnceWith({
        userId: USER,
        collectionName:
          COLLECTIONS.GROWTH_PRACTICE_TIMERS,
        documentId: "current",
      });

    expect(mocks.growthCollection)
      .not.toHaveBeenCalled();

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();

    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.where).not.toHaveBeenCalled();
  });

  it("returns undefined when no timer exists", async () => {
    mocks.getDocFromServer.mockResolvedValueOnce(
      missingSnapshot("current"),
    );

    expect(
      await readGrowthPracticeTimer(USER),
    ).toBeUndefined();
  });

  it("returns a paused timer", async () => {
    mocks.getDocFromServer.mockResolvedValueOnce(
      timerSnapshot({
        status: "paused",
        runningSince: undefined,
        accumulatedDurationMs: 1800000,
        updatedAt: LATER,
        version: 2,
      }),
    );

    expect(
      await readGrowthPracticeTimer(USER),
    ).toMatchObject({
      status: "paused",
      accumulatedDurationMs: 1800000,
      version: 2,
    });
  });

  it("returns a resumed timer without calculating live duration", async () => {
    mocks.getDocFromServer.mockResolvedValueOnce(
      timerSnapshot({
        runningSince: LATER,
        accumulatedDurationMs: 1800000,
        updatedAt: LATEST,
        version: 3,
      }),
    );

    expect(
      await readGrowthPracticeTimer(USER),
    ).toMatchObject({
      status: "running",
      runningSince: LATER,
      accumulatedDurationMs: 1800000,
      version: 3,
    });
  });

  it("rejects a non-singleton document identity", async () => {
    mocks.getDocFromServer.mockResolvedValueOnce({
      ...timerSnapshot(),
      id: "another-timer",
    });

    await expect(
      readGrowthPracticeTimer(USER),
    ).rejects.toMatchObject(INTEGRITY_ERROR);
  });

  it.each([
    { id: "another-timer" },
    { userId: "foreign-user" },
    { timerId: "" },
    { status: "paused" },
    { runningSince: undefined },
    { accumulatedDurationMs: -1 },
    { accumulatedDurationMs: 1 },
    { unexpectedField: true },
  ])("rejects invalid timer %j", async (changes) => {
    mocks.getDocFromServer.mockResolvedValueOnce(
      timerSnapshot(changes),
    );

    await expect(
      readGrowthPracticeTimer(USER),
    ).rejects.toMatchObject(INTEGRITY_ERROR);
  });
});

/* =========================================================
   Shared request boundaries
========================================================= */

const readers = [
  {
    name: "sessions",
    transport: "collection",
    read: (userId: string, signal?: AbortSignal) =>
      readGrowthPracticeSessions(userId, { signal }),
  },
  {
    name: "session",
    transport: "document",
    read: (userId: string, signal?: AbortSignal) =>
      readGrowthPracticeSession(
        userId,
        SESSION,
        { signal },
      ),
  },
  {
    name: "revisions",
    transport: "collection",
    read: (userId: string, signal?: AbortSignal) =>
      readGrowthPracticeSessionRevisions(
        userId,
        SESSION,
        { signal },
      ),
  },
  {
    name: "detail",
    transport: "document",
    read: (userId: string, signal?: AbortSignal) =>
      readGrowthPracticeSessionDetail(
        userId,
        SESSION,
        { signal },
      ),
  },
  {
    name: "timer",
    transport: "document",
    read: (userId: string, signal?: AbortSignal) =>
      readGrowthPracticeTimer(userId, { signal }),
  },
] as const;

describe.each(readers)(
  "Growth practice $name boundaries",
  ({ read, transport }) => {
    it.each([
      "",
      " ",
      "invalid/user",
    ])("rejects invalid user %j", async (userId) => {
      await expect(
        read(userId),
      ).rejects.toMatchObject(VALIDATION_ERROR);

      expect(mocks.growthCollection)
        .not.toHaveBeenCalled();

      expect(mocks.growthDocument)
        .not.toHaveBeenCalled();

      expect(mocks.growthCurrentTimerDocument)
        .not.toHaveBeenCalled();

      expect(mocks.getDocFromServer)
        .not.toHaveBeenCalled();

      expect(mocks.getDocsFromServer)
        .not.toHaveBeenCalled();
    });

    it("rejects cancellation before retrieval", async () => {
      const controller = new AbortController();
      controller.abort();

      await expect(
        read(USER, controller.signal),
      ).rejects.toBeInstanceOf(
        RequestCancelledError,
      );

      expect(mocks.getDocFromServer)
        .not.toHaveBeenCalled();

      expect(mocks.getDocsFromServer)
        .not.toHaveBeenCalled();
    });

    it("rejects cancellation during retrieval", async () => {
      const controller = new AbortController();

      const mock = transport === "collection"
        ? mocks.getDocsFromServer
        : mocks.getDocFromServer;

      mock.mockImplementationOnce(async () => {
        controller.abort();

        return transport === "collection"
          ? { docs: [] }
          : missingSnapshot();
      });

      await expect(
        read(USER, controller.signal),
      ).rejects.toBeInstanceOf(
        RequestCancelledError,
      );

      expect(mock).toHaveBeenCalledTimes(1);
    });

    it("propagates Firestore failures without retrying", async () => {
      const failure = new Error(
        "Firestore unavailable",
      );

      const mock = transport === "collection"
        ? mocks.getDocsFromServer
        : mocks.getDocFromServer;

      mock.mockRejectedValueOnce(failure);

      await expect(read(USER)).rejects.toBe(failure);

      expect(mock).toHaveBeenCalledTimes(1);
    });
  },
);

/* =========================================================
   Entity identifier validation
========================================================= */

describe("Growth practice entity identifier validation", () => {
  it.each([
    "",
    " ",
    "invalid/session",
  ])("rejects invalid session identifier %j", async (id) => {
    await expect(
      readGrowthPracticeSession(USER, id),
    ).rejects.toMatchObject(VALIDATION_ERROR);

    await expect(
      readGrowthPracticeSessionRevisions(USER, id),
    ).rejects.toMatchObject(VALIDATION_ERROR);

    await expect(
      readGrowthPracticeSessionDetail(USER, id),
    ).rejects.toMatchObject(VALIDATION_ERROR);

    expect(mocks.growthDocument)
      .not.toHaveBeenCalled();

    expect(mocks.growthCollection)
      .not.toHaveBeenCalled();

    expect(mocks.getDocFromServer)
      .not.toHaveBeenCalled();

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();
  });
});

/* =========================================================
   Detail cancellation and failure boundaries
========================================================= */

describe("Growth practice detail request boundaries", () => {
  it("stops after cancellation during the first session read", async () => {
    const controller = new AbortController();

    mocks.getDocFromServer.mockImplementationOnce(
      async () => {
        controller.abort();
        return sessionSnapshot();
      },
    );

    await expect(
      readGrowthPracticeSessionDetail(
        USER,
        SESSION,
        { signal: controller.signal },
      ),
    ).rejects.toBeInstanceOf(
      RequestCancelledError,
    );

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();
  });

  it("stops after cancellation during revision retrieval", async () => {
    const controller = new AbortController();

    mocks.getDocsFromServer.mockImplementationOnce(
      async () => {
        controller.abort();
        return { docs: [revision()] };
      },
    );

    await expect(
      readGrowthPracticeSessionDetail(
        USER,
        SESSION,
        { signal: controller.signal },
      ),
    ).rejects.toBeInstanceOf(
      RequestCancelledError,
    );

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(1);
  });

  it("rejects cancellation during the final session read", async () => {
    const controller = new AbortController();

    mockHistory();

    mocks.getDocFromServer
      .mockResolvedValueOnce(sessionSnapshot())
      .mockImplementationOnce(async () => {
        controller.abort();
        return sessionSnapshot();
      });

    await expect(
      readGrowthPracticeSessionDetail(
        USER,
        SESSION,
        { signal: controller.signal },
      ),
    ).rejects.toBeInstanceOf(
      RequestCancelledError,
    );

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(2);
  });

  it("does not retry after cancellation during a changed session read", async () => {
    const controller = new AbortController();

    mockHistory();

    mocks.getDocFromServer
      .mockResolvedValueOnce(sessionSnapshot())
      .mockImplementationOnce(async () => {
        controller.abort();
        return correctedSession();
      });

    await expect(
      readGrowthPracticeSessionDetail(
        USER,
        SESSION,
        { signal: controller.signal },
      ),
    ).rejects.toBeInstanceOf(
      RequestCancelledError,
    );

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(2);

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(1);
  });

  it("propagates initial session failures", async () => {
    const failure = new Error("Session read failed");

    mocks.getDocFromServer.mockRejectedValueOnce(
      failure,
    );

    await expect(
      readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      ),
    ).rejects.toBe(failure);

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();
  });

  it("propagates history failures without retrying", async () => {
    const failure = new Error("History read failed");

    mocks.getDocsFromServer.mockRejectedValueOnce(
      failure,
    );

    await expect(
      readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      ),
    ).rejects.toBe(failure);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(1);

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(1);
  });

  it("propagates final session failures without retrying", async () => {
    const failure = new Error(
      "Final session read failed",
    );

    mockHistory();

    mocks.getDocFromServer
      .mockResolvedValueOnce(sessionSnapshot())
      .mockRejectedValueOnce(failure);

    await expect(
      readGrowthPracticeSessionDetail(
        USER,
        SESSION,
      ),
    ).rejects.toBe(failure);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(2);

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(1);
  });
});
