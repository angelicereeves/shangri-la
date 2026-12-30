import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { randomUUID } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";
import { getFirebaseAdminFirestore } from "@/lib/firebase/admin";

import {
  createTestScheduleActivity,
  createTestScheduleTemplate,
  createTestScheduleAssignment,
  createTestScheduleOverride,
  createTestDailyScheduleRecord,
} from "@/features/schedule/testing/fixtures";

import {
  sharedScheduleTemplateContentSchema,
} from "@/lib/validation/relationship/projections/schedule";

import {
  scheduleTemplateAdapter,
  scheduleAssignmentAdapter,
  dailyScheduleRecordAdapter,
  scheduleResourceAdapters,
} from "../resources/adapters/scheduleAdapters";

import {
  createResourceAdapterRegistry,
} from "../resources/adapterRegistry";

import type {
  RelationshipResourceAdapter,
} from "../resources/resourceAdapter";

function ownerId() {
  return `schedule-owner-${randomUUID()}`;
}

function collection(
  userId: string,
  collectionName: string,
) {
  return getFirebaseAdminFirestore()
    .collection(COLLECTIONS.USERS)
    .doc(userId)
    .collection(collectionName);
}

function reference(
  adapter: RelationshipResourceAdapter,
  userId: string,
  resourceId: string,
) {
  return {
    module: adapter.definition.module,
    resourceType: adapter.definition.resourceType,
    ownerUserId: userId,
    resourceId,
  };
}

const cases = [
  {
    name: "template",
    adapter: scheduleTemplateAdapter,
    collectionName: COLLECTIONS.SCHEDULE_TEMPLATES,
    resourceId: "template-a",
    create: (userId: string) =>
      createTestScheduleTemplate({
        id: "template-a",
        userId,
      }),
  },
  {
    name: "assignment",
    adapter: scheduleAssignmentAdapter,
    collectionName: COLLECTIONS.SCHEDULE_ASSIGNMENTS,
    resourceId: "assignment-a",
    create: (userId: string) =>
      createTestScheduleAssignment({
        id: "assignment-a",
        userId,
      }),
  },
  {
    name: "daily record",
    adapter: dailyScheduleRecordAdapter,
    collectionName: COLLECTIONS.DAILY_RECORDS,
    resourceId: "2026-12-07",
    create: (userId: string) =>
      createTestDailyScheduleRecord({
        userId,
        dateKey: "2026-12-07",
      }),
  },
];

describe("production Schedule resource adapters", () => {
  it.each(cases)(
    "discovers and retrieves a stored $name",
    async ({
      adapter,
      collectionName,
      resourceId,
      create,
    }) => {
      const userId = ownerId();
      const resource = create(userId);

      await collection(userId, collectionName)
        .doc(resourceId)
        .set(resource);

      const resourceReference = reference(
        adapter,
        userId,
        resourceId,
      );

      const page =
        await adapter.discoverOwnedResources({
          ownerUserId: userId,
          limit: 10,
        });

      expect(page.items).toHaveLength(1);
      expect(page.nextCursor).toBeNull();
      expect(page.items[0].reference)
        .toEqual(resourceReference);

      const result =
        await getFirebaseAdminFirestore()
          .runTransaction(async (transaction) => {
            const summary =
              await adapter.readOwnedSummary(
                transaction,
                resourceReference,
              );

            const shared =
              await adapter.readSharedContent(
                transaction,
                resourceReference,
              );

            return { summary, shared };
          });

      expect(result.summary)
        .toEqual(page.items[0]);

      expect(result.shared?.summary)
        .toEqual(result.summary);

      expect(result.shared?.content)
        .toBeDefined();

      expect(result.shared?.content)
        .not.toHaveProperty("userId");

      expect(result.shared?.content)
        .not.toHaveProperty("approval");

      expect(result.shared?.content)
        .not.toHaveProperty("approvalMetadata");
    },
  );

  it.each(cases)(
    "isolates owner collections for $name",
    async ({
      adapter,
      collectionName,
      resourceId,
      create,
    }) => {
      const firstOwner = ownerId();
      const secondOwner = ownerId();

      await collection(firstOwner, collectionName)
        .doc(resourceId)
        .set(create(firstOwner));

      const page =
        await adapter.discoverOwnedResources({
          ownerUserId: secondOwner,
          limit: 10,
        });

      expect(page.items).toEqual([]);
      expect(page.nextCursor).toBeNull();

      const result =
        await getFirebaseAdminFirestore()
          .runTransaction(async (transaction) => {
            const missingReference = reference(
              adapter,
              secondOwner,
              resourceId,
            );

            return {
              summary:
                await adapter.readOwnedSummary(
                  transaction,
                  missingReference,
                ),
              shared:
                await adapter.readSharedContent(
                  transaction,
                  missingReference,
                ),
            };
          });

      expect(result.summary).toBeNull();
      expect(result.shared).toBeNull();
    },
  );

  it.each(cases)(
    "rejects corrupted ownership for $name",
    async ({
      adapter,
      collectionName,
      resourceId,
      create,
    }) => {
      const userId = ownerId();

      await collection(userId, collectionName)
        .doc(resourceId)
        .set(create(ownerId()));

      await expect(
        adapter.discoverOwnedResources({
          ownerUserId: userId,
          limit: 10,
        }),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      await expect(
        getFirebaseAdminFirestore()
          .runTransaction((transaction) =>
            adapter.readSharedContent(
              transaction,
              reference(
                adapter,
                userId,
                resourceId,
              ),
            ),
          ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    },
  );

  it.each(cases)(
    "normalizes Firestore timestamps for $name",
    async ({
      adapter,
      collectionName,
      resourceId,
      create,
    }) => {
      const userId = ownerId();
      const resource = create(userId);

      const updatedAt =
        "2026-12-20T12:30:00.000Z";

      await collection(userId, collectionName)
        .doc(resourceId)
        .set({
          ...resource,
          createdAt: Timestamp.fromDate(
            new Date(resource.createdAt),
          ),
          updatedAt: Timestamp.fromDate(
            new Date(updatedAt),
          ),
        });

      const summary =
        await getFirebaseAdminFirestore()
          .runTransaction((transaction) =>
            adapter.readOwnedSummary(
              transaction,
              reference(
                adapter,
                userId,
                resourceId,
              ),
            ),
          );

      expect(summary?.updatedAt)
        .toBe(updatedAt);
    },
  );

  it("paginates templates without duplicates or omissions", async () => {
    const userId = ownerId();

    const ids = [
      "template-a",
      "template-b",
      "template-c",
      "template-d",
      "template-e",
    ];

    const batch =
      getFirebaseAdminFirestore().batch();

    for (const id of ids) {
      batch.set(
        collection(
          userId,
          COLLECTIONS.SCHEDULE_TEMPLATES,
        ).doc(id),
        createTestScheduleTemplate({
          id,
          userId,
        }),
      );
    }

    await batch.commit();

    const first =
      await scheduleTemplateAdapter
        .discoverOwnedResources({
          ownerUserId: userId,
          limit: 2,
        });

    expect(first.nextCursor)
      .toBe("template-b");

    const second =
      await scheduleTemplateAdapter
        .discoverOwnedResources({
          ownerUserId: userId,
          limit: 2,
          afterId: "template-b",
        });

    expect(second.nextCursor)
      .toBe("template-d");

    const third =
      await scheduleTemplateAdapter
        .discoverOwnedResources({
          ownerUserId: userId,
          limit: 2,
          afterId: "template-d",
        });

    expect(third.nextCursor).toBeNull();

    const discoveredIds = [
      ...first.items,
      ...second.items,
      ...third.items,
    ].map((item) => item.reference.resourceId);

    expect(discoveredIds).toEqual(ids);
  });

  it("retains archived template summaries but denies shared content", async () => {
    const userId = ownerId();
    const resourceId = "archived-template";

    await collection(
      userId,
      COLLECTIONS.SCHEDULE_TEMPLATES,
    ).doc(resourceId).set(
      createTestScheduleTemplate({
        id: resourceId,
        userId,
        archived: true,
      }),
    );

    const resourceReference = reference(
      scheduleTemplateAdapter,
      userId,
      resourceId,
    );

    const result =
      await getFirebaseAdminFirestore()
        .runTransaction(async (transaction) => ({
          summary:
            await scheduleTemplateAdapter
              .readOwnedSummary(
                transaction,
                resourceReference,
              ),
          shared:
            await scheduleTemplateAdapter
              .readSharedContent(
                transaction,
                resourceReference,
              ),
        }));

    expect(result.summary?.archived).toBe(true);
    expect(result.shared).toBeNull();
  });

  it("registers all three Schedule adapters", () => {
    expect(scheduleResourceAdapters)
      .toHaveLength(3);

    expect(() =>
      createResourceAdapterRegistry(
        scheduleResourceAdapters,
      ),
    ).not.toThrow();

    for (const adapter of scheduleResourceAdapters) {
      expect(adapter.definition.supportedModes)
        .toContain("associated");

      expect(adapter.definition.supportedModes)
        .toContain("shared");

      if (adapter.definition.resourceType === "template") {
        expect(adapter.definition.supportedModes)
          .toContain("collaborative");

        expect(
          adapter.definition.collaborativeCapabilities
            .map((capability) => capability.id),
        ).toEqual([
          "template.edit",
          "activities.add",
          "activities.edit",
          "activities.remove",
          "activities.reorder",
        ]);
      } else if (adapter.definition.resourceType === "daily-record") {
        expect(adapter.definition.supportedModes)
          .toContain("collaborative");

        expect(
          adapter.definition.collaborativeCapabilities.map(
            (capability) => capability.id,
          ),
        ).toEqual(["progress.edit", "timing.edit"]);
      } else if (
        adapter.definition.resourceType === "assignment"
      ) {
        expect(adapter.definition.supportedModes)
          .toContain("collaborative");

        expect(
          adapter.definition.collaborativeCapabilities
            .map((capability) => capability.id)
            .sort(),
        ).toEqual([
          "assignment.edit",
          "recurrence.edit",
        ]);
      } else {
        expect(adapter.definition.supportedModes)
          .not.toContain("collaborative");

        expect(adapter.definition.collaborativeCapabilities)
          .toEqual([]);
      }
    }
  });
});


describe("Schedule template dependency eligibility", () => {
  async function createEligibilityFixture() {
    const userId = ownerId();

    const template = createTestScheduleTemplate({
      id: "template-a",
      userId,
      activities: [
        createTestScheduleActivity({
          id: "activity-a",
        }),
      ],
    });

    const templateDocument = collection(
      userId,
      COLLECTIONS.SCHEDULE_TEMPLATES,
    ).doc(template.id);

    await templateDocument.set(template);

    const assignment = createTestScheduleAssignment({
      id: "private-assignment-a",
      userId,
      templateId: template.id,
    });

    const assignmentDocument = collection(
      userId,
      COLLECTIONS.SCHEDULE_ASSIGNMENTS,
    ).doc(assignment.id);

    const override = createTestScheduleOverride({
      userId,
      mode: "replace-template",
      replacementTemplateId: template.id,
      activityOverrides: [],
      addedActivities: [],
    });

    const overrideDocument = collection(
      userId,
      COLLECTIONS.SCHEDULE_OVERRIDES,
    ).doc(override.id);

    async function read() {
      const result =
        await getFirebaseAdminFirestore()
          .runTransaction((transaction) =>
            scheduleTemplateAdapter.readSharedContent(
              transaction,
              reference(
                scheduleTemplateAdapter,
                userId,
                template.id,
              ),
            ),
          );

      expect(result).not.toBeNull();

      return sharedScheduleTemplateContentSchema.parse(
        result?.content,
      );
    }

    async function expectEligibility(
      structuralEditable: boolean,
    ) {
      const content = await read();

      expect(content.collaboration).toEqual({
        structuralEditable,
      });

      expect(content.activities[0].collaboration).toEqual({
        editable: structuralEditable,
        removable: structuralEditable,
      });

      expect(content.version).toBe(template.version);

      return content;
    }

    return {
      userId,
      template,
      templateDocument,
      assignment,
      assignmentDocument,
      override,
      overrideDocument,
      read,
      expectEligibility,
    };
  }

  it("allows structural editing without dependencies", async () => {
    const fixture = await createEligibilityFixture();

    await fixture.expectEligibility(true);
  });

  it("updates eligibility throughout the assignment lifecycle", async () => {
    const fixture = await createEligibilityFixture();

    await fixture.expectEligibility(true);

    await fixture.assignmentDocument.set(
      fixture.assignment,
    );

    await fixture.expectEligibility(false);

    await fixture.assignmentDocument.update({
      enabled: false,
    });

    await fixture.expectEligibility(true);

    await fixture.assignmentDocument.update({
      enabled: true,
    });

    await fixture.expectEligibility(false);

    await fixture.assignmentDocument.delete();

    await fixture.expectEligibility(true);
  });

  it("updates eligibility throughout the override lifecycle", async () => {
    const fixture = await createEligibilityFixture();

    await fixture.expectEligibility(true);

    await fixture.overrideDocument.set(
      fixture.override,
    );

    await fixture.expectEligibility(false);

    await fixture.overrideDocument.delete();

    await fixture.expectEligibility(true);
  });

  it("remains blocked until every active dependency is removed", async () => {
    const fixture = await createEligibilityFixture();

    await fixture.assignmentDocument.set(
      fixture.assignment,
    );

    await fixture.overrideDocument.set(
      fixture.override,
    );

    await fixture.expectEligibility(false);

    await fixture.assignmentDocument.delete();

    await fixture.expectEligibility(false);

    await fixture.overrideDocument.delete();

    await fixture.expectEligibility(true);
  });

  it("ignores assignments referencing unrelated templates", async () => {
    const fixture = await createEligibilityFixture();

    await fixture.assignmentDocument.set({
      ...fixture.assignment,
      templateId: "unrelated-template",
    });

    await fixture.expectEligibility(true);
  });

  it("ignores replacement overrides referencing unrelated templates", async () => {
    const fixture = await createEligibilityFixture();

    await fixture.overrideDocument.set({
      ...fixture.override,
      replacementTemplateId: "unrelated-template",
    });

    await fixture.expectEligibility(true);
  });

  it("ignores ordinary modify overrides", async () => {
    const fixture = await createEligibilityFixture();

    const override = createTestScheduleOverride({
      userId: fixture.userId,
      mode: "modify",
    });

    await fixture.overrideDocument.set(override);

    await fixture.expectEligibility(true);
  });

  it("isolates dependencies belonging to other owners", async () => {
    const fixture = await createEligibilityFixture();

    const otherOwner = ownerId();

    await collection(
      otherOwner,
      COLLECTIONS.SCHEDULE_ASSIGNMENTS,
    ).doc(fixture.assignment.id).set({
      ...fixture.assignment,
      userId: otherOwner,
    });

    await collection(
      otherOwner,
      COLLECTIONS.SCHEDULE_OVERRIDES,
    ).doc(fixture.override.id).set({
      ...fixture.override,
      userId: otherOwner,
    });

    await fixture.expectEligibility(true);
  });

  it("rejects corrupted assignment dependency ownership", async () => {
    const fixture = await createEligibilityFixture();

    await fixture.assignmentDocument.set({
      ...fixture.assignment,
      userId: ownerId(),
    });

    await expect(fixture.read()).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects corrupted override dependency ownership", async () => {
    const fixture = await createEligibilityFixture();

    await fixture.overrideDocument.set({
      ...fixture.override,
      userId: ownerId(),
    });

    await expect(fixture.read()).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects malformed matching assignment dependencies", async () => {
    const fixture = await createEligibilityFixture();

    await fixture.assignmentDocument.set({
      id: fixture.assignment.id,
      userId: fixture.userId,
      templateId: fixture.template.id,
      createdAt: fixture.template.createdAt,
      updatedAt: fixture.template.updatedAt,
    });

    await expect(fixture.read()).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects malformed matching override dependencies", async () => {
    const fixture = await createEligibilityFixture();

    await fixture.overrideDocument.set({
      id: fixture.override.id,
      userId: fixture.userId,
      replacementTemplateId: fixture.template.id,
      createdAt: fixture.template.createdAt,
      updatedAt: fixture.template.updatedAt,
    });

    await expect(fixture.read()).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("does not disclose dependency identifiers or private activity contents", async () => {
    const fixture = await createEligibilityFixture();

    const activity = createTestScheduleActivity({
      id: "activity-a",
      notes: "private-template-notes",
      link: {
        feature: "habits",
        entityType: "habit",
        entityId: "private-linked-habit",
        autoComplete: true,
      },
      reminder: {
        enabled: true,
        minutesBefore: 15,
      },
    });

    await fixture.templateDocument.update({
      activities: [activity],
    });

    await fixture.assignmentDocument.set(
      fixture.assignment,
    );

    await fixture.overrideDocument.set(
      fixture.override,
    );

    const content =
      await fixture.expectEligibility(false);

    const serialized = JSON.stringify(content);

    for (const protectedValue of [
      fixture.assignment.id,
      fixture.override.id,
      "private-template-notes",
      "private-linked-habit",
      '"notes":',
      '"link":',
      '"reminder":',
      '"assignmentIds":',
      '"overrideIds":',
      '"dependencyCount":',
      '"replacementTemplateId":',
    ]) {
      expect(serialized).not.toContain(protectedValue);
    }
  });

  it("preserves template metadata and version across dependency changes", async () => {
    const fixture = await createEligibilityFixture();

    const before = await fixture.read();

    await fixture.assignmentDocument.set(
      fixture.assignment,
    );

    const after = await fixture.read();

    for (const field of [
      "name",
      "description",
      "type",
      "color",
      "icon",
      "version",
      "archived",
    ] as const) {
      expect(after[field]).toEqual(before[field]);
    }

    expect(before.collaboration.structuralEditable)
      .toBe(true);

    expect(after.collaboration.structuralEditable)
      .toBe(false);
  });
});
