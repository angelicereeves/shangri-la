import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import type {
  GrowthPath,
  GrowthPathStep,
  GrowthPathEvent,
} from "@/types/growth/paths";

import {
  createGrowthPathCandidate,
  createGrowthPathStepCandidate,
} from "./pathCandidates";

import {
  getGrowthPathSnapshot,
  getGrowthPathStepSnapshot,
  prepareGrowthPathEvent,
  assertGrowthPathHistoryContinuity,
  assertGrowthPathHistoryReconciliation,
  replayGrowthPathSteps,
} from "./pathHistory";

const userId = "user-1";
const pathId = "path-1";
const timestamp = "2026-12-17T10:00:00.000Z";
const context = { userId, timestamp };

function createPath(): GrowthPath {
  return createGrowthPathCandidate(context, {
    entityId: pathId,
    payload: {
      title: "Development path",
      tagIds: [],
      skillIds: [],
      favorite: false,
    },
  });
}

function createStep(
  id: string,
  order: number,
): GrowthPathStep {
  return createGrowthPathStepCandidate(context, {
    entityId: id,
    pathId,
    order,
    payload: {
      pathId,
      expectedPathVersion: 1,
      title: id,
      dependencyIds: [],
      skillIds: [],
      learningItemIds: [],
      practiceSessionIds: [],
    },
  });
}

function createHistory() {
  let path = createPath();

  const events: GrowthPathEvent[] = [
    prepareGrowthPathEvent(context, {
      type: "path-created",
      eventId: "event-1",
      operationId: "operation-1",
      resulting: path,
    }).event,
  ];

  const steps = [
    createStep("step-1", 0),
    createStep("step-2", 1),
    createStep("step-3", 2),
  ];

  for (const step of steps) {
    const previous = path;

    path = {
      ...previous,
      version: previous.version + 1,
      eventSequence: previous.eventSequence + 1,
      totalSteps: previous.totalSteps + 1,
    };

    events.push(
      prepareGrowthPathEvent(context, {
        type: "step-created",
        eventId: `event-${path.eventSequence}`,
        operationId: `operation-${path.eventSequence}`,
        previous,
        resulting: path,
        resultingStep: step,
      }).event,
    );
  }

  return { path, steps, events };
}

describe("Development path historical persistence", () => {
  it("constructs canonical initial snapshots", () => {
    const path = createPath();

    expect(getGrowthPathSnapshot(path)).toEqual({
      status: "planned",
      totalSteps: 0,
      completedSteps: 0,
      progressBasisPoints: 0,
    });
  });

  it("copies step dependency arrays", () => {
    const step = createStep("step-1", 0);
    const snapshot = getGrowthPathStepSnapshot(step);

    expect(snapshot.dependencyIds).not.toBe(
      step.dependencyIds,
    );
  });

  it("prepares a canonical creation event", () => {
    const { event, document } =
      prepareGrowthPathEvent(context, {
        type: "path-created",
        eventId: "event-1",
        operationId: "operation-1",
        resulting: createPath(),
      });

    expect(event.sequence).toBe(1);
    expect(event.entityId).toBe(pathId);
    expect(event.type).toBe("path-created");
    expect(document).toEqual(event);
  });

  it("rejects inconsistent event sequences", () => {
    expect(() =>
      prepareGrowthPathEvent(context, {
        type: "path-created",
        eventId: "event-1",
        operationId: "operation-1",
        resulting: {
          ...createPath(),
          eventSequence: 2,
        },
      }),
    ).toThrow();
  });

  it("rejects cross-user event construction", () => {
    expect(() =>
      prepareGrowthPathEvent(context, {
        type: "path-created",
        eventId: "event-1",
        operationId: "operation-1",
        resulting: {
          ...createPath(),
          userId: "another-user",
        },
      }),
    ).toThrow();
  });

  it("reconciles path and step creation history", () => {
    const { path, steps, events } = createHistory();

    expect(() =>
      assertGrowthPathHistoryReconciliation(
        path,
        steps,
        events,
      ),
    ).not.toThrow();
  });

  it("rejects missing historical events", () => {
    const { path, events } = createHistory();

    expect(() =>
      assertGrowthPathHistoryContinuity(
        path,
        events.slice(1),
      ),
    ).toThrow();
  });

  it("rejects discontinuous sequences", () => {
    const { path, events } = createHistory();

    const event = events[2];

    if (event.type === "path-created") {
      throw new Error("Expected a subsequent historical event.");
    }

    events[2] = {
      ...event,
      sequence: 10,
    };

    expect(() =>
      assertGrowthPathHistoryContinuity(path, events),
    ).toThrow();
  });

  it("rejects duplicate operation identifiers", () => {
    const { path, events } = createHistory();

    events[2] = {
      ...events[2],
      operationId: events[1].operationId,
    };

    expect(() =>
      assertGrowthPathHistoryContinuity(path, events),
    ).toThrow();
  });

  it("rejects divergent stored parent state", () => {
    const { path, events } = createHistory();

    expect(() =>
      assertGrowthPathHistoryContinuity(
        { ...path, totalSteps: 4 },
        events,
      ),
    ).toThrow();
  });

  it("rejects missing stored steps", () => {
    const { path, steps, events } = createHistory();

    expect(() =>
      assertGrowthPathHistoryReconciliation(
        path,
        steps.slice(1),
        events,
      ),
    ).toThrow();
  });

  it("rejects divergent stored step state", () => {
    const { path, steps, events } = createHistory();

    steps[0] = {
      ...steps[0],
      order: 20,
    };

    expect(() =>
      assertGrowthPathHistoryReconciliation(
        path,
        steps,
        events,
      ),
    ).toThrow();
  });

  it("replays coordinated sibling reordering", () => {
    const { path, steps, events } = createHistory();

    const resulting = {
      ...path,
      version: path.version + 1,
      eventSequence: path.eventSequence + 1,
    };

    const moved = {
      ...steps[0],
      order: 2,
      version: steps[0].version + 1,
    };

    events.push(
      prepareGrowthPathEvent(context, {
        type: "step-reordered",
        eventId: "event-5",
        operationId: "operation-5",
        previous: path,
        resulting,
        previousStep: steps[0],
        resultingStep: moved,
      }).event,
    );

    const replayed = replayGrowthPathSteps(events);

    expect(replayed.get("step-1")?.order).toBe(2);
    expect(replayed.get("step-2")?.order).toBe(0);
    expect(replayed.get("step-3")?.order).toBe(1);

    expect(() =>
      assertGrowthPathHistoryReconciliation(
        resulting,
        [
          moved,
          { ...steps[1], order: 0 },
          { ...steps[2], order: 1 },
        ],
        events,
      ),
    ).not.toThrow();
  });

  it("replays archival and occupied-order restoration", () => {
    const { path, steps, events } = createHistory();

    const archived = {
      ...steps[1],
      archivedAt: timestamp,
      version: 2,
    };

    const afterArchive = {
      ...path,
      totalSteps: 2,
      version: path.version + 1,
      eventSequence: 5,
    };

    events.push(
      prepareGrowthPathEvent(context, {
        type: "step-archived",
        eventId: "event-5",
        operationId: "operation-5",
        previous: path,
        resulting: afterArchive,
        previousStep: steps[1],
        resultingStep: archived,
      }).event,
    );

    const moved = {
      ...steps[2],
      order: 1,
      version: 2,
    };

    const afterMove = {
      ...afterArchive,
      version: afterArchive.version + 1,
      eventSequence: 6,
    };

    events.push(
      prepareGrowthPathEvent(context, {
        type: "step-reordered",
        eventId: "event-6",
        operationId: "operation-6",
        previous: afterArchive,
        resulting: afterMove,
        previousStep: steps[2],
        resultingStep: moved,
      }).event,
    );

    const restored = { ...steps[1], version: 3 };

    const afterRestore = {
      ...afterMove,
      totalSteps: 3,
      version: afterMove.version + 1,
      eventSequence: 7,
    };

    events.push(
      prepareGrowthPathEvent(context, {
        type: "step-restored",
        eventId: "event-7",
        operationId: "operation-7",
        previous: afterMove,
        resulting: afterRestore,
        previousStep: archived,
        resultingStep: restored,
      }).event,
    );

    expect(() =>
      assertGrowthPathHistoryReconciliation(
        afterRestore,
        [
          steps[0],
          restored,
          { ...moved, order: 2 },
        ],
        events,
      ),
    ).not.toThrow();
  });
});
