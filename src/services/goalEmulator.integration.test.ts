import { randomUUID } from "node:crypto";

import { deleteApp } from "firebase/app";

import {
  createUserWithEmailAndPassword,
  deleteUser,
  type User,
} from "firebase/auth";

import {
  getDocsFromServer,
  terminate,
} from "firebase/firestore";

import {
  initializeApp as initializeAdminApp,
  deleteApp as deleteAdminApp,
} from "firebase-admin/app";

import {
  getFirestore as getAdminFirestore,
} from "firebase-admin/firestore";

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { app, auth, db } from "@/lib/firebase/client";

import {
  goalHistoryEventsCollection,
} from "@/lib/firebase/goalReferences";

import {
  createEqualMilestoneConfiguration,
  createHybridIncreaseConfiguration,
} from "@/features/goals/testing/measurementCompatibilityFixtures";

import {
  createGoal,
  requireGoal,
  listGoals,
  updateGoal,
  transitionGoalLifecycle,
  transitionGoalArchival,
  GoalConflictError,
} from "./goalService";

import {
  createGoalMilestone,
  mutateGoalMilestone,
  createGoalAction,
  mutateGoalAction,
} from "./goalChildMutationService";

import {
  loadGoalChildren,
} from "./goalChildService";

import {
  loadGoalProgressHistory,
  listGoalConfigurationRevisions,
  listGoalPlanningRevisions,
} from "./goalHistoryService";

import {
  recordGoalProgress,
  correctGoalProgress,
  voidGoalProgress,
  restoreGoalProgress,
} from "./goalProgressService";

import type { Goal } from "@/types/goals";

/* =========================================================
   Emulator configuration
========================================================= */

const emulator = vi.hoisted(() => ({
  enabled: process.env.GOALS_EMULATOR_TESTS === "1",
  projectId: "demo-shangri-la",
  host: "127.0.0.1",
  authPort: Number(
    process.env.GOALS_TEST_AUTH_PORT ?? 9099,
  ),
  firestorePort: Number(
    process.env.GOALS_TEST_FIRESTORE_PORT ?? 8085,
  ),
}));

vi.mock("@/lib/firebase/client", async () => {
  if (!emulator.enabled) {
    return { app: null, auth: null, db: null };
  }

  const { initializeApp } = await import("firebase/app");

  const {
    connectAuthEmulator,
    getAuth,
  } = await import("firebase/auth");

  const {
    connectFirestoreEmulator,
    getFirestore,
  } = await import("firebase/firestore");

  const testApp = initializeApp(
    {
      projectId: emulator.projectId,
      apiKey: "demo-api-key",
    },
    "goals-service-integration",
  );

  const testAuth = getAuth(testApp);

  connectAuthEmulator(
    testAuth,
    `http://${emulator.host}:${emulator.authPort}`,
    { disableWarnings: true },
  );

  const testDb = getFirestore(testApp);

  connectFirestoreEmulator(
    testDb,
    emulator.host,
    emulator.firestorePort,
  );

  return {
    app: testApp,
    auth: testAuth,
    db: testDb,
  };
});

/* =========================================================
   Integration tests
========================================================= */

describe.skipIf(!emulator.enabled)(
  "Goal services against the Firebase emulator",
  () => {
    let adminApp: ReturnType<typeof initializeAdminApp>;
    let adminDb: ReturnType<typeof getAdminFirestore>;

    let user: User | undefined;
    let uid: string;
    let today: string;

    beforeAll(() => {
      vi.stubEnv(
        "FIREBASE_AUTH_EMULATOR_HOST",
        `${emulator.host}:${emulator.authPort}`,
      );

      vi.stubEnv(
        "FIRESTORE_EMULATOR_HOST",
        `${emulator.host}:${emulator.firestorePort}`,
      );

      adminApp = initializeAdminApp(
        { projectId: emulator.projectId },
        "goals-service-cleanup",
      );

      adminDb = getAdminFirestore(adminApp);
    });

    beforeEach(async () => {
      user = (
        await createUserWithEmailAndPassword(
          auth,
          `goals-service-${randomUUID()}@example.test`,
          `Fixture-${randomUUID()}`,
        )
      ).user;

      uid = user.uid;
      today = new Date().toISOString().slice(0, 10);
    }, 30_000);

    afterEach(async () => {
      if (!user) return;

      try {
        await adminDb.recursiveDelete(
          adminDb.collection("users").doc(user.uid),
        );
      } finally {
        await deleteUser(user);
        user = undefined;
      }
    }, 30_000);

    afterAll(async () => {
      const results = await Promise.allSettled([
        (async () => {
          await terminate(db);
          await deleteApp(app);
        })(),

        (async () => {
          await adminDb.terminate();
          await deleteAdminApp(adminApp);
        })(),
      ]);

      vi.unstubAllEnvs();

      for (const result of results) {
        if (result.status === "rejected") {
          throw result.reason;
        }
      }
    }, 30_000);

    /* ---------------------------------------------------
       Helpers
    --------------------------------------------------- */

    async function makeGoal(
      input: Record<string, unknown> = {},
    ) {
      return createGoal(uid, {
        input: {
          title: "Integration test goal",
          ...input,
        },
        effectiveDateKey: today,
        order: 0,
      });
    }

    function mutation(
      goal: Goal,
      input: unknown,
    ) {
      return {
        expectedVersion: goal.version,
        effectiveDateKey: today,
        input,
      };
    }

    function childCreation(
      goal: Goal,
      input: unknown,
    ) {
      return {
        expectedGoalVersion: goal.version,
        effectiveDateKey: today,
        input,
        order: 0,
      };
    }

    function childMutation(
      goal: Goal,
      entity: { id: string; version: number },
      input: unknown,
    ) {
      return {
        expectedGoalVersion: goal.version,
        expectedVersion: entity.version,
        entityId: entity.id,
        effectiveDateKey: today,
        input,
      };
    }

    function progressExpectation(goal: Goal) {
      return {
        measurementRevision: goal.measurementRevision,
        historyVersion: goal.historyVersion,
      };
    }

    /* ---------------------------------------------------
       1. Goal creation and initial history
    --------------------------------------------------- */

    it("persists a goal and all initial revision documents", async () => {
      const goal = await makeGoal();

      expect(goal.version).toBe(1);
      expect(goal.status).toBe("not_started");

      expect(await requireGoal(uid, goal.id))
        .toEqual(goal);

      expect(await listGoals(uid))
        .toEqual([goal]);

      const history = await loadGoalProgressHistory(
        uid,
        goal.id,
      );

      expect(history.goal).toEqual(goal);
      expect(history.records).toEqual([]);
      expect(history.revisions).toEqual([]);
      expect(history.measurementRevisions).toHaveLength(1);
      expect(history.structuralRevisions).toHaveLength(1);

      expect(
        await listGoalConfigurationRevisions(uid, goal.id),
      ).toHaveLength(1);

      expect(
        await listGoalPlanningRevisions(uid, goal.id),
      ).toHaveLength(1);

      const events = await getDocsFromServer(
        goalHistoryEventsCollection(uid, goal.id),
      );

      expect(events.docs).toHaveLength(1);
      expect(events.docs[0].data().type)
        .toBe("goal_created");
    }, 30_000);

    /* ---------------------------------------------------
       2. Editing and concurrency
    --------------------------------------------------- */

    it("persists edits and rejects competing stale writes", async () => {
      const goal = await makeGoal();

      const outcomes = await Promise.allSettled([
        updateGoal(
          uid,
          goal.id,
          mutation(goal, { title: "First edit" }),
        ),
        updateGoal(
          uid,
          goal.id,
          mutation(goal, { title: "Second edit" }),
        ),
      ]);

      const successful = outcomes.filter(
        (result) => result.status === "fulfilled",
      );

      const rejected = outcomes.filter(
        (result) => result.status === "rejected",
      );

      expect(successful).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      expect(rejected[0].reason)
        .toBeInstanceOf(GoalConflictError);

      const stored = await requireGoal(uid, goal.id);

      expect(stored.version).toBe(goal.version + 1);

      expect(["First edit", "Second edit"])
        .toContain(stored.title);

      expect(
        await listGoalConfigurationRevisions(uid, goal.id),
      ).toHaveLength(2);
    }, 30_000);

    /* ---------------------------------------------------
       3. Lifecycle
    --------------------------------------------------- */

    it("persists the goal lifecycle and completion state", async () => {
      let goal = await makeGoal();

      const transitions = [
        ["start", "active"],
        ["pause", "paused"],
        ["resume", "active"],
        ["complete", "completed"],
        ["reopen", "active"],
      ] as const;

      for (const [operation, status] of transitions) {
        goal = await transitionGoalLifecycle(
          uid,
          goal.id,
          mutation(goal, { operation }),
        );

        expect(goal.status).toBe(status);

        expect(await requireGoal(uid, goal.id))
          .toEqual(goal);
      }

      const events = await getDocsFromServer(
        goalHistoryEventsCollection(uid, goal.id),
      );

      expect(events.docs).toHaveLength(6);
    }, 30_000);

    /* ---------------------------------------------------
       4. Milestones and actions
    --------------------------------------------------- */

    it("persists milestone and action creation and completion", async () => {
      let goal = await makeGoal({
        measurement: createEqualMilestoneConfiguration(),
        startImmediately: true,
      });

      const milestoneResult = await createGoalMilestone(
        uid,
        goal.id,
        childCreation(goal, {
          goalId: goal.id,
          title: "First milestone",
        }),
      );

      goal = milestoneResult.goal;

      let milestone = milestoneResult.entity;

      const actionResult = await createGoalAction(
        uid,
        goal.id,
        childCreation(goal, {
          goalId: goal.id,
          milestoneId: milestone.id,
          title: "Required action",
          isRequired: true,
        }),
      );

      goal = actionResult.goal;

      let action = actionResult.entity;

      const edited = await mutateGoalMilestone(
        uid,
        goal.id,
        childMutation(goal, milestone, {
          operation: "edit",
          changes: {
            title: "Updated milestone",
          },
        }),
      );

      goal = edited.goal;
      milestone = edited.entity;

      const started = await mutateGoalAction(
        uid,
        goal.id,
        childMutation(goal, action, {
          operation: "start",
        }),
      );

      goal = started.goal;
      action = started.entity;

      const completedAction = await mutateGoalAction(
        uid,
        goal.id,
        childMutation(goal, action, {
          operation: "complete",
        }),
      );

      goal = completedAction.goal;
      action = completedAction.entity;

      expect(action.status).toBe("completed");

      const completedMilestone = await mutateGoalMilestone(
        uid,
        goal.id,
        childMutation(goal, milestone, {
          operation: "complete",
        }),
      );

      goal = completedMilestone.goal;
      milestone = completedMilestone.entity;

      expect(milestone.status).toBe("completed");

      const children = await loadGoalChildren(uid, goal.id);

      expect(children.milestones).toEqual([milestone]);
      expect(children.actions).toEqual([action]);

      expect(await requireGoal(uid, goal.id))
        .toEqual(goal);

      const history = await loadGoalProgressHistory(
        uid,
        goal.id,
      );

      expect(history.measurementRevisions.length)
        .toBeGreaterThan(1);

      expect(history.structuralRevisions.length)
        .toBeGreaterThan(1);

      expect(history.derivationEvidence.length)
        .toBeGreaterThan(0);
    }, 30_000);

    /* ---------------------------------------------------
       5. Progress and historical corrections
    --------------------------------------------------- */

    it("records, corrects, voids and restores progress", async () => {
      const hybrid = createHybridIncreaseConfiguration();

      let goal = await makeGoal({
        measurement: hybrid.secondaryComponent,
        startImmediately: true,
      });

      const created = await recordGoalProgress(
        uid,
        goal.id,
        {
          expectedGoalVersion: goal.version,
          asOfDateKey: today,
          input: {
            goalId: goal.id,
            operationId: randomUUID(),
            effectiveDateKey: today,
            expectation: progressExpectation(goal),
            operation: {
              type: "set_value",
              value: 100,
            },
            notes: "Initial progress",
          },
        },
      );

      goal = created.goal;
      let record = created.record;

      expect(record.currentRevision).toBe(1);
      expect(record.status).toBe("effective");

      function existingInput() {
        return {
          goalId: goal.id,
          operationId: randomUUID(),
          recordId: record.id,
          expectation: {
            ...progressExpectation(goal),
            recordVersion: record.version,
          },
        };
      }

      const corrected = await correctGoalProgress(
        uid,
        goal.id,
        {
          expectedGoalVersion: goal.version,
          asOfDateKey: today,
          input: {
            ...existingInput(),
            correctedOperation: {
              type: "set_value",
              value: 200,
            },
            reason: "Correcting initial value",
          },
        },
      );

      goal = corrected.goal;
      record = corrected.record;

      expect(record.currentRevision).toBe(2);

      expect(record.operation).toEqual({
        type: "set_value",
        value: 200,
      });

      const voided = await voidGoalProgress(
        uid,
        goal.id,
        {
          expectedGoalVersion: goal.version,
          asOfDateKey: today,
          input: {
            ...existingInput(),
            reason: "Temporary removal",
          },
        },
      );

      goal = voided.goal;
      record = voided.record;

      expect(record.status).toBe("voided");
      expect(record.currentRevision).toBe(3);

      const restored = await restoreGoalProgress(
        uid,
        goal.id,
        {
          expectedGoalVersion: goal.version,
          asOfDateKey: today,
          input: existingInput(),
        },
      );

      goal = restored.goal;
      record = restored.record;

      expect(record.status).toBe("effective");
      expect(record.currentRevision).toBe(4);

      const history = await loadGoalProgressHistory(
        uid,
        goal.id,
      );

      expect(history.goal).toEqual(goal);
      expect(history.records).toEqual([record]);
      expect(history.revisions).toHaveLength(4);

      expect(
        history.revisions.map(
          (revision) => revision.revisionType,
        ),
      ).toEqual([
        "original",
        "correction",
        "void",
        "restore",
      ]);

      expect(await requireGoal(uid, goal.id))
        .toEqual(goal);
    }, 30_000);

    /* ---------------------------------------------------
       6. Archival and restoration
    --------------------------------------------------- */

    it("archives and restores a goal without deleting its history", async () => {
      let goal = await makeGoal();

      goal = await transitionGoalArchival(
        uid,
        goal.id,
        mutation(goal, { operation: "archive" }),
      );

      expect(goal.archivedAt).toBeDefined();
      expect(await listGoals(uid)).toEqual([]);

      expect(
        await listGoals(uid, { includeArchived: true }),
      ).toEqual([goal]);

      goal = await transitionGoalArchival(
        uid,
        goal.id,
        mutation(goal, { operation: "restore" }),
      );

      expect(goal.archivedAt).toBeUndefined();
      expect(await listGoals(uid)).toEqual([goal]);

      const history = await loadGoalProgressHistory(
        uid,
        goal.id,
      );

      expect(history.measurementRevisions).toHaveLength(1);
      expect(history.structuralRevisions).toHaveLength(1);
    }, 30_000);

    /* ---------------------------------------------------
       7. Stale child mutation
    --------------------------------------------------- */

    it("rejects stale child creation without leaving orphan documents", async () => {
      const original = await makeGoal({
        measurement: createEqualMilestoneConfiguration(),
        startImmediately: true,
      });

      const updated = await updateGoal(
        uid,
        original.id,
        mutation(original, {
          title: "Newer goal version",
        }),
      );

      await expect(
        createGoalMilestone(
          uid,
          original.id,
          childCreation(original, {
            goalId: original.id,
            title: "Stale milestone",
          }),
        ),
      ).rejects.toBeInstanceOf(GoalConflictError);

      expect(
        await loadGoalChildren(uid, original.id),
      ).toEqual({
        milestones: [],
        actions: [],
      });

      expect(await requireGoal(uid, original.id))
        .toEqual(updated);
    }, 30_000);
  },
);
