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
  createTestScheduleTemplate,
  createTestScheduleAssignment,
  createTestDailyScheduleRecord,
} from "@/features/schedule/testing/fixtures";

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
