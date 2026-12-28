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
  createTestScheduleAssignment,
  createTestScheduleTemplate,
} from "@/features/schedule/testing/fixtures";

import type {
  CollaborativeMutationContext,
} from "@/types/relationship/collaboration";

import {
  scheduleAssignmentMutationAdapters,
} from "../collaboration/adapters/scheduleAssignmentAdapter";

import {
  SCHEDULE_ASSIGNMENT_OPERATIONS,
  type ScheduleAssignmentOperation,
} from "../../shared/collaboration/scheduleAssignment";

import {
  getAssignmentStateFingerprint,
} from "../../shared/collaboration/scheduleAssignmentState";

const now = "2026-12-28T23:30:00.000Z";

async function createFixture(
  overrides: Partial<
    ReturnType<typeof createTestScheduleAssignment>
  > = {},
  timezone = "UTC",
) {
  const database = getFirebaseAdminFirestore();

  const ownerUserId = randomUUID();
  const actorUserId = randomUUID();

  const owner = database
    .collection(COLLECTIONS.USERS)
    .doc(ownerUserId);

  const template = createTestScheduleTemplate({
    userId: ownerUserId,
  });

  const assignment = createTestScheduleAssignment({
    userId: ownerUserId,
    templateId: template.id,
    label: "Original assignment",
    priority: 10,
    recurrence: {
      type: "daily",
      startDate: "2027-01-01",
    },
    ...overrides,
  });

  const reference = owner
    .collection(COLLECTIONS.SCHEDULE_ASSIGNMENTS)
    .doc(assignment.id);

  const templateReference = owner
    .collection(COLLECTIONS.SCHEDULE_TEMPLATES)
    .doc(template.id);

  const revision = owner
    .collection("scheduleMetadata")
    .doc("state");

  const preferences = owner
    .collection(COLLECTIONS.PREFERENCES)
    .doc(DOCUMENTS.GENERAL_PREFERENCES);

  await Promise.all([
    reference.set(
      JSON.parse(JSON.stringify(assignment)),
    ),

    templateReference.set(
      JSON.parse(JSON.stringify(template)),
    ),

    preferences.set({
      regional: {
        timezone,
        locale: "en-US",
        timeFormat: "24-hour",
        measurementSystem: "metric",
        weekStartsOn: "monday",
      },
    }),
  ]);

  const expected = {
    expectedUpdatedAt: assignment.updatedAt,
    expectedStateFingerprint:
      getAssignmentStateFingerprint(assignment),
  };

  async function execute(
    operation: ScheduleAssignmentOperation,
    payload: Record<string, unknown>,
    rollback = false,
  ) {
    const adapter =
      scheduleAssignmentMutationAdapters.find(
        (item) =>
          item.definition.operation === operation,
      );

    if (!adapter) {
      throw new Error("Missing assignment adapter.");
    }

    const context: CollaborativeMutationContext = {
      actorUserId,
      ownerUserId,
      connectionId: randomUUID(),
      grantId: randomUUID(),
      grantRevision: 1,
      mutationId: randomUUID(),
      occurredAt: now,

      resource: {
        module: "schedule",
        resourceType: "assignment",
        resourceId: assignment.id,
        ownerUserId,
      },

      operation,

      capability:
        SCHEDULE_ASSIGNMENT_OPERATIONS[
          operation
        ].capability,
    };

    return database.runTransaction(
      async (transaction) => {
        const prepared =
          await adapter.prepareMutation(
            transaction,
            context,
            {
              ...expected,
              ...payload,
            },
          );

        if (prepared.outcome.changed) {
          prepared.apply(transaction);
        }

        if (rollback) {
          throw new Error("Forced rollback");
        }

        return prepared.outcome;
      },
    );
  }

  return {
    assignment,
    reference,
    templateReference,
    revision,
    preferences,
    execute,
  };
}

describe("transactional Schedule assignment collaboration", () => {
  it("persists metadata and initializes the revision", async () => {
    const fixture = await createFixture();

    const result = await fixture.execute(
      "assignment.update",
      {
        changes: {
          label: "Updated",
          priority: 20,
        },
      },
    );

    expect(result.changed).toBe(true);

    expect(
      (await fixture.reference.get()).data(),
    ).toMatchObject({
      label: "Updated",
      priority: 20,
      templateId: fixture.assignment.templateId,
      userId: fixture.assignment.userId,
      enabled: true,
    });

    expect(
      (await fixture.revision.get()).data()?.revision,
    ).toBe(1);
  });

  it("persists upcoming recurrence changes", async () => {
    const fixture = await createFixture();

    const recurrence = {
      type: "weekly",
      startDate: "2027-01-02",
      daysOfWeek: ["monday", "friday"],
    };

    const result = await fixture.execute(
      "recurrence.update",
      { recurrence },
    );

    expect(result.changed).toBe(true);

    expect(
      (await fixture.reference.get()).data()?.recurrence,
    ).toEqual(recurrence);
  });

  it("allows current assignment label changes", async () => {
    const fixture = await createFixture({
      recurrence: {
        type: "daily",
        startDate: "2026-12-01",
      },
    });

    const result = await fixture.execute(
      "assignment.update",
      {
        changes: {
          label: "Current routine",
        },
      },
    );

    expect(result.changed).toBe(true);
  });

  it("blocks current assignment priority changes", async () => {
    const fixture = await createFixture({
      recurrence: {
        type: "daily",
        startDate: "2026-12-01",
      },
    });

    await expect(
      fixture.execute("assignment.update", {
        changes: {
          priority: 20,
        },
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expect((await fixture.revision.get()).exists)
      .toBe(false);
  });

  it("uses the owner's date across midnight", async () => {
    const fixture = await createFixture(
      {
        recurrence: {
          type: "daily",
          startDate: "2026-12-29",
        },
      },
      "Europe/Tirane",
    );

    await expect(
      fixture.execute("assignment.update", {
        changes: {
          priority: 20,
        },
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("allows the same upcoming date for a UTC owner", async () => {
    const fixture = await createFixture(
      {
        recurrence: {
          type: "daily",
          startDate: "2026-12-29",
        },
      },
      "UTC",
    );

    const result = await fixture.execute(
      "assignment.update",
      {
        changes: {
          priority: 20,
        },
      },
    );

    expect(result.changed).toBe(true);
  });

  it("rejects missing regional preferences", async () => {
    const fixture = await createFixture();

    await fixture.preferences.delete();

    await expect(
      fixture.execute("assignment.update", {
        changes: {
          label: "Updated",
        },
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("rejects stale state with an unchanged timestamp", async () => {
    const fixture = await createFixture();

    await fixture.reference.update({
      priority: 30,
    });

    await expect(
      fixture.execute("assignment.update", {
        changes: {
          label: "Stale editor",
        },
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expect((await fixture.revision.get()).exists)
      .toBe(false);
  });

  it("rejects archived templates", async () => {
    const fixture = await createFixture();

    await fixture.templateReference.update({
      archived: true,
    });

    await expect(
      fixture.execute("assignment.update", {
        changes: {
          label: "Updated",
        },
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("rejects missing templates", async () => {
    const fixture = await createFixture();

    await fixture.templateReference.delete();

    await expect(
      fixture.execute("assignment.update", {
        changes: {
          label: "Updated",
        },
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("does not write unchanged assignments", async () => {
    const fixture = await createFixture();

    const before = await fixture.reference.get();

    const result = await fixture.execute(
      "assignment.update",
      {
        changes: {
          label: fixture.assignment.label,
        },
      },
    );

    expect(result.changed).toBe(false);

    expect(
      (await fixture.reference.get()).updateTime,
    ).toEqual(before.updateTime);

    expect((await fixture.revision.get()).exists)
      .toBe(false);
  });

  it("rolls back assignment and revision together", async () => {
    const fixture = await createFixture();

    const before = await fixture.reference.get();

    await expect(
      fixture.execute(
        "assignment.update",
        {
          changes: {
            label: "Rolled back",
          },
        },
        true,
      ),
    ).rejects.toThrow("Forced rollback");

    expect(
      (await fixture.reference.get()).data(),
    ).toEqual(before.data());

    expect((await fixture.revision.get()).exists)
      .toBe(false);
  });

  it("allows only one concurrent mutation from the same state", async () => {
    const fixture = await createFixture();

    const results = await Promise.allSettled([
      fixture.execute("assignment.update", {
        changes: {
          label: "First",
        },
      }),

      fixture.execute("assignment.update", {
        changes: {
          label: "Second",
        },
      }),
    ]);

    expect(
      results.filter(
        (result) => result.status === "fulfilled",
      ),
    ).toHaveLength(1);

    expect(
      results.filter(
        (result) => result.status === "rejected",
      ),
    ).toHaveLength(1);

    expect(
      (await fixture.revision.get()).data()?.revision,
    ).toBe(1);
  }, 30000);
});

describe("Schedule owner timezone integrity", () => {
  it("rejects invalid timezones without falling back to the server timezone", async () => {
    const fixture = await createFixture(
      {},
      "Invalid/Timezone",
    );

    const before =
      await fixture.reference.get();

    await expect(
      fixture.execute("assignment.update", {
        changes: {
          label: "Invalid timezone mutation",
        },
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expect(
      (await fixture.reference.get()).updateTime,
    ).toEqual(before.updateTime);

    expect(
      (await fixture.revision.get()).exists,
    ).toBe(false);
  });
});
