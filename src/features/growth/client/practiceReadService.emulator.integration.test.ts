import { COLLECTIONS } from "@/config/database";

import {
  growthAdminDocument,
  growthAdminCurrentTimerDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { randomUUID } from "node:crypto";

import type {
  Firestore,
} from "firebase/firestore";

import {
  createGrowthClientEmulatorHarness,
  GROWTH_CLIENT_EMULATOR_ENABLED,
  type GrowthClientEmulatorHarness,
} from "../testing/clientEmulatorHarness";

import type {
  GrowthPracticeOperation,
} from "@/lib/validation/growth/practiceMutations";

/* =========================================================
   Firebase database binding
========================================================= */

const clientBinding = vi.hoisted(() => ({
  database: undefined as Firestore | undefined,
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/firebase/client", () => ({
  get db() {
    if (!clientBinding.database) {
      throw new Error(
        "No authenticated Growth client database configured.",
      );
    }

    return clientBinding.database;
  },
}));

import {
  executeGrowthPracticeMutation,
} from "../server/practice/executeMutation";

import {
  readGrowthPracticeSessions,
  readGrowthPracticeSession,
  readGrowthPracticeSessionRevisions,
  readGrowthPracticeSessionDetail,
  readGrowthPracticeTimer,
} from "./practiceReadService";

/* =========================================================
   Integration configuration
========================================================= */

const TIMESTAMP = "2026-12-16T12:00:00.000Z";

const describeEmulator =
  GROWTH_CLIENT_EMULATOR_ENABLED
    ? describe
    : describe.skip;

describeEmulator(
  "Growth Practice client Firestore integration",
  () => {
    let harness: GrowthClientEmulatorHarness;

    beforeAll(async () => {
      harness =
        await createGrowthClientEmulatorHarness();
    }, 30000);

    afterEach(async () => {
      clientBinding.database = undefined;

      if (harness) {
        await harness.cleanup();
      }
    }, 30000);

    afterAll(async () => {
      clientBinding.database = undefined;

      if (harness) {
        await harness.close();
      }
    }, 30000);

    /* =====================================================
       Test helpers
    ===================================================== */

    function authenticate(userId: string): void {
      clientBinding.database =
        harness.authenticatedDatabase(userId);
    }

    function createOwner(): string {
      const owner = harness.createUser();

      authenticate(owner);

      return owner;
    }

    function at(minutes: number): string {
      return new Date(
        Date.parse(TIMESTAMP) + minutes * 60000,
      ).toISOString();
    }

    function mutate(
      userId: string,
      operationType: GrowthPracticeOperation,
      payload: object,
      operationId = randomUUID(),
      timestamp = TIMESTAMP,
    ) {
      return executeGrowthPracticeMutation(
        {
          userId,

          request: {
            operationId,
            operationType,
            payload,
          },
        },
        {
          database: harness.database,
          createTimestamp: () => timestamp,
        },
      );
    }

    function recordSession(
      owner: string,
      payload: object = {},
      operationId = randomUUID(),
      timestamp = TIMESTAMP,
    ) {
      return mutate(
        owner,
        "practice.recordSession",
        {
          title: "Guitar practice",
          startedAt: at(-60),
          endedAt: at(-30),
          durationMs: 1800000,
          ...payload,
        },
        operationId,
        timestamp,
      );
    }

    /* =====================================================
       Empty and missing records
    ===================================================== */

    it.each([
      "all",
      "recorded",
      "voided",
    ] as const)(
      "returns an empty %s session collection",
      async (status) => {
        const owner = createOwner();

        expect(
          await readGrowthPracticeSessions(
            owner,
            { status },
          ),
        ).toEqual([]);
      },
    );

    it("returns null for a missing session", async () => {
      const owner = createOwner();

      expect(
        await readGrowthPracticeSession(
          owner,
          randomUUID(),
        ),
      ).toBeNull();
    });

    it("returns empty history for a missing session", async () => {
      const owner = createOwner();

      expect(
        await readGrowthPracticeSessionRevisions(
          owner,
          randomUUID(),
        ),
      ).toEqual([]);
    });

    it("returns null for missing session detail", async () => {
      const owner = createOwner();

      expect(
        await readGrowthPracticeSessionDetail(
          owner,
          randomUUID(),
        ),
      ).toBeNull();
    });

    it("returns undefined when no timer exists", async () => {
      const owner = createOwner();

      expect(
        await readGrowthPracticeTimer(owner),
      ).toBeUndefined();
    });

    /* =====================================================
       Basic persisted session round trip
    ===================================================== */

    it("retrieves a manually recorded session through all read surfaces", async () => {
      const owner = createOwner();

      await recordSession(owner, {
        notes: "Practiced chord transitions.",
        reflection: "Improved consistency.",
      });

      const sessions =
        await readGrowthPracticeSessions(owner);

      expect(sessions).toHaveLength(1);

      const session = sessions[0];

      expect(session).toMatchObject({
        userId: owner,
        title: "Guitar practice",
        status: "recorded",
        startedAt: at(-60),
        endedAt: at(-30),
        durationMs: 1800000,
        notes: "Practiced chord transitions.",
        reflection: "Improved consistency.",
        version: 1,
        revisionNumber: 1,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
      });

      expect(
        await readGrowthPracticeSession(
          owner,
          session.id,
        ),
      ).toEqual(session);

      const revisions =
        await readGrowthPracticeSessionRevisions(
          owner,
          session.id,
        );

      expect(revisions).toHaveLength(1);

      expect(revisions[0]).toMatchObject({
        entityId: session.id,
        entityType: "practice-session",
        revisionNumber: 1,
      });

      expect(
        await readGrowthPracticeSessionDetail(
          owner,
          session.id,
        ),
      ).toEqual({
        session,
        revisions,
      });

      expect(
        await readGrowthPracticeSessions(
          owner,
          { status: "recorded" },
        ),
      ).toEqual([session]);

      expect(
        await readGrowthPracticeSessions(
          owner,
          { status: "voided" },
        ),
      ).toEqual([]);

      expect(
        await readGrowthPracticeTimer(owner),
      ).toBeUndefined();
    });

    /* =====================================================
       Session collection ordering
    ===================================================== */

    it("retrieves multiple independently recorded sessions", async () => {
      const owner = createOwner();

      await recordSession(owner, { title: "Guitar" });
      await recordSession(owner, { title: "Piano" });
      await recordSession(owner, { title: "Drawing" });

      const sessions =
        await readGrowthPracticeSessions(owner);

      expect(sessions).toHaveLength(3);

      expect(
        sessions.map((session) => session.title).sort(),
      ).toEqual(["Drawing", "Guitar", "Piano"]);

      expect(
        new Set(sessions.map((session) => session.id)).size,
      ).toBe(3);
    });

    it("orders sessions by descending start time", async () => {
      const owner = createOwner();

      await recordSession(owner, {
        title: "Oldest",
        startedAt: at(-180),
        endedAt: at(-150),
      });

      await recordSession(owner, {
        title: "Newest",
        startedAt: at(-60),
        endedAt: at(-30),
      });

      await recordSession(owner, {
        title: "Middle",
        startedAt: at(-120),
        endedAt: at(-90),
      });

      expect(
        (await readGrowthPracticeSessions(owner))
          .map((session) => session.title),
      ).toEqual(["Newest", "Middle", "Oldest"]);
    });

    it("orders equal start times by descending end time", async () => {
      const owner = createOwner();

      await recordSession(owner, {
        title: "Earlier ending",
        startedAt: at(-90),
        endedAt: at(-60),
      });

      await recordSession(owner, {
        title: "Later ending",
        startedAt: at(-90),
        endedAt: at(-30),
      });

      expect(
        (await readGrowthPracticeSessions(owner))
          .map((session) => session.title),
      ).toEqual(["Later ending", "Earlier ending"]);
    });

    it("returns deterministic ordering for identical timestamps", async () => {
      const owner = createOwner();

      for (let index = 0; index < 5; index++) {
        await recordSession(owner, {
          title: `Practice ${index}`,
        });
      }

      const first =
        await readGrowthPracticeSessions(owner);

      expect(first).toHaveLength(5);

      for (let attempt = 0; attempt < 3; attempt++) {
        expect(
          await readGrowthPracticeSessions(owner),
        ).toEqual(first);
      }
    });

    /* =====================================================
       Session correction and immutable history
    ===================================================== */

    it("retrieves corrected sessions and their immutable history", async () => {
      const owner = createOwner();

      await recordSession(owner);

      const [original] =
        await readGrowthPracticeSessions(owner);

      const originalHistory =
        await readGrowthPracticeSessionRevisions(
          owner,
          original.id,
        );

      await mutate(
        owner,
        "practice.correctSession",
        {
          entityId: original.id,
          expectedVersion: original.version,
          changes: {
            title: "Corrected guitar practice",
            durationMs: 1200000,
          },
          reason: "Adjusted active practice duration.",
        },
        randomUUID(),
        at(1),
      );

      const detail =
        await readGrowthPracticeSessionDetail(
          owner,
          original.id,
        );

      expect(detail?.session).toMatchObject({
        id: original.id,
        title: "Corrected guitar practice",
        durationMs: 1200000,
        version: 2,
        revisionNumber: 2,
        createdAt: original.createdAt,
        updatedAt: at(1),
      });

      expect(detail?.revisions).toHaveLength(2);

      expect(
        detail?.revisions.map(
          (revision) => revision.revisionNumber,
        ),
      ).toEqual([2, 1]);

      expect(detail?.revisions[1]).toEqual(
        originalHistory[0],
      );

      expect(
        await readGrowthPracticeSession(owner, original.id),
      ).toEqual(detail?.session);
    });

    /* =====================================================
       Session lifecycle
    ===================================================== */

    it("retrieves voided sessions without deleting their history", async () => {
      const owner = createOwner();

      await recordSession(owner);

      const [original] =
        await readGrowthPracticeSessions(owner);

      await mutate(
        owner,
        "practice.voidSession",
        {
          entityId: original.id,
          expectedVersion: original.version,
          reason: "Recorded accidentally.",
        },
        randomUUID(),
        at(1),
      );

      const detail =
        await readGrowthPracticeSessionDetail(
          owner,
          original.id,
        );

      expect(detail?.session).toMatchObject({
        id: original.id,
        status: "voided",
        version: 2,
        revisionNumber: 2,
        durationMs: original.durationMs,
      });

      expect(detail?.revisions).toHaveLength(2);

      expect(
        await readGrowthPracticeSessions(owner),
      ).toEqual([detail?.session]);

      expect(
        await readGrowthPracticeSessions(owner, {
          status: "recorded",
        }),
      ).toEqual([]);

      expect(
        await readGrowthPracticeSessions(owner, {
          status: "voided",
        }),
      ).toEqual([detail?.session]);
    });

    it("restores voided sessions and preserves lifecycle history", async () => {
      const owner = createOwner();

      await recordSession(owner);

      const [original] =
        await readGrowthPracticeSessions(owner);

      await mutate(
        owner,
        "practice.voidSession",
        {
          entityId: original.id,
          expectedVersion: 1,
        },
        randomUUID(),
        at(1),
      );

      const voidedHistory =
        await readGrowthPracticeSessionRevisions(
          owner,
          original.id,
        );

      await mutate(
        owner,
        "practice.restoreSession",
        {
          entityId: original.id,
          expectedVersion: 2,
        },
        randomUUID(),
        at(2),
      );

      const detail =
        await readGrowthPracticeSessionDetail(
          owner,
          original.id,
        );

      expect(detail?.session).toMatchObject({
        id: original.id,
        status: "recorded",
        version: 3,
        revisionNumber: 3,
        createdAt: original.createdAt,
        updatedAt: at(2),
      });

      expect(
        detail?.revisions.map(
          (revision) => revision.revisionNumber,
        ),
      ).toEqual([3, 2, 1]);

      expect(
        detail?.revisions.slice(1),
      ).toEqual(voidedHistory);

      expect(
        await readGrowthPracticeSessions(owner, {
          status: "recorded",
        }),
      ).toEqual([detail?.session]);

      expect(
        await readGrowthPracticeSessions(owner, {
          status: "voided",
        }),
      ).toEqual([]);
    });

    it("filters mixed lifecycle states without affecting unrelated sessions", async () => {
      const owner = createOwner();

      await recordSession(owner, { title: "Keep recorded" });
      await recordSession(owner, { title: "Void this" });

      const original =
        await readGrowthPracticeSessions(owner);

      const retained = original.find(
        (session) => session.title === "Keep recorded",
      )!;

      const target = original.find(
        (session) => session.title === "Void this",
      )!;

      await mutate(
        owner,
        "practice.voidSession",
        {
          entityId: target.id,
          expectedVersion: target.version,
        },
        randomUUID(),
        at(1),
      );

      expect(
        await readGrowthPracticeSessions(owner),
      ).toHaveLength(2);

      expect(
        await readGrowthPracticeSessions(owner, {
          status: "recorded",
        }),
      ).toEqual([retained]);

      const voided =
        await readGrowthPracticeSessions(owner, {
          status: "voided",
        });

      expect(voided).toHaveLength(1);

      expect(voided[0]).toMatchObject({
        id: target.id,
        status: "voided",
      });

      expect(
        await readGrowthPracticeSession(owner, retained.id),
      ).toEqual(retained);

      expect(
        await readGrowthPracticeSessionRevisions(
          owner,
          retained.id,
        ),
      ).toHaveLength(1);
    });

    /* =====================================================
       Idempotent mutation visibility
    ===================================================== */

    it("does not expose duplicate sessions after recording replay", async () => {
      const owner = createOwner();
      const operationId = randomUUID();

      await recordSession(owner, {}, operationId);

      const before =
        await readGrowthPracticeSessions(owner);

      expect(before).toHaveLength(1);

      const detailBefore =
        await readGrowthPracticeSessionDetail(
          owner,
          before[0].id,
        );

      await recordSession(owner, {}, operationId);

      expect(
        await readGrowthPracticeSessions(owner),
      ).toEqual(before);

      expect(
        await readGrowthPracticeSessionDetail(
          owner,
          before[0].id,
        ),
      ).toEqual(detailBefore);
    });

    it("does not expose duplicate revisions after correction replay", async () => {
      const owner = createOwner();

      await recordSession(owner);

      const [original] =
        await readGrowthPracticeSessions(owner);

      const operationId = randomUUID();

      const payload = {
        entityId: original.id,
        expectedVersion: 1,
        changes: {
          title: "Corrected title",
        },
      };

      await mutate(
        owner,
        "practice.correctSession",
        payload,
        operationId,
        at(1),
      );

      const before =
        await readGrowthPracticeSessionDetail(
          owner,
          original.id,
        );

      expect(before?.revisions).toHaveLength(2);

      await mutate(
        owner,
        "practice.correctSession",
        payload,
        operationId,
        at(1),
      );

      expect(
        await readGrowthPracticeSessionDetail(
          owner,
          original.id,
        ),
      ).toEqual(before);
    });

    /* =====================================================
       Persistent practice timer lifecycle
    ===================================================== */

    it("retrieves a newly started practice timer", async () => {
      const owner = createOwner();

      await mutate(
        owner,
        "practice.startTimer",
        {
          title: "Guitar timer",
          notes: "Chord exercises.",
        },
      );

      const timer =
        await readGrowthPracticeTimer(owner);

      expect(timer).toBeDefined();

      expect(timer).toMatchObject({
        userId: owner,
        title: "Guitar timer",
        notes: "Chord exercises.",
        status: "running",
        version: 1,
        accumulatedDurationMs: 0,
        runningSince: TIMESTAMP,
      });

      expect(
        await readGrowthPracticeSessions(owner),
      ).toEqual([]);
    });

    it("retrieves a paused timer with accumulated duration", async () => {
      const owner = createOwner();

      await mutate(
        owner,
        "practice.startTimer",
        { title: "Guitar practice" },
      );

      const running =
        await readGrowthPracticeTimer(owner);

      expect(running).toBeDefined();

      await mutate(
        owner,
        "practice.pauseTimer",
        {
          timerId: running!.timerId,
          expectedVersion: running!.version,
        },
        randomUUID(),
        at(10),
      );

      const paused =
        await readGrowthPracticeTimer(owner);

      expect(paused).toMatchObject({
        timerId: running!.timerId,
        status: "paused",
        version: 2,
        accumulatedDurationMs: 600000,
      });

      expect(paused?.runningSince).toBeUndefined();

      expect(
        await readGrowthPracticeSessions(owner),
      ).toEqual([]);
    });

    it("retrieves a resumed timer without counting paused time", async () => {
      const owner = createOwner();

      await mutate(
        owner,
        "practice.startTimer",
        { title: "Guitar practice" },
      );

      const running =
        (await readGrowthPracticeTimer(owner))!;

      await mutate(
        owner,
        "practice.pauseTimer",
        {
          timerId: running.timerId,
          expectedVersion: 1,
        },
        randomUUID(),
        at(10),
      );

      await mutate(
        owner,
        "practice.resumeTimer",
        {
          timerId: running.timerId,
          expectedVersion: 2,
        },
        randomUUID(),
        at(30),
      );

      expect(
        await readGrowthPracticeTimer(owner),
      ).toMatchObject({
        timerId: running.timerId,
        status: "running",
        version: 3,
        accumulatedDurationMs: 600000,
        runningSince: at(30),
      });
    });

    it("retrieves a completed running timer as a recorded session", async () => {
      const owner = createOwner();

      await mutate(
        owner,
        "practice.startTimer",
        { title: "Timed guitar practice" },
      );

      const timer =
        (await readGrowthPracticeTimer(owner))!;

      await mutate(
        owner,
        "practice.finishTimer",
        {
          timerId: timer.timerId,
          expectedVersion: timer.version,
          notes: "Completed exercises.",
          reflection: "Improved accuracy.",
        },
        randomUUID(),
        at(15),
      );

      expect(
        await readGrowthPracticeTimer(owner),
      ).toBeUndefined();

      const sessions =
        await readGrowthPracticeSessions(owner);

      expect(sessions).toHaveLength(1);

      expect(sessions[0]).toMatchObject({
        title: "Timed guitar practice",
        status: "recorded",
        durationMs: 900000,
        startedAt: TIMESTAMP,
        endedAt: at(15),
        notes: "Completed exercises.",
        reflection: "Improved accuracy.",
        version: 1,
        revisionNumber: 1,
      });

      const detail =
        await readGrowthPracticeSessionDetail(
          owner,
          sessions[0].id,
        );

      expect(detail?.session).toEqual(sessions[0]);
      expect(detail?.revisions).toHaveLength(1);
    });

    it("excludes paused intervals from completed session duration", async () => {
      const owner = createOwner();

      await mutate(
        owner,
        "practice.startTimer",
        { title: "Interrupted practice" },
      );

      const timer =
        (await readGrowthPracticeTimer(owner))!;

      await mutate(
        owner,
        "practice.pauseTimer",
        {
          timerId: timer.timerId,
          expectedVersion: 1,
        },
        randomUUID(),
        at(10),
      );

      await mutate(
        owner,
        "practice.resumeTimer",
        {
          timerId: timer.timerId,
          expectedVersion: 2,
        },
        randomUUID(),
        at(30),
      );

      await mutate(
        owner,
        "practice.finishTimer",
        {
          timerId: timer.timerId,
          expectedVersion: 3,
        },
        randomUUID(),
        at(45),
      );

      const sessions =
        await readGrowthPracticeSessions(owner);

      expect(sessions).toHaveLength(1);

      expect(sessions[0]).toMatchObject({
        startedAt: TIMESTAMP,
        endedAt: at(45),
        durationMs: 1500000,
      });

      expect(
        await readGrowthPracticeTimer(owner),
      ).toBeUndefined();
    });

    it("finishes a paused timer without adding paused duration", async () => {
      const owner = createOwner();

      await mutate(
        owner,
        "practice.startTimer",
        { title: "Paused practice" },
      );

      const timer =
        (await readGrowthPracticeTimer(owner))!;

      await mutate(
        owner,
        "practice.pauseTimer",
        {
          timerId: timer.timerId,
          expectedVersion: 1,
        },
        randomUUID(),
        at(10),
      );

      await mutate(
        owner,
        "practice.finishTimer",
        {
          timerId: timer.timerId,
          expectedVersion: 2,
        },
        randomUUID(),
        at(30),
      );

      const sessions =
        await readGrowthPracticeSessions(owner);

      expect(sessions).toHaveLength(1);

      expect(sessions[0]).toMatchObject({
        durationMs: 600000,
        status: "recorded",
      });

      expect(
        await readGrowthPracticeTimer(owner),
      ).toBeUndefined();
    });

    it.each([
      "running",
      "paused",
    ] as const)(
      "discards a %s timer without creating a session",
      async (status) => {
        const owner = createOwner();

        await mutate(
          owner,
          "practice.startTimer",
          { title: "Discarded practice" },
        );

        const timer =
          (await readGrowthPracticeTimer(owner))!;

        if (status === "paused") {
          await mutate(
            owner,
            "practice.pauseTimer",
            {
              timerId: timer.timerId,
              expectedVersion: 1,
            },
            randomUUID(),
            at(5),
          );
        }

        const current =
          (await readGrowthPracticeTimer(owner))!;

        expect(current.status).toBe(status);

        await mutate(
          owner,
          "practice.discardTimer",
          {
            timerId: current.timerId,
            expectedVersion: current.version,
          },
          randomUUID(),
          at(10),
        );

        expect(
          await readGrowthPracticeTimer(owner),
        ).toBeUndefined();

        expect(
          await readGrowthPracticeSessions(owner),
        ).toEqual([]);
      },
    );

    it("retrieves a replacement timer with a new identity", async () => {
      const owner = createOwner();

      await mutate(
        owner,
        "practice.startTimer",
        { title: "First timer" },
      );

      const first =
        (await readGrowthPracticeTimer(owner))!;

      await mutate(
        owner,
        "practice.discardTimer",
        {
          timerId: first.timerId,
          expectedVersion: first.version,
        },
        randomUUID(),
        at(5),
      );

      await mutate(
        owner,
        "practice.startTimer",
        { title: "Replacement timer" },
        randomUUID(),
        at(10),
      );

      const replacement =
        await readGrowthPracticeTimer(owner);

      expect(replacement).toMatchObject({
        title: "Replacement timer",
        status: "running",
        version: 1,
        accumulatedDurationMs: 0,
        runningSince: at(10),
      });

      expect(replacement?.timerId).not.toBe(
        first.timerId,
      );
    });

    it("does not create duplicate sessions after timer completion replay", async () => {
      const owner = createOwner();

      await mutate(
        owner,
        "practice.startTimer",
        { title: "Replay practice" },
      );

      const timer =
        (await readGrowthPracticeTimer(owner))!;

      const operationId = randomUUID();

      const payload = {
        timerId: timer.timerId,
        expectedVersion: timer.version,
      };

      await mutate(
        owner,
        "practice.finishTimer",
        payload,
        operationId,
        at(10),
      );

      const before =
        await readGrowthPracticeSessions(owner);

      expect(before).toHaveLength(1);

      const detailBefore =
        await readGrowthPracticeSessionDetail(
          owner,
          before[0].id,
        );

      expect(detailBefore?.revisions).toHaveLength(1);

      await mutate(
        owner,
        "practice.finishTimer",
        payload,
        operationId,
        at(10),
      );

      expect(
        await readGrowthPracticeSessions(owner),
      ).toEqual(before);

      expect(
        await readGrowthPracticeSessionDetail(
          owner,
          before[0].id,
        ),
      ).toEqual(detailBefore);

      expect(
        await readGrowthPracticeTimer(owner),
      ).toBeUndefined();
    });

    /* =====================================================
       Persisted session document integrity
    ===================================================== */

    function sessionDocument(
      owner: string,
      sessionId: string,
    ) {
      return growthAdminDocument(
        harness.database,
        owner,
        COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
        sessionId,
      );
    }

    function revisionDocument(
      owner: string,
      revisionId: string,
    ) {
      return growthAdminDocument(
        harness.database,
        owner,
        COLLECTIONS.GROWTH_RECORD_REVISIONS,
        revisionId,
      );
    }

    const integrityError = {
      code: "INTEGRITY_ERROR",
    };

    it.each([
      ["invalid duration", { durationMs: -1 }],
      ["invalid title", { title: "" }],
      ["unexpected field", { unexpectedField: true }],
    ] as const)(
      "rejects a persisted session containing %s",
      async (_description, changes) => {
        const owner = createOwner();

        await recordSession(owner);

        const [session] =
          await readGrowthPracticeSessions(owner);

        await sessionDocument(
          owner,
          session.id,
        ).update(changes);

        await expect(
          readGrowthPracticeSessions(owner),
        ).rejects.toMatchObject(integrityError);

        await expect(
          readGrowthPracticeSession(owner, session.id),
        ).rejects.toMatchObject(integrityError);

        await expect(
          readGrowthPracticeSessionDetail(owner, session.id),
        ).rejects.toMatchObject(integrityError);
      },
    );

    it("rejects a session with foreign ownership metadata", async () => {
      const owner = createOwner();
      const outsider = harness.createUser();

      await recordSession(owner);

      const [session] =
        await readGrowthPracticeSessions(owner);

      await sessionDocument(
        owner,
        session.id,
      ).update({
        userId: outsider,
      });

      await expect(
        readGrowthPracticeSessions(owner),
      ).rejects.toMatchObject(integrityError);

      await expect(
        readGrowthPracticeSession(owner, session.id),
      ).rejects.toMatchObject(integrityError);

      await expect(
        readGrowthPracticeSessionDetail(owner, session.id),
      ).rejects.toMatchObject(integrityError);
    });

    it("rejects a session whose identity differs from its document path", async () => {
      const owner = createOwner();

      await recordSession(owner);

      const [session] =
        await readGrowthPracticeSessions(owner);

      await sessionDocument(
        owner,
        session.id,
      ).update({
        id: randomUUID(),
      });

      await expect(
        readGrowthPracticeSessions(owner),
      ).rejects.toMatchObject(integrityError);

      await expect(
        readGrowthPracticeSession(owner, session.id),
      ).rejects.toMatchObject(integrityError);

      await expect(
        readGrowthPracticeSessionDetail(owner, session.id),
      ).rejects.toMatchObject(integrityError);
    });

    /* =====================================================
       Validation before status filtering
    ===================================================== */

    it.each([
      "recorded",
      "voided",
    ] as const)(
      "rejects corrupted documents excluded by the %s filter",
      async (status) => {
        const owner = createOwner();

        await recordSession(owner, {
          title: "Recorded session",
        });

        await recordSession(owner, {
          title: "Voided session",
        });

        const sessions =
          await readGrowthPracticeSessions(owner);

        const recorded = sessions.find(
          (session) =>
            session.title === "Recorded session",
        )!;

        const voided = sessions.find(
          (session) =>
            session.title === "Voided session",
        )!;

        await mutate(
          owner,
          "practice.voidSession",
          {
            entityId: voided.id,
            expectedVersion: voided.version,
          },
          randomUUID(),
          at(1),
        );

        const visible =
          await readGrowthPracticeSessions(owner, {
            status,
          });

        expect(visible).toHaveLength(1);

        expect(visible[0].id).toBe(
          status === "recorded"
            ? recorded.id
            : voided.id,
        );

        const excluded =
          status === "recorded"
            ? voided
            : recorded;

        await sessionDocument(
          owner,
          excluded.id,
        ).update({
          durationMs: -1,
        });

        await expect(
          readGrowthPracticeSessions(owner, {
            status,
          }),
        ).rejects.toMatchObject(integrityError);
      },
    );

    /* =====================================================
       Persistent timer document integrity
    ===================================================== */

    it.each([
      ["invalid accumulated duration", {
        accumulatedDurationMs: -1,
      }],
      ["impossible elapsed duration", {
        accumulatedDurationMs: 1,
      }],
      ["inconsistent paused state", {
        status: "paused",
      }],
      ["invalid singleton identity", {
        id: "another-timer",
      }],
    ] as const)(
      "rejects a persisted timer containing %s",
      async (_description, changes) => {
        const owner = createOwner();

        await mutate(
          owner,
          "practice.startTimer",
          { title: "Guitar practice" },
        );

        expect(
          await readGrowthPracticeTimer(owner),
        ).toBeDefined();

        await growthAdminCurrentTimerDocument(
          harness.database,
          owner,
        ).update(changes);

        await expect(
          readGrowthPracticeTimer(owner),
        ).rejects.toMatchObject(integrityError);
      },
    );

    it("rejects a timer with foreign ownership metadata", async () => {
      const owner = createOwner();
      const outsider = harness.createUser();

      await mutate(
        owner,
        "practice.startTimer",
        { title: "Guitar practice" },
      );

      await growthAdminCurrentTimerDocument(
        harness.database,
        owner,
      ).update({
        userId: outsider,
      });

      await expect(
        readGrowthPracticeTimer(owner),
      ).rejects.toMatchObject(integrityError);
    });

    /* =====================================================
       Immutable revision integrity fixtures
    ===================================================== */

    async function createCorrectedSession(owner: string) {
      await recordSession(owner);

      const [original] =
        await readGrowthPracticeSessions(owner);

      await mutate(
        owner,
        "practice.correctSession",
        {
          entityId: original.id,
          expectedVersion: original.version,
          changes: {
            title: "Corrected guitar practice",
          },
        },
        randomUUID(),
        at(1),
      );

      const detail =
        await readGrowthPracticeSessionDetail(
          owner,
          original.id,
        );

      expect(detail).not.toBeNull();
      expect(detail?.revisions).toHaveLength(2);

      return detail!;
    }

    async function expectInvalidHistory(
      owner: string,
      sessionId: string,
    ): Promise<void> {
      await expect(
        readGrowthPracticeSessionRevisions(
          owner,
          sessionId,
        ),
      ).rejects.toMatchObject(integrityError);

      await expect(
        readGrowthPracticeSessionDetail(
          owner,
          sessionId,
        ),
      ).rejects.toMatchObject(integrityError);
    }

    /* =====================================================
       Revision document identity and schema integrity
    ===================================================== */

    it.each([
      ["incorrect document identity", {
        id: "incorrect-revision-id",
      }],
      ["foreign ownership metadata", {
        userId: "foreign-user",
      }],
      ["invalid snapshot duration", {
        "snapshot.durationMs": -1,
      }],
    ] as const)(
      "rejects a revision containing %s",
      async (_description, changes) => {
        const owner = createOwner();

        const { session, revisions } =
          await createCorrectedSession(owner);

        await revisionDocument(
          owner,
          revisions[0].id,
        ).update(changes);

        await expectInvalidHistory(
          owner,
          session.id,
        );
      },
    );

    /* =====================================================
       Missing and inconsistent revision chains
    ===================================================== */

    it("rejects history with a missing initial revision", async () => {
      const owner = createOwner();

      const { session, revisions } =
        await createCorrectedSession(owner);

      await revisionDocument(
        owner,
        revisions[1].id,
      ).delete();

      await expectInvalidHistory(
        owner,
        session.id,
      );
    });

    it("rejects history with a missing intermediate revision", async () => {
      const owner = createOwner();

      const corrected =
        await createCorrectedSession(owner);

      await mutate(
        owner,
        "practice.correctSession",
        {
          entityId: corrected.session.id,
          expectedVersion: corrected.session.version,
          changes: {
            notes: "Additional practice notes.",
          },
        },
        randomUUID(),
        at(2),
      );

      const detail =
        await readGrowthPracticeSessionDetail(
          owner,
          corrected.session.id,
        );

      expect(detail?.revisions).toHaveLength(3);

      await revisionDocument(
        owner,
        detail!.revisions[1].id,
      ).delete();

      await expectInvalidHistory(
        owner,
        corrected.session.id,
      );
    });

    it("rejects an incorrect predecessor reference", async () => {
      const owner = createOwner();

      const { session, revisions } =
        await createCorrectedSession(owner);

      await revisionDocument(
        owner,
        revisions[0].id,
      ).update({
        previousRevisionId: randomUUID(),
      });

      await expectInvalidHistory(
        owner,
        session.id,
      );
    });

    it("rejects a revision recorded before its predecessor", async () => {
      const owner = createOwner();

      const { session, revisions } =
        await createCorrectedSession(owner);

      await revisionDocument(
        owner,
        revisions[0].id,
      ).update({
        recordedAt: at(-1),
      });

      await expectInvalidHistory(
        owner,
        session.id,
      );
    });

    /* =====================================================
       Immutable recording provenance
    ===================================================== */

    it("rejects changing manual recording provenance to timer", async () => {
      const owner = createOwner();

      const { session, revisions } =
        await createCorrectedSession(owner);

      await revisionDocument(
        owner,
        revisions[0].id,
      ).update({
        "snapshot.source": "timer",
        "snapshot.timerId": randomUUID(),
      });

      await expectInvalidHistory(
        owner,
        session.id,
      );
    });

    it("rejects changing the original timer identity", async () => {
      const owner = createOwner();

      await mutate(
        owner,
        "practice.startTimer",
        { title: "Timed practice" },
      );

      const timer =
        (await readGrowthPracticeTimer(owner))!;

      await mutate(
        owner,
        "practice.finishTimer",
        {
          timerId: timer.timerId,
          expectedVersion: timer.version,
        },
        randomUUID(),
        at(10),
      );

      const [original] =
        await readGrowthPracticeSessions(owner);

      expect(original.source).toBe("timer");
      expect(original.timerId).toBe(timer.timerId);

      await mutate(
        owner,
        "practice.correctSession",
        {
          entityId: original.id,
          expectedVersion: original.version,
          changes: {
            title: "Corrected timed practice",
          },
        },
        randomUUID(),
        at(11),
      );

      const detail =
        await readGrowthPracticeSessionDetail(
          owner,
          original.id,
        );

      expect(detail?.revisions).toHaveLength(2);

      await revisionDocument(
        owner,
        detail!.revisions[0].id,
      ).update({
        "snapshot.timerId": randomUUID(),
      });

      await expectInvalidHistory(
        owner,
        original.id,
      );
    });

    /* =====================================================
       Invalid historical transitions
    ===================================================== */

    it("rejects a correction containing no actual changes", async () => {
      const owner = createOwner();

      const { session, revisions } =
        await createCorrectedSession(owner);

      await revisionDocument(
        owner,
        revisions[0].id,
      ).update({
        snapshot: revisions[1].snapshot,
      });

      await expectInvalidHistory(
        owner,
        session.id,
      );
    });

    it("rejects restoration without a preceding void", async () => {
      const owner = createOwner();

      const { session, revisions } =
        await createCorrectedSession(owner);

      await revisionDocument(
        owner,
        revisions[0].id,
      ).update({
        action: "restored",
        snapshot: revisions[1].snapshot,
      });

      await expectInvalidHistory(
        owner,
        session.id,
      );
    });

    it("rejects a void revision that changes activity fields", async () => {
      const owner = createOwner();

      await recordSession(owner);

      const [original] =
        await readGrowthPracticeSessions(owner);

      await mutate(
        owner,
        "practice.voidSession",
        {
          entityId: original.id,
          expectedVersion: original.version,
        },
        randomUUID(),
        at(1),
      );

      const detail =
        await readGrowthPracticeSessionDetail(
          owner,
          original.id,
        );

      expect(detail?.revisions).toHaveLength(2);

      await revisionDocument(
        owner,
        detail!.revisions[0].id,
      ).update({
        "snapshot.title": "Unexpected title change",
      });

      await expectInvalidHistory(
        owner,
        original.id,
      );
    });

    /* =====================================================
       Current projection and revision consistency
    ===================================================== */

    it.each([
      ["incorrect revision pointer", {
        currentRevisionId: "incorrect-revision-id",
      }],
      ["inconsistent revision timestamp", {
        updatedAt: at(2),
      }],
      ["inconsistent snapshot fields", {
        title: "Unexpected projection title",
      }],
    ] as const)(
      "rejects session detail with %s",
      async (_description, changes) => {
        const owner = createOwner();

        const { session, revisions } =
          await createCorrectedSession(owner);

        await sessionDocument(
          owner,
          session.id,
        ).update(changes);

        // Each document remains individually readable.
        expect(
          await readGrowthPracticeSession(
            owner,
            session.id,
          ),
        ).toMatchObject(changes);

        expect(
          await readGrowthPracticeSessionRevisions(
            owner,
            session.id,
          ),
        ).toEqual(revisions);

        // Combining them must detect the inconsistency.
        await expect(
          readGrowthPracticeSessionDetail(
            owner,
            session.id,
          ),
        ).rejects.toMatchObject(integrityError);
      },
    );

    it("rejects session detail when its latest revision is missing", async () => {
      const owner = createOwner();

      const { session, revisions } =
        await createCorrectedSession(owner);

      await revisionDocument(
        owner,
        revisions[0].id,
      ).delete();

      expect(
        await readGrowthPracticeSession(
          owner,
          session.id,
        ),
      ).toEqual(session);

      expect(
        await readGrowthPracticeSessionRevisions(
          owner,
          session.id,
        ),
      ).toEqual([revisions[1]]);

      await expect(
        readGrowthPracticeSessionDetail(
          owner,
          session.id,
        ),
      ).rejects.toMatchObject(integrityError);
    });

    it("rejects an existing session with entirely missing history", async () => {
      const owner = createOwner();

      await recordSession(owner);

      const [session] =
        await readGrowthPracticeSessions(owner);

      await revisionDocument(
        owner,
        session.currentRevisionId,
      ).delete();

      expect(
        await readGrowthPracticeSession(
          owner,
          session.id,
        ),
      ).toEqual(session);

      expect(
        await readGrowthPracticeSessionRevisions(
          owner,
          session.id,
        ),
      ).toEqual([]);

      await expect(
        readGrowthPracticeSessionDetail(
          owner,
          session.id,
        ),
      ).rejects.toMatchObject(integrityError);
    });

    /* =====================================================
       Authentication and user isolation fixtures
    ===================================================== */

    const practiceReadTargets = [
      "sessions",
      "session",
      "history",
      "detail",
      "timer",
    ] as const;

    type PracticeReadTarget =
      (typeof practiceReadTargets)[number];

    async function createPracticeSecurityFixture(
      owner: string,
    ) {
      await recordSession(owner);

      const [session] =
        await readGrowthPracticeSessions(owner);

      await mutate(
        owner,
        "practice.startTimer",
        {
          title: "Active security fixture timer",
        },
      );

      return session;
    }

    function requestPracticeRead(
      target: PracticeReadTarget,
      owner: string,
      sessionId: string,
      options?: { signal?: AbortSignal },
    ) {
      switch (target) {
        case "sessions":
          return readGrowthPracticeSessions(
            owner,
            options,
          );

        case "session":
          return readGrowthPracticeSession(
            owner,
            sessionId,
            options,
          );

        case "history":
          return readGrowthPracticeSessionRevisions(
            owner,
            sessionId,
            options,
          );

        case "detail":
          return readGrowthPracticeSessionDetail(
            owner,
            sessionId,
            options,
          );

        case "timer":
          return readGrowthPracticeTimer(
            owner,
            options,
          );
      }
    }

    /* =====================================================
       Cross-user authentication boundaries
    ===================================================== */

    it.each(practiceReadTargets)(
      "denies authenticated cross-user %s reads",
      async (target) => {
        const owner = createOwner();
        const outsider = harness.createUser();

        const session =
          await createPracticeSecurityFixture(owner);

        authenticate(outsider);

        await expect(
          requestPracticeRead(
            target,
            owner,
            session.id,
          ),
        ).rejects.toMatchObject({
          code: "permission-denied",
        });
      },
    );

    /* =====================================================
       Unauthenticated access boundaries
    ===================================================== */

    it.each(practiceReadTargets)(
      "denies unauthenticated %s reads",
      async (target) => {
        const owner = createOwner();

        const session =
          await createPracticeSecurityFixture(owner);

        clientBinding.database =
          harness.unauthenticatedDatabase();

        await expect(
          requestPracticeRead(
            target,
            owner,
            session.id,
          ),
        ).rejects.toMatchObject({
          code: "permission-denied",
        });
      },
    );

    /* =====================================================
       Independent authenticated user data
    ===================================================== */

    it("isolates practice session collections between users", async () => {
      const firstOwner = createOwner();

      await recordSession(firstOwner, {
        title: "First owner's practice",
      });

      const secondOwner = createOwner();

      await recordSession(secondOwner, {
        title: "Second owner's practice",
      });

      authenticate(firstOwner);

      const firstSessions =
        await readGrowthPracticeSessions(firstOwner);

      expect(firstSessions).toHaveLength(1);
      expect(firstSessions[0]).toMatchObject({
        userId: firstOwner,
        title: "First owner's practice",
      });

      authenticate(secondOwner);

      const secondSessions =
        await readGrowthPracticeSessions(secondOwner);

      expect(secondSessions).toHaveLength(1);
      expect(secondSessions[0]).toMatchObject({
        userId: secondOwner,
        title: "Second owner's practice",
      });

      expect(firstSessions[0].id)
        .not.toBe(secondSessions[0].id);
    });

    it("isolates individual sessions and revision histories between users", async () => {
      const firstOwner = createOwner();

      const first =
        await createCorrectedSession(firstOwner);

      const secondOwner = createOwner();

      const second =
        await createCorrectedSession(secondOwner);

      authenticate(firstOwner);

      expect(
        await readGrowthPracticeSessionDetail(
          firstOwner,
          first.session.id,
        ),
      ).toEqual(first);

      expect(
        await readGrowthPracticeSession(
          firstOwner,
          second.session.id,
        ),
      ).toBeNull();

      expect(
        await readGrowthPracticeSessionRevisions(
          firstOwner,
          second.session.id,
        ),
      ).toEqual([]);

      expect(
        await readGrowthPracticeSessionDetail(
          firstOwner,
          second.session.id,
        ),
      ).toBeNull();

      authenticate(secondOwner);

      expect(
        await readGrowthPracticeSessionDetail(
          secondOwner,
          second.session.id,
        ),
      ).toEqual(second);

      expect(
        await readGrowthPracticeSession(
          secondOwner,
          first.session.id,
        ),
      ).toBeNull();

      expect(
        await readGrowthPracticeSessionRevisions(
          secondOwner,
          first.session.id,
        ),
      ).toEqual([]);

      expect(
        await readGrowthPracticeSessionDetail(
          secondOwner,
          first.session.id,
        ),
      ).toBeNull();
    });

    it("isolates persistent timers between authenticated users", async () => {
      const firstOwner = createOwner();

      await mutate(
        firstOwner,
        "practice.startTimer",
        { title: "First owner's timer" },
      );

      const firstTimer =
        (await readGrowthPracticeTimer(firstOwner))!;

      const secondOwner = createOwner();

      expect(
        await readGrowthPracticeTimer(secondOwner),
      ).toBeUndefined();

      await mutate(
        secondOwner,
        "practice.startTimer",
        { title: "Second owner's timer" },
      );

      const secondTimer =
        (await readGrowthPracticeTimer(secondOwner))!;

      expect(firstTimer.timerId)
        .not.toBe(secondTimer.timerId);

      expect(firstTimer.userId).toBe(firstOwner);
      expect(secondTimer.userId).toBe(secondOwner);

      authenticate(firstOwner);

      await mutate(
        firstOwner,
        "practice.discardTimer",
        {
          timerId: firstTimer.timerId,
          expectedVersion: firstTimer.version,
        },
        randomUUID(),
        at(1),
      );

      expect(
        await readGrowthPracticeTimer(firstOwner),
      ).toBeUndefined();

      authenticate(secondOwner);

      expect(
        await readGrowthPracticeTimer(secondOwner),
      ).toEqual(secondTimer);
    });

    /* =====================================================
       Corruption isolation
    ===================================================== */

    it("isolates corrupted session documents to their owning user", async () => {
      const firstOwner = createOwner();

      await recordSession(firstOwner);

      const [firstSession] =
        await readGrowthPracticeSessions(firstOwner);

      const secondOwner = createOwner();

      await recordSession(secondOwner);

      const [secondSession] =
        await readGrowthPracticeSessions(secondOwner);

      await sessionDocument(
        firstOwner,
        firstSession.id,
      ).update({
        durationMs: -1,
      });

      expect(
        await readGrowthPracticeSessions(secondOwner),
      ).toEqual([secondSession]);

      expect(
        await readGrowthPracticeSessionDetail(
          secondOwner,
          secondSession.id,
        ),
      ).toMatchObject({
        session: secondSession,
      });

      authenticate(firstOwner);

      await expect(
        readGrowthPracticeSessions(firstOwner),
      ).rejects.toMatchObject(integrityError);
    });

    it("isolates corrupted timer documents to their owning user", async () => {
      const firstOwner = createOwner();

      await mutate(
        firstOwner,
        "practice.startTimer",
        { title: "First owner's timer" },
      );

      const secondOwner = createOwner();

      await mutate(
        secondOwner,
        "practice.startTimer",
        { title: "Second owner's timer" },
      );

      const secondTimer =
        await readGrowthPracticeTimer(secondOwner);

      expect(secondTimer).toBeDefined();

      await growthAdminCurrentTimerDocument(
        harness.database,
        firstOwner,
      ).update({
        accumulatedDurationMs: -1,
      });

      expect(
        await readGrowthPracticeTimer(secondOwner),
      ).toEqual(secondTimer);

      authenticate(firstOwner);

      await expect(
        readGrowthPracticeTimer(firstOwner),
      ).rejects.toMatchObject(integrityError);
    });

    /* =====================================================
       Cooperative cancellation
    ===================================================== */

    it.each(practiceReadTargets)(
      "rejects a cancelled %s request",
      async (target) => {
        const owner = createOwner();

        const session =
          await createPracticeSecurityFixture(owner);

        const controller = new AbortController();

        controller.abort();

        await expect(
          requestPracticeRead(
            target,
            owner,
            session.id,
            {
              signal: controller.signal,
            },
          ),
        ).rejects.toMatchObject({
          name: "RequestCancelledError",
        });
      },
    );

    it("rejects cancellation during a server-backed practice detail read", async () => {
      const owner = createOwner();

      const detail =
        await createCorrectedSession(owner);

      const controller = new AbortController();

      const request =
        readGrowthPracticeSessionDetail(
          owner,
          detail.session.id,
          {
            signal: controller.signal,
          },
        );

      controller.abort();

      await expect(request)
        .rejects.toMatchObject({
          name: "RequestCancelledError",
        });
    });

    it("does not affect subsequent independent reads after cancellation", async () => {
      const owner = createOwner();

      const detail =
        await createCorrectedSession(owner);

      const cancelledController =
        new AbortController();

      const activeController =
        new AbortController();

      cancelledController.abort();

      await expect(
        readGrowthPracticeSessionDetail(
          owner,
          detail.session.id,
          {
            signal: cancelledController.signal,
          },
        ),
      ).rejects.toMatchObject({
        name: "RequestCancelledError",
      });

      expect(
        await readGrowthPracticeSessionDetail(
          owner,
          detail.session.id,
          {
            signal: activeController.signal,
          },
        ),
      ).toEqual(detail);

      expect(
        activeController.signal.aborted,
      ).toBe(false);

      expect(
        await readGrowthPracticeSessions(owner),
      ).toEqual([detail.session]);
    });

    /* =====================================================
       Concurrent session mutations
    ===================================================== */

    it("preserves independently recorded concurrent sessions", async () => {
      const owner = createOwner();

      const titles = [
        "Guitar practice",
        "Language practice",
        "Programming practice",
      ];

      const results = await Promise.all(
        titles.map((title) =>
          recordSession(owner, { title }),
        ),
      );

      const sessions =
        await readGrowthPracticeSessions(owner);

      expect(sessions).toHaveLength(3);

      expect(
        sessions.map((session) => session.title).sort(),
      ).toEqual([...titles].sort());

      expect(
        sessions.map((session) => session.id).sort(),
      ).toEqual(
        results.map((result) => result.entityId).sort(),
      );

      for (const session of sessions) {
        const detail =
          await readGrowthPracticeSessionDetail(
            owner,
            session.id,
          );

        expect(detail?.session).toEqual(session);
        expect(detail?.revisions).toHaveLength(1);
        expect(session.version).toBe(1);
        expect(session.revisionNumber).toBe(1);
      }
    }, 60000);

    it("exposes only the authoritative concurrent correction", async () => {
      const owner = createOwner();

      const recorded = await recordSession(owner);

      const outcomes = await Promise.allSettled(
        ["Correction A", "Correction B"].map((title) =>
          mutate(
            owner,
            "practice.correctSession",
            {
              entityId: recorded.entityId,
              expectedVersion: 1,
              changes: { title },
            },
            randomUUID(),
            at(1),
          ),
        ),
      );

      expect(
        outcomes.filter(
          (outcome) => outcome.status === "fulfilled",
        ),
      ).toHaveLength(1);

      expect(
        outcomes.find(
          (outcome) => outcome.status === "rejected",
        ),
      ).toMatchObject({
        status: "rejected",
        reason: { code: "VERSION_CONFLICT" },
      });

      const detail =
        await readGrowthPracticeSessionDetail(
          owner,
          recorded.entityId,
        );

      expect(detail).not.toBeNull();

      const winnerIndex = outcomes.findIndex(
        (outcome) => outcome.status === "fulfilled",
      );

      expect(detail?.session).toMatchObject({
        title: ["Correction A", "Correction B"][winnerIndex],
        version: 2,
        revisionNumber: 2,
        status: "recorded",
      });

      expect(detail?.revisions).toHaveLength(2);

      expect(detail?.revisions[0]).toMatchObject({
        revisionNumber: 2,
        action: "corrected",
      });

      expect(detail?.revisions[1]).toMatchObject({
        revisionNumber: 1,
        action: "created",
      });
    }, 60000);

    it("preserves one revision chain during competing void operations", async () => {
      const owner = createOwner();

      const recorded = await recordSession(owner);

      const outcomes = await Promise.allSettled(
        ["Reason A", "Reason B"].map((reason) =>
          mutate(
            owner,
            "practice.voidSession",
            {
              entityId: recorded.entityId,
              expectedVersion: 1,
              reason,
            },
            randomUUID(),
            at(1),
          ),
        ),
      );

      expect(
        outcomes.filter(
          (outcome) => outcome.status === "fulfilled",
        ),
      ).toHaveLength(1);

      expect(
        outcomes.find(
          (outcome) => outcome.status === "rejected",
        ),
      ).toMatchObject({
        status: "rejected",
        reason: { code: "VERSION_CONFLICT" },
      });

      const detail =
        await readGrowthPracticeSessionDetail(
          owner,
          recorded.entityId,
        );

      expect(detail?.session).toMatchObject({
        status: "voided",
        version: 2,
        revisionNumber: 2,
      });

      expect(detail?.revisions).toHaveLength(2);

      expect(detail?.revisions[0]).toMatchObject({
        action: "voided",
        revisionNumber: 2,
      });

      expect(
        await readGrowthPracticeSessions(owner, {
          status: "recorded",
        }),
      ).toEqual([]);

      expect(
        await readGrowthPracticeSessions(owner, {
          status: "voided",
        }),
      ).toEqual([detail?.session]);
    }, 60000);

    it("preserves consistency during competing correction and void operations", async () => {
      const owner = createOwner();

      const recorded = await recordSession(owner);

      const outcomes = await Promise.allSettled([
        mutate(
          owner,
          "practice.correctSession",
          {
            entityId: recorded.entityId,
            expectedVersion: 1,
            changes: {
              title: "Corrected practice",
            },
          },
          randomUUID(),
          at(1),
        ),

        mutate(
          owner,
          "practice.voidSession",
          {
            entityId: recorded.entityId,
            expectedVersion: 1,
            reason: "Recorded incorrectly",
          },
          randomUUID(),
          at(1),
        ),
      ]);

      expect(
        outcomes.filter(
          (outcome) => outcome.status === "fulfilled",
        ),
      ).toHaveLength(1);

      expect(
        outcomes.find(
          (outcome) => outcome.status === "rejected",
        ),
      ).toMatchObject({
        status: "rejected",
        reason: { code: "VERSION_CONFLICT" },
      });

      const detail =
        await readGrowthPracticeSessionDetail(
          owner,
          recorded.entityId,
        );

      expect(detail?.revisions).toHaveLength(2);

      expect(detail?.session).toMatchObject({
        version: 2,
        revisionNumber: 2,
      });

      if (outcomes[0].status === "fulfilled") {
        expect(detail?.session).toMatchObject({
          title: "Corrected practice",
          status: "recorded",
        });

        expect(detail?.revisions[0].action)
          .toBe("corrected");
      } else {
        expect(detail?.session).toMatchObject({
          title: "Guitar practice",
          status: "voided",
        });

        expect(detail?.revisions[0].action)
          .toBe("voided");
      }
    }, 60000);

    it("deduplicates concurrent recording replays", async () => {
      const owner = createOwner();

      const operationId = randomUUID();

      const results = await Promise.all([
        recordSession(owner, {}, operationId),
        recordSession(owner, {}, operationId),
        recordSession(owner, {}, operationId),
      ]);

      expect(
        new Set(
          results.map((result) => result.entityId),
        ).size,
      ).toBe(1);

      const sessions =
        await readGrowthPracticeSessions(owner);

      expect(sessions).toHaveLength(1);

      expect(sessions[0]).toMatchObject({
        id: results[0].entityId,
        version: 1,
        revisionNumber: 1,
      });

      const detail =
        await readGrowthPracticeSessionDetail(
          owner,
          results[0].entityId,
        );

      expect(detail?.revisions).toHaveLength(1);
      expect(detail?.session).toEqual(sessions[0]);
    }, 60000);

    it("deduplicates concurrent correction replays", async () => {
      const owner = createOwner();

      const recorded = await recordSession(owner);

      const operationId = randomUUID();

      const payload = {
        entityId: recorded.entityId,
        expectedVersion: 1,
        changes: {
          title: "Corrected exactly once",
        },
      };

      const results = await Promise.all(
        Array.from({ length: 3 }, () =>
          mutate(
            owner,
            "practice.correctSession",
            payload,
            operationId,
            at(1),
          ),
        ),
      );

      expect(
        results.every(
          (result) =>
            result.entityId === recorded.entityId,
        ),
      ).toBe(true);

      const detail =
        await readGrowthPracticeSessionDetail(
          owner,
          recorded.entityId,
        );

      expect(detail?.session).toMatchObject({
        title: "Corrected exactly once",
        version: 2,
        revisionNumber: 2,
      });

      expect(detail?.revisions).toHaveLength(2);

      expect(detail?.revisions[0]).toMatchObject({
        action: "corrected",
        revisionNumber: 2,
      });

      expect(detail?.revisions[1]).toMatchObject({
        action: "created",
        revisionNumber: 1,
      });
    }, 60000);

    /* =====================================================
       Concurrent timer mutations
    ===================================================== */

    it("preserves a singleton timer during competing starts", async () => {
      const owner = createOwner();

      const titles = [
        "Guitar timer",
        "Language timer",
      ];

      const outcomes = await Promise.allSettled(
        titles.map((title) =>
          mutate(
            owner,
            "practice.startTimer",
            { title },
          ),
        ),
      );

      expect(
        outcomes.filter(
          (outcome) => outcome.status === "fulfilled",
        ),
      ).toHaveLength(1);

      expect(
        outcomes.filter(
          (outcome) => outcome.status === "rejected",
        ),
      ).toHaveLength(1);

      const rejected = outcomes.find(
        (outcome) => outcome.status === "rejected",
      );

      if (rejected?.status !== "rejected") {
        throw new Error("Expected a rejected competing operation.");
      }

      expect(rejected.reason).toMatchObject({
        code: "INVALID_TRANSITION",
      });

      const winnerIndex = outcomes.findIndex(
        (outcome) => outcome.status === "fulfilled",
      );

      const timer = await readGrowthPracticeTimer(owner);

      expect(timer).toMatchObject({
        title: titles[winnerIndex],
        status: "running",
        version: 1,
        accumulatedDurationMs: 0,
        runningSince: TIMESTAMP,
      });

      expect(
        await readGrowthPracticeSessions(owner),
      ).toEqual([]);
    }, 60000);

    it("deduplicates concurrent timer start replays", async () => {
      const owner = createOwner();

      const operationId = randomUUID();

      const results = await Promise.all(
        Array.from({ length: 3 }, () =>
          mutate(
            owner,
            "practice.startTimer",
            {
              title: "Idempotent timer",
            },
            operationId,
          ),
        ),
      );

      expect(results[1]).toEqual(results[0]);
      expect(results[2]).toEqual(results[0]);

      const timer = await readGrowthPracticeTimer(owner);

      expect(timer).toMatchObject({
        title: "Idempotent timer",
        status: "running",
        version: 1,
        accumulatedDurationMs: 0,
        runningSince: TIMESTAMP,
      });

      expect(
        await readGrowthPracticeSessions(owner),
      ).toEqual([]);
    }, 60000);

    it("applies only one competing timer pause", async () => {
      const owner = createOwner();

      await mutate(
        owner,
        "practice.startTimer",
        { title: "Concurrent pause timer" },
      );

      const original =
        await readGrowthPracticeTimer(owner);

      expect(original).toBeDefined();

      const payload = {
        timerId: original!.timerId,
        expectedVersion: 1,
      };

      const outcomes = await Promise.allSettled([
        mutate(
          owner,
          "practice.pauseTimer",
          payload,
          randomUUID(),
          at(10),
        ),
        mutate(
          owner,
          "practice.pauseTimer",
          payload,
          randomUUID(),
          at(10),
        ),
      ]);

      expect(
        outcomes.filter(
          (outcome) => outcome.status === "fulfilled",
        ),
      ).toHaveLength(1);

      expect(
        outcomes.find(
          (outcome) => outcome.status === "rejected",
        ),
      ).toMatchObject({
        status: "rejected",
        reason: { code: "VERSION_CONFLICT" },
      });

      const timer = await readGrowthPracticeTimer(owner);

      expect(timer).toMatchObject({
        timerId: original!.timerId,
        status: "paused",
        version: 2,
        accumulatedDurationMs: 600000,
      });

      expect(timer?.runningSince).toBeUndefined();

      expect(
        await readGrowthPracticeSessions(owner),
      ).toEqual([]);
    }, 60000);

    it("preserves atomic consistency during competing pause and finish operations", async () => {
      const owner = createOwner();

      await mutate(
        owner,
        "practice.startTimer",
        { title: "Pause or finish timer" },
      );

      const original =
        await readGrowthPracticeTimer(owner);

      expect(original).toBeDefined();

      const payload = {
        timerId: original!.timerId,
        expectedVersion: 1,
      };

      const outcomes = await Promise.allSettled([
        mutate(
          owner,
          "practice.pauseTimer",
          payload,
          randomUUID(),
          at(10),
        ),
        mutate(
          owner,
          "practice.finishTimer",
          payload,
          randomUUID(),
          at(10),
        ),
      ]);

      expect(
        outcomes.filter(
          (outcome) => outcome.status === "fulfilled",
        ),
      ).toHaveLength(1);

      expect(
        outcomes.filter(
          (outcome) => outcome.status === "rejected",
        ),
      ).toHaveLength(1);

      const rejected = outcomes.find(
        (outcome) => outcome.status === "rejected",
      );

      if (rejected?.status !== "rejected") {
        throw new Error("Expected a rejected competing operation.");
      }

      expect(rejected.reason).toMatchObject({
        code: outcomes[0].status === "fulfilled"
          ? "VERSION_CONFLICT"
          : "NOT_FOUND",
      });

      const timer = await readGrowthPracticeTimer(owner);

      const sessions =
        await readGrowthPracticeSessions(owner);

      if (outcomes[0].status === "fulfilled") {
        expect(timer).toMatchObject({
          timerId: original!.timerId,
          status: "paused",
          version: 2,
          accumulatedDurationMs: 600000,
        });

        expect(timer?.runningSince).toBeUndefined();
        expect(sessions).toEqual([]);
      } else {
        expect(timer).toBeUndefined();
        expect(sessions).toHaveLength(1);

        expect(sessions[0]).toMatchObject({
          title: "Pause or finish timer",
          source: "timer",
          timerId: original!.timerId,
          status: "recorded",
          durationMs: 600000,
          version: 1,
          revisionNumber: 1,
        });

        const detail =
          await readGrowthPracticeSessionDetail(
            owner,
            sessions[0].id,
          );

        expect(detail?.session).toEqual(sessions[0]);
        expect(detail?.revisions).toHaveLength(1);

        expect(detail?.revisions[0]).toMatchObject({
          action: "created",
          revisionNumber: 1,
        });
      }
    }, 60000);

    it("creates only one session during competing timer completions", async () => {
      const owner = createOwner();

      await mutate(
        owner,
        "practice.startTimer",
        { title: "Competing completion timer" },
      );

      const original =
        await readGrowthPracticeTimer(owner);

      expect(original).toBeDefined();

      const outcomes = await Promise.allSettled(
        ["Completion A", "Completion B"].map((notes) =>
          mutate(
            owner,
            "practice.finishTimer",
            {
              timerId: original!.timerId,
              expectedVersion: 1,
              notes,
            },
            randomUUID(),
            at(15),
          ),
        ),
      );

      expect(
        outcomes.filter(
          (outcome) => outcome.status === "fulfilled",
        ),
      ).toHaveLength(1);

      expect(
        outcomes.filter(
          (outcome) => outcome.status === "rejected",
        ),
      ).toHaveLength(1);

      const rejected = outcomes.find(
        (outcome) => outcome.status === "rejected",
      );

      if (rejected?.status !== "rejected") {
        throw new Error("Expected a rejected competing operation.");
      }

      expect(rejected.reason).toMatchObject({
        code: "NOT_FOUND",
      });

      const winnerIndex = outcomes.findIndex(
        (outcome) => outcome.status === "fulfilled",
      );

      expect(
        await readGrowthPracticeTimer(owner),
      ).toBeUndefined();

      const sessions =
        await readGrowthPracticeSessions(owner);

      expect(sessions).toHaveLength(1);

      expect(sessions[0]).toMatchObject({
        title: "Competing completion timer",
        notes: ["Completion A", "Completion B"][winnerIndex],
        source: "timer",
        timerId: original!.timerId,
        status: "recorded",
        durationMs: 900000,
        startedAt: TIMESTAMP,
        endedAt: at(15),
        version: 1,
        revisionNumber: 1,
      });

      const detail =
        await readGrowthPracticeSessionDetail(
          owner,
          sessions[0].id,
        );

      expect(detail?.session).toEqual(sessions[0]);
      expect(detail?.revisions).toHaveLength(1);

      expect(detail?.revisions[0]).toMatchObject({
        action: "created",
        revisionNumber: 1,
      });
    }, 60000);

    it("deduplicates concurrent timer completion replays", async () => {
      const owner = createOwner();

      await mutate(
        owner,
        "practice.startTimer",
        { title: "Idempotent completion timer" },
      );

      const original =
        await readGrowthPracticeTimer(owner);

      expect(original).toBeDefined();

      const operationId = randomUUID();

      const payload = {
        timerId: original!.timerId,
        expectedVersion: 1,
        notes: "Completed exactly once",
      };

      const results = await Promise.all(
        Array.from({ length: 3 }, () =>
          mutate(
            owner,
            "practice.finishTimer",
            payload,
            operationId,
            at(20),
          ),
        ),
      );

      expect(results[1]).toEqual(results[0]);
      expect(results[2]).toEqual(results[0]);

      expect(
        await readGrowthPracticeTimer(owner),
      ).toBeUndefined();

      const sessions =
        await readGrowthPracticeSessions(owner);

      expect(sessions).toHaveLength(1);

      expect(sessions[0]).toMatchObject({
        title: "Idempotent completion timer",
        notes: "Completed exactly once",
        source: "timer",
        timerId: original!.timerId,
        status: "recorded",
        durationMs: 1200000,
        version: 1,
        revisionNumber: 1,
      });

      const detail =
        await readGrowthPracticeSessionDetail(
          owner,
          sessions[0].id,
        );

      expect(detail?.session).toEqual(sessions[0]);
      expect(detail?.revisions).toHaveLength(1);

      expect(detail?.revisions[0]).toMatchObject({
        action: "created",
        revisionNumber: 1,
      });
    }, 60000);

    /* =====================================================
       Concurrent read consistency
    ===================================================== */

    async function requirePracticeDetail(
      owner: string,
      sessionId: string,
    ) {
      const detail =
        await readGrowthPracticeSessionDetail(
          owner,
          sessionId,
        );

      if (!detail) {
        throw new Error(
          "Expected an existing practice session.",
        );
      }

      return detail;
    }

    function expectConsistentPracticeDetail(
      detail: Awaited<
        ReturnType<typeof requirePracticeDetail>
      >,
    ) {
      const { session, revisions } = detail;

      expect(revisions).toHaveLength(
        session.revisionNumber,
      );

      expect(revisions[0]).toMatchObject({
        id: session.currentRevisionId,
        userId: session.userId,
        entityId: session.id,
        entityType: "practice-session",
        revisionNumber: session.revisionNumber,
        recordedAt: session.updatedAt,
      });

      expect(session).toMatchObject(
        revisions[0].snapshot,
      );

      expect(
        revisions.map(
          (revision) => revision.revisionNumber,
        ),
      ).toEqual(
        Array.from(
          { length: session.revisionNumber },
          (_, index) =>
            session.revisionNumber - index,
        ),
      );

      for (
        let index = 0;
        index < revisions.length - 1;
        index++
      ) {
        expect(
          revisions[index].previousRevisionId,
        ).toBe(revisions[index + 1].id);
      }

      expect(
        revisions[revisions.length - 1],
      ).toMatchObject({
        action: "created",
        revisionNumber: 1,
        recordedAt: session.createdAt,
      });
    }

    it("returns a coherent detail during a concurrent correction", async () => {
      const owner = createOwner();

      const recorded = await recordSession(owner);

      const before = await requirePracticeDetail(
        owner,
        recorded.entityId,
      );

      const [observed, mutation] = await Promise.all([
        requirePracticeDetail(
          owner,
          recorded.entityId,
        ),

        mutate(
          owner,
          "practice.correctSession",
          {
            entityId: recorded.entityId,
            expectedVersion: 1,
            changes: {
              title: "Concurrently corrected practice",
              notes: "Updated practice notes",
            },
          },
          randomUUID(),
          at(1),
        ),
      ]);

      expect(mutation.changed).toBe(true);

      expectConsistentPracticeDetail(observed);

      const after = await requirePracticeDetail(
        owner,
        recorded.entityId,
      );

      expectConsistentPracticeDetail(after);

      expect(after.session).toMatchObject({
        title: "Concurrently corrected practice",
        notes: "Updated practice notes",
        status: "recorded",
        version: 2,
        revisionNumber: 2,
      });

      expect(after.revisions[0].action)
        .toBe("corrected");

      expect(after.revisions.slice(1))
        .toEqual(before.revisions);

      expect([1, 2]).toContain(
        observed.session.version,
      );

      expect(observed).toEqual(
        observed.session.version === 1
          ? before
          : after,
      );
    }, 60000);

    it("returns a coherent detail during a concurrent void", async () => {
      const owner = createOwner();

      const recorded = await recordSession(owner);

      const before = await requirePracticeDetail(
        owner,
        recorded.entityId,
      );

      const [observed, mutation] = await Promise.all([
        requirePracticeDetail(
          owner,
          recorded.entityId,
        ),

        mutate(
          owner,
          "practice.voidSession",
          {
            entityId: recorded.entityId,
            expectedVersion: 1,
            reason: "Concurrent lifecycle change",
          },
          randomUUID(),
          at(1),
        ),
      ]);

      expect(mutation.changed).toBe(true);

      expectConsistentPracticeDetail(observed);

      const after = await requirePracticeDetail(
        owner,
        recorded.entityId,
      );

      expectConsistentPracticeDetail(after);

      expect(after.session).toMatchObject({
        status: "voided",
        version: 2,
        revisionNumber: 2,
      });

      expect(after.revisions[0].action)
        .toBe("voided");

      expect(after.revisions.slice(1))
        .toEqual(before.revisions);

      expect([1, 2]).toContain(
        observed.session.version,
      );

      expect(observed).toEqual(
        observed.session.version === 1
          ? before
          : after,
      );

      expect(
        await readGrowthPracticeSessions(owner, {
          status: "recorded",
        }),
      ).toEqual([]);

      expect(
        await readGrowthPracticeSessions(owner, {
          status: "voided",
        }),
      ).toEqual([after.session]);
    }, 60000);

    it("returns a coherent detail during a concurrent restoration", async () => {
      const owner = createOwner();

      const recorded = await recordSession(owner);

      await mutate(
        owner,
        "practice.voidSession",
        {
          entityId: recorded.entityId,
          expectedVersion: 1,
          reason: "Prepare restoration",
        },
        randomUUID(),
        at(1),
      );

      const before = await requirePracticeDetail(
        owner,
        recorded.entityId,
      );

      expect(before.session).toMatchObject({
        status: "voided",
        version: 2,
        revisionNumber: 2,
      });

      const [observed, mutation] = await Promise.all([
        requirePracticeDetail(
          owner,
          recorded.entityId,
        ),

        mutate(
          owner,
          "practice.restoreSession",
          {
            entityId: recorded.entityId,
            expectedVersion: 2,
            reason: "Restore valid practice",
          },
          randomUUID(),
          at(2),
        ),
      ]);

      expect(mutation.changed).toBe(true);

      expectConsistentPracticeDetail(observed);

      const after = await requirePracticeDetail(
        owner,
        recorded.entityId,
      );

      expectConsistentPracticeDetail(after);

      expect(after.session).toMatchObject({
        status: "recorded",
        version: 3,
        revisionNumber: 3,
      });

      expect(
        after.revisions.map(
          (revision) => revision.action,
        ),
      ).toEqual([
        "restored",
        "voided",
        "created",
      ]);

      expect(after.revisions.slice(1))
        .toEqual(before.revisions);

      expect([2, 3]).toContain(
        observed.session.version,
      );

      expect(observed).toEqual(
        observed.session.version === 2
          ? before
          : after,
      );

      expect(
        await readGrowthPracticeSessions(owner, {
          status: "recorded",
        }),
      ).toEqual([after.session]);

      expect(
        await readGrowthPracticeSessions(owner, {
          status: "voided",
        }),
      ).toEqual([]);
    }, 60000);

    it("preserves consistency across simultaneous detail requests", async () => {
      const owner = createOwner();

      const before = await createCorrectedSession(owner);

      const sessionId = before.session.id;

      const [observations, mutation] =
        await Promise.all([
          Promise.all(
            Array.from({ length: 5 }, () =>
              requirePracticeDetail(
                owner,
                sessionId,
              ),
            ),
          ),

          mutate(
            owner,
            "practice.correctSession",
            {
              entityId: sessionId,
              expectedVersion: 2,
              changes: {
                title: "Shared concurrent correction",
              },
            },
            randomUUID(),
            at(2),
          ),
        ]);

      expect(mutation.changed).toBe(true);

      const after = await requirePracticeDetail(
        owner,
        sessionId,
      );

      expectConsistentPracticeDetail(after);

      expect(after.session).toMatchObject({
        title: "Shared concurrent correction",
        version: 3,
        revisionNumber: 3,
      });

      expect(after.revisions.slice(1))
        .toEqual(before.revisions);

      expect(observations).toHaveLength(5);

      for (const observed of observations) {
        expectConsistentPracticeDetail(observed);

        expect([2, 3]).toContain(
          observed.session.version,
        );

        expect(observed).toEqual(
          observed.session.version === 2
            ? before
            : after,
        );
      }

      const stableReads = await Promise.all(
        Array.from({ length: 5 }, () =>
          requirePracticeDetail(
            owner,
            sessionId,
          ),
        ),
      );

      for (const detail of stableReads) {
        expect(detail).toEqual(after);
      }
    }, 60000);

    it("matches authoritative persisted sessions and immutable revisions", async () => {
      const owner = createOwner();

      const corrected =
        await createCorrectedSession(owner);

      const sessionId = corrected.session.id;

      await mutate(
        owner,
        "practice.voidSession",
        {
          entityId: sessionId,
          expectedVersion: 2,
          reason: "Persistence identity verification",
        },
        randomUUID(),
        at(2),
      );

      await mutate(
        owner,
        "practice.restoreSession",
        {
          entityId: sessionId,
          expectedVersion: 3,
          reason: "Restore persisted session",
        },
        randomUUID(),
        at(3),
      );

      const detail = await requirePracticeDetail(
        owner,
        sessionId,
      );

      expectConsistentPracticeDetail(detail);

      expect(detail.session).toMatchObject({
        status: "recorded",
        version: 4,
        revisionNumber: 4,
      });

      const storedSession =
        await sessionDocument(
          owner,
          sessionId,
        ).get();

      expect(storedSession.exists).toBe(true);

      expect(detail.session)
        .toEqual(storedSession.data());

      const storedRevisions = await harness.database
        .collection(COLLECTIONS.USERS)
        .doc(owner)
        .collection(
          COLLECTIONS.GROWTH_RECORD_REVISIONS,
        )
        .where(
          "entityType",
          "==",
          "practice-session",
        )
        .where("entityId", "==", sessionId)
        .get();

      expect(storedRevisions.size).toBe(4);

      const authoritativeHistory =
        storedRevisions.docs
          .map((document) => document.data())
          .sort(
            (first, second) =>
              second.revisionNumber -
              first.revisionNumber,
          );

      expect(detail.revisions)
        .toEqual(authoritativeHistory);

      expect(
        await readGrowthPracticeSession(
          owner,
          sessionId,
        ),
      ).toEqual(detail.session);

      expect(
        await readGrowthPracticeSessions(owner),
      ).toEqual([detail.session]);

      expect(
        await readGrowthPracticeSessionRevisions(
          owner,
          sessionId,
        ),
      ).toEqual(detail.revisions);

      expect(
        detail.revisions.map(
          (revision) => revision.action,
        ),
      ).toEqual([
        "restored",
        "voided",
        "corrected",
        "created",
      ]);
    }, 60000);
  },
);
