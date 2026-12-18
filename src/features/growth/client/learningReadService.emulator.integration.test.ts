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

import { COLLECTIONS } from "@/config/database";

import {
  createGrowthClientEmulatorHarness,
  GROWTH_CLIENT_EMULATOR_ENABLED,
  type GrowthClientEmulatorHarness,
} from "../testing/clientEmulatorHarness";

import type {
  GrowthLearningOperation,
} from "@/lib/validation/growth/learningMutations";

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
  executeGrowthLearningMutation,
} from "../server/learning/executeMutation";

import {
  readGrowthLearningItems,
  readGrowthLearningUnits,
  readGrowthLearningProgressEvents,
  readGrowthLearningDetail,
} from "./learningReadService";

/* =========================================================
   Integration configuration
========================================================= */

const TIMESTAMP = "2026-12-16T12:00:00.000Z";

const describeEmulator =
  GROWTH_CLIENT_EMULATOR_ENABLED
    ? describe
    : describe.skip;

describeEmulator(
  "Growth Learning client Firestore integration",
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

    function mutate(
      userId: string,
      operationType: GrowthLearningOperation,
      payload: object,
      operationId = randomUUID(),
      timestamp = TIMESTAMP,
    ) {
      return executeGrowthLearningMutation(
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

    function createItem(
      owner: string,
      payload: object = {},
    ) {
      return mutate(
        owner,
        "learning.createItem",
        {
          title: "TypeScript course",
          type: "course",
          ...payload,
        },
      );
    }

    function createUnit(
      owner: string,
      learningItemId: string,
      payload: object = {},
    ) {
      return mutate(
        owner,
        "learning.createUnit",
        {
          learningItemId,
          title: "Lesson one",
          order: 0,
          ...payload,
        },
      );
    }

    function setProgress(
      owner: string,
      entityId: string,
      expectedVersion: number,
      progressBasisPoints: number,
    ) {
      return mutate(
        owner,
        "learning.setProgress",
        {
          entityId,
          expectedVersion,
          progressBasisPoints,
        },
      );
    }

    function updateUnit(
      owner: string,
      entityId: string,
      expectedVersion: number,
      changes: object,
    ) {
      return mutate(
        owner,
        "learning.updateUnit",
        {
          entityId,
          expectedVersion,
          changes,
        },
      );
    }

    async function requireDetail(
      owner: string,
      itemId: string,
    ) {
      const detail = await readGrowthLearningDetail(
        owner,
        itemId,
      );

      if (!detail) {
        throw new Error(
          "Expected a persisted learning item.",
        );
      }

      return detail;
    }

    /* =====================================================
       Empty and missing records
    ===================================================== */

    it("returns an empty learning collection", async () => {
      const owner = createOwner();

      expect(
        await readGrowthLearningItems(owner),
      ).toEqual([]);
    });

    it("returns empty scoped collections for a missing item", async () => {
      const owner = createOwner();
      const missing = randomUUID();

      expect(
        await readGrowthLearningUnits(
          owner,
          missing,
        ),
      ).toEqual([]);

      expect(
        await readGrowthLearningProgressEvents(
          owner,
          missing,
        ),
      ).toEqual([]);
    });

    it("returns null for a missing learning detail", async () => {
      const owner = createOwner();

      expect(
        await readGrowthLearningDetail(
          owner,
          randomUUID(),
        ),
      ).toBeNull();
    });

    /* =====================================================
       Mutation-to-read round trips
    ===================================================== */

    it("reads an item created by the transactional executor", async () => {
      const owner = createOwner();

      const created = await createItem(owner, {
        title: "  Advanced TypeScript  ",
        description: "Study advanced language features",
        favorite: true,
      });

      const items =
        await readGrowthLearningItems(owner);

      expect(items).toHaveLength(1);

      expect(items[0]).toMatchObject({
        id: created.entityId,
        userId: owner,
        title: "Advanced TypeScript",
        normalizedTitle: "advanced typescript",
        description: "Study advanced language features",
        type: "course",
        favorite: true,
        status: "planned",
        progressMode: "manual",
        progressBasisPoints: 0,
        totalUnits: 0,
        completedUnits: 0,
        progressSequence: 1,
        version: 1,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
      });
    });

    it("reads a consistent initial learning detail", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      const detail = await requireDetail(
        owner,
        created.entityId,
      );

      expect(detail.item.id)
        .toBe(created.entityId);

      expect(detail.units).toEqual([]);

      expect(detail.progressEvents)
        .toHaveLength(1);

      expect(detail.progressEvents[0])
        .toMatchObject({
          userId: owner,
          entityId: created.entityId,
          sequence: 1,
          type: "item-created",
          resulting: {
            status: "planned",
            progressMode: "manual",
            progressBasisPoints: 0,
            totalUnits: 0,
            completedUnits: 0,
          },
        });

      expect(
        detail.progressEvents[0].previous,
      ).toBeUndefined();
    });

    it("returns the same item through collection and detail reads", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      const [item] =
        await readGrowthLearningItems(owner);

      const detail = await requireDetail(
        owner,
        created.entityId,
      );

      expect(detail.item).toEqual(item);
    });

    it("reflects metadata updates without adding progress history", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      const before = await requireDetail(
        owner,
        created.entityId,
      );

      await mutate(
        owner,
        "learning.updateItem",
        {
          entityId: created.entityId,
          expectedVersion: 1,
          changes: {
            title: "Updated course",
            favorite: true,
          },
        },
      );

      const after = await requireDetail(
        owner,
        created.entityId,
      );

      expect(after.item).toMatchObject({
        title: "Updated course",
        normalizedTitle: "updated course",
        favorite: true,
        version: 2,
        progressSequence: 1,
      });

      expect(after.progressEvents)
        .toEqual(before.progressEvents);
    });

    /* =====================================================
       Item ordering and archive filters
    ===================================================== */

    it("sorts favorites before ordinary items and then by title", async () => {
      const owner = createOwner();

      const zebra = await createItem(owner, {
        title: "Zebra",
      });

      const beta = await createItem(owner, {
        title: "Beta",
        favorite: true,
      });

      const alpha = await createItem(owner, {
        title: "Alpha",
        favorite: true,
      });

      const apple = await createItem(owner, {
        title: "Apple",
      });

      const items =
        await readGrowthLearningItems(owner);

      expect(items.map((item) => item.id))
        .toEqual([
          alpha.entityId,
          beta.entityId,
          apple.entityId,
          zebra.entityId,
        ]);
    });

    it("uses document identifiers to break title ties", async () => {
      const owner = createOwner();

      const first = await createItem(owner);
      const second = await createItem(owner);

      const items =
        await readGrowthLearningItems(owner);

      expect(items.map((item) => item.id))
        .toEqual([
          first.entityId,
          second.entityId,
        ].sort());
    });

    it("filters archived and active items", async () => {
      const owner = createOwner();

      const active = await createItem(owner, {
        title: "Active course",
      });

      const archived = await createItem(owner, {
        title: "Archived course",
      });

      await mutate(
        owner,
        "learning.archiveItem",
        {
          entityId: archived.entityId,
          expectedVersion: 1,
        },
      );

      expect(
        (
          await readGrowthLearningItems(owner)
        ).map((item) => item.id),
      ).toEqual([
        active.entityId,
        archived.entityId,
      ]);

      expect(
        (
          await readGrowthLearningItems(
            owner,
            { archive: "active" },
          )
        ).map((item) => item.id),
      ).toEqual([active.entityId]);

      expect(
        (
          await readGrowthLearningItems(
            owner,
            { archive: "archived" },
          )
        ).map((item) => item.id),
      ).toEqual([archived.entityId]);
    });

    /* =====================================================
       Scoped units and progress history
    ===================================================== */

    it("returns only units belonging to the requested item", async () => {
      const owner = createOwner();

      const first = await createItem(owner);
      const second = await createItem(owner);

      const firstUnit = await createUnit(
        owner,
        first.entityId,
      );

      await createUnit(
        owner,
        second.entityId,
      );

      const units = await readGrowthLearningUnits(
        owner,
        first.entityId,
      );

      expect(units).toHaveLength(1);

      expect(units[0]).toMatchObject({
        id: firstUnit.entityId,
        learningItemId: first.entityId,
        userId: owner,
      });
    });

    it("sorts units by order and document identifier", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      const last = await createUnit(
        owner,
        created.entityId,
        { order: 8 },
      );

      const first = await createUnit(
        owner,
        created.entityId,
        { order: 0 },
      );

      const tied = await createUnit(
        owner,
        created.entityId,
        { order: 0 },
      );

      const units = await readGrowthLearningUnits(
        owner,
        created.entityId,
      );

      expect(units.map((unit) => unit.id))
        .toEqual([
          ...[
            first.entityId,
            tied.entityId,
          ].sort(),
          last.entityId,
        ]);
    });

    it("returns only progress history belonging to the requested item", async () => {
      const owner = createOwner();

      const first = await createItem(owner);
      const second = await createItem(owner);

      await setProgress(
        owner,
        first.entityId,
        1,
        2500,
      );

      await setProgress(
        owner,
        second.entityId,
        1,
        7500,
      );

      const events =
        await readGrowthLearningProgressEvents(
          owner,
          first.entityId,
        );

      expect(events).toHaveLength(2);

      expect(events.map((event) => event.sequence))
        .toEqual([2, 1]);

      expect(
        events.every(
          (event) => event.entityId === first.entityId,
        ),
      ).toBe(true);

      expect(events[0].resulting.progressBasisPoints)
        .toBe(2500);
    });

    /* =====================================================
       Manual progress
    ===================================================== */

    it("reads exact manual progress after a mutation", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      await setProgress(
        owner,
        created.entityId,
        1,
        3751,
      );

      const detail = await requireDetail(
        owner,
        created.entityId,
      );

      expect(detail.item).toMatchObject({
        progressMode: "manual",
        progressBasisPoints: 3751,
        status: "in-progress",
        progressSequence: 2,
        version: 2,
      });

      expect(detail.progressEvents[0])
        .toMatchObject({
          sequence: 2,
          previous: {
            progressBasisPoints: 0,
          },
          resulting: {
            progressBasisPoints: 3751,
          },
        });
    });

    it("reads completed and reopened manual progress", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      await setProgress(
        owner,
        created.entityId,
        1,
        10000,
      );

      const completed = await requireDetail(
        owner,
        created.entityId,
      );

      expect(completed.item).toMatchObject({
        status: "completed",
        progressBasisPoints: 10000,
        completedAt: TIMESTAMP,
      });

      await setProgress(
        owner,
        created.entityId,
        2,
        5000,
      );

      const reopened = await requireDetail(
        owner,
        created.entityId,
      );

      expect(reopened.item).toMatchObject({
        status: "in-progress",
        progressBasisPoints: 5000,
        version: 3,
      });

      expect(reopened.item.completedAt)
        .toBeUndefined();

      expect(reopened.progressEvents)
        .toHaveLength(3);
    });

    /* =====================================================
       Unit-based progress
    ===================================================== */

    it("reads authoritative unit completion progress", async () => {
      const owner = createOwner();

      const created = await createItem(owner, {
        progressMode: "units",
      });

      const first = await createUnit(
        owner,
        created.entityId,
      );

      await createUnit(
        owner,
        created.entityId,
        { order: 1 },
      );

      await updateUnit(
        owner,
        first.entityId,
        1,
        { status: "completed" },
      );

      const detail = await requireDetail(
        owner,
        created.entityId,
      );

      expect(detail.item).toMatchObject({
        progressMode: "units",
        totalUnits: 2,
        completedUnits: 1,
        progressBasisPoints: 5000,
        status: "in-progress",
        progressSequence: 4,
      });

      expect(detail.units).toHaveLength(2);

      expect(detail.units[0]).toMatchObject({
        id: first.entityId,
        status: "completed",
      });

      expect(detail.progressEvents)
        .toHaveLength(4);
    });

    it("reads descriptive unit changes without advancing parent history", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      const unit = await createUnit(
        owner,
        created.entityId,
      );

      const before = await requireDetail(
        owner,
        created.entityId,
      );

      await updateUnit(
        owner,
        unit.entityId,
        1,
        {
          title: "Updated lesson",
          order: 5,
          notes: "Review generics",
        },
      );

      const after = await requireDetail(
        owner,
        created.entityId,
      );

      expect(after.item).toEqual(before.item);

      expect(after.progressEvents)
        .toEqual(before.progressEvents);

      expect(after.units[0]).toMatchObject({
        title: "Updated lesson",
        order: 5,
        notes: "Review generics",
        version: 2,
      });
    });

    /* =====================================================
       Progress measurement transitions
    ===================================================== */

    it("recalculates progress when switching to unit measurement", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      const first = await createUnit(
        owner,
        created.entityId,
      );

      await createUnit(
        owner,
        created.entityId,
        { order: 1 },
      );

      await updateUnit(
        owner,
        first.entityId,
        1,
        { status: "completed" },
      );

      const initial = await requireDetail(
        owner,
        created.entityId,
      );

      await setProgress(
        owner,
        created.entityId,
        initial.item.version,
        7500,
      );

      const manual = await requireDetail(
        owner,
        created.entityId,
      );

      expect(manual.item.progressBasisPoints)
        .toBe(7500);

      await mutate(
        owner,
        "learning.setProgressMode",
        {
          entityId: created.entityId,
          expectedVersion: manual.item.version,
          progressMode: "units",
        },
      );

      const measured = await requireDetail(
        owner,
        created.entityId,
      );

      expect(measured.item).toMatchObject({
        progressMode: "units",
        progressBasisPoints: 5000,
        totalUnits: 2,
        completedUnits: 1,
      });

      expect(measured.progressEvents[0])
        .toMatchObject({
          type: "progress-mode-changed",
          previous: {
            progressMode: "manual",
            progressBasisPoints: 7500,
          },
          resulting: {
            progressMode: "units",
            progressBasisPoints: 5000,
          },
        });

      await mutate(
        owner,
        "learning.setProgressMode",
        {
          entityId: created.entityId,
          expectedVersion: measured.item.version,
          progressMode: "manual",
        },
      );

      const restored = await requireDetail(
        owner,
        created.entityId,
      );

      expect(restored.item).toMatchObject({
        progressMode: "manual",
        progressBasisPoints: 5000,
      });

      expect(restored.progressEvents)
        .toHaveLength(
          measured.progressEvents.length + 1,
        );
    });

    it("preserves exact progress through pause and resume", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      await setProgress(
        owner,
        created.entityId,
        1,
        4321,
      );

      await mutate(
        owner,
        "learning.setStatus",
        {
          entityId: created.entityId,
          expectedVersion: 2,
          status: "paused",
        },
      );

      const paused = await requireDetail(
        owner,
        created.entityId,
      );

      expect(paused.item).toMatchObject({
        status: "paused",
        progressBasisPoints: 4321,
      });

      await mutate(
        owner,
        "learning.setStatus",
        {
          entityId: created.entityId,
          expectedVersion: paused.item.version,
          status: "in-progress",
        },
      );

      const resumed = await requireDetail(
        owner,
        created.entityId,
      );

      expect(resumed.item).toMatchObject({
        status: "in-progress",
        progressBasisPoints: 4321,
      });

      expect(resumed.progressEvents)
        .toHaveLength(4);
    });

    /* =====================================================
       Unit lifecycle
    ===================================================== */

    it("recalculates progress after unit archival and restoration", async () => {
      const owner = createOwner();

      const created = await createItem(owner, {
        progressMode: "units",
      });

      const completed = await createUnit(
        owner,
        created.entityId,
      );

      const pending = await createUnit(
        owner,
        created.entityId,
        { order: 1 },
      );

      await updateUnit(
        owner,
        completed.entityId,
        1,
        { status: "completed" },
      );

      const before = await requireDetail(
        owner,
        created.entityId,
      );

      expect(before.item.progressBasisPoints)
        .toBe(5000);

      const archived = await mutate(
        owner,
        "learning.archiveUnit",
        {
          entityId: pending.entityId,
          expectedVersion: 1,
        },
      );

      const during = await requireDetail(
        owner,
        created.entityId,
      );

      expect(during.item).toMatchObject({
        totalUnits: 1,
        completedUnits: 1,
        progressBasisPoints: 10000,
        status: "completed",
      });

      expect(during.units).toHaveLength(2);

      expect(during.progressEvents[0].type)
        .toBe("unit-archived");

      await mutate(
        owner,
        "learning.restoreUnit",
        {
          entityId: pending.entityId,
          expectedVersion: archived.version,
        },
      );

      const after = await requireDetail(
        owner,
        created.entityId,
      );

      expect(after.item).toMatchObject({
        totalUnits: 2,
        completedUnits: 1,
        progressBasisPoints: 5000,
        status: "in-progress",
      });

      expect(after.progressEvents[0].type)
        .toBe("unit-restored");

      expect(after.item.completedAt)
        .toBeUndefined();
    });

    it("filters archived units without changing parent progress", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      const active = await createUnit(
        owner,
        created.entityId,
      );

      const archived = await createUnit(
        owner,
        created.entityId,
        { order: 1 },
      );

      await mutate(
        owner,
        "learning.archiveUnit",
        {
          entityId: archived.entityId,
          expectedVersion: 1,
        },
      );

      const all = await requireDetail(
        owner,
        created.entityId,
      );

      const activeDetail =
        await readGrowthLearningDetail(
          owner,
          created.entityId,
          { unitArchive: "active" },
        );

      const archivedDetail =
        await readGrowthLearningDetail(
          owner,
          created.entityId,
          { unitArchive: "archived" },
        );

      expect(activeDetail?.item).toEqual(all.item);
      expect(archivedDetail?.item).toEqual(all.item);

      expect(activeDetail?.progressEvents)
        .toEqual(all.progressEvents);

      expect(archivedDetail?.progressEvents)
        .toEqual(all.progressEvents);

      expect(activeDetail?.units.map((unit) => unit.id))
        .toEqual([active.entityId]);

      expect(archivedDetail?.units.map((unit) => unit.id))
        .toEqual([archived.entityId]);
    });

    it("filters standalone unit collection reads", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      const active = await createUnit(
        owner,
        created.entityId,
      );

      const archived = await createUnit(
        owner,
        created.entityId,
        { order: 1 },
      );

      await mutate(
        owner,
        "learning.archiveUnit",
        {
          entityId: archived.entityId,
          expectedVersion: 1,
        },
      );

      for (const [archive, expected] of [
        ["all", [active.entityId, archived.entityId]],
        ["active", [active.entityId]],
        ["archived", [archived.entityId]],
      ] as const) {
        const units = await readGrowthLearningUnits(
          owner,
          created.entityId,
          { archive },
        );

        expect(units.map((unit) => unit.id))
          .toEqual(expected);
      }
    });

    /* =====================================================
       Item lifecycle
    ===================================================== */

    it("preserves units and history across item archival and restoration", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      await createUnit(
        owner,
        created.entityId,
      );

      const initial = await requireDetail(
        owner,
        created.entityId,
      );

      await setProgress(
        owner,
        created.entityId,
        initial.item.version,
        6200,
      );

      const before = await requireDetail(
        owner,
        created.entityId,
      );

      const archived = await mutate(
        owner,
        "learning.archiveItem",
        {
          entityId: created.entityId,
          expectedVersion: before.item.version,
        },
      );

      const during = await requireDetail(
        owner,
        created.entityId,
      );

      expect(during.item.archivedAt)
        .toBeDefined();

      expect(during.item.progressBasisPoints)
        .toBe(6200);

      expect(during.units).toEqual(before.units);

      expect(during.progressEvents)
        .toEqual(before.progressEvents);

      await mutate(
        owner,
        "learning.restoreItem",
        {
          entityId: created.entityId,
          expectedVersion: archived.version,
        },
      );

      const after = await requireDetail(
        owner,
        created.entityId,
      );

      expect(after.item.archivedAt)
        .toBeUndefined();

      expect(after.item.progressBasisPoints)
        .toBe(6200);

      expect(after.units).toEqual(before.units);

      expect(after.progressEvents)
        .toEqual(before.progressEvents);

      expect(
        await readGrowthLearningItems(
          owner,
          { archive: "archived" },
        ),
      ).toEqual([]);
    });

    /* =====================================================
       Idempotent mutation replay
    ===================================================== */

    it("does not duplicate learning items or initial history on replay", async () => {
      const owner = createOwner();
      const operationId = randomUUID();

      const payload = {
        title: "Idempotent course",
        type: "course",
      };

      const first = await mutate(
        owner,
        "learning.createItem",
        payload,
        operationId,
      );

      const second = await mutate(
        owner,
        "learning.createItem",
        payload,
        operationId,
      );

      expect(second.entityId)
        .toBe(first.entityId);

      expect(
        await readGrowthLearningItems(owner),
      ).toHaveLength(1);

      const detail = await requireDetail(
        owner,
        first.entityId,
      );

      expect(detail.item.version).toBe(1);

      expect(detail.progressEvents)
        .toHaveLength(1);
    });

    it("does not duplicate progress history on replay", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      const operationId = randomUUID();

      const payload = {
        entityId: created.entityId,
        expectedVersion: 1,
        progressBasisPoints: 2700,
      };

      await mutate(
        owner,
        "learning.setProgress",
        payload,
        operationId,
      );

      const before = await requireDetail(
        owner,
        created.entityId,
      );

      await mutate(
        owner,
        "learning.setProgress",
        payload,
        operationId,
      );

      const after = await requireDetail(
        owner,
        created.entityId,
      );

      expect(after).toEqual(before);
      expect(after.progressEvents).toHaveLength(2);
    });

    it("does not advance progress history for an unchanged value", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      await setProgress(
        owner,
        created.entityId,
        1,
        4500,
      );

      const before = await requireDetail(
        owner,
        created.entityId,
      );

      const unchanged = await setProgress(
        owner,
        created.entityId,
        before.item.version,
        4500,
      );

      expect(unchanged.changed).toBe(false);

      expect(
        await requireDetail(
          owner,
          created.entityId,
        ),
      ).toEqual(before);
    });

    /* =====================================================
       Authentication and user isolation
    ===================================================== */

    it("isolates learning collections between authenticated users", async () => {
      const first = createOwner();
      const second = harness.createUser();

      const firstItem = await createItem(first);
      const secondItem = await createItem(second);

      expect(
        (
          await readGrowthLearningItems(first)
        ).map((item) => item.id),
      ).toEqual([firstItem.entityId]);

      authenticate(second);

      expect(
        (
          await readGrowthLearningItems(second)
        ).map((item) => item.id),
      ).toEqual([secondItem.entityId]);

      expect(
        await readGrowthLearningDetail(
          second,
          firstItem.entityId,
        ),
      ).toBeNull();
    });

    it.each([
      "items",
      "units",
      "history",
      "detail",
    ] as const)(
      "denies authenticated cross-user %s reads",
      async (target) => {
        const owner = createOwner();
        const outsider = harness.createUser();

        const created = await createItem(owner);

        await createUnit(
          owner,
          created.entityId,
        );

        authenticate(outsider);

        const request =
          target === "items"
            ? readGrowthLearningItems(owner)
            : target === "units"
              ? readGrowthLearningUnits(
                  owner,
                  created.entityId,
                )
              : target === "history"
                ? readGrowthLearningProgressEvents(
                    owner,
                    created.entityId,
                  )
                : readGrowthLearningDetail(
                    owner,
                    created.entityId,
                  );

        await expect(request)
          .rejects.toMatchObject({
            code: "permission-denied",
          });
      },
    );

    it.each([
      "items",
      "units",
      "history",
      "detail",
    ] as const)(
      "denies unauthenticated %s reads",
      async (target) => {
        const owner = createOwner();
        const created = await createItem(owner);

        clientBinding.database =
          harness.unauthenticatedDatabase();

        const request =
          target === "items"
            ? readGrowthLearningItems(owner)
            : target === "units"
              ? readGrowthLearningUnits(
                  owner,
                  created.entityId,
                )
              : target === "history"
                ? readGrowthLearningProgressEvents(
                    owner,
                    created.entityId,
                  )
                : readGrowthLearningDetail(
                    owner,
                    created.entityId,
                  );

        await expect(request)
          .rejects.toMatchObject({
            code: "permission-denied",
          });
      },
    );

    /* =====================================================
       Cooperative cancellation
    ===================================================== */

    it.each([
      "items",
      "units",
      "history",
      "detail",
    ] as const)(
      "rejects a cancelled %s request",
      async (target) => {
        const owner = createOwner();
        const created = await createItem(owner);

        const controller = new AbortController();
        controller.abort();

        const options = {
          signal: controller.signal,
        };

        const request =
          target === "items"
            ? readGrowthLearningItems(owner, options)
            : target === "units"
              ? readGrowthLearningUnits(
                  owner,
                  created.entityId,
                  options,
                )
              : target === "history"
                ? readGrowthLearningProgressEvents(
                    owner,
                    created.entityId,
                    options,
                  )
                : readGrowthLearningDetail(
                    owner,
                    created.entityId,
                    options,
                  );

        await expect(request)
          .rejects.toMatchObject({
            name: "RequestCancelledError",
          });
      },
    );

    it("rejects cancellation during a server-backed detail read", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      const controller = new AbortController();

      const request = readGrowthLearningDetail(
        owner,
        created.entityId,
        { signal: controller.signal },
      );

      controller.abort();

      await expect(request)
        .rejects.toMatchObject({
          name: "RequestCancelledError",
        });
    });

    /* =====================================================
       Corrupted persistence detection
    ===================================================== */

    it("rejects a stored item with a mismatched owner", async () => {
      const owner = createOwner();
      const outsider = harness.createUser();
      const created = await createItem(owner);

      await harness.database
        .collection(COLLECTIONS.USERS)
        .doc(owner)
        .collection(COLLECTIONS.GROWTH_LEARNING_ITEMS)
        .doc(created.entityId)
        .update({ userId: outsider });

      await expect(
        readGrowthLearningItems(owner),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      await expect(
        readGrowthLearningDetail(
          owner,
          created.entityId,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    });

    it("rejects a stored item with a mismatched document identifier", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      await harness.database
        .collection(COLLECTIONS.USERS)
        .doc(owner)
        .collection(COLLECTIONS.GROWTH_LEARNING_ITEMS)
        .doc(created.entityId)
        .update({ id: randomUUID() });

      await expect(
        readGrowthLearningItems(owner),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    });

    it("rejects inconsistent persisted unit counts", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      await createUnit(
        owner,
        created.entityId,
      );

      await harness.database
        .collection(COLLECTIONS.USERS)
        .doc(owner)
        .collection(COLLECTIONS.GROWTH_LEARNING_ITEMS)
        .doc(created.entityId)
        .update({ totalUnits: 5 });

      await expect(
        readGrowthLearningDetail(
          owner,
          created.entityId,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    });

    it("rejects a missing initial progress event", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      const detail = await requireDetail(
        owner,
        created.entityId,
      );

      await harness.database
        .collection(COLLECTIONS.USERS)
        .doc(owner)
        .collection(
          COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS,
        )
        .doc(detail.progressEvents[0].id)
        .delete();

      await expect(
        readGrowthLearningDetail(
          owner,
          created.entityId,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    });

    it("rejects a missing intermediate progress event", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      await setProgress(
        owner,
        created.entityId,
        1,
        2500,
      );

      await setProgress(
        owner,
        created.entityId,
        2,
        7500,
      );

      const detail = await requireDetail(
        owner,
        created.entityId,
      );

      const intermediate =
        detail.progressEvents.find(
          (event) => event.sequence === 2,
        );

      if (!intermediate) {
        throw new Error(
          "Expected intermediate progress event.",
        );
      }

      await harness.database
        .collection(COLLECTIONS.USERS)
        .doc(owner)
        .collection(
          COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS,
        )
        .doc(intermediate.id)
        .delete();

      await expect(
        readGrowthLearningProgressEvents(
          owner,
          created.entityId,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    });

    it("validates archived items before applying archive filters", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      await mutate(
        owner,
        "learning.archiveItem",
        {
          entityId: created.entityId,
          expectedVersion: 1,
        },
      );

      await harness.database
        .collection(COLLECTIONS.USERS)
        .doc(owner)
        .collection(COLLECTIONS.GROWTH_LEARNING_ITEMS)
        .doc(created.entityId)
        .update({ progressBasisPoints: -1 });

      await expect(
        readGrowthLearningItems(
          owner,
          { archive: "active" },
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    });

    it("validates archived units before applying detail filters", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      const unit = await createUnit(
        owner,
        created.entityId,
      );

      await mutate(
        owner,
        "learning.archiveUnit",
        {
          entityId: unit.entityId,
          expectedVersion: 1,
        },
      );

      await harness.database
        .collection(COLLECTIONS.USERS)
        .doc(owner)
        .collection(COLLECTIONS.GROWTH_LEARNING_UNITS)
        .doc(unit.entityId)
        .update({ order: -1 });

      await expect(
        readGrowthLearningDetail(
          owner,
          created.entityId,
          { unitArchive: "active" },
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    });

    /* =====================================================
       Concurrent mutation consistency
    ===================================================== */

    it("preserves one authoritative winner for competing progress updates", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      const results = await Promise.allSettled([
        setProgress(
          owner,
          created.entityId,
          1,
          2500,
        ),
        setProgress(
          owner,
          created.entityId,
          1,
          7500,
        ),
      ]);

      const successful = results.filter(
        (result) => result.status === "fulfilled",
      );

      const rejected = results.filter(
        (result) => result.status === "rejected",
      );

      expect(successful).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      const detail = await requireDetail(
        owner,
        created.entityId,
      );

      expect([2500, 7500])
        .toContain(detail.item.progressBasisPoints);

      expect(detail.item.version).toBe(2);

      expect(detail.item.progressSequence)
        .toBe(2);

      expect(detail.progressEvents)
        .toHaveLength(2);

      expect(
        detail.progressEvents[0]
          .resulting.progressBasisPoints,
      ).toBe(detail.item.progressBasisPoints);

      expect(
        detail.progressEvents[0]
          .previous?.progressBasisPoints,
      ).toBe(0);
    });

    // These writers contend for the same parent projection and event sequence.
    // Allow Firestore transaction retries while retaining all consistency checks.
    it("preserves all independent concurrent unit creations", { timeout: 30_000 }, async () => {
      const owner = createOwner();

      const created = await createItem(owner, {
        progressMode: "units",
      });

      const units = await Promise.all([
        createUnit(
          owner,
          created.entityId,
          {
            title: "First lesson",
            order: 0,
          },
        ),
        createUnit(
          owner,
          created.entityId,
          {
            title: "Second lesson",
            order: 1,
          },
        ),
        createUnit(
          owner,
          created.entityId,
          {
            title: "Third lesson",
            order: 2,
          },
        ),
      ]);

      const detail = await requireDetail(
        owner,
        created.entityId,
      );

      expect(detail.units.map((unit) => unit.id))
        .toEqual(
          units.map((unit) => unit.entityId),
        );

      expect(detail.item).toMatchObject({
        totalUnits: 3,
        completedUnits: 0,
        progressBasisPoints: 0,
        progressSequence: 4,
        version: 4,
      });

      expect(
        detail.progressEvents.map(
          (event) => event.sequence,
        ),
      ).toEqual([4, 3, 2, 1]);

      expect(
        detail.progressEvents[0].resulting.totalUnits,
      ).toBe(3);
    });

    it("preserves concurrent completion of independent units", { timeout: 30_000 }, async () => {
      const owner = createOwner();

      const created = await createItem(owner, {
        progressMode: "units",
      });

      const first = await createUnit(
        owner,
        created.entityId,
      );

      const second = await createUnit(
        owner,
        created.entityId,
        { order: 1 },
      );

      await Promise.all([
        updateUnit(
          owner,
          first.entityId,
          1,
          { status: "completed" },
        ),
        updateUnit(
          owner,
          second.entityId,
          1,
          { status: "completed" },
        ),
      ]);

      const detail = await requireDetail(
        owner,
        created.entityId,
      );

      expect(detail.item).toMatchObject({
        totalUnits: 2,
        completedUnits: 2,
        progressBasisPoints: 10000,
        progressSequence: 5,
        status: "completed",
        version: 5,
      });

      expect(
        detail.units.map((unit) => unit.status),
      ).toEqual([
        "completed",
        "completed",
      ]);

      expect(
        detail.progressEvents.map(
          (event) => event.sequence,
        ),
      ).toEqual([5, 4, 3, 2, 1]);

      expect(
        detail.progressEvents[0]
          .resulting.progressBasisPoints,
      ).toBe(10000);

      expect(
        detail.progressEvents[1]
          .resulting.progressBasisPoints,
      ).toBe(5000);
    });

    it("deduplicates concurrent item creation with the same operation identifier", async () => {
      const owner = createOwner();

      const operationId = randomUUID();

      const payload = {
        title: "Concurrent replay",
        type: "course",
      };

      const [first, second] = await Promise.all([
        mutate(
          owner,
          "learning.createItem",
          payload,
          operationId,
        ),
        mutate(
          owner,
          "learning.createItem",
          payload,
          operationId,
        ),
      ]);

      expect(second.entityId)
        .toBe(first.entityId);

      const items =
        await readGrowthLearningItems(owner);

      expect(items).toHaveLength(1);

      const detail = await requireDetail(
        owner,
        first.entityId,
      );

      expect(detail.item.version).toBe(1);

      expect(detail.progressEvents)
        .toHaveLength(1);
    });

    it("deduplicates concurrent progress mutations with the same operation identifier", { timeout: 30_000 }, async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      const operationId = randomUUID();

      const payload = {
        entityId: created.entityId,
        expectedVersion: 1,
        progressBasisPoints: 6800,
      };

      const [first, second] = await Promise.all([
        mutate(
          owner,
          "learning.setProgress",
          payload,
          operationId,
        ),
        mutate(
          owner,
          "learning.setProgress",
          payload,
          operationId,
        ),
      ]);

      expect(second.entityId)
        .toBe(first.entityId);

      const detail = await requireDetail(
        owner,
        created.entityId,
      );

      expect(detail.item).toMatchObject({
        progressBasisPoints: 6800,
        progressSequence: 2,
        version: 2,
      });

      expect(detail.progressEvents)
        .toHaveLength(2);
    });

    it("preserves one winner for competing unit updates", { timeout: 30_000 }, async () => {
      const owner = createOwner();

      const created = await createItem(owner, {
        progressMode: "units",
      });

      const unit = await createUnit(
        owner,
        created.entityId,
      );

      const results = await Promise.allSettled([
        updateUnit(
          owner,
          unit.entityId,
          1,
          {
            title: "Completed lesson",
            status: "completed",
          },
        ),
        updateUnit(
          owner,
          unit.entityId,
          1,
          {
            title: "Renamed lesson",
          },
        ),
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

      const detail = await requireDetail(
        owner,
        created.entityId,
      );

      expect(detail.units).toHaveLength(1);

      expect(detail.units[0].version).toBe(2);

      if (detail.units[0].status === "completed") {
        expect(detail.units[0].title)
          .toBe("Completed lesson");

        expect(detail.item).toMatchObject({
          completedUnits: 1,
          progressBasisPoints: 10000,
          progressSequence: 3,
          status: "completed",
        });

        expect(detail.progressEvents)
          .toHaveLength(3);
      } else {
        expect(detail.units[0].title)
          .toBe("Renamed lesson");

        expect(detail.item).toMatchObject({
          completedUnits: 0,
          progressBasisPoints: 0,
          progressSequence: 2,
        });

        expect(detail.progressEvents)
          .toHaveLength(2);
      }
    });

    it("returns a consistent detail when progress is concurrently updated", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      const [detail, mutation] = await Promise.all([
        requireDetail(
          owner,
          created.entityId,
        ),
        setProgress(
          owner,
          created.entityId,
          1,
          8300,
        ),
      ]);

      expect(mutation.changed).toBe(true);

      expect([0, 8300])
        .toContain(detail.item.progressBasisPoints);

      expect(detail.progressEvents)
        .toHaveLength(detail.item.progressSequence);

      expect(
        detail.progressEvents[0]
          .resulting.progressBasisPoints,
      ).toBe(detail.item.progressBasisPoints);

      expect(
        detail.progressEvents[0].sequence,
      ).toBe(detail.item.progressSequence);

      const final = await requireDetail(
        owner,
        created.entityId,
      );

      expect(final.item).toMatchObject({
        progressBasisPoints: 8300,
        progressSequence: 2,
        version: 2,
      });
    });

    it("returns consistent unit totals during concurrent unit creation", async () => {
      const owner = createOwner();

      const created = await createItem(owner, {
        progressMode: "units",
      });

      const [detail] = await Promise.all([
        requireDetail(
          owner,
          created.entityId,
        ),
        createUnit(
          owner,
          created.entityId,
        ),
      ]);

      expect([0, 1])
        .toContain(detail.item.totalUnits);

      expect(detail.units)
        .toHaveLength(detail.item.totalUnits);

      expect(detail.progressEvents)
        .toHaveLength(detail.item.progressSequence);

      expect(
        detail.progressEvents[0].resulting.totalUnits,
      ).toBe(detail.item.totalUnits);

      const final = await requireDetail(
        owner,
        created.entityId,
      );

      expect(final.item.totalUnits).toBe(1);
      expect(final.units).toHaveLength(1);
      expect(final.progressEvents).toHaveLength(2);
    });

    /* =====================================================
       Persistence identity
    ===================================================== */

    it("matches the authoritative persisted learning item", async () => {
      const owner = createOwner();
      const created = await createItem(owner);

      const stored = await harness.database
        .collection(COLLECTIONS.USERS)
        .doc(owner)
        .collection(
          COLLECTIONS.GROWTH_LEARNING_ITEMS,
        )
        .doc(created.entityId)
        .get();

      const detail = await requireDetail(
        owner,
        created.entityId,
      );

      expect(detail.item).toEqual(stored.data());
    });
  },
);
