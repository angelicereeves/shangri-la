import {
  describe,
  expect,
  it,
} from "vitest";

import {
  assertGrowthLearningArchiveFilter,
  buildGrowthLearningItemsSnapshot,
  buildGrowthLearningUnitsSnapshot,
  assertGrowthLearningUnitConsistency,
  buildGrowthLearningProgressSnapshot,
  assertGrowthLearningProgressConsistency,
} from "./learningSnapshot";

import type {
  GrowthLearningItem,
  GrowthLearningProgressSnapshot,
} from "@/types/growth/learning";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

const USER = "user-001";
const ITEM = "learning-001";

const TIME = "2026-12-16T12:00:00.000Z";
const LATER = "2026-12-16T13:00:00.000Z";
const EARLIER = "2026-12-16T11:00:00.000Z";

function metadata(id: string) {
  return {
    id,
    userId: USER,
    schemaVersion: 1,
    version: 1,
    createdAt: TIME,
    updatedAt: TIME,
  };
}

function item(
  id = ITEM,
  changes: Record<string, unknown> = {},
) {
  return {
    id,
    data: {
      ...metadata(id),
      title: "TypeScript",
      normalizedTitle: "typescript",
      type: "course",
      favorite: false,
      tagIds: [],
      skillIds: [],
      status: "planned",
      progressMode: "manual",
      progressBasisPoints: 0,
      totalUnits: 0,
      completedUnits: 0,
      progressSequence: 1,
      ...changes,
    },
  };
}

function unit(
  id: string,
  changes: Record<string, unknown> = {},
) {
  return {
    id,
    data: {
      ...metadata(id),
      learningItemId: ITEM,
      title: "Introduction",
      status: "not-started",
      order: 0,
      ...changes,
    },
  };
}

const INITIAL: GrowthLearningProgressSnapshot = {
  status: "planned",
  progressMode: "manual",
  progressBasisPoints: 0,
  totalUnits: 0,
  completedUnits: 0,
};

const PROGRESSED: GrowthLearningProgressSnapshot = {
  ...INITIAL,
  status: "in-progress",
  progressBasisPoints: 2500,
};

function event(
  id: string,
  changes: Record<string, unknown> = {},
) {
  return {
    id,
    data: {
      id,
      userId: USER,
      schemaVersion: 1,
      entityId: ITEM,
      operationId: `operation-${id}`,
      sequence: 1,
      type: "item-created",
      occurredAt: TIME,
      recordedAt: TIME,
      resulting: { ...INITIAL },
      ...changes,
    },
  };
}

function secondEvent(
  changes: Record<string, unknown> = {},
) {
  return event("event-002", {
    sequence: 2,
    type: "progress-updated",
    occurredAt: LATER,
    recordedAt: LATER,
    previous: { ...INITIAL },
    resulting: { ...PROGRESSED },
    ...changes,
  });
}

function parsedItem(
  changes: Record<string, unknown> = {},
): GrowthLearningItem {
  return buildGrowthLearningItemsSnapshot(
    USER,
    [item(ITEM, changes)],
  )[0];
}

/* =========================================================
   Archive filter validation
========================================================= */

describe("Growth learning archive filters", () => {
  it.each([
    "all",
    "active",
    "archived",
  ] as const)("accepts %s", (archive) => {
    expect(() =>
      assertGrowthLearningArchiveFilter(archive),
    ).not.toThrow();
  });

  it.each([
    "",
    "deleted",
    "ACTIVE",
    null,
    undefined,
    1,
    {},
  ])("rejects invalid filter %j", (archive) => {
    expect(() =>
      assertGrowthLearningArchiveFilter(
        archive as GrowthArchiveFilter,
      ),
    ).toThrow();
  });
});

/* =========================================================
   Learning item snapshots
========================================================= */

describe("Growth learning item snapshots", () => {
  it("returns an empty collection", () => {
    expect(
      buildGrowthLearningItemsSnapshot(USER, []),
    ).toEqual([]);
  });

  it("returns a valid learning item", () => {
    expect(
      buildGrowthLearningItemsSnapshot(
        USER,
        [item()],
      ),
    ).toEqual([item().data]);
  });

  it("sorts favorites first and then titles", () => {
    const result = buildGrowthLearningItemsSnapshot(
      USER,
      [
        item("typescript"),
        item("javascript", {
          title: "JavaScript",
          normalizedTitle: "javascript",
        }),
        item("python", {
          title: "Python",
          normalizedTitle: "python",
          favorite: true,
        }),
      ],
    );

    expect(result.map((entry) => entry.id))
      .toEqual([
        "python",
        "javascript",
        "typescript",
      ]);
  });

  it("breaks title ties using identifiers", () => {
    const result = buildGrowthLearningItemsSnapshot(
      USER,
      [item("item-b"), item("item-a")],
    );

    expect(result.map((entry) => entry.id))
      .toEqual(["item-a", "item-b"]);
  });

  it("filters active and archived items", () => {
    const documents = [
      item("active"),
      item("archived", {
        archivedAt: TIME,
      }),
    ];

    expect(
      buildGrowthLearningItemsSnapshot(
        USER,
        documents,
        "active",
      ).map((entry) => entry.id),
    ).toEqual(["active"]);

    expect(
      buildGrowthLearningItemsSnapshot(
        USER,
        documents,
        "archived",
      ).map((entry) => entry.id),
    ).toEqual(["archived"]);

    expect(
      buildGrowthLearningItemsSnapshot(
        USER,
        documents,
      ),
    ).toHaveLength(2);
  });

  it.each([
    { userId: "another-user" },
    { id: "different-id" },
    { progressSequence: 0 },
    { progressSequence: -1 },
    { normalizedTitle: "incorrect" },
    { progressBasisPoints: -1 },
    { progressBasisPoints: 10001 },
    { completedUnits: 2, totalUnits: 1 },
    { unexpectedField: true },
    { updatedAt: EARLIER },
  ])("rejects invalid item data %j", (changes) => {
    expect(() =>
      buildGrowthLearningItemsSnapshot(
        USER,
        [item(ITEM, changes)],
      ),
    ).toThrow();
  });

  it("rejects duplicate identifiers", () => {
    expect(() =>
      buildGrowthLearningItemsSnapshot(
        USER,
        [item(), item()],
      ),
    ).toThrow();
  });

  it("validates archived items before filtering", () => {
    expect(() =>
      buildGrowthLearningItemsSnapshot(
        USER,
        [
          item(),
          item("archived", {
            archivedAt: TIME,
            userId: "another-user",
          }),
        ],
        "active",
      ),
    ).toThrow();
  });

  it("rejects inconsistent unit-based progress", () => {
    expect(() =>
      buildGrowthLearningItemsSnapshot(
        USER,
        [
          item(ITEM, {
            progressMode: "units",
            totalUnits: 3,
            completedUnits: 1,
            progressBasisPoints: 3334,
            status: "in-progress",
            startedAt: TIME,
          }),
        ],
      ),
    ).toThrow();
  });

  it("accepts exact unit-based progress", () => {
    const result = parsedItem({
      progressMode: "units",
      totalUnits: 3,
      completedUnits: 1,
      progressBasisPoints: 3333,
      status: "in-progress",
      startedAt: TIME,
    });

    expect(result.progressBasisPoints).toBe(3333);
  });
});

/* =========================================================
   Learning unit snapshots
========================================================= */

describe("Growth learning unit snapshots", () => {
  it("returns an empty collection", () => {
    expect(
      buildGrowthLearningUnitsSnapshot(
        USER,
        ITEM,
        [],
      ),
    ).toEqual([]);
  });

  it("sorts by order and then identifier", () => {
    const result = buildGrowthLearningUnitsSnapshot(
      USER,
      ITEM,
      [
        unit("unit-c", { order: 2 }),
        unit("unit-b", { order: 1 }),
        unit("unit-a", { order: 1 }),
      ],
    );

    expect(result.map((entry) => entry.id))
      .toEqual(["unit-a", "unit-b", "unit-c"]);
  });

  it("filters archived units", () => {
    const documents = [
      unit("active"),
      unit("archived", {
        archivedAt: TIME,
      }),
    ];

    expect(
      buildGrowthLearningUnitsSnapshot(
        USER,
        ITEM,
        documents,
        "active",
      ).map((entry) => entry.id),
    ).toEqual(["active"]);

    expect(
      buildGrowthLearningUnitsSnapshot(
        USER,
        ITEM,
        documents,
        "archived",
      ).map((entry) => entry.id),
    ).toEqual(["archived"]);
  });

  it.each([
    { userId: "another-user" },
    { id: "different-id" },
    { learningItemId: "another-item" },
    { order: -1 },
    { order: 1.5 },
    { unexpectedField: true },
    { status: "completed" },
    { completedAt: TIME },
  ])("rejects invalid unit data %j", (changes) => {
    expect(() =>
      buildGrowthLearningUnitsSnapshot(
        USER,
        ITEM,
        [unit("unit-001", changes)],
      ),
    ).toThrow();
  });

  it("rejects duplicate units", () => {
    expect(() =>
      buildGrowthLearningUnitsSnapshot(
        USER,
        ITEM,
        [
          unit("duplicate"),
          unit("duplicate"),
        ],
      ),
    ).toThrow();
  });

  it("validates archived units before filtering", () => {
    expect(() =>
      buildGrowthLearningUnitsSnapshot(
        USER,
        ITEM,
        [
          unit("active"),
          unit("archived", {
            archivedAt: TIME,
            learningItemId: "another-item",
          }),
        ],
        "active",
      ),
    ).toThrow();
  });
});

/* =========================================================
   Unit projection consistency
========================================================= */

describe("Growth learning unit consistency", () => {
  function parsedUnits() {
    return buildGrowthLearningUnitsSnapshot(
      USER,
      ITEM,
      [
        unit("completed", {
          status: "completed",
          completedAt: TIME,
        }),
        unit("pending"),
        unit("archived", {
          status: "completed",
          completedAt: TIME,
          archivedAt: TIME,
        }),
      ],
    );
  }

  it("accepts an empty unit projection", () => {
    expect(() =>
      assertGrowthLearningUnitConsistency(
        parsedItem(),
        [],
      ),
    ).not.toThrow();
  });

  it("excludes archived units from progress", () => {
    expect(() =>
      assertGrowthLearningUnitConsistency(
        parsedItem({
          progressMode: "units",
          totalUnits: 2,
          completedUnits: 1,
          progressBasisPoints: 5000,
          status: "in-progress",
          startedAt: TIME,
        }),
        parsedUnits(),
      ),
    ).not.toThrow();
  });

  it("preserves independent manual progress", () => {
    expect(() =>
      assertGrowthLearningUnitConsistency(
        parsedItem({
          totalUnits: 2,
          completedUnits: 1,
          progressBasisPoints: 7500,
          status: "in-progress",
          startedAt: TIME,
        }),
        parsedUnits(),
      ),
    ).not.toThrow();
  });

  it.each([
    { totalUnits: 3, completedUnits: 1 },
    { totalUnits: 2, completedUnits: 0 },
    { totalUnits: 2, completedUnits: 2 },
    { totalUnits: 0, completedUnits: 0 },
  ])("rejects inconsistent counts %j", (changes) => {
    expect(() =>
      assertGrowthLearningUnitConsistency(
        parsedItem(changes),
        parsedUnits(),
      ),
    ).toThrow();
  });

  it("rejects incorrect unit-based percentages", () => {
    const current = parsedItem({
      progressMode: "units",
      totalUnits: 2,
      completedUnits: 1,
      progressBasisPoints: 5000,
      status: "in-progress",
      startedAt: TIME,
    });

    expect(() =>
      assertGrowthLearningUnitConsistency(
        {
          ...current,
          progressBasisPoints: 5001,
        },
        parsedUnits(),
      ),
    ).toThrow();
  });

  it("rejects duplicate unit identities", () => {
    const units = parsedUnits();

    expect(() =>
      assertGrowthLearningUnitConsistency(
        parsedItem({
          totalUnits: 2,
          completedUnits: 1,
        }),
        [...units, units[0]],
      ),
    ).toThrow();
  });

  it.each([
    { userId: "another-user" },
    { learningItemId: "another-item" },
  ])("rejects invalid unit relationships %j", (changes) => {
    const units = parsedUnits();

    expect(() =>
      assertGrowthLearningUnitConsistency(
        parsedItem({
          totalUnits: 2,
          completedUnits: 1,
        }),
        units.map((entry) => ({
          ...entry,
          ...changes,
        })),
      ),
    ).toThrow();
  });
});

/* =========================================================
   Historical progress snapshots
========================================================= */

describe("Growth learning progress snapshots", () => {
  it("returns an empty history", () => {
    expect(
      buildGrowthLearningProgressSnapshot(
        USER,
        ITEM,
        [],
      ),
    ).toEqual([]);
  });

  it("accepts an initial creation event", () => {
    const result = buildGrowthLearningProgressSnapshot(
      USER,
      ITEM,
      [event("event-001")],
    );

    expect(result).toHaveLength(1);
    expect(result[0].type).toBe("item-created");
  });

  it("returns validated history newest first", () => {
    const result = buildGrowthLearningProgressSnapshot(
      USER,
      ITEM,
      [
        secondEvent(),
        event("event-001"),
      ],
    );

    expect(result.map((entry) => entry.sequence))
      .toEqual([2, 1]);
  });

  it.each([
    { userId: "another-user" },
    { id: "different-id" },
    { entityId: "another-item" },
    { sequence: 0 },
    { sequence: 2 },
    { type: "progress-updated" },
    { previous: INITIAL },
    { unitId: "unit-001" },
    { occurredAt: LATER },
    { unexpectedField: true },
  ])("rejects invalid initial events %j", (changes) => {
    expect(() =>
      buildGrowthLearningProgressSnapshot(
        USER,
        ITEM,
        [event("event-001", changes)],
      ),
    ).toThrow();
  });

  it("rejects duplicate event identifiers", () => {
    expect(() =>
      buildGrowthLearningProgressSnapshot(
        USER,
        ITEM,
        [
          event("event-001"),
          event("event-001"),
        ],
      ),
    ).toThrow();
  });

  it("rejects a missing initial event", () => {
    expect(() =>
      buildGrowthLearningProgressSnapshot(
        USER,
        ITEM,
        [secondEvent()],
      ),
    ).toThrow();
  });

  it("rejects sequence gaps", () => {
    expect(() =>
      buildGrowthLearningProgressSnapshot(
        USER,
        ITEM,
        [
          event("event-001"),
          secondEvent({ sequence: 3 }),
        ],
      ),
    ).toThrow();
  });

  it("rejects duplicate sequence numbers", () => {
    expect(() =>
      buildGrowthLearningProgressSnapshot(
        USER,
        ITEM,
        [
          event("event-001"),
          event("event-002"),
        ],
      ),
    ).toThrow();
  });

  it("rejects decreasing recorded timestamps", () => {
    expect(() =>
      buildGrowthLearningProgressSnapshot(
        USER,
        ITEM,
        [
          event("event-001"),
          secondEvent({
            occurredAt: EARLIER,
            recordedAt: EARLIER,
          }),
        ],
      ),
    ).toThrow();
  });

  it.each([
    { status: "abandoned" },
    { progressMode: "units" },
    { totalUnits: 1 },
    { totalUnits: 1, completedUnits: 1 },
  ])("rejects inconsistent predecessors %j", (changes) => {
    expect(() =>
      buildGrowthLearningProgressSnapshot(
        USER,
        ITEM,
        [
          event("event-001"),
          secondEvent({
            previous: {
              ...INITIAL,
              ...changes,
            },
          }),
        ],
      ),
    ).toThrow();
  });

  it("accepts equal recorded timestamps", () => {
    expect(
      buildGrowthLearningProgressSnapshot(
        USER,
        ITEM,
        [
          event("event-001"),
          secondEvent({
            occurredAt: TIME,
            recordedAt: TIME,
          }),
        ],
      ),
    ).toHaveLength(2);
  });
});

/* =========================================================
   Current progress and history consistency
========================================================= */

describe("Growth learning progress consistency", () => {
  function history() {
    return buildGrowthLearningProgressSnapshot(
      USER,
      ITEM,
      [
        event("event-001"),
        secondEvent(),
      ],
    );
  }

  function currentItem() {
    return parsedItem({
      ...PROGRESSED,
      startedAt: LATER,
      updatedAt: LATER,
      progressSequence: 2,
      version: 2,
    });
  }

  it("accepts matching current progress and history", () => {
    expect(() =>
      assertGrowthLearningProgressConsistency(
        currentItem(),
        history(),
      ),
    ).not.toThrow();
  });

  it("accepts an initial item and creation event", () => {
    expect(() =>
      assertGrowthLearningProgressConsistency(
        parsedItem(),
        buildGrowthLearningProgressSnapshot(
          USER,
          ITEM,
          [event("event-001")],
        ),
      ),
    ).not.toThrow();
  });

  it("allows metadata updates after the latest event", () => {
    expect(() =>
      assertGrowthLearningProgressConsistency(
        {
          ...currentItem(),
          updatedAt: "2026-12-16T14:00:00.000Z",
          version: 3,
        },
        history(),
      ),
    ).not.toThrow();
  });

  it("rejects empty history", () => {
    expect(() =>
      assertGrowthLearningProgressConsistency(
        currentItem(),
        [],
      ),
    ).toThrow();
  });

  it("rejects incomplete history", () => {
    expect(() =>
      assertGrowthLearningProgressConsistency(
        currentItem(),
        history().slice(0, 1),
      ),
    ).toThrow();
  });

  it("rejects history in ascending order", () => {
    expect(() =>
      assertGrowthLearningProgressConsistency(
        currentItem(),
        history().reverse(),
      ),
    ).toThrow();
  });

  it.each([
    { progressSequence: 3 },
    { progressBasisPoints: 5000 },
    { status: "paused" },
    { progressMode: "units" },
    { totalUnits: 1 },
    { totalUnits: 1, completedUnits: 1 },
    { updatedAt: TIME },
    { createdAt: LATER },
    { userId: "another-user" },
    { id: "another-item" },
  ])("rejects inconsistent current state %j", (changes) => {
    expect(() =>
      assertGrowthLearningProgressConsistency(
        {
          ...currentItem(),
          ...changes,
        } as GrowthLearningItem,
        history(),
      ),
    ).toThrow();
  });

  it("rejects corrupted historical predecessor data", () => {
    const events = history();

    expect(() =>
      assertGrowthLearningProgressConsistency(
        currentItem(),
        [
          {
            ...events[0],
            previous: {
              ...INITIAL,
              totalUnits: 1,
            },
          },
          events[1],
        ],
      ),
    ).toThrow();
  });

  it("rejects foreign historical ownership", () => {
    const events = history();

    expect(() =>
      assertGrowthLearningProgressConsistency(
        currentItem(),
        [
          events[0],
          {
            ...events[1],
            userId: "another-user",
          },
        ],
      ),
    ).toThrow();
  });
});
