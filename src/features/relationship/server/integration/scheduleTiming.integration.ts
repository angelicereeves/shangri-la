import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { randomUUID } from "node:crypto";

vi.mock("server-only", () => ({}));

import {
  COLLECTIONS,
  DOCUMENTS,
} from "@/config/database";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  createTestDailyScheduleRecord,
  createTestScheduleOverride,
} from "@/features/schedule/testing/fixtures";

import {
  getTimingStateFingerprint,
} from "../../shared/collaboration/scheduleTiming";

import {
  scheduleTimingMutationAdapter,
} from "../collaboration/adapters/scheduleTimingAdapter";

import type {
  CollaborativeMutationContext,
} from "@/types/relationship/collaboration";

import type {
  ScheduleActivity,
} from "@/types/schedule";

const now = "2026-12-28T10:00:00.000Z";
const dateKey = "2026-12-28";

async function createFixture(recordDateKey = dateKey) {
  const database = getFirebaseAdminFirestore();
  const ownerUserId = `schedule-owner-${randomUUID()}`;
  const owner = database
    .collection(COLLECTIONS.USERS)
    .doc(ownerUserId);

  const record = createTestDailyScheduleRecord({
    userId: ownerUserId,
    dateKey: recordDateKey,
    timezone: "UTC",
  });

  const reference = owner
    .collection(COLLECTIONS.DAILY_RECORDS)
    .doc(recordDateKey);
  const overrideReference = owner
    .collection(COLLECTIONS.SCHEDULE_OVERRIDES)
    .doc(recordDateKey);
  const revisionReference = owner
    .collection("scheduleMetadata")
    .doc("state");

  await Promise.all([
    reference.set(JSON.parse(JSON.stringify(record))),
    owner
      .collection(COLLECTIONS.PREFERENCES)
      .doc(DOCUMENTS.GENERAL_PREFERENCES)
      .set({
        regional: {
          timezone: "UTC",
          locale: "en-US",
          timeFormat: "24-hour",
          measurementSystem: "metric",
          weekStartsOn: "monday",
        },
      }),
  ]);

  const occurrenceId = record.activities[0].activity.occurrenceId;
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
      resourceId: recordDateKey,
    },
    operation: "timing.update",
    capability: "timing.edit",
    occurredAt: now,
  };

  async function execute(
    payload: unknown,
    rollback = false,
    mutationContext = context,
  ) {
    return database.runTransaction(async (transaction) => {
      const prepared =
        await scheduleTimingMutationAdapter.prepareMutation(
          transaction,
          mutationContext,
          payload,
        );

      if (prepared.outcome.changed) {
        prepared.apply(transaction);
      }

      if (rollback) {
        throw new Error("Forced rollback");
      }

      return prepared.outcome;
    });
  }

  return {
    record,
    reference,
    overrideReference,
    revisionReference,
    occurrenceId,
    context,
    execute,
  };
}

function timingPayload(
  fixture: Awaited<ReturnType<typeof createFixture>>,
  timing: ScheduleActivity["timing"] = {
    mode: "flexible",
    durationMinutes: 90,
  },
) {
  return {
    occurrenceId: fixture.occurrenceId,
    expectedTimingFingerprint: getTimingStateFingerprint(
      fixture.record.activities[0].activity.timing,
    ),
    timing,
  };
}

describe("transactional Schedule timing collaboration", () => {
  it("updates the record and creates a preserving modify override", async () => {
    const fixture = await createFixture();
    const result = await fixture.execute(timingPayload(fixture));

    expect(result.changed).toBe(true);
    expect(
      (await fixture.reference.get()).data()?.activities[0].activity.timing,
    ).toMatchObject({ mode: "flexible", durationMinutes: 90 });
    expect(
      (await fixture.reference.get()).data()?.activities[0].progress,
    ).toEqual(fixture.record.activities[0].progress);
    expect((await fixture.overrideReference.get()).data()).toMatchObject({
      mode: "modify",
      activityOverrides: [
        {
          activityId: fixture.record.activities[0].activity.sourceActivityId,
          action: "update",
          changes: { timing: { mode: "flexible", durationMinutes: 90 } },
        },
      ],
    });
    expect((await fixture.revisionReference.get()).data()?.revision).toBe(1);
  });

  it("preserves unrelated override changes and approval metadata", async () => {
    const fixture = await createFixture();
    const override = createTestScheduleOverride({
      userId: fixture.context.ownerUserId,
      dateKey,
      activityOverrides: [
        {
          activityId: "unrelated-activity",
          action: "update",
          changes: { title: "Keep this" },
        },
      ],
    });

    await fixture.overrideReference.set({
      ...JSON.parse(JSON.stringify(override)),
      libraryValidationId: "approved-override",
    });
    await fixture.reference.update({
      libraryValidationId: "approved-record",
    });

    await fixture.execute(timingPayload(fixture));

    const storedOverride = (await fixture.overrideReference.get()).data();
    const storedRecord = (await fixture.reference.get()).data();

    expect(storedOverride?.libraryValidationId).toBe("approved-override");
    expect(storedOverride?.activityOverrides[0]).toEqual(
      override.activityOverrides[0],
    );
    expect(storedRecord?.libraryValidationId).toBe("approved-record");
  });

  it("records a no-op without creating an override or revision", async () => {
    const fixture = await createFixture();
    const before = await fixture.reference.get();

    const result = await fixture.execute(
      timingPayload(fixture, fixture.record.activities[0].activity.timing),
    );

    expect(result.changed).toBe(false);
    expect((await fixture.reference.get()).updateTime).toEqual(before.updateTime);
    expect((await fixture.overrideReference.get()).exists).toBe(false);
    expect((await fixture.revisionReference.get()).exists).toBe(false);
  });

  it("rejects stale fingerprints, protected activities, and bad context", async () => {
    const stale = await createFixture();

    await expect(
      stale.execute({
        ...timingPayload(stale),
        expectedTimingFingerprint: "stale-fingerprint",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    const protectedFixture = await createFixture();
    const protectedActivities = structuredClone(
      protectedFixture.record.activities,
    );
    protectedActivities[0].activity.link = {
      feature: "habits",
      entityType: "habit",
      entityId: "protected-habit",
      autoComplete: true,
    };

    await protectedFixture.reference.update({
      activities: JSON.parse(JSON.stringify(protectedActivities)),
    });

    await expect(
      protectedFixture.execute(timingPayload(protectedFixture)),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    const invalidContext = await createFixture();

    await expect(
      invalidContext.execute(
        timingPayload(invalidContext),
        false,
        {
          ...invalidContext.context,
          capability: "progress.edit",
        },
      ),
    ).rejects.toMatchObject({ code: "INTEGRITY_ERROR" });
  });

  it("rejects finalized schedules", async () => {
    const fixture = await createFixture();
    await fixture.reference.update({ finalizedAt: now });

    await expect(
      fixture.execute(timingPayload(fixture)),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("rejects historical schedules", async () => {
    const fixture = await createFixture("2026-12-27");

    await expect(
      fixture.execute(timingPayload(fixture)),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("rolls back the record, override, and revision together", async () => {
    const fixture = await createFixture();
    const before = await fixture.reference.get();

    await expect(
      fixture.execute(timingPayload(fixture), true),
    ).rejects.toThrow("Forced rollback");

    expect((await fixture.reference.get()).data()).toEqual(before.data());
    expect((await fixture.overrideReference.get()).exists).toBe(false);
    expect((await fixture.revisionReference.get()).exists).toBe(false);
  });
});
