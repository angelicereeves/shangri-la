import { randomUUID } from "node:crypto";

import { deleteApp } from "firebase/app";

import {
  createUserWithEmailAndPassword,
  deleteUser,
  type User,
} from "firebase/auth";

import {
  doc,
  getDocsFromServer,
  setDoc,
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
  requireGoal,
  listGoals,
  GoalConflictError,
} from "./goalService";

import {
  listGoalPersonalWriting,
} from "./goalPersonalWritingService";
import {
  listGoalOrganizationEntities,
} from "./goalOrganizationService";
import {
  getGoalRecurringDefinition,
  listGoalRecurringDefinitionRevisions,
  listGoalRecurringOccurrences,
} from "./goalRecurringDefinitionService";
import {
  GoalOccurrenceUnavailableError,
} from "./goalRecurringOccurrenceService";

import { rebuildPersistedGoalProjection } from "./goalProjectionService";

import {
  loadGoalChildren,
} from "./goalChildService";

import {
  loadGoalProgressHistory,
  listGoalConfigurationRevisions,
  listGoalPlanningRevisions,
} from "./goalHistoryService";

import type { Goal } from "@/types/goals";
import { goalMutation } from "./goalMutationApi";
import type { GoalProgressWriteParameters } from "./goalProgressService";

/* =========================================================
   Emulator configuration
========================================================= */

const emulator = vi.hoisted(() => ({
  enabled: process.env.GOALS_EMULATOR_TESTS === "1",
  apiUrl: process.env.GOALS_TEST_API_URL,
  projectId: process.env.GOALS_TEST_PROJECT_ID ?? "demo-shangri-la",
  host: "127.0.0.1",
  authPort: Number(
    process.env.GOALS_TEST_AUTH_PORT ?? 9099,
  ),
  firestorePort: Number(
    process.env.GOALS_TEST_FIRESTORE_PORT ?? 8085,
  ),
}));

const createGoal = goalMutation("createGoal", emulator.apiUrl);
const updateGoal = goalMutation("updateGoal", emulator.apiUrl);
const transitionGoalLifecycle = goalMutation("transitionGoalLifecycle", emulator.apiUrl);
const transitionGoalArchival = goalMutation("transitionGoalArchival", emulator.apiUrl);
const createGoalMilestone = goalMutation("createGoalMilestone", emulator.apiUrl);
const mutateGoalMilestone = goalMutation("mutateGoalMilestone", emulator.apiUrl);
const createGoalAction = goalMutation("createGoalAction", emulator.apiUrl);
const mutateGoalAction = goalMutation("mutateGoalAction", emulator.apiUrl);
const reorderGoalChildren = goalMutation("reorderGoalChildren", emulator.apiUrl);
const updateGoalMeasurement = goalMutation("updateGoalMeasurement", emulator.apiUrl);
const updateGoalMilestoneWeighting = goalMutation("updateGoalMilestoneWeighting", emulator.apiUrl);
const createGoalPersonalWriting = goalMutation("createGoalPersonalWriting", emulator.apiUrl);
const updateGoalPersonalWriting = goalMutation("updateGoalPersonalWriting", emulator.apiUrl);
const transitionGoalPersonalWritingArchival = goalMutation("transitionGoalPersonalWritingArchival", emulator.apiUrl);
const createGoalOrganizationEntity = goalMutation("createGoalOrganizationEntity", emulator.apiUrl);
const updateGoalOrganizationEntity = goalMutation("updateGoalOrganizationEntity", emulator.apiUrl);
const reorderGoalOrganizationEntities = goalMutation("reorderGoalOrganizationEntities", emulator.apiUrl);
const transitionGoalOrganizationArchival = goalMutation("transitionGoalOrganizationArchival", emulator.apiUrl);
const createGoalRecurringDefinition = goalMutation("createGoalRecurringDefinition", emulator.apiUrl);
const updateGoalRecurringDefinition = goalMutation("updateGoalRecurringDefinition", emulator.apiUrl);
const transitionGoalRecurringDefinitionArchival = goalMutation("transitionGoalRecurringDefinitionArchival", emulator.apiUrl);
const generateGoalRecurringOccurrence = goalMutation("generateGoalRecurringOccurrence", emulator.apiUrl);
const persistGoalProgress = goalMutation("persistGoalProgress", emulator.apiUrl);
const recordGoalProgress = (uid: string, goalId: string, parameters: GoalProgressWriteParameters) =>
  persistGoalProgress(uid, goalId, "create", parameters);
const correctGoalProgress = (uid: string, goalId: string, parameters: GoalProgressWriteParameters) =>
  persistGoalProgress(uid, goalId, "correct", parameters);
const voidGoalProgress = (uid: string, goalId: string, parameters: GoalProgressWriteParameters) =>
  persistGoalProgress(uid, goalId, "void", parameters);
const restoreGoalProgress = (uid: string, goalId: string, parameters: GoalProgressWriteParameters) =>
  persistGoalProgress(uid, goalId, "restore", parameters);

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
      if (!emulator.apiUrl) throw new Error("Set GOALS_TEST_API_URL to the isolated Next.js Goals mutation endpoint.");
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

    it("commits either a reflection or a concurrent archive without partial writes", async () => {
      const goal = await makeGoal();
      const [reflection, archive] = await Promise.allSettled([
        createGoalPersonalWriting(
          uid, goal.id, "reflections",
          { title: "Reflection", content: "A private draft", dateKey: today },
          goal.version,
        ),
        transitionGoalArchival(uid, goal.id, mutation(goal, { operation: "archive" })),
      ]);

      const entries = await listGoalPersonalWriting(uid, goal.id, "reflections");
      const current = await requireGoal(uid, goal.id);
      expect(current.version).toBe(goal.version + 1);
      if (reflection.status === "fulfilled") {
        expect(archive).toMatchObject({ status: "rejected", reason: expect.any(GoalConflictError) });
        expect(entries).toEqual([reflection.value]);
        expect(current.archivedAt).toBeUndefined();
      } else {
        expect(reflection.reason).toBeInstanceOf(GoalConflictError);
        expect(archive.status).toBe("fulfilled");
        expect(entries).toEqual([]);
        expect(current.archivedAt).toBeDefined();
      }
    }, 30_000);

    it("clears optional writing fields and preserves the entry through archive and restore", async () => {
      const goal = await makeGoal();
      const entry = await createGoalPersonalWriting(
        uid, goal.id, "reflections",
        { title: "Reflection", content: "Draft", dateKey: today, nextSteps: "A next step" },
        goal.version,
      );
      const edited = await updateGoalPersonalWriting(
        uid, goal.id, "reflections", entry.id,
        goal.version + 1, entry.version, { nextSteps: undefined },
      );
      expect(edited.nextSteps).toBeUndefined();
      const archived = await transitionGoalPersonalWritingArchival(
        uid, goal.id, "reflections", entry.id,
        goal.version + 2, edited.version, true,
      );
      expect(archived.archivedAt).toBeDefined();
      expect(await listGoalPersonalWriting(uid, goal.id, "reflections")).toEqual([]);
      const restored = await transitionGoalPersonalWritingArchival(
        uid, goal.id, "reflections", entry.id,
        goal.version + 3, archived.version, false,
      );
      expect(restored.archivedAt).toBeUndefined();
      expect(await listGoalPersonalWriting(uid, goal.id, "reflections")).toEqual([restored]);
    }, 30_000);

    it("links check-ins to active records from the same goal and allows clearing the link", async () => {
      const initial = await makeGoal({
        measurement: createHybridIncreaseConfiguration().secondaryComponent,
        startImmediately: true,
      });
      const { record, goal } = await recordGoalProgress(uid, initial.id, {
        expectedGoalVersion: initial.version,
        asOfDateKey: today,
        input: {
          goalId: initial.id,
          operationId: randomUUID(),
          effectiveDateKey: today,
          expectation: progressExpectation(initial),
          operation: { type: "set_value", value: 100 },
        },
      });
      const input = {
        dateKey: today, progressRating: 4, wins: "Finished the session", progressRecordId: record.id,
      };
      const other = await makeGoal();
      await expect(createGoalPersonalWriting(uid, other.id, "checkIns", input, other.version))
        .rejects.toThrow("Choose an active progress record from this goal.");
      expect(await requireGoal(uid, other.id)).toEqual(other);

      const checkIn = await createGoalPersonalWriting(uid, goal.id, "checkIns", input, goal.version);
      expect(checkIn.progressRecordId).toBe(record.id);
      const eventSnapshot = await getDocsFromServer(goalHistoryEventsCollection(uid, goal.id));
      expect(eventSnapshot.docs.map((document) => document.data())).toContainEqual(
        expect.objectContaining({ type: "check_in_recorded", checkInId: checkIn.id, progressRecordId: record.id }),
      );

      const updated = await updateGoalPersonalWriting(
        uid, goal.id, "checkIns", checkIn.id, goal.version + 1, checkIn.version,
        { progressRecordId: undefined, wins: undefined },
      );
      expect(await listGoalPersonalWriting(uid, goal.id, "checkIns")).toEqual([updated]);
      expect(updated.progressRecordId).toBeUndefined();
      expect(updated.wins).toBeUndefined();
    }, 30_000);

    it("preserves review history while optional review fields are cleared", async () => {
      const goal = await makeGoal();
      const review = await createGoalPersonalWriting(uid, goal.id, "reviews", {
        dateKey: today, title: "Weekly review", period: "weekly",
        overallRating: 4, achievements: "Completed the plan",
      }, goal.version);
      const edited = await updateGoalPersonalWriting(
        uid, goal.id, "reviews", review.id, goal.version + 1, review.version,
        { achievements: undefined },
      );
      expect(edited.achievements).toBeUndefined();
      expect(await listGoalPersonalWriting(uid, goal.id, "reviews")).toEqual([edited]);
      const eventSnapshot = await getDocsFromServer(goalHistoryEventsCollection(uid, goal.id));
      expect(eventSnapshot.docs.map((document) => document.data())).toContainEqual(
        expect.objectContaining({ type: "review_recorded", reviewId: review.id }),
      );
    }, 30_000);

    it("preserves historical category links when a category is archived and removed", async () => {
      const category = await createGoalOrganizationEntity(uid, "goalCategories", {
        input: { name: "Health" },
        order: 0,
      });
      const goal = await makeGoal({ associations: { categoryId: category.id } });
      await transitionGoalOrganizationArchival(uid, "goalCategories", category.id, {
        expectedVersion: category.version,
        archived: true,
      });
      const updated = await updateGoal(uid, goal.id, mutation(goal, {
        associations: { categoryId: undefined },
      }));
      expect(updated.associations.categoryId).toBeUndefined();
      const revisions = await listGoalConfigurationRevisions(uid, goal.id);
      expect(revisions).toHaveLength(2);
      expect(revisions[0].associations.categoryId).toBe(category.id);
      expect(revisions[1].associations.categoryId).toBeUndefined();
    }, 30_000);

    it("retains history from before commit-addressed revisions", async () => {
      const goal = await makeGoal();
      const revisions = adminDb.collection(`users/${uid}/goals/${goal.id}/configurationRevisions`);
      const initial = await revisions.doc("revision-1").get();
      const legacy = revisions.doc("legacy-configuration-id");
      const batch = adminDb.batch();
      batch.set(legacy, { ...initial.data(), id: legacy.id });
      batch.delete(initial.ref);
      await batch.commit();

      const updated = await updateGoal(uid, goal.id, mutation(goal, { title: "Revised title" }));
      const history = await listGoalConfigurationRevisions(uid, goal.id);
      expect(history.map(({ id }) => id)).toEqual([legacy.id, "revision-2"]);
      expect(history.at(-1)?.title).toBe(updated.title);
    }, 30_000);

    it("rejects malformed saved structure and a forged saved projection before appending history", async () => {
      const goal = await makeGoal({ measurement: { type: "percentage", startingPercentage: 0 } });
      const root = adminDb.doc(`users/${uid}/goals/${goal.id}`);
      const structure = root.collection("structuralRevisions").doc("revision-1");
      const saved = (await structure.get()).data()!;
      await structure.update({ milestones: [{ milestoneId: "broken" }] });
      await expect(updateGoal(uid, goal.id, mutation(goal, { title: "Blocked title" })))
        .rejects.toThrow();
      expect((await root.get()).data()?.version).toBe(goal.version);

      await structure.set(saved);
      await root.update({
        "measurementProjection.state.currentPercentage": 6500,
      });
      await expect(updateGoal(uid, goal.id, mutation(goal, { title: "Blocked title" })))
        .rejects.toMatchObject({ errorCode: "invalid_persisted_goal_projection" });
      expect((await root.get()).data()?.version).toBe(goal.version);
    }, 30_000);

    it("edits measurement and reorders children through the server", async () => {
      const measurement = {
        type: "numerical", mode: "increase", unit: "pages",
        decimalPlaces: 0, baseline: 0, target: 10,
      };
      const goal = await makeGoal({ measurement, startImmediately: true });
      const updated = await updateGoalMeasurement(uid, goal.id, {
        expectedVersion: goal.version,
        configuration: { ...measurement, target: 20 },
        effectiveDateKey: today,
      });
      expect(updated.measurementRevision).toBe(goal.measurementRevision + 1);
      expect(updated.measurement).toMatchObject({ target: 20 });

      const first = await createGoalMilestone(uid, goal.id, childCreation(updated, {
        goalId: goal.id, title: "First",
      }));
      const second = await createGoalMilestone(uid, goal.id, {
        ...childCreation(first.goal, { goalId: goal.id, title: "Second" }), order: 1,
      });
      await reorderGoalChildren(uid, goal.id, {
        expectedGoalVersion: second.goal.version,
        kind: "milestone",
        orderedIds: [second.entity.id, first.entity.id],
      });
      expect((await loadGoalChildren(uid, goal.id)).milestones.map(({ title }) => title))
        .toEqual(["Second", "First"]);
    }, 30_000);

    it("edits organization data and restores a recurring definition through the server", async () => {
      const vision = await createGoalOrganizationEntity(uid, "goalVisions", {
        input: { title: "Initial vision", statement: "Build a routine" }, order: 0,
      });
      const edited = await updateGoalOrganizationEntity(uid, "goalVisions", vision.id, {
        input: { title: "Revised vision" }, expectedVersion: vision.version,
      });
      expect(edited.title).toBe("Revised vision");
      const definition = await createGoalRecurringDefinition(uid, {
        configuration: { frequency: "weekly", enabled: true, startDateKey: today },
        template: { title: "Linked goal", associations: { visionIds: [edited.id] } },
      });
      const archived = await transitionGoalRecurringDefinitionArchival(uid, definition.id, definition.version, true);
      expect(archived.archivedAt).toBeDefined();
      const restored = await transitionGoalRecurringDefinitionArchival(uid, definition.id, archived.version, false);
      expect(restored.archivedAt).toBeUndefined();
      expect(restored.template).toEqual(definition.template);
    }, 30_000);

    it("rejects invalid association targets on create, edit, and recurring definition writes", async () => {
      const goal = await makeGoal();
      const draft = { startImmediately: true, title: "Invalid links" };
      for (const field of ["visionIds", "valueIds", "aspirationIds"] as const) {
        const associations = { [field]: ["missing-association"] };
        await expect(makeGoal({ ...draft, associations })).rejects.toThrow(/no longer available/i);
        await expect(updateGoal(uid, goal.id, mutation(goal, { associations })))
          .rejects.toThrow(/no longer available/i);
        await expect(createGoalRecurringDefinition(uid, {
          configuration: { frequency: "weekly", enabled: true, startDateKey: today },
          template: { ...draft, associations },
        })).rejects.toThrow(/no longer available/i);
      }
      expect(await listGoals(uid)).toEqual([goal]);
      expect(await requireGoal(uid, goal.id)).toEqual(goal);
    }, 30_000);

    it("keeps all 50 references per list when saving through the authenticated route", async () => {
      const destinations = [
        ["goalVisions", "visionIds", { title: "Vision", statement: "Build a routine" }],
        ["goalValues", "valueIds", { name: "Value", meaning: "Keep going" }],
        ["goalAspirations", "aspirationIds", { title: "Aspiration" }],
      ] as const;
      const timestamp = new Date().toISOString();
      const associations: Record<string, string[]> = {};
      const batch = adminDb.batch();
      for (const [collectionName, field, content] of destinations) {
        associations[field] = Array.from({ length: 50 }, (_, order) => {
          const entry = adminDb.collection(`users/${uid}/${collectionName}`).doc();
          batch.set(entry, {
            ...content, id: entry.id, userId: uid,
            createdAt: timestamp, updatedAt: timestamp, version: 1, order,
          });
          return entry.id;
        });
      }
      await batch.commit();
      const goal = await makeGoal({ associations });
      expect(goal.associations).toMatchObject(associations);
      expect((await requireGoal(uid, goal.id)).associations).toEqual(goal.associations);
    }, 60_000);

    it("uses verified token identity and rejects direct client writes", async () => {
      const goal = await makeGoal();
      const reference = doc(db, "users", uid, "goals", goal.id);
      await expect(setDoc(reference, { ...goal, title: "Direct write" }))
        .rejects.toMatchObject({ code: "permission-denied" });
      const payload = JSON.stringify({
        action: "createGoal", args: [{ input: { title: "Rejected spoof" }, effectiveDateKey: today, order: 0 }],
        uid: "another-account",
      });
      const response = await fetch(emulator.apiUrl!, {
        method: "POST",
        headers: { Authorization: `Bearer ${await user!.getIdToken()}` },
        body: payload,
      });
      expect(response.status).toBe(400);
      expect(await listGoals(uid)).toEqual([goal]);
    }, 30_000);

    it("serializes organization creation and reordering against the same collection", async () => {
      const createCategory = (name: string) => createGoalOrganizationEntity(
        uid, "goalCategories", { input: { name }, order: 0 },
      );
      const [first, second] = await Promise.all([createCategory("One"), createCategory("Two")]);
      expect([first.order, second.order].sort()).toEqual([0, 1]);

      const before = await listGoalOrganizationEntities(uid, "goalCategories");
      const reversed = [...before].reverse().map(({ id, version }) => ({ id, expectedVersion: version }));
      const [reordered, added] = await Promise.allSettled([
        reorderGoalOrganizationEntities(uid, "goalCategories", reversed),
        createCategory("Three"),
      ]);
      if (added.status === "rejected") throw added.reason;

      const after = await listGoalOrganizationEntities(uid, "goalCategories");
      expect(after.map(({ order }) => order)).toEqual([0, 1, 2]);
      expect(after.at(-1)?.id).toBe(added.value.id);
      if (reordered.status === "fulfilled") {
        expect(after.slice(0, 2).map(({ id }) => id)).toEqual(reversed.map(({ id }) => id));
      } else {
        expect(reordered.reason).toBeInstanceOf(GoalConflictError);
        expect(after.slice(0, 2)).toEqual(before);
      }

      await expect(reorderGoalOrganizationEntities(uid, "goalCategories", reversed))
        .rejects.toBeInstanceOf(GoalConflictError);
    }, 30_000);

    it("persists weighting transitions for 100 milestones in atomic commits", async () => {
      let goal = await makeGoal({ measurement: createEqualMilestoneConfiguration() });
      for (let index = 0; index < 100; index += 1) {
        const created = await createGoalMilestone(uid, goal.id, {
          ...childCreation(goal, { goalId: goal.id, title: `Milestone ${index + 1}` }),
          order: index,
        });
        goal = created.goal;
      }

      const { milestones } = await loadGoalChildren(uid, goal.id);
      const weights = milestones.map(({ id }) => ({ milestoneId: id, weight: 100 }));
      const custom = await updateGoalMilestoneWeighting(uid, goal.id, {
        expectedGoalVersion: goal.version,
        effectiveDateKey: today,
        weightingMode: "custom",
        weights,
      });
      const stored = await loadGoalChildren(uid, goal.id);
      expect(stored.milestones.map(({ weight }) => weight)).toEqual(Array(100).fill(100));

      const equal = await updateGoalMilestoneWeighting(uid, goal.id, {
        expectedGoalVersion: custom.version,
        effectiveDateKey: today,
        weightingMode: "equal",
        weights: [],
      });
      const history = await loadGoalProgressHistory(uid, goal.id);
      expect(history.goal).toEqual(equal);
      expect(history.structuralRevisions).toHaveLength(equal.structuralVersion);
      expect(history.measurementRevisions.slice(-3).map(({ configuration }) => configuration))
        .toEqual([goal.measurement, custom.measurement, equal.measurement]);
    }, 120_000);

    it("rejects weighting beyond the transaction write limit without partial updates", async () => {
      const original = await makeGoal({ measurement: createEqualMilestoneConfiguration() });
      const { entity, goal } = await createGoalMilestone(
        uid, original.id,
        childCreation(original, { goalId: original.id, title: "Seed milestone" }),
      );
      const milestones = adminDb.collection(`users/${uid}/goals/${goal.id}/milestones`);
      const batch = adminDb.batch();
      for (let order = 1; order < 500; order += 1) {
        const reference = milestones.doc();
        batch.set(reference, { ...entity, id: reference.id, order });
      }
      await batch.commit();

      const before = await loadGoalChildren(uid, goal.id);
      await expect(updateGoalMilestoneWeighting(uid, goal.id, {
        expectedGoalVersion: goal.version,
        effectiveDateKey: today,
        weightingMode: "custom",
        weights: before.milestones.map(({ id }) => ({ milestoneId: id, weight: 20 })),
      })).rejects.toMatchObject({ errorCode: "milestone_weighting_transaction_limit_exceeded" });

      expect(await requireGoal(uid, goal.id)).toEqual(goal);
      expect(await loadGoalChildren(uid, goal.id)).toEqual(before);
    }, 30_000);

    it.each(["document", "request"] as const)(
      "rejects an oversized weighting %s without writing any changes",
      async (kind) => {
        const original = await makeGoal({ measurement: createEqualMilestoneConfiguration() });
        const { entity, goal } = await createGoalMilestone(
          uid, original.id,
          childCreation(original, { goalId: original.id, title: "Seed milestone" }),
        );
        const collection = adminDb.collection(`users/${uid}/goals/${goal.id}/milestones`);
        const count = kind === "document" ? 140 : 200;
        const dependencyIds = Array.from({ length: 50 }, (_, index) =>
          `dependency-${index}`.padEnd(150, "a"),
        );
        // Seed representative data in small batches to keep setup below request limits.
        for (let start = 1; start < count; start += 25) {
          const batch = adminDb.batch();
          for (let order = start; order < Math.min(start + 25, count); order += 1) {
            const reference = kind === "document" && order <= dependencyIds.length
              ? collection.doc(dependencyIds[order - 1])
              : collection.doc();
            batch.set(reference, {
              ...entity, id: reference.id, order,
              ...(kind === "document"
                ? { dependencyIds: order <= dependencyIds.length ? [] : dependencyIds }
                : {
                    description: "界".repeat(5000),
                    successCriteria: "界".repeat(5000),
                    notes: "界".repeat(10000),
                  }),
            });
          }
          await batch.commit();
        }

        const before = await loadGoalChildren(uid, goal.id);
        const baseWeight = Math.floor(10000 / count);
        const remainder = 10000 % count;
        await expect(updateGoalMilestoneWeighting(uid, goal.id, {
          expectedGoalVersion: goal.version,
          effectiveDateKey: today,
          weightingMode: "custom",
          weights: before.milestones.map(({ id }, index) => ({
            milestoneId: id, weight: baseWeight + (index < remainder ? 1 : 0),
          })),
        })).rejects.toMatchObject({ errorCode: `milestone_weighting_${kind}_size_exceeded` });

        expect(await requireGoal(uid, goal.id)).toEqual(goal);
        expect(await loadGoalChildren(uid, goal.id)).toEqual(before);
      }, 120_000,
    );

    it("rebuilds the saved projection after weighting and milestone archival changes", async () => {
      const initial = await makeGoal({
        measurement: createEqualMilestoneConfiguration(),
        startImmediately: true,
      });
      const first = await createGoalMilestone(uid, initial.id, childCreation(initial, {
        goalId: initial.id, title: "Completed milestone",
      }));
      const second = await createGoalMilestone(uid, initial.id, childCreation(first.goal, {
        goalId: initial.id, title: "Archived and restored milestone",
      }));
      let goal = (await mutateGoalMilestone(uid, initial.id, childMutation(
        second.goal, first.entity, { operation: "complete" },
      ))).goal;
      const weight = (custom: boolean, firstWeight = 0) => updateGoalMilestoneWeighting(
        uid, goal.id, {
          expectedGoalVersion: goal.version,
          effectiveDateKey: today,
          weightingMode: custom ? "custom" : "equal",
          weights: custom ? [
            { milestoneId: first.entity.id, weight: firstWeight },
            { milestoneId: second.entity.id, weight: 10000 - firstWeight },
          ] : [],
        },
      );
      async function expectReplay() {
        const history = await loadGoalProgressHistory(uid, goal.id);
        const { milestones } = await loadGoalChildren(uid, goal.id);
        const rebuilt = rebuildPersistedGoalProjection({
          goal, history, milestones,
          records: history.records,
          revisions: history.revisions,
          timestamp: goal.updatedAt,
        });
        expect(rebuilt.measurementProjection).toEqual({
          ...goal.measurementProjection,
          historyVersion: goal.historyVersion + 1,
          calculatedAt: goal.updatedAt,
        });
      }

      goal = await weight(true, 7500);
      await expectReplay();
      goal = await weight(false);
      const current = (await loadGoalChildren(uid, goal.id)).milestones.find(
        ({ id }) => id === second.entity.id,
      )!;
      const archived = await mutateGoalMilestone(uid, goal.id, childMutation(
        goal, current, { operation: "archive" },
      ));
      goal = archived.goal;
      await expectReplay();
      goal = (await mutateGoalMilestone(uid, goal.id, childMutation(
        goal, archived.entity, { operation: "restore" },
      ))).goal;
      goal = await weight(true, 2500);
      await expectReplay();
    }, 30_000);

    it("applies only one concurrent custom weighting and keeps history readable", async () => {
      const original = await makeGoal({ measurement: createEqualMilestoneConfiguration() });
      const first = await createGoalMilestone(
        uid, original.id,
        childCreation(original, { goalId: original.id, title: "First" }),
      );
      const second = await createGoalMilestone(
        uid, original.id,
        childCreation(first.goal, { goalId: original.id, title: "Second" }),
      );
      const update = (weight: number) => updateGoalMilestoneWeighting(
        uid, original.id, {
          expectedGoalVersion: second.goal.version,
          effectiveDateKey: today,
          weightingMode: "custom",
          weights: [
            { milestoneId: first.entity.id, weight },
            { milestoneId: second.entity.id, weight: 10_000 - weight },
          ],
        },
      );
      const results = await Promise.allSettled([update(2000), update(7000)]);
      const winningIndex = results.findIndex((result) => result.status === "fulfilled");
      expect(winningIndex, results.map((result) =>
        result.status === "rejected" ? String(result.reason) : result.status,
      ).join("\n")).toBeGreaterThanOrEqual(0);
      expect(results[1 - winningIndex]).toMatchObject({
        status: "rejected", reason: expect.any(GoalConflictError),
      });

      const current = await requireGoal(uid, original.id);
      expect(current.version).toBe(second.goal.version + 1);
      const expectedWeight = winningIndex === 0 ? 2000 : 7000;
      const children = await loadGoalChildren(uid, original.id);
      expect(new Map(children.milestones.map(({ id, weight }) => [id, weight]))).toEqual(
        new Map([[first.entity.id, expectedWeight], [second.entity.id, 10_000 - expectedWeight]]),
      );
      const history = await loadGoalProgressHistory(uid, original.id);
      expect(history.goal.structuralVersion).toBe(current.structuralVersion);
      expect(history.structuralRevisions).toHaveLength(current.structuralVersion);
    }, 30_000);

    it("deduplicates generation and preserves the original goal across competing revisions", async () => {
      const definition = await createGoalRecurringDefinition(uid, {
        configuration: { frequency: "weekly", startDateKey: today, enabled: true },
        template: { title: "Original template", startImmediately: true },
      });
      const generate = (expectedVersion: number) => generateGoalRecurringOccurrence(
        uid, definition.id, { dateKey: today, order: 0, expectedVersion },
      );
      const generated = await Promise.all([
        generate(definition.version),
        generate(definition.version),
      ]);

      expect(generated.filter(({ created }) => created)).toHaveLength(1);
      expect(generated[0].goal).toEqual(generated[1].goal);
      expect(await listGoalRecurringOccurrences(uid, definition.id)).toEqual([
        generated[0].occurrence,
      ]);
      expect(await listGoals(uid)).toEqual([generated[0].goal]);

      const revisions = await Promise.allSettled(["First edit", "Second edit"].map(
        (title) => updateGoalRecurringDefinition(uid, definition.id, definition.version, {
          template: { ...definition.template, title },
        }),
      ));
      expect(revisions.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      expect(revisions.find((result) => result.status === "rejected")).toMatchObject({
        reason: expect.any(GoalConflictError),
      });
      const history = await listGoalRecurringDefinitionRevisions(uid, definition.id);
      expect(history.map((revision) => revision.definitionRevision).sort()).toEqual([1, 2]);
      expect(history.find((revision) => revision.definitionRevision === 1)?.template)
        .toEqual(definition.template);
      expect(await requireGoal(uid, generated[0].goal.id)).toEqual(generated[0].goal);

      const paused = await updateGoalRecurringDefinition(uid, definition.id, definition.version + 1, {
        configuration: { ...definition.configuration, enabled: false },
      });
      await expect(generate(paused.version)).rejects.toBeInstanceOf(GoalOccurrenceUnavailableError);
    }, 30_000);

    it("creates one new weekly occurrence at the next period boundary and preserves the previous one", async () => {
      const category = await createGoalOrganizationEntity(uid, "goalCategories", {
        input: { name: "Seasonal" }, order: 0,
      });
      const vision = await createGoalOrganizationEntity(uid, "goalVisions", {
        input: { title: "Future", statement: "Build a routine" }, order: 0,
      });
      const value = await createGoalOrganizationEntity(uid, "goalValues", {
        input: { name: "Consistency", meaning: "Keep going" }, order: 0,
      });
      const aspiration = await createGoalOrganizationEntity(uid, "goalAspirations", {
        input: { title: "Keep learning" }, order: 0,
      });
      const associations = {
        categoryId: category.id,
        visionIds: [vision.id],
        valueIds: [value.id],
        aspirationIds: [aspiration.id],
        tags: ["weekly"],
      };
      const definition = await createGoalRecurringDefinition(uid, {
        configuration: {
          frequency: "weekly",
          startDateKey: "2024-02-26",
          enabled: true,
        },
        template: { title: "Weekly boundary", startImmediately: true, associations },
      });

      const generate = (dateKey: string, order: number) =>
        generateGoalRecurringOccurrence(uid, definition.id, {
          dateKey,
          expectedVersion: definition.version,
          order,
        });

      const previous = await generate("2024-03-03", 0);
      expect(previous.created).toBe(true);
      expect(previous.goal.associations).toEqual(associations);
      await transitionGoalOrganizationArchival(uid, "goalCategories", category.id, {
        expectedVersion: category.version, archived: true,
      });
      await transitionGoalOrganizationArchival(uid, "goalVisions", vision.id, {
        expectedVersion: vision.version, archived: true,
      });

      const next = await Promise.all([
        generate("2024-03-04", 1),
        generate("2024-03-04", 1),
      ]);
      expect(next.filter(({ created }) => created)).toHaveLength(1);
      expect(next[0].goal).toEqual(next[1].goal);
      expect(next[0].goal.id).not.toBe(previous.goal.id);
      expect(next[0].goal.associations).toEqual({
        visionIds: [],
        valueIds: [value.id],
        aspirationIds: [aspiration.id],
        tags: ["weekly"],
      });
      expect(next[0].occurrence.provenance).toMatchObject({
        periodStartDateKey: "2024-03-04",
        periodEndDateKey: "2024-03-10",
      });

      expect(await listGoalRecurringOccurrences(uid, definition.id)).toEqual([
        next[0].occurrence,
        previous.occurrence,
      ]);
      expect(await requireGoal(uid, previous.goal.id)).toEqual(previous.goal);
      expect(await getGoalRecurringDefinition(uid, definition.id)).toEqual(definition);
      expect(await listGoals(uid)).toHaveLength(2);
    }, 30_000);

    it.each([
      ["daily", "2024-02-29", "2024-02-29"],
      ["weekly", "2024-02-26", "2024-03-03"],
      ["monthly", "2024-02-01", "2024-02-29"],
      ["quarterly", "2024-01-01", "2024-03-31"],
      ["yearly", "2024-01-01", "2024-12-31"],
    ])("accepts a calendar-aligned %s occurrence in the emulator", async (frequency, start, end) => {
      const definition = await createGoalRecurringDefinition(uid, {
        configuration: { frequency, startDateKey: "2024-01-01", enabled: true },
        template: { title: "Calendar boundary" },
      });
      const { occurrence, goal } = await generateGoalRecurringOccurrence(uid, definition.id, {
        dateKey: "2024-02-29",
        expectedVersion: definition.version,
        order: 0,
      });
      expect(occurrence.provenance).toMatchObject({
        periodStartDateKey: start, periodEndDateKey: end,
      });
      expect(goal.planning).toMatchObject({
        type: "custom", periodStartDate: start, periodEndDate: end,
      });
    }, 30_000);

    it("lists occurrence pages newest first without repeating the cursor", async () => {
      const definition = await createGoalRecurringDefinition(uid, {
        configuration: { frequency: "daily", startDateKey: "2024-02-27", enabled: true },
        template: { title: "Occurrence history" },
      });
      for (const dateKey of ["2024-02-27", "2024-02-28", "2024-02-29"]) {
        await generateGoalRecurringOccurrence(uid, definition.id, {
          dateKey, expectedVersion: definition.version, order: 0,
        });
      }

      const first = await listGoalRecurringOccurrences(uid, definition.id, { pageSize: 2 });
      const second = await listGoalRecurringOccurrences(uid, definition.id, {
        pageSize: 2,
        afterPeriodStartDateKey: first[1].provenance.periodStartDateKey,
      });
      expect(first.map(({ id }) => id)).toEqual([
        "occurrence-2024-02-29", "occurrence-2024-02-28",
      ]);
      expect(second.map(({ id }) => id)).toEqual(["occurrence-2024-02-27"]);
    }, 30_000);
  },
);
