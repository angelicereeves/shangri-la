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
  createTestScheduleTemplate,
  createTestScheduleActivity,
  createTestScheduleAssignment,
  createTestScheduleOverride,
} from "@/features/schedule/testing/fixtures";

import {
  scheduleTemplateMutationAdapters,
} from "../collaboration/adapters/scheduleTemplateAdapter";

import type {
  CollaborativeMutationContext,
} from "@/types/relationship/collaboration";

import {
  SCHEDULE_TEMPLATE_OPERATIONS,
  type ScheduleTemplateOperation,
} from "../../shared/collaboration/scheduleTemplate";

const now = "2026-12-28T14:00:00.000Z";

async function createFixture() {
  const db = getFirebaseAdminFirestore();

  const ownerUserId = randomUUID();
  const actorUserId = randomUUID();

  const owner = db
    .collection(COLLECTIONS.USERS)
    .doc(ownerUserId);

  const template = createTestScheduleTemplate({
    userId: ownerUserId,

    activities: [
      createTestScheduleActivity({
        id: "activity-a",
        sortOrder: 0,
      }),

      createTestScheduleActivity({
        id: "activity-b",
        sortOrder: 1,
      }),
    ],
  });

  const reference = owner
    .collection(COLLECTIONS.SCHEDULE_TEMPLATES)
    .doc(template.id);

  const revision = owner
    .collection("scheduleMetadata")
    .doc("state");

  await reference.set(
    JSON.parse(JSON.stringify(template)),
  );

  function execute(
    operation: ScheduleTemplateOperation,
    payload: unknown,
    rollback = false,
  ) {
    const adapter =
      scheduleTemplateMutationAdapters.find(
        (item) =>
          item.definition.operation === operation,
      );

    if (!adapter) {
      throw new Error("Missing mutation adapter.");
    }

    const context: CollaborativeMutationContext = {
      actorUserId,
      ownerUserId,
      connectionId: randomUUID(),
      grantId: randomUUID(),
      grantRevision: 1,

      resource: {
        module: "schedule",
        resourceType: "template",
        resourceId: template.id,
        ownerUserId,
      },

      operation,

      capability:
        SCHEDULE_TEMPLATE_OPERATIONS[operation]
          .capability,

      occurredAt: now,
      mutationId: randomUUID(),
    };

    return db.runTransaction(async (transaction) => {
      const prepared =
        await adapter.prepareMutation(
          transaction,
          context,
          payload,
        );

      if (prepared.outcome.changed) {
        prepared.apply(transaction);
      }

      if (rollback) {
        throw new Error("Intentional rollback");
      }

      return prepared.outcome;
    });
  }

  async function addAssignment(enabled: boolean) {
    const assignment = createTestScheduleAssignment({
      userId: ownerUserId,
      templateId: template.id,
      enabled,
    });

    await owner
      .collection(COLLECTIONS.SCHEDULE_ASSIGNMENTS)
      .doc(assignment.id)
      .set(JSON.parse(JSON.stringify(assignment)));
  }

  return {
    template,
    reference,
    revision,
    owner,
    execute,
    addAssignment,
  };
}

describe("transactional Schedule template collaboration", () => {
  it("persists metadata and initializes the global revision", async () => {
    const fixture = await createFixture();

    const outcome = await fixture.execute(
      "template.update",
      {
        expectedVersion: 1,
        changes: {
          name: "Collaborative template",
        },
      },
    );

    expect(outcome.changed).toBe(true);

    const stored = (await fixture.reference.get()).data();

    expect(stored).toMatchObject({
      name: "Collaborative template",
      version: 2,
      userId: fixture.template.userId,
    });

    expect(stored?.activities)
      .toEqual(fixture.template.activities);

    expect((await fixture.revision.get()).data())
      .toMatchObject({
        userId: fixture.template.userId,
        revision: 1,
      });
  });

  it("increments an existing global revision", async () => {
    const fixture = await createFixture();

    await fixture.execute("template.update", {
      expectedVersion: 1,
      changes: { name: "First edit" },
    });

    await fixture.execute("template.update", {
      expectedVersion: 2,
      changes: { name: "Second edit" },
    });

    expect((await fixture.reference.get()).data()?.version)
      .toBe(3);

    expect((await fixture.revision.get()).data()?.revision)
      .toBe(2);
  });

  it("adds an activity", async () => {
    const fixture = await createFixture();
    const activity = fixture.template.activities[0];

    await fixture.execute("activity.add", {
      expectedVersion: 1,

      activity: {
        title: "New activity",
        category: activity.category,
        color: activity.color,
        icon: activity.icon,
        timing: activity.timing,
        priority: activity.priority,
        optional: activity.optional,
      },
    });

    const stored = (await fixture.reference.get()).data();

    expect(stored?.activities).toHaveLength(3);

    expect(stored?.activities[2]).toMatchObject({
      title: "New activity",
      sortOrder: 2,
      createdAt: now,
      updatedAt: now,
    });

    expect(stored?.activities[2].id)
      .toMatch(/^[a-f0-9]{64}$/);
  });

  it("updates an activity", async () => {
    const fixture = await createFixture();

    await fixture.execute("activity.update", {
      expectedVersion: 1,
      activityId: "activity-a",
      changes: {
        title: "Updated activity",
      },
    });

    const stored = (await fixture.reference.get()).data();

    expect(stored?.activities[0]).toMatchObject({
      id: "activity-a",
      title: "Updated activity",
      updatedAt: now,
    });

    expect(stored?.activities[1])
      .toEqual(fixture.template.activities[1]);
  });

  it("removes an activity", async () => {
    const fixture = await createFixture();

    await fixture.execute("activity.remove", {
      expectedVersion: 1,
      activityId: "activity-a",
    });

    const stored = (await fixture.reference.get()).data();

    expect(stored?.activities).toHaveLength(1);

    expect(stored?.activities[0]).toMatchObject({
      id: "activity-b",
      sortOrder: 0,
    });
  });

  it("reorders activities", async () => {
    const fixture = await createFixture();

    await fixture.execute("activity.reorder", {
      expectedVersion: 1,
      activityIds: ["activity-b", "activity-a"],
    });

    const stored = (await fixture.reference.get()).data();

    expect(stored?.activities).toEqual([
      {
        ...fixture.template.activities[1],
        sortOrder: 0,
      },
      {
        ...fixture.template.activities[0],
        sortOrder: 1,
      },
    ]);
  });

  it("rejects structural edits with enabled assignments", async () => {
    const fixture = await createFixture();

    await fixture.addAssignment(true);

    await expect(
      fixture.execute("activity.remove", {
        expectedVersion: 1,
        activityId: "activity-a",
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expect((await fixture.reference.get()).data()?.version)
      .toBe(1);

    expect((await fixture.revision.get()).exists)
      .toBe(false);
  });

  it("allows structural edits with disabled assignments", async () => {
    const fixture = await createFixture();

    await fixture.addAssignment(false);

    const outcome = await fixture.execute(
      "activity.remove",
      {
        expectedVersion: 1,
        activityId: "activity-a",
      },
    );

    expect(outcome.changed).toBe(true);
  });

  it("allows metadata edits with enabled assignments", async () => {
    const fixture = await createFixture();

    await fixture.addAssignment(true);

    const outcome = await fixture.execute(
      "template.update",
      {
        expectedVersion: 1,
        changes: { name: "Renamed template" },
      },
    );

    expect(outcome.changed).toBe(true);
  });

  it("rejects stale template versions", async () => {
    const fixture = await createFixture();

    await expect(
      fixture.execute("template.update", {
        expectedVersion: 2,
        changes: { name: "Stale edit" },
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expect((await fixture.revision.get()).exists)
      .toBe(false);
  });

  it("does not write or increment revisions for no-op edits", async () => {
    const fixture = await createFixture();

    const before = await fixture.reference.get();

    const outcome = await fixture.execute(
      "template.update",
      {
        expectedVersion: 1,
        changes: {
          name: fixture.template.name,
        },
      },
    );

    const after = await fixture.reference.get();

    expect(outcome.changed).toBe(false);
    expect(after.updateTime).toEqual(before.updateTime);

    expect((await fixture.revision.get()).exists)
      .toBe(false);
  });

  it("preserves private activity notes", async () => {
    const fixture = await createFixture();

    const activities = structuredClone(
      fixture.template.activities,
    );

    activities[0].notes = "Private owner notes";

    await fixture.reference.update({ activities });

    await fixture.execute("activity.update", {
      expectedVersion: 1,
      activityId: "activity-a",
      changes: {
        title: "Updated activity",
      },
    });

    const stored = (await fixture.reference.get()).data();

    expect(stored?.activities[0].notes)
      .toBe("Private owner notes");
  });

  it("rejects removal of activities containing private notes", async () => {
    const fixture = await createFixture();

    const activities = structuredClone(
      fixture.template.activities,
    );

    activities[0].notes = "Private owner notes";

    await fixture.reference.update({ activities });

    await expect(
      fixture.execute("activity.remove", {
        expectedVersion: 1,
        activityId: "activity-a",
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expect((await fixture.revision.get()).exists)
      .toBe(false);
  });

  it("accepts stored Library approval metadata and clears stale approval identifiers", async () => {
    const fixture = await createFixture();

    await fixture.reference.update({
      libraryValidationId: "previous-approval",
    });

    await fixture.execute("template.update", {
      expectedVersion: 1,
      changes: { name: "Updated template" },
    });

    const stored = (await fixture.reference.get()).data();

    expect(stored?.libraryValidationId)
      .toBeUndefined();

    expect(stored?.version).toBe(2);
  });

  it("rejects archived templates", async () => {
    const fixture = await createFixture();

    await fixture.reference.update({
      archived: true,
    });

    await expect(
      fixture.execute("template.update", {
        expectedVersion: 1,
        changes: { name: "Archived edit" },
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("rolls back the template and global revision together", async () => {
    const fixture = await createFixture();

    const before = await fixture.reference.get();

    await expect(
      fixture.execute(
        "template.update",
        {
          expectedVersion: 1,
          changes: { name: "Rolled back edit" },
        },
        true,
      ),
    ).rejects.toThrow("Intentional rollback");

    const after = await fixture.reference.get();

    expect(after.data()).toEqual(before.data());
    expect(after.updateTime).toEqual(before.updateTime);

    expect((await fixture.revision.get()).exists)
      .toBe(false);
  });

  it("allows only one concurrent edit of the same template version", async () => {
    const fixture = await createFixture();

    const results = await Promise.allSettled([
      fixture.execute("template.update", {
        expectedVersion: 1,
        changes: { name: "Concurrent edit A" },
      }),

      fixture.execute("template.update", {
        expectedVersion: 1,
        changes: { name: "Concurrent edit B" },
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

    expect((await fixture.reference.get()).data()?.version)
      .toBe(2);

    expect((await fixture.revision.get()).data()?.revision)
      .toBe(1);
  }, 30000);
});

describe("Schedule template persistence safeguards", () => {
  it("preserves existing retired Library links during unrelated edits", async () => {
    const fixture = await createFixture();

    const activities = structuredClone(
      fixture.template.activities,
    );

    activities[0].link = {
      feature: "library",
      entityType: "book",
      entityId: "existing-book",
      autoComplete: false,
    };

    await fixture.reference.update({
      activities,
    });

    await fixture.execute("activity.update", {
      expectedVersion: 1,
      activityId: "activity-b",
      changes: {
        title: "Updated unrelated activity",
      },
    });

    const stored = (await fixture.reference.get()).data();

    expect(stored?.activities[0].link)
      .toEqual(activities[0].link);

    expect(stored?.activities[1].title)
      .toBe("Updated unrelated activity");
  });

  it("prevents removal of linked activities", async () => {
    const fixture = await createFixture();

    const activities = structuredClone(
      fixture.template.activities,
    );

    activities[0].link = {
      feature: "habits",
      entityType: "habit",
      entityId: "private-habit",
      autoComplete: true,
    };

    await fixture.reference.update({
      activities,
    });

    await expect(
      fixture.execute("activity.remove", {
        expectedVersion: 1,
        activityId: "activity-a",
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expect((await fixture.reference.get()).data()?.activities)
      .toEqual(activities);

    expect((await fixture.revision.get()).exists)
      .toBe(false);
  });

  it("rejects a corrupt global revision owner", async () => {
    const fixture = await createFixture();

    await fixture.revision.set({
      userId: "incorrect-owner",
      revision: 5,
      createdAt: now,
      updatedAt: now,
    });

    await expect(
      fixture.execute("template.update", {
        expectedVersion: 1,
        changes: {
          name: "Unauthorized revision update",
        },
      }),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect((await fixture.reference.get()).data()?.version)
      .toBe(1);

    expect((await fixture.revision.get()).data()?.revision)
      .toBe(5);
  });

  it("rejects an exhausted global revision", async () => {
    const fixture = await createFixture();

    await fixture.revision.set({
      userId: fixture.template.userId,
      revision: Number.MAX_SAFE_INTEGER,
      createdAt: now,
      updatedAt: now,
    });

    await expect(
      fixture.execute("template.update", {
        expectedVersion: 1,
        changes: {
          name: "Revision overflow",
        },
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expect((await fixture.reference.get()).data()?.version)
      .toBe(1);
  });

  it("rejects corrupt assignment dependencies", async () => {
    const fixture = await createFixture();

    const assignment = createTestScheduleAssignment({
      userId: "incorrect-owner",
      templateId: fixture.template.id,
      enabled: true,
    });

    await fixture.owner
      .collection(COLLECTIONS.SCHEDULE_ASSIGNMENTS)
      .doc(assignment.id)
      .set(JSON.parse(JSON.stringify(assignment)));

    await expect(
      fixture.execute("activity.remove", {
        expectedVersion: 1,
        activityId: "activity-a",
      }),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect((await fixture.reference.get()).data()?.version)
      .toBe(1);

    expect((await fixture.revision.get()).exists)
      .toBe(false);
  });

  it("does not advance an existing revision for a no-op", async () => {
    const fixture = await createFixture();

    await fixture.execute("template.update", {
      expectedVersion: 1,
      changes: {
        name: "Updated template",
      },
    });

    const before = await fixture.revision.get();

    const outcome = await fixture.execute(
      "template.update",
      {
        expectedVersion: 2,
        changes: {
          name: "Updated template",
        },
      },
    );

    const after = await fixture.revision.get();

    expect(outcome.changed).toBe(false);
    expect(after.data()).toEqual(before.data());
    expect(after.updateTime).toEqual(before.updateTime);
  });
});

describe("Schedule template override dependencies", () => {
  async function addReplacementOverride(
    fixture: Awaited<ReturnType<typeof createFixture>>,
  ) {
    const override = createTestScheduleOverride({
      userId: fixture.template.userId,
      mode: "replace-template",
      replacementTemplateId: fixture.template.id,
      activityOverrides: [],
      addedActivities: [],
    });

    await fixture.owner
      .collection(COLLECTIONS.SCHEDULE_OVERRIDES)
      .doc(override.id)
      .set(JSON.parse(JSON.stringify(override)));
  }

  it("rejects structural edits with replacement overrides", async () => {
    const fixture = await createFixture();

    await addReplacementOverride(fixture);

    const before = await fixture.reference.get();

    await expect(
      fixture.execute("activity.remove", {
        expectedVersion: 1,
        activityId: "activity-a",
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expect((await fixture.reference.get()).data())
      .toEqual(before.data());

    expect((await fixture.revision.get()).exists)
      .toBe(false);
  });

  it("allows metadata edits with replacement overrides", async () => {
    const fixture = await createFixture();

    await addReplacementOverride(fixture);

    const result = await fixture.execute(
      "template.update",
      {
        expectedVersion: 1,
        changes: {
          name: "Renamed template",
        },
      },
    );

    expect(result.changed).toBe(true);

    expect((await fixture.revision.get()).data()?.revision)
      .toBe(1);
  });
});
