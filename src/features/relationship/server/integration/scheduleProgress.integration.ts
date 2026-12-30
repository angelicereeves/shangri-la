import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { randomUUID } from "node:crypto";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  createTestDailyScheduleRecord,
} from "@/features/schedule/testing/fixtures";

import {
  scheduleProgressMutationAdapter,
} from "../collaboration/adapters/scheduleProgressAdapter";

import type {
  CollaborativeMutationContext,
} from "@/types/relationship/collaboration";

const now = "2026-12-28T10:00:00.000Z";

async function createFixture() {
  const database = getFirebaseAdminFirestore();

  const ownerUserId = `schedule-owner-${randomUUID()}`;

  const record = createTestDailyScheduleRecord({
    userId: ownerUserId,
  });

  const reference = database
    .collection(COLLECTIONS.USERS)
    .doc(ownerUserId)
    .collection(COLLECTIONS.DAILY_RECORDS)
    .doc(record.id);

  await reference.set(
    JSON.parse(JSON.stringify(record)),
  );

  const occurrenceId =
    record.activities[0].activity.occurrenceId;

  const context: CollaborativeMutationContext = {
    mutationId: randomUUID(),
    actorUserId: `actor-${randomUUID()}`,
    ownerUserId,
    connectionId: randomUUID(),
    grantId: randomUUID(),
    grantRevision: 1,
    resource: {
      module: "schedule",
      resourceType: "daily-record",
      ownerUserId,
      resourceId: record.id,
    },
    operation: "progress.update",
    capability: "progress.edit",
    occurredAt: now,
  };

  async function execute(
    payload: unknown,
    mutationContext = context,
  ) {
    return database.runTransaction(async (transaction) => {
      const prepared =
        await scheduleProgressMutationAdapter.prepareMutation(
          transaction,
          mutationContext,
          payload,
        );

      if (prepared.outcome.changed) {
        prepared.apply(transaction);
      }

      return prepared.outcome;
    });
  }

  return {
    database,
    record,
    reference,
    occurrenceId,
    context,
    execute,
  };
}

describe("production Schedule collaborative progress", () => {
  it("persists completed activity progress", async () => {
    const fixture = await createFixture();

    const result = await fixture.execute({
      occurrenceId: fixture.occurrenceId,
      status: "completed",
    });

    expect(result.changed).toBe(true);

    const stored = (await fixture.reference.get()).data()!;

    expect(stored.activities[0].progress.status)
      .toBe("completed");

    expect(stored.activities[0].progress.completionPercentage)
      .toBe(100);

    expect(stored.activities[0].progress.completedAt)
      .toBe(now);
  });

  it("preserves private notes and unrelated record data", async () => {
    const fixture = await createFixture();

    const activities = structuredClone(
      fixture.record.activities,
    );

    activities[0].progress.notes = "Private activity notes";

    await fixture.reference.update({
      notes: "Private daily notes",
      activities: JSON.parse(JSON.stringify(activities)),
    });

    await fixture.execute({
      occurrenceId: fixture.occurrenceId,
      status: "completed",
    });

    const stored = (await fixture.reference.get()).data()!;

    expect(stored.notes).toBe("Private daily notes");

    expect(stored.activities[0].progress.notes)
      .toBe("Private activity notes");

    expect(stored.activities[0].activity)
      .toEqual(
        JSON.parse(JSON.stringify(activities[0].activity)),
      );

    expect(stored.userId).toBe(fixture.context.ownerUserId);
  });

  it("does not write an unchanged activity", async () => {
    const fixture = await createFixture();

    const before = await fixture.reference.get();

    const result = await fixture.execute({
      occurrenceId: fixture.occurrenceId,
      status: "pending",
    });

    const after = await fixture.reference.get();

    expect(result.changed).toBe(false);
    expect(result.change).toBeNull();
    expect(after.data()).toEqual(before.data());
    expect(after.updateTime).toEqual(before.updateTime);
  });

  it("rejects finalized daily records", async () => {
    const fixture = await createFixture();

    await fixture.reference.update({
      finalizedAt: now,
    });

    const before = await fixture.reference.get();

    await expect(
      fixture.execute({
        occurrenceId: fixture.occurrenceId,
        status: "completed",
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expect((await fixture.reference.get()).data())
      .toEqual(before.data());
  });

  it("rejects an unavailable activity", async () => {
    const fixture = await createFixture();

    await expect(
      fixture.execute({
        occurrenceId: "missing-activity",
        status: "completed",
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("rejects activities with linked records", async () => {
    const fixture = await createFixture();

    const activities = structuredClone(
      fixture.record.activities,
    );

    activities[0].progress.linkedRecordId =
      "private-linked-record";

    await fixture.reference.update({
      activities: JSON.parse(JSON.stringify(activities)),
    });

    await expect(
      fixture.execute({
        occurrenceId: fixture.occurrenceId,
        status: "completed",
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("rejects mismatched resource ownership", async () => {
    const fixture = await createFixture();

    await expect(
      fixture.execute(
        {
          occurrenceId: fixture.occurrenceId,
          status: "completed",
        },
        {
          ...fixture.context,
          resource: {
            ...fixture.context.resource,
            ownerUserId: "different-owner",
          },
        },
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects unauthorized payload fields", async () => {
    const fixture = await createFixture();

    const before = await fixture.reference.get();

    await expect(
      fixture.execute({
        occurrenceId: fixture.occurrenceId,
        status: "completed",
        notes: "Unauthorized replacement",
      }),
    ).rejects.toThrow();

    expect((await fixture.reference.get()).data())
      .toEqual(before.data());
  });

  it("rolls back a prepared mutation when the transaction fails", async () => {
    const fixture = await createFixture();

    const before = await fixture.reference.get();

    await expect(
      fixture.database.runTransaction(async (transaction) => {
        const prepared =
          await scheduleProgressMutationAdapter.prepareMutation(
            transaction,
            fixture.context,
            {
              occurrenceId: fixture.occurrenceId,
              status: "completed",
            },
          );

        prepared.apply(transaction);

        throw new Error("Forced transaction rollback");
      }),
    ).rejects.toThrow("Forced transaction rollback");

    expect((await fixture.reference.get()).data())
      .toEqual(before.data());
  });
});

describe("Schedule progress approval compatibility", () => {
  it("updates progress without removing existing approval metadata", async () => {
    const fixture = await createFixture();

    await fixture.reference.update({
      libraryValidationId: "existing-approval",
    });

    const result = await fixture.execute({
      occurrenceId: fixture.occurrenceId,
      status: "completed",
    });

    expect(result.changed).toBe(true);

    const stored = (await fixture.reference.get()).data();

    expect(stored?.libraryValidationId)
      .toBe("existing-approval");

    expect(stored?.activities[0].progress.status)
      .toBe("completed");
  });
});
