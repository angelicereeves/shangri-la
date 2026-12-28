import { describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";

import {
  planHabitUpdate,
} from "@/features/habits/utils/updates";

import {
  habitConfigurationMutationAdapter,
} from "../collaboration/adapters/habitConfigurationAdapter";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";
import { getFirebaseAdminFirestore } from "@/lib/firebase/admin";
import {
  createTestHabit,
  createTestHabitRecord,
  createTestHabitRevision,
} from "@/features/habits/testing/fixtures";
import type { CollaborativeMutationContext } from "@/types/relationship/collaboration";
import {
  habitProgressMutationAdapter,
  habitCorrectionMutationAdapter,
} from "../collaboration/adapters/habitProgressAdapter";

const ownerUserId = () => `habit-owner-${randomUUID()}`;
const occurredAt = "2026-12-04T10:00:00.000Z";

async function fixture(withRecord = false) {
  const database = getFirebaseAdminFirestore();
  const userId = ownerUserId();
  const habit = createTestHabit({ userId });
  const revision = createTestHabitRevision({ userId, habitId: habit.id });
  const record = createTestHabitRecord({
    userId,
    habitId: habit.id,
    dateKey: "2026-12-04",
    habitRevisionId: revision.id,
    notes: "owner-only note",
    value: 0,
  });
  const user = database.collection(COLLECTIONS.USERS).doc(userId);

  await user.collection(COLLECTIONS.HABITS).doc(habit.id).set(habit);
  await user.collection(COLLECTIONS.HABIT_REVISIONS).doc(revision.id).set(revision);
  if (withRecord) {
    await user.collection(COLLECTIONS.HABIT_RECORDS).doc(record.id).set(record);
  }

  const context: CollaborativeMutationContext = {
    mutationId: randomUUID(),
    actorUserId: `habit-collaborator-${randomUUID()}`,
    ownerUserId: userId,
    connectionId: randomUUID(),
    grantId: randomUUID(),
    grantRevision: 1,
    resource: {
      module: "habits",
      resourceType: "habit",
      resourceId: habit.id,
      ownerUserId: userId,
    },
    operation: "progress.update",
    capability: "progress.edit",
    occurredAt,
  };

  return { database, user, habit, record, context };
}

describe("production Habit collaborative progress", () => {
  it("creates current-day progress atomically", async () => {
    const fixtureData = await fixture();

    await fixtureData.database.runTransaction(async (transaction) => {
      const prepared = await habitProgressMutationAdapter.prepareMutation(
        transaction,
        fixtureData.context,
        { dateKey: "2026-12-04", value: 1, expectedRecord: null },
      );
      expect(prepared.outcome.changed).toBe(true);
      prepared.apply(transaction);
    });

    const stored = await fixtureData.user
      .collection(COLLECTIONS.HABIT_RECORDS)
      .doc(fixtureData.record.id)
      .get();
    expect(stored.data()).toMatchObject({
      value: 1,
      notes: "",
      source: "manual",
      version: 1,
    });
  });

  it("preserves existing notes and rejects stale identity", async () => {
    const fixtureData = await fixture(true);
    const expectedRecord = {
      version: fixtureData.record.version,
      createdAt: fixtureData.record.createdAt,
    };

    await fixtureData.database.runTransaction(async (transaction) => {
      const prepared = await habitProgressMutationAdapter.prepareMutation(
        transaction,
        fixtureData.context,
        { dateKey: "2026-12-04", value: 1, expectedRecord },
      );
      prepared.apply(transaction);
    });

    const stored = await fixtureData.user
      .collection(COLLECTIONS.HABIT_RECORDS)
      .doc(fixtureData.record.id)
      .get();
    expect(stored.data()).toMatchObject({
      value: 1,
      notes: "owner-only note",
      version: 2,
    });

    await expect(
      fixtureData.database.runTransaction(async (transaction) =>
        habitProgressMutationAdapter.prepareMutation(
          transaction,
          fixtureData.context,
          { dateKey: "2026-12-04", value: 0, expectedRecord },
        ),
      ),
    ).rejects.toThrow();
  });

  it("rejects historical and future dates", async () => {
    const fixtureData = await fixture();

    for (const dateKey of ["2026-12-03", "2026-12-05"]) {
      await expect(
        fixtureData.database.runTransaction((transaction) =>
          habitProgressMutationAdapter.prepareMutation(
            transaction,
            fixtureData.context,
            { dateKey, value: 1, expectedRecord: null },
          ),
        ),
      ).rejects.toThrow();
    }
  });
});


describe("production Habit historical corrections", () => {
  async function historicalFixture(withRecord = true) {
    const data = await fixture(withRecord);

    const context: CollaborativeMutationContext = {
      ...data.context,
      operation: "progress.correct",
      capability: "history.edit",
      occurredAt: "2026-12-05T10:00:00.000Z",
    };

    const expectedRecord = {
      version: data.record.version,
      createdAt: data.record.createdAt,
    };

    const recordReference = data.user
      .collection(COLLECTIONS.HABIT_RECORDS)
      .doc(data.record.id);

    return {
      ...data,
      context,
      expectedRecord,
      recordReference,
    };
  }

  it("corrects an existing historical record while preserving private notes", async () => {
    const data = await historicalFixture();

    await data.database.runTransaction(async (transaction) => {
      const prepared =
        await habitCorrectionMutationAdapter.prepareMutation(
          transaction,
          data.context,
          {
            dateKey: "2026-12-04",
            value: 1,
            expectedRecord: data.expectedRecord,
          },
        );

      expect(prepared.outcome.changed).toBe(true);
      prepared.apply(transaction);
    });

    expect((await data.recordReference.get()).data()).toMatchObject({
      id: data.record.id,
      userId: data.record.userId,
      habitId: data.record.habitId,
      habitRevisionId: data.record.habitRevisionId,
      createdAt: data.record.createdAt,
      dateKey: data.record.dateKey,
      value: 1,
      notes: "owner-only note",
      version: data.record.version + 1,
    });
  });

  it("rejects current-day and future corrections", async () => {
    const data = await historicalFixture();

    for (const dateKey of ["2026-12-05", "2026-12-06"]) {
      await expect(
        data.database.runTransaction((transaction) =>
          habitCorrectionMutationAdapter.prepareMutation(
            transaction,
            data.context,
            {
              dateKey,
              value: 1,
              expectedRecord: data.expectedRecord,
            },
          ),
        ),
      ).rejects.toThrow();
    }
  });

  it("rejects creation of missing historical records", async () => {
    const data = await historicalFixture(false);

    await expect(
      data.database.runTransaction((transaction) =>
        habitCorrectionMutationAdapter.prepareMutation(
          transaction,
          data.context,
          {
            dateKey: "2026-12-04",
            value: 1,
            expectedRecord: data.expectedRecord,
          },
        ),
      ),
    ).rejects.toThrow();

    expect((await data.recordReference.get()).exists).toBe(false);
  });

  it("rejects stale record versions", async () => {
    const data = await historicalFixture();

    await expect(
      data.database.runTransaction((transaction) =>
        habitCorrectionMutationAdapter.prepareMutation(
          transaction,
          data.context,
          {
            dateKey: "2026-12-04",
            value: 1,
            expectedRecord: {
              ...data.expectedRecord,
              version: data.expectedRecord.version + 1,
            },
          },
        ),
      ),
    ).rejects.toThrow();

    expect((await data.recordReference.get()).data()?.value).toBe(0);
  });

  it("rejects a mismatched creation timestamp", async () => {
    const data = await historicalFixture();

    await expect(
      data.database.runTransaction((transaction) =>
        habitCorrectionMutationAdapter.prepareMutation(
          transaction,
          data.context,
          {
            dateKey: "2026-12-04",
            value: 1,
            expectedRecord: {
              ...data.expectedRecord,
              createdAt: "2025-01-01T00:00:00.000Z",
            },
          },
        ),
      ),
    ).rejects.toThrow();
  });

  it("rejects current-day capability for historical corrections", async () => {
    const data = await historicalFixture();

    await expect(
      data.database.runTransaction((transaction) =>
        habitCorrectionMutationAdapter.prepareMutation(
          transaction,
          {
            ...data.context,
            capability: "progress.edit",
          },
          {
            dateKey: "2026-12-04",
            value: 1,
            expectedRecord: data.expectedRecord,
          },
        ),
      ),
    ).rejects.toThrow();
  });

  it("protects Schedule-origin historical records", async () => {
    const data = await historicalFixture();

    await data.recordReference.update({
      source: "schedule",
    });

    await expect(
      data.database.runTransaction((transaction) =>
        habitCorrectionMutationAdapter.prepareMutation(
          transaction,
          data.context,
          {
            dateKey: "2026-12-04",
            value: 1,
            expectedRecord: data.expectedRecord,
          },
        ),
      ),
    ).rejects.toThrow();

    expect((await data.recordReference.get()).data()).toMatchObject({
      source: "schedule",
      value: 0,
      notes: "owner-only note",
    });
  });

  it("returns an unchanged outcome for identical historical progress", async () => {
    const data = await historicalFixture();

    await data.database.runTransaction(async (transaction) => {
      const prepared =
        await habitCorrectionMutationAdapter.prepareMutation(
          transaction,
          data.context,
          {
            dateKey: "2026-12-04",
            value: data.record.value,
            expectedRecord: data.expectedRecord,
          },
        );

      expect(prepared.outcome.changed).toBe(false);
      prepared.apply(transaction);
    });

    expect((await data.recordReference.get()).data()?.version)
      .toBe(data.record.version);
  });
});


describe("production Habit configuration collaboration", () => {
  async function configurationFixture() {
    const data = await fixture(true);

    const context: CollaborativeMutationContext = {
      ...data.context,
      operation: "configuration.update",
      capability: "configuration.edit",
    };

    const habitReference = data.user
      .collection(COLLECTIONS.HABITS)
      .doc(data.habit.id);

    const revisions = data.user
      .collection(COLLECTIONS.HABIT_REVISIONS);

    const recordReference = data.user
      .collection(COLLECTIONS.HABIT_RECORDS)
      .doc(data.record.id);

    return {
      ...data,
      context,
      habitReference,
      revisions,
      recordReference,
    };
  }

  it("persists presentation changes and an immutable revision atomically", async () => {
    const data = await configurationFixture();

    const beforeHabit = (await data.habitReference.get()).data();
    const beforeRecord = (await data.recordReference.get()).data();
    const beforeRevision = (
      await data.revisions.doc(data.habit.currentRevisionId).get()
    ).data();

    await data.database.runTransaction(async (transaction) => {
      const prepared =
        await habitConfigurationMutationAdapter.prepareMutation(
          transaction,
          data.context,
          {
            expectedVersion: data.habit.version,
            updates: {
              name: "Updated collaborative habit",
              description: "Updated presentation description",
            },
          },
        );

      expect(prepared.outcome.changed).toBe(true);
      expect(prepared.outcome.change?.changedFields).toEqual([
        "configuration.name",
        "configuration.description",
      ]);

      prepared.apply(transaction);
    });

    const updated = (await data.habitReference.get()).data();

    expect(updated).toMatchObject({
      id: data.habit.id,
      userId: data.habit.userId,
      name: "Updated collaborative habit",
      description: "Updated presentation description",
      version: data.habit.version + 1,
      createdAt: beforeHabit?.createdAt,
      tracking: data.habit.tracking,
      recurrence: data.habit.recurrence,
      timezone: data.habit.timezone,
      startDate: data.habit.startDate,
      endDate: data.habit.endDate,
      status: data.habit.status,
    });

    expect(updated?.updatedAt).toBeInstanceOf(Timestamp);

    expect(updated?.currentRevisionId)
      .not.toBe(data.habit.currentRevisionId);

    const revision = (
      await data.revisions.doc(updated!.currentRevisionId).get()
    ).data();

    expect(revision).toMatchObject({
      id: updated?.currentRevisionId,
      habitId: data.habit.id,
      userId: data.habit.userId,
      name: "Updated collaborative habit",
      description: "Updated presentation description",
      revisionNumber: 2,
      effectiveFrom: "2026-12-04",
      tracking: data.habit.tracking,
      recurrence: data.habit.recurrence,
      status: data.habit.status,
    });

    expect(revision?.createdAt).toBeInstanceOf(Timestamp);

    expect((await data.revisions.get()).size).toBe(2);

    expect((
      await data.revisions.doc(data.habit.currentRevisionId).get()
    ).data()).toEqual(beforeRevision);

    expect((await data.recordReference.get()).data())
      .toEqual(beforeRecord);
  });

  it("does not create a revision for an unchanged configuration", async () => {
    const data = await configurationFixture();
    const before = (await data.habitReference.get()).data();

    await data.database.runTransaction(async (transaction) => {
      const prepared =
        await habitConfigurationMutationAdapter.prepareMutation(
          transaction,
          data.context,
          {
            expectedVersion: data.habit.version,
            updates: {
              name: data.habit.name,
            },
          },
        );

      expect(prepared.outcome).toEqual({
        changed: false,
        change: null,
      });

      prepared.apply(transaction);
    });

    expect((await data.habitReference.get()).data()).toEqual(before);
    expect((await data.revisions.get()).size).toBe(1);
  });

  it("rejects stale Habit versions without writing", async () => {
    const data = await configurationFixture();
    const before = (await data.habitReference.get()).data();

    await expect(
      data.database.runTransaction((transaction) =>
        habitConfigurationMutationAdapter.prepareMutation(
          transaction,
          data.context,
          {
            expectedVersion: data.habit.version + 1,
            updates: {
              name: "Stale update",
            },
          },
        ),
      ),
    ).rejects.toThrow();

    expect((await data.habitReference.get()).data()).toEqual(before);
    expect((await data.revisions.get()).size).toBe(1);
  });

  it.each([
    "progress.edit",
    "history.edit",
  ])("rejects configuration updates using %s", async (capability) => {
    const data = await configurationFixture();

    await expect(
      data.database.runTransaction((transaction) =>
        habitConfigurationMutationAdapter.prepareMutation(
          transaction,
          {
            ...data.context,
            capability,
          },
          {
            expectedVersion: data.habit.version,
            updates: {
              name: "Unauthorized update",
            },
          },
        ),
      ),
    ).rejects.toThrow();

    expect((await data.revisions.get()).size).toBe(1);
  });

  it("rejects structural updates at the transactional boundary", async () => {
    const data = await configurationFixture();

    await expect(
      data.database.runTransaction((transaction) =>
        habitConfigurationMutationAdapter.prepareMutation(
          transaction,
          data.context,
          {
            expectedVersion: data.habit.version,
            updates: {
              name: "Unauthorized structural update",
              timezone: "UTC",
            },
          },
        ),
      ),
    ).rejects.toThrow();

    expect((await data.revisions.get()).size).toBe(1);
  });

  it("rejects archived Habit configuration updates", async () => {
    const data = await configurationFixture();

    await data.habitReference.update({
      status: "archived",
    });

    await expect(
      data.database.runTransaction((transaction) =>
        habitConfigurationMutationAdapter.prepareMutation(
          transaction,
          data.context,
          {
            expectedVersion: data.habit.version,
            updates: {
              name: "Archived update",
            },
          },
        ),
      ),
    ).rejects.toThrow();

    expect((await data.revisions.get()).size).toBe(1);
  });

  it("fails closed when a Habit deletion lock is present but invalid", async () => {
    const data = await configurationFixture();

    await data.user
      .collection(COLLECTIONS.HABIT_DELETION_LOCKS)
      .doc(data.habit.id)
      .set({
        id: data.habit.id,
        userId: data.habit.userId,
      });

    await expect(
      data.database.runTransaction((transaction) =>
        habitConfigurationMutationAdapter.prepareMutation(
          transaction,
          data.context,
          {
            expectedVersion: data.habit.version,
            updates: {
              name: "Deletion-protected update",
            },
          },
        ),
      ),
    ).rejects.toThrow();

    expect((await data.revisions.get()).size).toBe(1);
  });

  it("preserves an existing pending structural revision", async () => {
    const data = await configurationFixture();

    const originalRevision = createTestHabitRevision({
      userId: data.habit.userId,
      habitId: data.habit.id,
    });

    const pending = planHabitUpdate({
      habit: data.habit,
      revisions: [originalRevision],
      updates: {
        tracking: {
          type: "quantity",
          target: 5,
          unit: "pages",
        },
      },
      expectedVersion: data.habit.version,
      revisionId: data.revisions.doc().id,
      today: "2026-12-04",
      timestamp: data.context.occurredAt,
    });

    if (!pending.changed) {
      throw new Error("Expected a pending structural revision.");
    }

    expect(pending.effectiveFrom > "2026-12-04").toBe(true);

    await data.database.runTransaction(async (transaction) => {
      transaction.set(data.habitReference, pending.habit);

      transaction.create(
        data.revisions.doc(pending.revision.id),
        pending.revision,
      );
    });

    const before = (await data.habitReference.get()).data();

    await expect(
      data.database.runTransaction((transaction) =>
        habitConfigurationMutationAdapter.prepareMutation(
          transaction,
          data.context,
          {
            expectedVersion: pending.habit.version,
            updates: {
              name: "Update during pending revision",
            },
          },
        ),
      ),
    ).rejects.toThrow();

    expect((await data.habitReference.get()).data()).toEqual(before);
    expect((await data.revisions.get()).size).toBe(2);
  });
});


describe("Habit collaboration hardening", () => {
  it.each([
    ["2027-01-02", true],
    ["2027-01-03", false],
  ])(
    "enforces the shared historical window on %s",
    async (occurredDate, allowed) => {
      const data = await fixture(true);

      const context: CollaborativeMutationContext = {
        ...data.context,
        operation: "progress.correct",
        capability: "history.edit",
        occurredAt: `${occurredDate}T10:00:00.000Z`,
      };

      const operation = data.database.runTransaction(
        async (transaction) => {
          const prepared =
            await habitCorrectionMutationAdapter.prepareMutation(
              transaction,
              context,
              {
                dateKey: data.record.dateKey,
                value: 1,
                expectedRecord: {
                  version: data.record.version,
                  createdAt: data.record.createdAt,
                },
              },
            );

          prepared.apply(transaction);
        },
      );

      if (allowed) {
        await operation;
      } else {
        await expect(operation).rejects.toThrow(
          "outside the shared Habit history window",
        );
      }

      const stored = await data.user
        .collection(COLLECTIONS.HABIT_RECORDS)
        .doc(data.record.id)
        .get();

      expect(stored.data()?.value).toBe(allowed ? 1 : 0);
      expect(stored.data()?.notes).toBe("owner-only note");
    },
  );

  it("rejects revision histories with reversed effective dates", async () => {
    const data = await fixture(true);

    const revisions = data.user.collection(
      COLLECTIONS.HABIT_REVISIONS,
    );

    const initial = createTestHabitRevision({
      userId: data.habit.userId,
      habitId: data.habit.id,
    });

    const second = {
      ...initial,
      id: revisions.doc().id,
      revisionNumber: 2,
      effectiveFrom: "2026-12-04",
    };

    const third = {
      ...initial,
      id: revisions.doc().id,
      revisionNumber: 3,
      effectiveFrom: "2026-12-03",
    };

    await data.database.runTransaction(async (transaction) => {
      transaction.create(revisions.doc(second.id), second);
      transaction.create(revisions.doc(third.id), third);

      transaction.update(
        data.user.collection(COLLECTIONS.HABITS).doc(data.habit.id),
        {
          currentRevisionId: third.id,
          version: data.habit.version + 2,
        },
      );
    });

    await expect(
      data.database.runTransaction((transaction) =>
        habitProgressMutationAdapter.prepareMutation(
          transaction,
          data.context,
          {
            dateKey: data.record.dateKey,
            value: 1,
            expectedRecord: {
              version: data.record.version,
              createdAt: data.record.createdAt,
            },
          },
        ),
      ),
    ).rejects.toThrow(
      "Habit revision effective dates are inconsistent",
    );

    const stored = await data.user
      .collection(COLLECTIONS.HABIT_RECORDS)
      .doc(data.record.id)
      .get();

    expect(stored.data()?.value).toBe(0);
  });

  it("supports consecutive configuration edits with fresh versions", async () => {
    const data = await fixture(true);

    const context: CollaborativeMutationContext = {
      ...data.context,
      operation: "configuration.update",
      capability: "configuration.edit",
    };

    const reference = data.user
      .collection(COLLECTIONS.HABITS)
      .doc(data.habit.id);

    for (let index = 0; index < 2; index += 1) {
      await data.database.runTransaction(async (transaction) => {
        const prepared =
          await habitConfigurationMutationAdapter.prepareMutation(
            transaction,
            {
              ...context,
              mutationId: randomUUID(),
            },
            {
              expectedVersion: data.habit.version + index,
              updates: {
                name: `Collaborative edit ${index + 1}`,
              },
            },
          );

        expect(prepared.outcome.changed).toBe(true);
        prepared.apply(transaction);
      });
    }

    expect((await reference.get()).data()).toMatchObject({
      name: "Collaborative edit 2",
      version: data.habit.version + 2,
      tracking: data.habit.tracking,
      recurrence: data.habit.recurrence,
    });

    expect((
      await data.user.collection(COLLECTIONS.HABIT_REVISIONS).get()
    ).size).toBe(3);
  });
});

/* =========================================================
   FINAL HABIT COLLABORATION BOUNDARIES
========================================================= */

describe("Habit collaboration deletion and revision boundaries", () => {
  it.each([
    "configuration.update",
    "progress.update",
    "progress.correct",
  ] as const)(
    "rejects %s when a valid deletion lock exists",
    async (operation) => {
      const { habitDeletionLockSchema } =
        await import("@/lib/validation/habitDeletion");

      const data = await fixture(true);

      const lock = habitDeletionLockSchema.parse({
        id: data.habit.id,
        userId: data.habit.userId,
        habitId: data.habit.id,
        operationId: randomUUID(),
        habitVersion: data.habit.version,
        habitCreatedAt: data.habit.createdAt,
        phase: "records",
        deletedRecords: 0,
        deletedRevisions: 0,
        version: 1,
        createdAt: data.habit.createdAt,
        updatedAt: data.habit.createdAt,
      });

      const habitRef = data.user
        .collection(COLLECTIONS.HABITS)
        .doc(data.habit.id);

      const recordRef = data.user
        .collection(COLLECTIONS.HABIT_RECORDS)
        .doc(data.record.id);

      const revisionsRef = data.user
        .collection(COLLECTIONS.HABIT_REVISIONS);

      const lockRef = data.user
        .collection(COLLECTIONS.HABIT_DELETION_LOCKS)
        .doc(data.habit.id);

      await lockRef.set(lock);

      const beforeHabit = await habitRef.get();
      const beforeRecord = await recordRef.get();

      const adapter =
        operation === "configuration.update"
          ? habitConfigurationMutationAdapter
          : operation === "progress.correct"
            ? habitCorrectionMutationAdapter
            : habitProgressMutationAdapter;

      const capability =
        operation === "configuration.update"
          ? "configuration.edit"
          : operation === "progress.correct"
            ? "history.edit"
            : "progress.edit";

      const context = {
        ...data.context,
        operation,
        capability,
        occurredAt:
          operation === "progress.correct"
            ? "2026-12-05T10:00:00.000Z"
            : data.context.occurredAt,
      };

      const payload =
        operation === "configuration.update"
          ? {
              expectedVersion: data.habit.version,
              updates: {
                name: "Deletion-protected configuration",
              },
            }
          : {
              dateKey: data.record.dateKey,
              value: 1,
              expectedRecord: {
                version: data.record.version,
                createdAt: data.record.createdAt,
              },
            };

      await expect(
        data.database.runTransaction(
          async (transaction) => {
            const prepared =
              await adapter.prepareMutation(
                transaction,
                context,
                payload,
              );

            prepared.apply(transaction);
          },
        ),
      ).rejects.toThrow();

      expect((await habitRef.get()).data())
        .toEqual(beforeHabit.data());

      expect((await recordRef.get()).data())
        .toEqual(beforeRecord.data());

      expect((await lockRef.get()).data())
        .toEqual(lock);

      expect((await revisionsRef.get()).size)
        .toBe(1);
    },
  );

  it("enforces the collaborative revision capacity without rejecting no-ops", async () => {
    const { HABIT_LIMITS } =
      await import("@/config/habits");

    const data = await fixture(true);

    const habitRef = data.user
      .collection(COLLECTIONS.HABITS)
      .doc(data.habit.id);

    const revisionsRef = data.user
      .collection(COLLECTIONS.HABIT_REVISIONS);

    const originalSnapshot = await revisionsRef.get();

    expect(originalSnapshot.size).toBe(1);

    const originalRevision =
      createTestHabitRevision({
        userId: data.habit.userId,
        habitId: data.habit.id,
      });

    const limit = HABIT_LIMITS.MAX_PAGE_SIZE;

    const batch = data.database.batch();

    let latestRevisionId = originalRevision.id;

    for (
      let revisionNumber = 2;
      revisionNumber < limit;
      revisionNumber++
    ) {
      const revision = createTestHabitRevision({
        ...originalRevision,
        id: randomUUID(),
        revisionNumber,
      });

      batch.create(
        revisionsRef.doc(revision.id),
        revision,
      );

      latestRevisionId = revision.id;
    }

    const startingVersion =
      data.habit.version + limit - 2;

    batch.update(habitRef, {
      currentRevisionId: latestRevisionId,
      version: startingVersion,
    });

    await batch.commit();

    expect((await revisionsRef.get()).size)
      .toBe(limit - 1);

    const context = {
      ...data.context,
      operation: "configuration.update",
      capability: "configuration.edit",
    } as const;

    async function updateConfiguration(
      expectedVersion: number,
      name: string,
    ) {
      return data.database.runTransaction(
        async (transaction) => {
          const prepared =
            await habitConfigurationMutationAdapter
              .prepareMutation(
                transaction,
                {
                  ...context,
                  mutationId: randomUUID(),
                },
                {
                  expectedVersion,
                  updates: { name },
                },
              );

          prepared.apply(transaction);

          return prepared.outcome;
        },
      );
    }

    const finalAllowedName =
      "Final permitted collaborative revision";

    const allowed = await updateConfiguration(
      startingVersion,
      finalAllowedName,
    );

    expect(allowed.changed).toBe(true);

    expect((await revisionsRef.get()).size)
      .toBe(limit);

    const atCapacity = await habitRef.get();

    expect(atCapacity.data()).toMatchObject({
      name: finalAllowedName,
      version: startingVersion + 1,
    });

    await expect(
      updateConfiguration(
        startingVersion + 1,
        "Revision beyond collaborative capacity",
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expect((await habitRef.get()).data())
      .toEqual(atCapacity.data());

    expect((await revisionsRef.get()).size)
      .toBe(limit);

    const unchanged = await updateConfiguration(
      startingVersion + 1,
      finalAllowedName,
    );

    expect(unchanged.changed).toBe(false);

    const afterNoOp = await habitRef.get();

    expect(afterNoOp.data())
      .toEqual(atCapacity.data());

    expect(afterNoOp.updateTime)
      .toEqual(atCapacity.updateTime);

    expect((await revisionsRef.get()).size)
      .toBe(limit);
  });
});
