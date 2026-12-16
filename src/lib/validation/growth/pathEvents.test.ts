import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import type {
  GrowthPathEvent,
  GrowthPathEventType,
  GrowthPathCreatedEvent,
  GrowthPathLifecycleEvent,
  GrowthPathStepCreatedEvent,
  GrowthPathStepChangedEvent,
  GrowthPathProgressSnapshot,
  GrowthPathStepSnapshot,
} from "@/types/growth/paths";

import {
  GROWTH_PATH_EVENT_TYPES,
} from "@/types/growth/paths";

import {
  growthPathEventSchema,
  growthPathEventTypeSchema,
  growthPathProgressSnapshotSchema,
  growthPathStepSnapshotSchema,
} from "./pathEvents";

/* =========================================================
   Deterministic historical timestamps
========================================================= */

const CREATED_AT =
  "2026-12-16T08:00:00.000Z";

const STARTED_AT =
  "2026-12-16T09:00:00.000Z";

const COMPLETED_AT =
  "2026-12-16T10:00:00.000Z";

const ARCHIVED_AT =
  "2026-12-16T11:00:00.000Z";

const OCCURRED_AT =
  "2026-12-16T12:00:00.000Z";

const RECORDED_AT =
  "2026-12-16T12:00:01.000Z";

/* =========================================================
   Historical snapshot fixtures
========================================================= */

function createPathSnapshot(
  overrides: Partial<GrowthPathProgressSnapshot> = {},
): GrowthPathProgressSnapshot {
  return {
    status: "planned",
    totalSteps: 0,
    completedSteps: 0,
    progressBasisPoints: 0,
    ...overrides,
  };
}

function createActiveSnapshot(
  overrides: Partial<GrowthPathProgressSnapshot> = {},
): GrowthPathProgressSnapshot {
  return createPathSnapshot({
    status: "active",
    startedAt: STARTED_AT,
    totalSteps: 1,
    ...overrides,
  });
}

function createCompletedSnapshot(
  overrides: Partial<GrowthPathProgressSnapshot> = {},
): GrowthPathProgressSnapshot {
  return createActiveSnapshot({
    status: "completed",
    completedAt: COMPLETED_AT,
    completedSteps: 1,
    progressBasisPoints: 10000,
    ...overrides,
  });
}

function createStepSnapshot(
  overrides: Partial<GrowthPathStepSnapshot> = {},
): GrowthPathStepSnapshot {
  return {
    status: "not-started",
    order: 0,
    dependencyIds: [],
    ...overrides,
  };
}

function createCompletedStepSnapshot(
  overrides: Partial<GrowthPathStepSnapshot> = {},
): GrowthPathStepSnapshot {
  return createStepSnapshot({
    status: "completed",
    completedAt: COMPLETED_AT,
    ...overrides,
  });
}

/* =========================================================
   Historical event metadata
========================================================= */

function createEventMetadata() {
  return {
    id: "event-2",
    userId: "user-1",
    schemaVersion: 1,
    entityId: "path-1",
    sequence: 2,
    operationId: "operation-2",
    occurredAt: OCCURRED_AT,
    recordedAt: RECORDED_AT,
  };
}

/* =========================================================
   Historical event fixtures
========================================================= */

function createPathCreatedEvent(
  overrides: Partial<GrowthPathCreatedEvent> = {},
): GrowthPathCreatedEvent {
  return {
    ...createEventMetadata(),
    id: "event-1",
    sequence: 1,
    operationId: "operation-1",
    occurredAt: CREATED_AT,
    recordedAt: CREATED_AT,
    type: "path-created",
    resulting: createPathSnapshot(),
    ...overrides,
  };
}

function createPathLifecycleEvent(
  overrides: Partial<GrowthPathLifecycleEvent> = {},
): GrowthPathLifecycleEvent {
  return {
    ...createEventMetadata(),
    type: "status-changed",
    previous: createPathSnapshot(),
    resulting: createActiveSnapshot({
      totalSteps: 0,
      startedAt: OCCURRED_AT,
    }),
    ...overrides,
  };
}

function createStepCreatedEvent(
  overrides: Partial<GrowthPathStepCreatedEvent> = {},
): GrowthPathStepCreatedEvent {
  return {
    ...createEventMetadata(),
    type: "step-created",
    previous: createPathSnapshot(),
    resulting: createPathSnapshot({
      totalSteps: 1,
    }),
    stepId: "step-1",
    resultingStep: createStepSnapshot(),
    ...overrides,
  };
}

function createStepChangedEvent(
  overrides: Partial<GrowthPathStepChangedEvent> = {},
): GrowthPathStepChangedEvent {
  return {
    ...createEventMetadata(),
    type: "step-status-changed",
    previous: createActiveSnapshot(),
    resulting: createActiveSnapshot(),
    stepId: "step-1",
    previousStep: createStepSnapshot(),
    resultingStep: createStepSnapshot({
      status: "in-progress",
    }),
    ...overrides,
  };
}

/* =========================================================
   Canonical event examples
========================================================= */

function createCanonicalEvents(): GrowthPathEvent[] {
  return [
    createPathCreatedEvent(),

    createPathLifecycleEvent(),

    createStepCreatedEvent(),

    createStepChangedEvent(),

    createStepChangedEvent({
      type: "step-archived",
      resulting: createActiveSnapshot({
        totalSteps: 0,
      }),
      resultingStep: createStepSnapshot({
        archivedAt: OCCURRED_AT,
      }),
    }),

    createStepChangedEvent({
      type: "step-restored",
      previous: createActiveSnapshot({
        totalSteps: 0,
      }),
      previousStep: createStepSnapshot({
        archivedAt: ARCHIVED_AT,
      }),
      resultingStep: createStepSnapshot(),
    }),

    createStepChangedEvent({
      type: "step-reordered",
      resultingStep: createStepSnapshot({
        order: 1,
      }),
    }),

    createStepChangedEvent({
      type: "step-dependencies-changed",
      resultingStep: createStepSnapshot({
        dependencyIds: ["step-2"],
      }),
    }),

    createPathLifecycleEvent({
      type: "path-archived",
      previous: createCompletedSnapshot(),
      resulting: createCompletedSnapshot({
        archivedAt: OCCURRED_AT,
      }),
    }),

    createPathLifecycleEvent({
      type: "path-restored",
      previous: createCompletedSnapshot({
        archivedAt: ARCHIVED_AT,
      }),
      resulting: createCompletedSnapshot(),
    }),
  ];
}

/* =========================================================
   Structural test utilities
========================================================= */

function omitField(
  document: object,
  field: string,
): Record<string, unknown> {
  const result: Record<string, unknown> = {
    ...document,
  };

  delete result[field];

  return result;
}

function deepFreeze<T>(value: T): T {
  if (
    value !== null &&
    typeof value === "object" &&
    !Object.isFrozen(value)
  ) {
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }

    Object.freeze(value);
  }

  return value;
}

/* =========================================================
   Event classifications
========================================================= */

describe("Growth path historical event classifications", () => {
  const expectedTypes = [
    "path-created",
    "status-changed",
    "step-created",
    "step-status-changed",
    "step-archived",
    "step-restored",
    "step-reordered",
    "step-dependencies-changed",
    "path-archived",
    "path-restored",
  ] as const satisfies readonly GrowthPathEventType[];

  it("preserves all ten event classifications", () => {
    expect(GROWTH_PATH_EVENT_TYPES)
      .toEqual(expectedTypes);
  });

  it("does not contain duplicate classifications", () => {
    expect(
      new Set(GROWTH_PATH_EVENT_TYPES).size,
    ).toBe(10);
  });

  it.each(expectedTypes)(
    "accepts event classification %s",
    (type) => {
      expect(
        growthPathEventTypeSchema.parse(type),
      ).toBe(type);
    },
  );

  it.each([
    "",
    "unknown",
    "created",
    "updated",
    "deleted",
    "path-updated",
    "step-updated",
    "path-deleted",
    "step-deleted",
    "path-completed",
    "step-completed",
    "PATH-CREATED",
    "path-created ",
    null,
    undefined,
    123,
    true,
    [],
    {},
  ].map((value) => ({ value })))(
    "rejects unsupported classification $value",
    ({ value }) => {
      expect(
        growthPathEventTypeSchema.safeParse(value)
          .success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Canonical snapshot fixtures
========================================================= */

describe("Growth path historical snapshot fixtures", () => {
  it("accepts the initial path snapshot", () => {
    const snapshot = createPathSnapshot();

    expect(
      growthPathProgressSnapshotSchema.parse(snapshot),
    ).toEqual(snapshot);
  });

  it("accepts the active path snapshot", () => {
    const snapshot = createActiveSnapshot();

    expect(
      growthPathProgressSnapshotSchema.parse(snapshot),
    ).toEqual(snapshot);
  });

  it("accepts the completed path snapshot", () => {
    const snapshot = createCompletedSnapshot();

    expect(
      growthPathProgressSnapshotSchema.parse(snapshot),
    ).toEqual(snapshot);
  });

  it("accepts the initial step snapshot", () => {
    const snapshot = createStepSnapshot();

    expect(
      growthPathStepSnapshotSchema.parse(snapshot),
    ).toEqual(snapshot);
  });

  it("accepts the completed step snapshot", () => {
    const snapshot = createCompletedStepSnapshot();

    expect(
      growthPathStepSnapshotSchema.parse(snapshot),
    ).toEqual(snapshot);
  });

  it("preserves path snapshot type compatibility", () => {
    const parsed =
      growthPathProgressSnapshotSchema.parse(
        createPathSnapshot(),
      );

    expectTypeOf(parsed)
      .toMatchTypeOf<GrowthPathProgressSnapshot>();
  });

  it("preserves step snapshot type compatibility", () => {
    const parsed =
      growthPathStepSnapshotSchema.parse(
        createStepSnapshot(),
      );

    expectTypeOf(parsed)
      .toMatchTypeOf<GrowthPathStepSnapshot>();
  });
});

/* =========================================================
   Canonical historical events
========================================================= */

describe("Growth path canonical historical events", () => {
  const events = createCanonicalEvents();

  it("provides one fixture for every event classification", () => {
    expect(
      events.map((event) => event.type).sort(),
    ).toEqual(
      [...GROWTH_PATH_EVENT_TYPES].sort(),
    );
  });

  it.each(events)(
    "accepts canonical $type event",
    (event) => {
      expect(growthPathEventSchema.parse(event))
        .toEqual(event);
    },
  );

  it.each(events)(
    "accepts deeply frozen $type event",
    (event) => {
      const frozen = deepFreeze(
        structuredClone(event),
      );

      expect(growthPathEventSchema.parse(frozen))
        .toEqual(event);
    },
  );

  it.each(events)(
    "preserves input $type event without mutation",
    (event) => {
      const before = structuredClone(event);

      growthPathEventSchema.parse(event);

      expect(event).toEqual(before);
    },
  );

  it("preserves historical event type compatibility", () => {
    const parsed = growthPathEventSchema.parse(
      createPathCreatedEvent(),
    );

    expectTypeOf(parsed)
      .toMatchTypeOf<GrowthPathEvent>();

    expectTypeOf(parsed.schemaVersion)
      .toEqualTypeOf<1>();
  });
});

/* =========================================================
   Required historical event metadata
========================================================= */

describe("Growth path required historical metadata", () => {
  const requiredFields = [
    "id",
    "userId",
    "schemaVersion",
    "entityId",
    "sequence",
    "operationId",
    "occurredAt",
    "recordedAt",
    "type",
    "resulting",
  ];

  describe.each(createCanonicalEvents())(
    "$type event",
    (event) => {
      it.each(requiredFields)(
        "rejects missing required field %s",
        (field) => {
          expect(
            growthPathEventSchema.safeParse(
              omitField(event, field),
            ).success,
          ).toBe(false);
        },
      );

      it.each(requiredFields)(
        "rejects undefined required field %s",
        (field) => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              [field]: undefined,
            }).success,
          ).toBe(false);
        },
      );

      it.each(requiredFields)(
        "rejects null required field %s",
        (field) => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              [field]: null,
            }).success,
          ).toBe(false);
        },
      );
    },
  );
});

/* =========================================================
   Strict historical event structures
========================================================= */

describe("Growth path strict historical event structures", () => {
  describe.each(createCanonicalEvents())(
    "$type event",
    (event) => {
      it.each([
        "unexpectedField",
        "version",
        "updatedAt",
        "createdAt",
        "title",
        "description",
        "pathId",
        "revisionNumber",
      ])(
        "rejects unsupported field %s",
        (field) => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              [field]: "unexpected",
            }).success,
          ).toBe(false);
        },
      );
    },
  );

  it.each([
    null,
    undefined,
    "",
    "path-created",
    123,
    true,
    [],
    {},
    new Date(CREATED_AT),
  ].map((value) => ({ value })))(
    "rejects non-event input $value",
    ({ value }) => {
      expect(
        growthPathEventSchema.safeParse(value)
          .success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Event-specific required fields
========================================================= */

describe("Growth path event-specific required fields", () => {
  const subsequentEvents =
    createCanonicalEvents().filter(
      (event) => event.type !== "path-created",
    );

  it.each(subsequentEvents)(
    "rejects missing previous snapshot for $type",
    (event) => {
      expect(
        growthPathEventSchema.safeParse(
          omitField(event, "previous"),
        ).success,
      ).toBe(false);
    },
  );

  const stepEvents =
    createCanonicalEvents().filter(
      (event) => event.stepId !== undefined,
    );

  describe.each(stepEvents)(
    "$type event",
    (event) => {
      it.each([
        "stepId",
        "resultingStep",
      ])(
        "rejects missing required step field %s",
        (field) => {
          expect(
            growthPathEventSchema.safeParse(
              omitField(event, field),
            ).success,
          ).toBe(false);
        },
      );
    },
  );

  const stepChangedEvents =
    stepEvents.filter(
      (event) => event.type !== "step-created",
    );

  it.each(stepChangedEvents)(
    "rejects missing previous step snapshot for $type",
    (event) => {
      expect(
        growthPathEventSchema.safeParse(
          omitField(event, "previousStep"),
        ).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Event-specific forbidden fields
========================================================= */

describe("Growth path event-specific forbidden fields", () => {
  it.each([
    {
      field: "previous",
      value: createPathSnapshot(),
    },
    {
      field: "stepId",
      value: "step-1",
    },
    {
      field: "previousStep",
      value: createStepSnapshot(),
    },
    {
      field: "resultingStep",
      value: createStepSnapshot(),
    },
  ])(
    "rejects $field on path creation",
    ({ field, value }) => {
      expect(
        growthPathEventSchema.safeParse({
          ...createPathCreatedEvent(),
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );

  const lifecycleEvents =
    createCanonicalEvents().filter(
      (event) =>
        event.type === "status-changed" ||
        event.type === "path-archived" ||
        event.type === "path-restored",
    );

  describe.each(lifecycleEvents)(
    "$type event",
    (event) => {
      it.each([
        {
          field: "stepId",
          value: "step-1",
        },
        {
          field: "previousStep",
          value: createStepSnapshot(),
        },
        {
          field: "resultingStep",
          value: createStepSnapshot(),
        },
      ])(
        "rejects unrelated step field $field",
        ({ field, value }) => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              [field]: value,
            }).success,
          ).toBe(false);
        },
      );
    },
  );

  it("rejects previous step snapshot on step creation", () => {
    expect(
      growthPathEventSchema.safeParse({
        ...createStepCreatedEvent(),
        previousStep: createStepSnapshot(),
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Historical path snapshot lifecycle integrity
========================================================= */

describe("Growth historical path snapshot lifecycle", () => {
  const validSnapshots = [
    {
      name: "empty planned",
      snapshot: createPathSnapshot(),
    },
    {
      name: "planned with unstarted steps",
      snapshot: createPathSnapshot({
        totalSteps: 5,
      }),
    },
    {
      name: "empty active",
      snapshot: createActiveSnapshot({
        totalSteps: 0,
      }),
    },
    {
      name: "active with partial progress",
      snapshot: createActiveSnapshot({
        totalSteps: 3,
        completedSteps: 1,
        progressBasisPoints: 3333,
      }),
    },
    {
      name: "active with complete progress",
      snapshot: createActiveSnapshot({
        completedSteps: 1,
        progressBasisPoints: 10000,
      }),
    },
    {
      name: "paused without progress",
      snapshot: createActiveSnapshot({
        status: "paused",
      }),
    },
    {
      name: "paused with complete progress",
      snapshot: createActiveSnapshot({
        status: "paused",
        completedSteps: 1,
        progressBasisPoints: 10000,
      }),
    },
    {
      name: "completed",
      snapshot: createCompletedSnapshot(),
    },
    {
      name: "abandoned without starting",
      snapshot: createPathSnapshot({
        status: "abandoned",
        totalSteps: 5,
      }),
    },
    {
      name: "abandoned after starting",
      snapshot: createActiveSnapshot({
        status: "abandoned",
      }),
    },
    {
      name: "abandoned with retained progress",
      snapshot: createActiveSnapshot({
        status: "abandoned",
        completedSteps: 1,
        progressBasisPoints: 10000,
      }),
    },
  ];

  it.each(validSnapshots)(
    "accepts $name snapshot",
    ({ snapshot }) => {
      expect(
        growthPathProgressSnapshotSchema.parse(snapshot),
      ).toEqual(snapshot);
    },
  );

  it.each(validSnapshots)(
    "accepts archived $name snapshot",
    ({ snapshot }) => {
      const archived = {
        ...snapshot,
        archivedAt: ARCHIVED_AT,
      };

      expect(
        growthPathProgressSnapshotSchema.parse(archived),
      ).toEqual(archived);
    },
  );

  const invalidSnapshots = [
    {
      name: "planned with start timestamp",
      snapshot: createPathSnapshot({
        startedAt: STARTED_AT,
      }),
    },
    {
      name: "planned with completed steps",
      snapshot: createPathSnapshot({
        totalSteps: 1,
        completedSteps: 1,
        progressBasisPoints: 10000,
      }),
    },
    {
      name: "active without start timestamp",
      snapshot: createPathSnapshot({
        status: "active",
      }),
    },
    {
      name: "paused without start timestamp",
      snapshot: createPathSnapshot({
        status: "paused",
      }),
    },
    {
      name: "abandoned with progress but no start",
      snapshot: createPathSnapshot({
        status: "abandoned",
        totalSteps: 1,
        completedSteps: 1,
        progressBasisPoints: 10000,
      }),
    },
    {
      name: "completed without steps",
      snapshot: createCompletedSnapshot({
        totalSteps: 0,
        completedSteps: 0,
        progressBasisPoints: 0,
      }),
    },
    {
      name: "completed with incomplete steps",
      snapshot: createCompletedSnapshot({
        totalSteps: 2,
        completedSteps: 1,
        progressBasisPoints: 5000,
      }),
    },
    {
      name: "completed without start",
      snapshot: omitField(
        createCompletedSnapshot(),
        "startedAt",
      ),
    },
    {
      name: "completed without completion timestamp",
      snapshot: omitField(
        createCompletedSnapshot(),
        "completedAt",
      ),
    },
    {
      name: "completion preceding start",
      snapshot: createCompletedSnapshot({
        startedAt: COMPLETED_AT,
        completedAt: STARTED_AT,
      }),
    },
  ];

  it.each(invalidSnapshots)(
    "rejects $name",
    ({ snapshot }) => {
      expect(
        growthPathProgressSnapshotSchema.safeParse(snapshot)
          .success,
      ).toBe(false);
    },
  );

  it.each(invalidSnapshots)(
    "rejects archived $name",
    ({ snapshot }) => {
      expect(
        growthPathProgressSnapshotSchema.safeParse({
          ...snapshot,
          archivedAt: ARCHIVED_AT,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "planned",
    "active",
    "paused",
    "abandoned",
  ] as const)(
    "rejects completion timestamp for %s",
    (status) => {
      const snapshot =
        status === "planned"
          ? createPathSnapshot()
          : createActiveSnapshot({ status });

      expect(
        growthPathProgressSnapshotSchema.safeParse({
          ...snapshot,
          completedAt: COMPLETED_AT,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Historical path progress consistency
========================================================= */

describe("Growth historical path progress integrity", () => {
  it.each([
    [0, 0, 0],
    [0, 1, 0],
    [1, 1, 10000],
    [1, 2, 5000],
    [1, 3, 3333],
    [2, 3, 6666],
    [1, 7, 1428],
    [6, 7, 8571],
    [1, 200, 50],
    [199, 200, 9950],
    [200, 200, 10000],
  ])(
    "accepts %i of %i steps with %i basis points",
    (completedSteps, totalSteps, progressBasisPoints) => {
      const snapshot = createActiveSnapshot({
        completedSteps,
        totalSteps,
        progressBasisPoints,
      });

      expect(
        growthPathProgressSnapshotSchema.parse(snapshot),
      ).toEqual(snapshot);
    },
  );

  it.each([
    [0, 0, 10000],
    [0, 1, 1],
    [1, 1, 9999],
    [1, 2, 4999],
    [1, 2, 5001],
    [1, 3, 3334],
    [2, 3, 6667],
    [1, 7, 1429],
    [6, 7, 8572],
    [199, 200, 10000],
    [200, 200, 9999],
    [1, 0, 0],
    [2, 1, 10000],
    [0, 201, 0],
    [201, 201, 10000],
    [-1, 1, 0],
    [0, -1, 0],
    [0.5, 1, 5000],
    [1, 1.5, 6666],
  ])(
    "rejects %i of %i steps with %i basis points",
    (completedSteps, totalSteps, progressBasisPoints) => {
      expect(
        growthPathProgressSnapshotSchema.safeParse(
          createActiveSnapshot({
            completedSteps,
            totalSteps,
            progressBasisPoints,
          }),
        ).success,
      ).toBe(false);
    },
  );

  describe.each([
    "totalSteps",
    "completedSteps",
    "progressBasisPoints",
  ])("projection field %s", (field) => {
    it.each([
      null,
      undefined,
      "",
      "1",
      true,
      [],
      {},
      NaN,
      Infinity,
      -Infinity,
      Number.MAX_SAFE_INTEGER + 1,
    ].map((value) => ({ value })))(
      "rejects malformed value $value",
      ({ value }) => {
        expect(
          growthPathProgressSnapshotSchema.safeParse({
            ...createActiveSnapshot(),
            [field]: value,
          }).success,
        ).toBe(false);
      },
    );
  });
});

/* =========================================================
   Historical archive chronology regression
========================================================= */

describe("Growth historical path archive chronology", () => {
  describe.each([
    "active",
    "paused",
    "abandoned",
  ] as const)("%s snapshot", (status) => {
    it.each([
      CREATED_AT,
      "2026-12-16T08:59:59.999Z",
    ])(
      "rejects archival before start at %s",
      (archivedAt) => {
        expect(
          growthPathProgressSnapshotSchema.safeParse(
            createActiveSnapshot({
              status,
              archivedAt,
            }),
          ).success,
        ).toBe(false);
      },
    );

    it.each([
      STARTED_AT,
      COMPLETED_AT,
      ARCHIVED_AT,
      OCCURRED_AT,
    ])(
      "accepts archival at or after start at %s",
      (archivedAt) => {
        const snapshot = createActiveSnapshot({
          status,
          archivedAt,
        });

        expect(
          growthPathProgressSnapshotSchema.parse(snapshot),
        ).toEqual(snapshot);
      },
    );
  });

  it.each([
    CREATED_AT,
    STARTED_AT,
    "2026-12-16T09:59:59.999Z",
  ])(
    "rejects completed path archival before completion at %s",
    (archivedAt) => {
      expect(
        growthPathProgressSnapshotSchema.safeParse(
          createCompletedSnapshot({
            archivedAt,
          }),
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    COMPLETED_AT,
    ARCHIVED_AT,
    OCCURRED_AT,
  ])(
    "accepts completed path archival at or after completion at %s",
    (archivedAt) => {
      const snapshot = createCompletedSnapshot({
        archivedAt,
      });

      expect(
        growthPathProgressSnapshotSchema.parse(snapshot),
      ).toEqual(snapshot);
    },
  );

  it("accepts identical start, completion and archive timestamps", () => {
    const snapshot = createCompletedSnapshot({
      startedAt: STARTED_AT,
      completedAt: STARTED_AT,
      archivedAt: STARTED_AT,
    });

    expect(
      growthPathProgressSnapshotSchema.parse(snapshot),
    ).toEqual(snapshot);
  });

  it("accepts archived planned snapshots", () => {
    const snapshot = createPathSnapshot({
      archivedAt: CREATED_AT,
    });

    expect(
      growthPathProgressSnapshotSchema.parse(snapshot),
    ).toEqual(snapshot);
  });

  it("accepts archived abandoned snapshots that never started", () => {
    const snapshot = createPathSnapshot({
      status: "abandoned",
      archivedAt: CREATED_AT,
    });

    expect(
      growthPathProgressSnapshotSchema.parse(snapshot),
    ).toEqual(snapshot);
  });
});

/* =========================================================
   Historical step snapshot lifecycle
========================================================= */

describe("Growth historical step snapshot lifecycle", () => {
  it.each([
    "not-started",
    "in-progress",
    "completed",
  ] as const)(
    "accepts valid %s snapshot",
    (status) => {
      const snapshot =
        status === "completed"
          ? createCompletedStepSnapshot()
          : createStepSnapshot({ status });

      expect(
        growthPathStepSnapshotSchema.parse(snapshot),
      ).toEqual(snapshot);
    },
  );

  it.each([
    "not-started",
    "in-progress",
    "completed",
  ] as const)(
    "accepts archived %s snapshot",
    (status) => {
      const snapshot =
        status === "completed"
          ? createCompletedStepSnapshot({
              archivedAt: ARCHIVED_AT,
            })
          : createStepSnapshot({
              status,
              archivedAt: ARCHIVED_AT,
            });

      expect(
        growthPathStepSnapshotSchema.parse(snapshot),
      ).toEqual(snapshot);
    },
  );

  it.each([
    "not-started",
    "in-progress",
  ] as const)(
    "rejects completion timestamp for %s",
    (status) => {
      expect(
        growthPathStepSnapshotSchema.safeParse(
          createStepSnapshot({
            status,
            completedAt: COMPLETED_AT,
          }),
        ).success,
      ).toBe(false);
    },
  );

  it("rejects completed snapshot without completion timestamp", () => {
    expect(
      growthPathStepSnapshotSchema.safeParse(
        omitField(
          createCompletedStepSnapshot(),
          "completedAt",
        ),
      ).success,
    ).toBe(false);
  });

  it("rejects archived completed snapshot without completion timestamp", () => {
    expect(
      growthPathStepSnapshotSchema.safeParse(
        omitField(
          createCompletedStepSnapshot({
            archivedAt: ARCHIVED_AT,
          }),
          "completedAt",
        ),
      ).success,
    ).toBe(false);
  });

  it.each([
    CREATED_AT,
    STARTED_AT,
    "2026-12-16T09:59:59.999Z",
  ])(
    "rejects archival before completion at %s",
    (archivedAt) => {
      expect(
        growthPathStepSnapshotSchema.safeParse(
          createCompletedStepSnapshot({
            archivedAt,
          }),
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    COMPLETED_AT,
    ARCHIVED_AT,
    OCCURRED_AT,
  ])(
    "accepts archival at or after completion at %s",
    (archivedAt) => {
      const snapshot = createCompletedStepSnapshot({
        archivedAt,
      });

      expect(
        growthPathStepSnapshotSchema.parse(snapshot),
      ).toEqual(snapshot);
    },
  );
});

/* =========================================================
   Historical snapshot strictness
========================================================= */

describe("Growth historical snapshot strictness", () => {
  it.each([
    "status",
    "totalSteps",
    "completedSteps",
    "progressBasisPoints",
  ])(
    "rejects missing path snapshot field %s",
    (field) => {
      expect(
        growthPathProgressSnapshotSchema.safeParse(
          omitField(createPathSnapshot(), field),
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    "status",
    "order",
    "dependencyIds",
  ])(
    "rejects missing step snapshot field %s",
    (field) => {
      expect(
        growthPathStepSnapshotSchema.safeParse(
          omitField(createStepSnapshot(), field),
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    "id",
    "userId",
    "schemaVersion",
    "version",
    "createdAt",
    "updatedAt",
    "title",
    "description",
    "notes",
    "favorite",
    "eventSequence",
    "unexpectedField",
  ])(
    "rejects unrelated snapshot property %s",
    (field) => {
      expect(
        growthPathProgressSnapshotSchema.safeParse({
          ...createPathSnapshot(),
          [field]: "unexpected",
        }).success,
      ).toBe(false);

      expect(
        growthPathStepSnapshotSchema.safeParse({
          ...createStepSnapshot(),
          [field]: "unexpected",
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    null,
    undefined,
    "",
    "snapshot",
    123,
    true,
    [],
    {},
    new Date(CREATED_AT),
  ].map((value) => ({ value })))(
    "rejects non-snapshot input $value",
    ({ value }) => {
      expect(
        growthPathProgressSnapshotSchema.safeParse(value)
          .success,
      ).toBe(false);

      expect(
        growthPathStepSnapshotSchema.safeParse(value)
          .success,
      ).toBe(false);
    },
  );

  it("rejects step snapshots as path snapshots", () => {
    expect(
      growthPathProgressSnapshotSchema.safeParse(
        createStepSnapshot(),
      ).success,
    ).toBe(false);
  });

  it("rejects path snapshots as step snapshots", () => {
    expect(
      growthPathStepSnapshotSchema.safeParse(
        createPathSnapshot(),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Historical step ordering and dependency primitives
========================================================= */

describe("Growth historical step snapshot primitives", () => {
  it.each([
    0,
    1,
    100,
    Number.MAX_SAFE_INTEGER,
  ])("accepts order %i", (order) => {
    expect(
      growthPathStepSnapshotSchema.safeParse(
        createStepSnapshot({ order }),
      ).success,
    ).toBe(true);
  });

  it.each([
    -1,
    0.5,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    NaN,
    Infinity,
    -Infinity,
    null,
    undefined,
    "0",
    true,
    [],
    {},
  ].map((value) => ({ value })))(
    "rejects malformed order $value",
    ({ value }) => {
      expect(
        growthPathStepSnapshotSchema.safeParse({
          ...createStepSnapshot(),
          order: value,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    0,
    1,
    2,
    49,
    50,
  ])("accepts %i unique dependencies", (count) => {
    const dependencyIds = Array.from(
      { length: count },
      (_, index) => `dependency-${index + 1}`,
    );

    const snapshot = createStepSnapshot({
      dependencyIds,
    });

    expect(
      growthPathStepSnapshotSchema.parse(snapshot),
    ).toEqual(snapshot);
  });

  it.each([
    51,
    52,
    100,
  ])("rejects %i dependencies", (count) => {
    expect(
      growthPathStepSnapshotSchema.safeParse(
        createStepSnapshot({
          dependencyIds: Array.from(
            { length: count },
            (_, index) => `dependency-${index + 1}`,
          ),
        }),
      ).success,
    ).toBe(false);
  });

  it.each([
    ["step-2", "step-2"],
    ["step-2", "step-3", "step-2"],
    ["step-2", "step-3", "step-3"],
  ].map((dependencyIds) => ({ dependencyIds })))(
    "rejects duplicate dependencies $dependencyIds",
    ({ dependencyIds }) => {
      expect(
        growthPathStepSnapshotSchema.safeParse(
          createStepSnapshot({ dependencyIds }),
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    "",
    " ",
    "/",
    "parent/child",
    ".",
    "..",
    "x".repeat(151),
    null,
    undefined,
    123,
    true,
    [],
    {},
  ].map((value) => ({ value })))(
    "rejects malformed dependency identifier $value",
    ({ value }) => {
      expect(
        growthPathStepSnapshotSchema.safeParse({
          ...createStepSnapshot(),
          dependencyIds: [value],
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    null,
    undefined,
    "",
    "step-2",
    123,
    true,
    {},
    { id: "step-2" },
  ].map((value) => ({ value })))(
    "rejects malformed dependency collection $value",
    ({ value }) => {
      expect(
        growthPathStepSnapshotSchema.safeParse({
          ...createStepSnapshot(),
          dependencyIds: value,
        }).success,
      ).toBe(false);
    },
  );

  it("preserves dependency ordering", () => {
    const snapshot = createStepSnapshot({
      dependencyIds: [
        "step-4",
        "step-2",
        "step-3",
      ],
    });

    expect(
      growthPathStepSnapshotSchema.parse(snapshot),
    ).toEqual(snapshot);
  });
});

/* =========================================================
   Exhaustive path lifecycle transition matrix
========================================================= */

describe("Growth historical path lifecycle transition matrix", () => {
  const statuses = [
    "planned",
    "active",
    "paused",
    "completed",
    "abandoned",
  ] as const;

  type Status = (typeof statuses)[number];

  const permittedTransitions = new Set([
    "planned:active",
    "planned:abandoned",
    "active:paused",
    "active:completed",
    "active:abandoned",
    "paused:active",
    "paused:abandoned",
    "completed:active",
    "abandoned:active",
  ]);

  function createPreviousSnapshot(
    status: Status,
    completeProgress: boolean,
  ): GrowthPathProgressSnapshot {
    if (status === "planned") {
      return createPathSnapshot({
        totalSteps: 1,
      });
    }

    if (status === "completed") {
      return createCompletedSnapshot();
    }

    return createActiveSnapshot({
      status,
      completedSteps: completeProgress ? 1 : 0,
      progressBasisPoints:
        completeProgress ? 10000 : 0,
    });
  }

  function createResultingSnapshot(
    previous: GrowthPathProgressSnapshot,
    status: Status,
  ): GrowthPathProgressSnapshot {
    return {
      status,

      totalSteps: previous.totalSteps,

      completedSteps: previous.completedSteps,

      progressBasisPoints:
        previous.progressBasisPoints,

      ...(
        status !== "planned" &&
        (
          previous.startedAt !== undefined ||
          status !== "abandoned"
        )
          ? {
              startedAt:
                previous.startedAt ?? OCCURRED_AT,
            }
          : {}
      ),

      ...(
        status === "completed"
          ? {
              completedAt: OCCURRED_AT,
            }
          : {}
      ),
    };
  }

  const transitions = statuses.flatMap(
    (from) =>
      statuses.map((to) => ({
        from,
        to,
        allowed: permittedTransitions.has(
          `${from}:${to}`,
        ),
      })),
  );

  it("defines all 25 status combinations", () => {
    expect(transitions).toHaveLength(25);
  });

  it("defines exactly nine permitted transitions", () => {
    expect(
      transitions.filter(({ allowed }) => allowed),
    ).toHaveLength(9);
  });

  it.each(transitions)(
    "validates $from to $to with expected result $allowed",
    ({ from, to, allowed }) => {
      const previous = createPreviousSnapshot(
        from,
        to === "completed",
      );

      const resulting = createResultingSnapshot(
        previous,
        to,
      );

      const event = createPathLifecycleEvent({
        previous,
        resulting,
      });

      expect(
        growthPathEventSchema.safeParse(event).success,
      ).toBe(allowed);
    },
  );

  it.each(transitions)(
    "rejects archived $from to $to transitions",
    ({ from, to }) => {
      const previous = createPreviousSnapshot(
        from,
        to === "completed",
      );

      const resulting = createResultingSnapshot(
        previous,
        to,
      );

      expect(
        growthPathEventSchema.safeParse(
          createPathLifecycleEvent({
            previous: {
              ...previous,
              archivedAt: ARCHIVED_AT,
            },
            resulting: {
              ...resulting,
              archivedAt: ARCHIVED_AT,
            },
          }),
        ).success,
      ).toBe(false);
    },
  );

  it.each(statuses)(
    "rejects same-status %s historical events",
    (status) => {
      const snapshot = createPreviousSnapshot(
        status,
        status === "completed",
      );

      expect(
        growthPathEventSchema.safeParse(
          createPathLifecycleEvent({
            previous: snapshot,
            resulting: snapshot,
          }),
        ).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Initial path creation semantics
========================================================= */

describe("Growth historical path creation semantics", () => {
  it("accepts an empty unarchived planned path", () => {
    const event = createPathCreatedEvent();

    expect(
      growthPathEventSchema.parse(event),
    ).toEqual(event);
  });

  const invalidInitialSnapshots = [
    {
      name: "planned with existing steps",
      resulting: createPathSnapshot({
        totalSteps: 1,
      }),
    },
    {
      name: "planned with start timestamp",
      resulting: createPathSnapshot({
        startedAt: CREATED_AT,
      }),
    },
    {
      name: "archived planned",
      resulting: createPathSnapshot({
        archivedAt: CREATED_AT,
      }),
    },
    {
      name: "active",
      resulting: createActiveSnapshot({
        totalSteps: 0,
        startedAt: CREATED_AT,
      }),
    },
    {
      name: "paused",
      resulting: createActiveSnapshot({
        status: "paused",
        totalSteps: 0,
        startedAt: CREATED_AT,
      }),
    },
    {
      name: "completed",
      resulting: createCompletedSnapshot({
        startedAt: CREATED_AT,
        completedAt: CREATED_AT,
      }),
    },
    {
      name: "abandoned",
      resulting: createPathSnapshot({
        status: "abandoned",
      }),
    },
  ];

  it.each(invalidInitialSnapshots)(
    "rejects $name initial projection",
    ({ resulting }) => {
      expect(
        growthPathEventSchema.safeParse(
          createPathCreatedEvent({
            resulting,
          }),
        ).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Explicit path completion requirements
========================================================= */

describe("Growth historical explicit path completion", () => {
  it.each([
    1,
    2,
    3,
    10,
    50,
    100,
    200,
  ])(
    "permits explicit completion with %i completed steps",
    (totalSteps) => {
      const previous = createActiveSnapshot({
        totalSteps,
        completedSteps: totalSteps,
        progressBasisPoints: 10000,
      });

      const event = createPathLifecycleEvent({
        previous,
        resulting: {
          ...previous,
          status: "completed",
          completedAt: OCCURRED_AT,
        },
      });

      expect(
        growthPathEventSchema.parse(event),
      ).toEqual(event);
    },
  );

  it.each([
    [0, 0, 0],
    [0, 1, 0],
    [1, 2, 5000],
    [2, 3, 6666],
    [9, 10, 9000],
    [199, 200, 9950],
  ])(
    "rejects completion with %i of %i steps at %i basis points",
    (
      completedSteps,
      totalSteps,
      progressBasisPoints,
    ) => {
      const previous = createActiveSnapshot({
        totalSteps,
        completedSteps,
        progressBasisPoints,
      });

      expect(
        growthPathEventSchema.safeParse(
          createPathLifecycleEvent({
            previous,
            resulting: {
              ...previous,
              status: "completed",
              completedAt: OCCURRED_AT,
            },
          }),
        ).success,
      ).toBe(false);
    },
  );

  it("rejects completion directly from paused despite full progress", () => {
    const previous = createActiveSnapshot({
      status: "paused",
      completedSteps: 1,
      progressBasisPoints: 10000,
    });

    expect(
      growthPathEventSchema.safeParse(
        createPathLifecycleEvent({
          previous,
          resulting: {
            ...previous,
            status: "completed",
            completedAt: OCCURRED_AT,
          },
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects manufacturing progress during completion", () => {
    expect(
      growthPathEventSchema.safeParse(
        createPathLifecycleEvent({
          previous: createActiveSnapshot(),
          resulting: createCompletedSnapshot({
            completedAt: OCCURRED_AT,
          }),
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects removing incomplete steps during completion", () => {
    expect(
      growthPathEventSchema.safeParse(
        createPathLifecycleEvent({
          previous: createActiveSnapshot({
            totalSteps: 2,
            completedSteps: 1,
            progressBasisPoints: 5000,
          }),
          resulting: createCompletedSnapshot({
            completedAt: OCCURRED_AT,
          }),
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Independent lifecycle transition predicate coverage
========================================================= */

describe("Growth path lifecycle transition predicate", () => {
  const statuses = [
    "planned",
    "active",
    "paused",
    "completed",
    "abandoned",
  ] as const;

  const allowedTransitions = new Set([
    "planned:active",
    "planned:abandoned",
    "active:paused",
    "active:completed",
    "active:abandoned",
    "paused:active",
    "paused:abandoned",
    "completed:active",
    "abandoned:active",
  ]);

  const transitions = statuses.flatMap(
    (from) =>
      statuses.map((to) => ({
        from,
        to,
        allowed: allowedTransitions.has(
          `${from}:${to}`,
        ),
      })),
  );

  it.each(transitions)(
    "independently validates $from to $to",
    async ({ from, to, allowed }) => {
      const {
        isAllowedGrowthPathStatusTransition,
      } = await import("./pathEventTransitions");

      expect(
        isAllowedGrowthPathStatusTransition(from, to),
      ).toBe(allowed);
    },
  );
});

/* =========================================================
   Initial path start timestamp integrity
========================================================= */

describe("Growth historical initial path start", () => {
  it.each([
    "planned",
    "abandoned",
  ] as const)(
    "starts previously unstarted %s path at event time",
    (status) => {
      const previous = createPathSnapshot({
        status,
        totalSteps: 3,
      });

      const resulting = createActiveSnapshot({
        totalSteps: 3,
        startedAt: OCCURRED_AT,
      });

      const event = createPathLifecycleEvent({
        previous,
        resulting,
      });

      expect(
        growthPathEventSchema.parse(event),
      ).toEqual(event);
    },
  );

  describe.each([
    "planned",
    "abandoned",
  ] as const)("%s path", (status) => {
    it.each([
      CREATED_AT,
      STARTED_AT,
      COMPLETED_AT,
      ARCHIVED_AT,
      RECORDED_AT,
    ])(
      "rejects incorrect initial start timestamp %s",
      (startedAt) => {
        expect(
          growthPathEventSchema.safeParse(
            createPathLifecycleEvent({
              previous: createPathSnapshot({
                status,
                totalSteps: 1,
              }),
              resulting: createActiveSnapshot({
                startedAt,
              }),
            }),
          ).success,
        ).toBe(false);
      },
    );

    it("rejects starting without a start timestamp", () => {
      expect(
        growthPathEventSchema.safeParse(
          createPathLifecycleEvent({
            previous: createPathSnapshot({
              status,
              totalSteps: 1,
            }),
            resulting: createActiveSnapshot({
              startedAt: undefined,
            }),
          }),
        ).success,
      ).toBe(false);
    });
  });
});

/* =========================================================
   Existing start timestamp preservation
========================================================= */

describe("Growth historical start timestamp preservation", () => {
  const transitions = [
    {
      name: "pause",
      previous: createActiveSnapshot(),
      resulting: createActiveSnapshot({
        status: "paused",
      }),
    },
    {
      name: "resume",
      previous: createActiveSnapshot({
        status: "paused",
      }),
      resulting: createActiveSnapshot(),
    },
    {
      name: "abandon active",
      previous: createActiveSnapshot(),
      resulting: createActiveSnapshot({
        status: "abandoned",
      }),
    },
    {
      name: "abandon paused",
      previous: createActiveSnapshot({
        status: "paused",
      }),
      resulting: createActiveSnapshot({
        status: "abandoned",
      }),
    },
    {
      name: "resume abandoned",
      previous: createActiveSnapshot({
        status: "abandoned",
      }),
      resulting: createActiveSnapshot(),
    },
    {
      name: "reopen completed",
      previous: createCompletedSnapshot(),
      resulting: createActiveSnapshot({
        completedSteps: 1,
        progressBasisPoints: 10000,
      }),
    },
    {
      name: "complete",
      previous: createActiveSnapshot({
        completedSteps: 1,
        progressBasisPoints: 10000,
      }),
      resulting: createCompletedSnapshot({
        completedAt: OCCURRED_AT,
      }),
    },
  ];

  describe.each(transitions)(
    "$name transition",
    ({ previous, resulting }) => {
      it("preserves the original start timestamp", () => {
        const event = createPathLifecycleEvent({
          previous,
          resulting,
        });

        expect(
          growthPathEventSchema.parse(event),
        ).toEqual(event);
      });

      it.each([
        CREATED_AT,
        COMPLETED_AT,
        ARCHIVED_AT,
        OCCURRED_AT,
        RECORDED_AT,
        undefined,
      ].map((startedAt) => ({ startedAt })))(
        "rejects replacing start timestamp with $startedAt",
        ({ startedAt }) => {
          expect(
            growthPathEventSchema.safeParse(
              createPathLifecycleEvent({
                previous,
                resulting: {
                  ...resulting,
                  startedAt,
                },
              }),
            ).success,
          ).toBe(false);
        },
      );
    },
  );
});

/* =========================================================
   Abandonment before initial start
========================================================= */

describe("Growth historical unstarted path abandonment", () => {
  it.each([
    0,
    1,
    3,
    50,
    200,
  ])(
    "abandons planned path with %i steps without starting",
    (totalSteps) => {
      const previous = createPathSnapshot({
        totalSteps,
      });

      const event = createPathLifecycleEvent({
        previous,
        resulting: {
          ...previous,
          status: "abandoned",
        },
      });

      expect(
        growthPathEventSchema.parse(event),
      ).toEqual(event);
    },
  );

  it.each([
    CREATED_AT,
    STARTED_AT,
    OCCURRED_AT,
  ])(
    "rejects introducing start timestamp %s during abandonment",
    (startedAt) => {
      expect(
        growthPathEventSchema.safeParse(
          createPathLifecycleEvent({
            previous: createPathSnapshot(),
            resulting: createPathSnapshot({
              status: "abandoned",
              startedAt,
            }),
          }),
        ).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Completion timestamp integrity
========================================================= */

describe("Growth historical completion timestamp integrity", () => {
  const previous = createActiveSnapshot({
    completedSteps: 1,
    progressBasisPoints: 10000,
  });

  it("records completion at the exact event timestamp", () => {
    const event = createPathLifecycleEvent({
      previous,
      resulting: {
        ...previous,
        status: "completed",
        completedAt: OCCURRED_AT,
      },
    });

    expect(
      growthPathEventSchema.parse(event),
    ).toEqual(event);
  });

  it.each([
    CREATED_AT,
    STARTED_AT,
    COMPLETED_AT,
    ARCHIVED_AT,
    RECORDED_AT,
    undefined,
  ].map((completedAt) => ({ completedAt })))(
    "rejects incorrect completion timestamp $completedAt",
    ({ completedAt }) => {
      expect(
        growthPathEventSchema.safeParse(
          createPathLifecycleEvent({
            previous,
            resulting: {
              ...previous,
              status: "completed",
              completedAt,
            },
          }),
        ).success,
      ).toBe(false);
    },
  );

  it("allows start and completion at the same instant", () => {
    const snapshot = createActiveSnapshot({
      startedAt: OCCURRED_AT,
      completedSteps: 1,
      progressBasisPoints: 10000,
    });

    const event = createPathLifecycleEvent({
      previous: snapshot,
      resulting: {
        ...snapshot,
        status: "completed",
        completedAt: OCCURRED_AT,
      },
    });

    expect(
      growthPathEventSchema.parse(event),
    ).toEqual(event);
  });
});

/* =========================================================
   Reopening completed paths
========================================================= */

describe("Growth historical completed path reopening", () => {
  it.each([
    1,
    2,
    3,
    50,
    200,
  ])(
    "reopens completed path while preserving %i completed steps",
    (totalSteps) => {
      const previous = createCompletedSnapshot({
        totalSteps,
        completedSteps: totalSteps,
      });

      const resulting = createActiveSnapshot({
        totalSteps,
        completedSteps: totalSteps,
        progressBasisPoints: 10000,
      });

      const event = createPathLifecycleEvent({
        previous,
        resulting,
      });

      const parsed = growthPathEventSchema.parse(event);

      expect(parsed).toEqual(event);

      expect(parsed.resulting.status).toBe("active");

      expect(parsed.resulting.completedAt)
        .toBeUndefined();

      expect(parsed.resulting.progressBasisPoints)
        .toBe(10000);
    },
  );

  it.each([
    COMPLETED_AT,
    OCCURRED_AT,
  ])(
    "rejects retaining completion timestamp %s after reopening",
    (completedAt) => {
      expect(
        growthPathEventSchema.safeParse(
          createPathLifecycleEvent({
            previous: createCompletedSnapshot(),
            resulting: createActiveSnapshot({
              completedSteps: 1,
              progressBasisPoints: 10000,
              completedAt,
            }),
          }),
        ).success,
      ).toBe(false);
    },
  );

  it("rejects resetting completed step progress when reopening", () => {
    expect(
      growthPathEventSchema.safeParse(
        createPathLifecycleEvent({
          previous: createCompletedSnapshot(),
          resulting: createActiveSnapshot(),
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects removing steps when reopening", () => {
    expect(
      growthPathEventSchema.safeParse(
        createPathLifecycleEvent({
          previous: createCompletedSnapshot(),
          resulting: createActiveSnapshot({
            totalSteps: 0,
          }),
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Progress preservation across lifecycle transitions
========================================================= */

describe("Growth historical lifecycle progress preservation", () => {
  const previous = createActiveSnapshot({
    totalSteps: 3,
    completedSteps: 1,
    progressBasisPoints: 3333,
  });

  const invalidProgressChanges = [
    {
      name: "adds incomplete step",
      totalSteps: 4,
      completedSteps: 1,
      progressBasisPoints: 2500,
    },
    {
      name: "removes incomplete step",
      totalSteps: 2,
      completedSteps: 1,
      progressBasisPoints: 5000,
    },
    {
      name: "adds completed step",
      totalSteps: 4,
      completedSteps: 2,
      progressBasisPoints: 5000,
    },
    {
      name: "completes existing step",
      totalSteps: 3,
      completedSteps: 2,
      progressBasisPoints: 6666,
    },
    {
      name: "reopens completed step",
      totalSteps: 3,
      completedSteps: 0,
      progressBasisPoints: 0,
    },
    {
      name: "removes completed step",
      totalSteps: 2,
      completedSteps: 0,
      progressBasisPoints: 0,
    },
    {
      name: "changes counts while preserving percentage",
      totalSteps: 6,
      completedSteps: 2,
      progressBasisPoints: 3333,
    },
    {
      name: "resets all progress",
      totalSteps: 0,
      completedSteps: 0,
      progressBasisPoints: 0,
    },
  ];

  describe.each([
    "paused",
    "abandoned",
  ] as const)("transition to %s", (status) => {
    it("preserves exact existing progress", () => {
      const event = createPathLifecycleEvent({
        previous,
        resulting: {
          ...previous,
          status,
        },
      });

      expect(
        growthPathEventSchema.parse(event),
      ).toEqual(event);
    });

    it.each(invalidProgressChanges)(
      "rejects transition that $name",
      ({
        totalSteps,
        completedSteps,
        progressBasisPoints,
      }) => {
        expect(
          growthPathEventSchema.safeParse(
            createPathLifecycleEvent({
              previous,
              resulting: {
                ...previous,
                status,
                totalSteps,
                completedSteps,
                progressBasisPoints,
              },
            }),
          ).success,
        ).toBe(false);
      },
    );
  });

  describe.each([
    "paused",
    "abandoned",
  ] as const)("resume from %s", (status) => {
    it.each(invalidProgressChanges)(
      "rejects resuming when event $name",
      ({
        totalSteps,
        completedSteps,
        progressBasisPoints,
      }) => {
        expect(
          growthPathEventSchema.safeParse(
            createPathLifecycleEvent({
              previous: {
                ...previous,
                status,
              },
              resulting: {
                ...previous,
                totalSteps,
                completedSteps,
                progressBasisPoints,
              },
            }),
          ).success,
        ).toBe(false);
      },
    );
  });
});

/* =========================================================
   Lifecycle and archival isolation
========================================================= */

describe("Growth historical lifecycle archive isolation", () => {
  it("rejects combining initial start with archival", () => {
    expect(
      growthPathEventSchema.safeParse(
        createPathLifecycleEvent({
          previous: createPathSnapshot({
            totalSteps: 1,
          }),
          resulting: createActiveSnapshot({
            startedAt: OCCURRED_AT,
            archivedAt: OCCURRED_AT,
          }),
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects combining restoration with resuming", () => {
    expect(
      growthPathEventSchema.safeParse(
        createPathLifecycleEvent({
          previous: createActiveSnapshot({
            status: "paused",
            archivedAt: ARCHIVED_AT,
          }),
          resulting: createActiveSnapshot(),
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects combining completion with archival", () => {
    expect(
      growthPathEventSchema.safeParse(
        createPathLifecycleEvent({
          previous: createActiveSnapshot({
            completedSteps: 1,
            progressBasisPoints: 10000,
          }),
          resulting: createCompletedSnapshot({
            completedAt: OCCURRED_AT,
            archivedAt: OCCURRED_AT,
          }),
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects combining restoration with reopening", () => {
    expect(
      growthPathEventSchema.safeParse(
        createPathLifecycleEvent({
          previous: createCompletedSnapshot({
            archivedAt: ARCHIVED_AT,
          }),
          resulting: createActiveSnapshot({
            completedSteps: 1,
            progressBasisPoints: 10000,
          }),
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Step lifecycle matrix fixtures
========================================================= */

const historicalStepStatuses = [
  "not-started",
  "in-progress",
  "completed",
] as const;

const historicalParentStatuses = [
  "planned",
  "active",
  "paused",
  "completed",
  "abandoned",
] as const;

type HistoricalStepStatus =
  (typeof historicalStepStatuses)[number];

type HistoricalParentStatus =
  (typeof historicalParentStatuses)[number];

function createHistoricalStatusStep(
  status: HistoricalStepStatus,
  completedAt = COMPLETED_AT,
): GrowthPathStepSnapshot {
  return createStepSnapshot({
    status,
    ...(
      status === "completed"
        ? { completedAt }
        : {}
    ),
  });
}

function createHistoricalStepParent(
  status: HistoricalParentStatus,
  stepStatus: HistoricalStepStatus,
): GrowthPathProgressSnapshot {
  const completedSteps =
    stepStatus === "completed" ? 1 : 0;

  return createPathSnapshot({
    status,
    totalSteps: 1,
    completedSteps,
    progressBasisPoints:
      completedSteps * 10000,
    ...(
      status !== "planned"
        ? { startedAt: STARTED_AT }
        : {}
    ),
    ...(
      status === "completed"
        ? { completedAt: COMPLETED_AT }
        : {}
    ),
  });
}

/* =========================================================
   Independent step lifecycle predicate
========================================================= */

describe("Growth historical step lifecycle predicate", () => {
  const allowedTransitions = new Set([
    "not-started:in-progress",
    "not-started:completed",
    "in-progress:not-started",
    "in-progress:completed",
    "completed:not-started",
    "completed:in-progress",
  ]);

  const transitions = historicalStepStatuses.flatMap(
    (from) =>
      historicalStepStatuses.map((to) => ({
        from,
        to,
        allowed: allowedTransitions.has(
          `${from}:${to}`,
        ),
      })),
  );

  it("defines all nine step status combinations", () => {
    expect(transitions).toHaveLength(9);
  });

  it("defines exactly six permitted transitions", () => {
    expect(
      transitions.filter(({ allowed }) => allowed),
    ).toHaveLength(6);
  });

  it.each(transitions)(
    "validates $from to $to independently",
    async ({ from, to, allowed }) => {
      const {
        isAllowedGrowthPathStepStatusTransition,
      } = await import("./pathEventTransitions");

      expect(
        isAllowedGrowthPathStepStatusTransition(
          from,
          to,
        ),
      ).toBe(allowed);
    },
  );
});

/* =========================================================
   Step status and parent lifecycle matrix
========================================================= */

describe("Growth historical step parent lifecycle matrix", () => {
  const combinations = historicalParentStatuses.flatMap(
    (parentStatus) =>
      historicalStepStatuses.flatMap(
        (from) =>
          historicalStepStatuses.map((to) => ({
            parentStatus,
            from,
            to,
            allowed:
              parentStatus === "active" &&
              from !== to,
          })),
      ),
  );

  it("defines all 45 parent and step combinations", () => {
    expect(combinations).toHaveLength(45);
  });

  it.each(combinations)(
    "validates $from to $to under $parentStatus parent",
    ({
      parentStatus,
      from,
      to,
      allowed,
    }) => {
      const event = createStepChangedEvent({
        previous: createHistoricalStepParent(
          parentStatus,
          from,
        ),
        resulting: createHistoricalStepParent(
          parentStatus,
          to,
        ),
        previousStep: createHistoricalStatusStep(
          from,
        ),
        resultingStep: createHistoricalStatusStep(
          to,
          OCCURRED_AT,
        ),
      });

      expect(
        growthPathEventSchema.safeParse(event).success,
      ).toBe(allowed);
    },
  );
});

/* =========================================================
   Isolated parent lifecycle restrictions
========================================================= */

describe("Growth historical isolated step parent restrictions", () => {
  it.each([
    "planned",
    "paused",
    "abandoned",
  ] as const)(
    "rejects starting a step under %s parent",
    (status) => {
      const parent = createHistoricalStepParent(
        status,
        "not-started",
      );

      expect(
        growthPathProgressSnapshotSchema.safeParse(
          parent,
        ).success,
      ).toBe(true);

      expect(
        growthPathEventSchema.safeParse(
          createStepChangedEvent({
            previous: parent,
            resulting: parent,
          }),
        ).success,
      ).toBe(false);
    },
  );

  it("rejects reopening a step under a completed parent", () => {
    const parent = createCompletedSnapshot();

    expect(
      growthPathEventSchema.safeParse(
        createStepChangedEvent({
          previous: parent,
          resulting: parent,
          previousStep: createCompletedStepSnapshot(),
          resultingStep: createStepSnapshot(),
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects combining parent activation with step activation", () => {
    expect(
      growthPathEventSchema.safeParse(
        createStepChangedEvent({
          previous: createPathSnapshot({
            totalSteps: 1,
          }),
          resulting: createActiveSnapshot({
            startedAt: OCCURRED_AT,
          }),
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects combining parent resumption with step activation", () => {
    expect(
      growthPathEventSchema.safeParse(
        createStepChangedEvent({
          previous: createActiveSnapshot({
            status: "paused",
          }),
          resulting: createActiveSnapshot(),
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects combining parent completion with step completion", () => {
    expect(
      growthPathEventSchema.safeParse(
        createStepChangedEvent({
          previous: createActiveSnapshot(),
          resulting: createCompletedSnapshot({
            completedAt: OCCURRED_AT,
          }),
          resultingStep: createCompletedStepSnapshot({
            completedAt: OCCURRED_AT,
          }),
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Archived parent and step status restrictions
========================================================= */

describe("Growth historical archived step status restrictions", () => {
  const transitions = historicalStepStatuses.flatMap(
    (from) =>
      historicalStepStatuses
        .filter((to) => from !== to)
        .map((to) => ({ from, to })),
  );

  describe.each(transitions)(
    "$from to $to",
    ({ from, to }) => {
      const previous = createHistoricalStepParent(
        "active",
        from,
      );

      const resulting = createHistoricalStepParent(
        "active",
        to,
      );

      const previousStep =
        createHistoricalStatusStep(from);

      const resultingStep =
        createHistoricalStatusStep(to, OCCURRED_AT);

      it("accepts the unarchived transition", () => {
        expect(
          growthPathEventSchema.safeParse(
            createStepChangedEvent({
              previous,
              resulting,
              previousStep,
              resultingStep,
            }),
          ).success,
        ).toBe(true);
      });

      it("rejects transition under archived parent", () => {
        expect(
          growthPathEventSchema.safeParse(
            createStepChangedEvent({
              previous: {
                ...previous,
                archivedAt: ARCHIVED_AT,
              },
              resulting: {
                ...resulting,
                archivedAt: ARCHIVED_AT,
              },
              previousStep,
              resultingStep,
            }),
          ).success,
        ).toBe(false);
      });

      it("rejects transition while step remains archived", () => {
        const parent = createActiveSnapshot({
          totalSteps: 0,
        });

        expect(
          growthPathEventSchema.safeParse(
            createStepChangedEvent({
              previous: parent,
              resulting: parent,
              previousStep: {
                ...previousStep,
                archivedAt: OCCURRED_AT,
              },
              resultingStep: {
                ...resultingStep,
                archivedAt: OCCURRED_AT,
              },
            }),
          ).success,
        ).toBe(false);
      });

      it("rejects combining restoration with status change", () => {
        expect(
          growthPathEventSchema.safeParse(
            createStepChangedEvent({
              previous: createActiveSnapshot({
                totalSteps: 0,
              }),
              resulting,
              previousStep: {
                ...previousStep,
                archivedAt: ARCHIVED_AT,
              },
              resultingStep,
            }),
          ).success,
        ).toBe(false);
      });

      it("rejects combining archival with status change", () => {
        expect(
          growthPathEventSchema.safeParse(
            createStepChangedEvent({
              previous,
              resulting: createActiveSnapshot({
                totalSteps: 0,
              }),
              previousStep,
              resultingStep: {
                ...resultingStep,
                archivedAt: OCCURRED_AT,
              },
            }),
          ).success,
        ).toBe(false);
      });
    },
  );
});

/* =========================================================
   Explicit step completion and reopening
========================================================= */

describe("Growth historical explicit step completion", () => {
  it.each([
    "not-started",
    "in-progress",
  ] as const)(
    "completes step directly from %s",
    (status) => {
      const event = createStepChangedEvent({
        previous: createActiveSnapshot(),
        resulting: createActiveSnapshot({
          completedSteps: 1,
          progressBasisPoints: 10000,
        }),
        previousStep: createStepSnapshot({
          status,
        }),
        resultingStep: createCompletedStepSnapshot({
          completedAt: OCCURRED_AT,
        }),
      });

      const parsed = growthPathEventSchema.parse(event);

      expect(parsed).toEqual(event);

      expect(parsed.resulting.status)
        .toBe("active");

      expect(parsed.resulting.completedAt)
        .toBeUndefined();

      expect(parsed.resulting.progressBasisPoints)
        .toBe(10000);
    },
  );

  it.each([
    "not-started",
    "in-progress",
  ] as const)(
    "reopens completed step to %s",
    (status) => {
      const event = createStepChangedEvent({
        previous: createActiveSnapshot({
          completedSteps: 1,
          progressBasisPoints: 10000,
        }),
        resulting: createActiveSnapshot(),
        previousStep: createCompletedStepSnapshot(),
        resultingStep: createStepSnapshot({
          status,
        }),
      });

      expect(
        growthPathEventSchema.parse(event),
      ).toEqual(event);
    },
  );
});

/* =========================================================
   Step completion timestamp integrity
========================================================= */

describe("Growth historical step completion timestamps", () => {
  describe.each([
    "not-started",
    "in-progress",
  ] as const)("completion from %s", (status) => {
    function createCompletionEvent(
      completedAt: string | undefined,
    ): GrowthPathStepChangedEvent {
      return createStepChangedEvent({
        previous: createActiveSnapshot(),
        resulting: createActiveSnapshot({
          completedSteps: 1,
          progressBasisPoints: 10000,
        }),
        previousStep: createStepSnapshot({
          status,
        }),
        resultingStep: createCompletedStepSnapshot({
          completedAt,
        }),
      });
    }

    it("records completion at the exact event timestamp", () => {
      const event = createCompletionEvent(
        OCCURRED_AT,
      );

      expect(
        growthPathEventSchema.parse(event),
      ).toEqual(event);
    });

    it.each([
      CREATED_AT,
      STARTED_AT,
      COMPLETED_AT,
      ARCHIVED_AT,
      RECORDED_AT,
      undefined,
    ].map((completedAt) => ({ completedAt })))(
      "rejects incorrect completion timestamp $completedAt",
      ({ completedAt }) => {
        expect(
          growthPathEventSchema.safeParse(
            createCompletionEvent(completedAt),
          ).success,
        ).toBe(false);
      },
    );
  });

  it("permits step completion at the parent's start instant", () => {
    const previous = createActiveSnapshot({
      startedAt: OCCURRED_AT,
    });

    const event = createStepChangedEvent({
      previous,
      resulting: {
        ...previous,
        completedSteps: 1,
        progressBasisPoints: 10000,
      },
      resultingStep: createCompletedStepSnapshot({
        completedAt: OCCURRED_AT,
      }),
    });

    expect(
      growthPathEventSchema.parse(event),
    ).toEqual(event);
  });
});

/* =========================================================
   Step reopening timestamp integrity
========================================================= */

describe("Growth historical step reopening timestamps", () => {
  describe.each([
    "not-started",
    "in-progress",
  ] as const)("reopening to %s", (status) => {
    const previous = createActiveSnapshot({
      completedSteps: 1,
      progressBasisPoints: 10000,
    });

    const resulting = createActiveSnapshot();

    it("clears the original completion timestamp", () => {
      const event = createStepChangedEvent({
        previous,
        resulting,
        previousStep: createCompletedStepSnapshot(),
        resultingStep: createStepSnapshot({
          status,
        }),
      });

      const parsed = growthPathEventSchema.parse(event);

      expect(parsed).toEqual(event);

      if (!("resultingStep" in parsed)) {
        throw new Error(
          "Expected a historical step event.",
        );
      }

      expect(parsed.resultingStep.completedAt)
        .toBeUndefined();
    });

    it.each([
      CREATED_AT,
      STARTED_AT,
      COMPLETED_AT,
      ARCHIVED_AT,
      OCCURRED_AT,
      RECORDED_AT,
    ])(
      "rejects retained completion timestamp %s",
      (completedAt) => {
        expect(
          growthPathEventSchema.safeParse(
            createStepChangedEvent({
              previous,
              resulting,
              previousStep:
                createCompletedStepSnapshot(),
              resultingStep: createStepSnapshot({
                status,
                completedAt,
              }),
            }),
          ).success,
        ).toBe(false);
      },
    );
  });
});

/* =========================================================
   Incomplete step timestamp isolation
========================================================= */

describe("Growth historical incomplete step timestamps", () => {
  const transitions = [
    {
      from: "not-started",
      to: "in-progress",
    },
    {
      from: "in-progress",
      to: "not-started",
    },
  ] as const;

  describe.each(transitions)(
    "$from to $to",
    ({ from, to }) => {
      it("preserves the absence of completion timestamps", () => {
        const event = createStepChangedEvent({
          previousStep: createStepSnapshot({
            status: from,
          }),
          resultingStep: createStepSnapshot({
            status: to,
          }),
        });

        expect(
          growthPathEventSchema.parse(event),
        ).toEqual(event);
      });

      it.each([
        CREATED_AT,
        STARTED_AT,
        COMPLETED_AT,
        OCCURRED_AT,
      ])(
        "rejects introducing completion timestamp %s",
        (completedAt) => {
          expect(
            growthPathEventSchema.safeParse(
              createStepChangedEvent({
                previousStep: createStepSnapshot({
                  status: from,
                }),
                resultingStep: createStepSnapshot({
                  status: to,
                  completedAt,
                }),
              }),
            ).success,
          ).toBe(false);
        },
      );
    },
  );
});

/* =========================================================
   Step status transition preservation fixtures
========================================================= */

function createHistoricalStepStatusTransition(
  from: HistoricalStepStatus,
  to: HistoricalStepStatus,
): GrowthPathStepChangedEvent {
  return createStepChangedEvent({
    previous: createHistoricalStepParent(
      "active",
      from,
    ),

    resulting: createHistoricalStepParent(
      "active",
      to,
    ),

    previousStep: {
      ...createHistoricalStatusStep(from),
      order: 10,
      dependencyIds: [
        "step-2",
        "step-3",
      ],
    },

    resultingStep: {
      ...createHistoricalStatusStep(
        to,
        OCCURRED_AT,
      ),
      order: 10,
      dependencyIds: [
        "step-2",
        "step-3",
      ],
    },
  });
}

const permittedHistoricalStepTransitions =
  historicalStepStatuses.flatMap(
    (from) =>
      historicalStepStatuses
        .filter((to) => from !== to)
        .map((to) => ({ from, to })),
  );

/* =========================================================
   Step order preservation
========================================================= */

describe("Growth historical step status order preservation", () => {
  describe.each(permittedHistoricalStepTransitions)(
    "$from to $to",
    ({ from, to }) => {
      it("preserves the original step order", () => {
        const event =
          createHistoricalStepStatusTransition(
            from,
            to,
          );

        expect(
          growthPathEventSchema.parse(event),
        ).toEqual(event);
      });

      it.each([
        0,
        1,
        9,
        11,
        100,
        Number.MAX_SAFE_INTEGER,
      ])(
        "rejects changing step order to %i",
        (order) => {
          const event =
            createHistoricalStepStatusTransition(
              from,
              to,
            );

          expect(
            growthPathEventSchema.safeParse({
              ...event,
              resultingStep: {
                ...event.resultingStep,
                order,
              },
            }).success,
          ).toBe(false);
        },
      );
    },
  );
});

/* =========================================================
   Step dependency preservation
========================================================= */

describe("Growth historical step status dependency preservation", () => {
  describe.each(permittedHistoricalStepTransitions)(
    "$from to $to",
    ({ from, to }) => {
      it("preserves existing dependency membership", () => {
        const event =
          createHistoricalStepStatusTransition(
            from,
            to,
          );

        expect(
          growthPathEventSchema.parse(event),
        ).toEqual(event);
      });

      it("accepts equivalent dependency membership in different order", () => {
        const event =
          createHistoricalStepStatusTransition(
            from,
            to,
          );

        const reordered = {
          ...event,
          resultingStep: {
            ...event.resultingStep,
            dependencyIds: [
              "step-3",
              "step-2",
            ],
          },
        };

        expect(
          growthPathEventSchema.parse(reordered),
        ).toEqual(reordered);
      });

      const changedDependencies = [
        {
          name: "removes all dependencies",
          dependencyIds: [],
        },
        {
          name: "removes first dependency",
          dependencyIds: ["step-3"],
        },
        {
          name: "removes second dependency",
          dependencyIds: ["step-2"],
        },
        {
          name: "adds dependency",
          dependencyIds: [
            "step-2",
            "step-3",
            "step-4",
          ],
        },
        {
          name: "replaces dependency",
          dependencyIds: [
            "step-2",
            "step-4",
          ],
        },
        {
          name: "replaces all dependencies",
          dependencyIds: [
            "step-4",
            "step-5",
          ],
        },
        {
          name: "duplicates dependency",
          dependencyIds: [
            "step-2",
            "step-2",
          ],
        },
        {
          name: "introduces self-dependency",
          dependencyIds: [
            "step-1",
            "step-2",
          ],
        },
      ];

      it.each(changedDependencies)(
        "rejects status change that $name",
        ({ dependencyIds }) => {
          const event =
            createHistoricalStepStatusTransition(
              from,
              to,
            );

          expect(
            growthPathEventSchema.safeParse({
              ...event,
              resultingStep: {
                ...event.resultingStep,
                dependencyIds,
              },
            }).success,
          ).toBe(false);
        },
      );
    },
  );
});

/* =========================================================
   Parent lifecycle preservation during step changes
========================================================= */

describe("Growth historical step parent lifecycle preservation", () => {
  describe.each(permittedHistoricalStepTransitions)(
    "$from to $to",
    ({ from, to }) => {
      it("preserves the parent lifecycle", () => {
        const event =
          createHistoricalStepStatusTransition(
            from,
            to,
          );

        const parsed =
          growthPathEventSchema.parse(event);

        expect(parsed.resulting.status)
          .toBe("active");

        expect(parsed.resulting.startedAt)
          .toBe(STARTED_AT);

        expect(parsed.resulting.completedAt)
          .toBeUndefined();

        expect(parsed.resulting.archivedAt)
          .toBeUndefined();
      });

      it.each([
        CREATED_AT,
        COMPLETED_AT,
        ARCHIVED_AT,
        OCCURRED_AT,
        RECORDED_AT,
        undefined,
      ].map((startedAt) => ({ startedAt })))(
        "rejects changing parent start timestamp to $startedAt",
        ({ startedAt }) => {
          const event =
            createHistoricalStepStatusTransition(
              from,
              to,
            );

          expect(
            growthPathEventSchema.safeParse({
              ...event,
              resulting: {
                ...event.resulting,
                startedAt,
              },
            }).success,
          ).toBe(false);
        },
      );

      it.each([
        "planned",
        "paused",
        "completed",
        "abandoned",
      ] as const)(
        "rejects changing parent status to %s",
        (status) => {
          const event =
            createHistoricalStepStatusTransition(
              from,
              to,
            );

          expect(
            growthPathEventSchema.safeParse({
              ...event,
              resulting: {
                ...event.resulting,
                status,
                ...(
                  status === "completed"
                    ? {
                        completedAt: OCCURRED_AT,
                      }
                    : {}
                ),
              },
            }).success,
          ).toBe(false);
        },
      );

      it("rejects introducing a parent completion timestamp", () => {
        const event =
          createHistoricalStepStatusTransition(
            from,
            to,
          );

        expect(
          growthPathEventSchema.safeParse({
            ...event,
            resulting: {
              ...event.resulting,
              completedAt: OCCURRED_AT,
            },
          }).success,
        ).toBe(false);
      });

      it("rejects archiving the parent during a step status change", () => {
        const event =
          createHistoricalStepStatusTransition(
            from,
            to,
          );

        expect(
          growthPathEventSchema.safeParse({
            ...event,
            resulting: {
              ...event.resulting,
              archivedAt: OCCURRED_AT,
            },
          }).success,
        ).toBe(false);
      });

      it("rejects restoring the parent during a step status change", () => {
        const event =
          createHistoricalStepStatusTransition(
            from,
            to,
          );

        expect(
          growthPathEventSchema.safeParse({
            ...event,
            previous: {
              ...event.previous,
              archivedAt: ARCHIVED_AT,
            },
          }).success,
        ).toBe(false);
      });
    },
  );
});

/* =========================================================
   Independent historical progress fixtures
========================================================= */

function createHistoricalProgressSnapshot(
  totalSteps: number,
  completedSteps: number,
): GrowthPathProgressSnapshot {
  return createActiveSnapshot({
    totalSteps,
    completedSteps,
    progressBasisPoints:
      totalSteps === 0
        ? 0
        : Math.floor(
            completedSteps * 10000 / totalSteps,
          ),
  });
}

/* =========================================================
   Step contribution semantics
========================================================= */

describe("Growth historical step progress contribution", () => {
  const cases = historicalStepStatuses.flatMap(
    (status) =>
      [false, true].map((archived) => ({
        status,
        archived,
        expectedTotal: archived ? 0 : 1,
        expectedCompleted:
          !archived && status === "completed"
            ? 1
            : 0,
      })),
  );

  it.each(cases)(
    "calculates contribution for $status with archived=$archived",
    async ({
      status,
      archived,
      expectedTotal,
      expectedCompleted,
    }) => {
      const {
        getGrowthPathStepContribution,
      } = await import("./pathEventTransitions");

      const snapshot = {
        ...createHistoricalStatusStep(status),
        ...(
          archived
            ? { archivedAt: ARCHIVED_AT }
            : {}
        ),
      };

      expect(
        getGrowthPathStepContribution(snapshot),
      ).toEqual({
        totalSteps: expectedTotal,
        completedSteps: expectedCompleted,
      });
    },
  );
});

/* =========================================================
   Historical progress delta fixtures
========================================================= */

interface HistoricalProgressDeltaCase {
  name: string;
  type: GrowthPathStepChangedEvent["type"];
  previousStep: GrowthPathStepSnapshot;
  resultingStep: GrowthPathStepSnapshot;
  totalDelta: number;
  completedDelta: number;
}

const historicalProgressDeltaCases:
  HistoricalProgressDeltaCase[] = [
    {
      name: "start incomplete step",
      type: "step-status-changed",
      previousStep: createStepSnapshot(),
      resultingStep: createStepSnapshot({
        status: "in-progress",
      }),
      totalDelta: 0,
      completedDelta: 0,
    },
    {
      name: "reset incomplete step",
      type: "step-status-changed",
      previousStep: createStepSnapshot({
        status: "in-progress",
      }),
      resultingStep: createStepSnapshot(),
      totalDelta: 0,
      completedDelta: 0,
    },
    {
      name: "complete unstarted step",
      type: "step-status-changed",
      previousStep: createStepSnapshot(),
      resultingStep: createCompletedStepSnapshot({
        completedAt: OCCURRED_AT,
      }),
      totalDelta: 0,
      completedDelta: 1,
    },
    {
      name: "complete in-progress step",
      type: "step-status-changed",
      previousStep: createStepSnapshot({
        status: "in-progress",
      }),
      resultingStep: createCompletedStepSnapshot({
        completedAt: OCCURRED_AT,
      }),
      totalDelta: 0,
      completedDelta: 1,
    },
    {
      name: "reopen completed step",
      type: "step-status-changed",
      previousStep: createCompletedStepSnapshot(),
      resultingStep: createStepSnapshot(),
      totalDelta: 0,
      completedDelta: -1,
    },
    {
      name: "resume completed step",
      type: "step-status-changed",
      previousStep: createCompletedStepSnapshot(),
      resultingStep: createStepSnapshot({
        status: "in-progress",
      }),
      totalDelta: 0,
      completedDelta: -1,
    },
    ...historicalStepStatuses.map(
      (status): HistoricalProgressDeltaCase => ({
        name: `archive ${status} step`,
        type: "step-archived",
        previousStep:
          createHistoricalStatusStep(status),
        resultingStep: {
          ...createHistoricalStatusStep(status),
          archivedAt: OCCURRED_AT,
        },
        totalDelta: -1,
        completedDelta:
          status === "completed" ? -1 : 0,
      }),
    ),
    ...historicalStepStatuses.map(
      (status): HistoricalProgressDeltaCase => ({
        name: `restore ${status} step`,
        type: "step-restored",
        previousStep: {
          ...createHistoricalStatusStep(status),
          archivedAt: ARCHIVED_AT,
        },
        resultingStep:
          createHistoricalStatusStep(status),
        totalDelta: 1,
        completedDelta:
          status === "completed" ? 1 : 0,
      }),
    ),
    ...historicalStepStatuses.map(
      (status): HistoricalProgressDeltaCase => ({
        name: `reorder ${status} step`,
        type: "step-reordered",
        previousStep:
          createHistoricalStatusStep(status),
        resultingStep: {
          ...createHistoricalStatusStep(status),
          order: 10,
        },
        totalDelta: 0,
        completedDelta: 0,
      }),
    ),
    ...historicalStepStatuses.map(
      (status): HistoricalProgressDeltaCase => ({
        name: `change ${status} step dependencies`,
        type: "step-dependencies-changed",
        previousStep:
          createHistoricalStatusStep(status),
        resultingStep: {
          ...createHistoricalStatusStep(status),
          dependencyIds: ["step-2"],
        },
        totalDelta: 0,
        completedDelta: 0,
      }),
    ),
  ];

/* =========================================================
   Independent prior contribution requirements
========================================================= */

function canApplyHistoricalProgressCase(
  testCase: HistoricalProgressDeltaCase,
  totalSteps: number,
  completedSteps: number,
): boolean {
  const previousStep = testCase.previousStep;

  if (previousStep.archivedAt === undefined) {
    if (totalSteps === 0) {
      return false;
    }

    if (
      previousStep.status === "completed" &&
      completedSteps === 0
    ) {
      return false;
    }

    if (
      previousStep.status !== "completed" &&
      completedSteps === totalSteps
    ) {
      return false;
    }
  }

  const nextTotal =
    totalSteps + testCase.totalDelta;

  const nextCompleted =
    completedSteps + testCase.completedDelta;

  return (
    nextTotal >= 0 &&
    nextTotal <= 200 &&
    nextCompleted >= 0 &&
    nextCompleted <= nextTotal
  );
}

/* =========================================================
   Historical progress reconciliation matrix
========================================================= */

describe("Growth historical step progress reconciliation", () => {
  const startingProjections = [
    [0, 0],
    [1, 0],
    [1, 1],
    [2, 0],
    [2, 1],
    [2, 2],
    [3, 0],
    [3, 1],
    [3, 2],
    [3, 3],
    [7, 1],
    [7, 3],
    [7, 6],
    [50, 25],
    [100, 99],
    [199, 0],
    [199, 100],
    [199, 199],
    [200, 0],
    [200, 100],
    [200, 199],
    [200, 200],
  ];

  describe.each(historicalProgressDeltaCases)(
    "$name",
    (testCase) => {
      const validProjections =
        startingProjections.filter(
          ([totalSteps, completedSteps]) =>
            canApplyHistoricalProgressCase(
              testCase,
              totalSteps,
              completedSteps,
            ),
        );

      it("has applicable projection fixtures", () => {
        expect(validProjections.length)
          .toBeGreaterThan(0);
      });

      it.each(validProjections)(
        "reconciles %i total and %i completed steps",
        (totalSteps, completedSteps) => {
          const previous =
            createHistoricalProgressSnapshot(
              totalSteps,
              completedSteps,
            );

          const resulting =
            createHistoricalProgressSnapshot(
              totalSteps + testCase.totalDelta,
              completedSteps +
                testCase.completedDelta,
            );

          const event = createStepChangedEvent({
            type: testCase.type,
            previous,
            resulting,
            previousStep: testCase.previousStep,
            resultingStep: testCase.resultingStep,
          });

          expect(
            growthPathEventSchema.parse(event),
          ).toEqual(event);
        },
      );
    },
  );
});

/* =========================================================
   Step creation progress reconciliation
========================================================= */

describe("Growth historical step creation progress", () => {
  const projections = [
    [0, 0],
    [1, 0],
    [1, 1],
    [2, 1],
    [3, 1],
    [3, 2],
    [7, 3],
    [50, 25],
    [100, 100],
    [199, 0],
    [199, 100],
    [199, 199],
  ];

  it.each(projections)(
    "adds one incomplete step to %i total and %i completed",
    (totalSteps, completedSteps) => {
      const event = createStepCreatedEvent({
        previous:
          createHistoricalProgressSnapshot(
            totalSteps,
            completedSteps,
          ),
        resulting:
          createHistoricalProgressSnapshot(
            totalSteps + 1,
            completedSteps,
          ),
      });

      expect(
        growthPathEventSchema.parse(event),
      ).toEqual(event);
    },
  );

  it.each([
    "planned",
    "active",
    "paused",
  ] as const)(
    "creates incomplete step under %s parent",
    (status) => {
      const previous =
        status === "planned"
          ? createPathSnapshot({
              totalSteps: 3,
            })
          : createActiveSnapshot({
              status,
              totalSteps: 3,
            });

      const event = createStepCreatedEvent({
        previous,
        resulting: {
          ...previous,
          totalSteps: 4,
        },
      });

      expect(
        growthPathEventSchema.parse(event),
      ).toEqual(event);
    },
  );

  it("rejects creating a step without increasing total count", () => {
    const parent =
      createHistoricalProgressSnapshot(3, 1);

    expect(
      growthPathEventSchema.safeParse(
        createStepCreatedEvent({
          previous: parent,
          resulting: parent,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects creating multiple steps in one creation event", () => {
    expect(
      growthPathEventSchema.safeParse(
        createStepCreatedEvent({
          previous:
            createHistoricalProgressSnapshot(3, 1),
          resulting:
            createHistoricalProgressSnapshot(5, 1),
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects increasing completed count during step creation", () => {
    expect(
      growthPathEventSchema.safeParse(
        createStepCreatedEvent({
          previous:
            createHistoricalProgressSnapshot(3, 1),
          resulting:
            createHistoricalProgressSnapshot(4, 2),
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects decreasing completed count during step creation", () => {
    expect(
      growthPathEventSchema.safeParse(
        createStepCreatedEvent({
          previous:
            createHistoricalProgressSnapshot(3, 1),
          resulting:
            createHistoricalProgressSnapshot(4, 0),
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects creation beyond the maximum active step count", () => {
    expect(
      growthPathEventSchema.safeParse(
        createStepCreatedEvent({
          previous:
            createHistoricalProgressSnapshot(
              200,
              100,
            ),
          resulting:
            createHistoricalProgressSnapshot(
              201,
              100,
            ),
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Progress reconciliation boundary conditions
========================================================= */

describe("Growth historical progress reconciliation boundaries", () => {
  it("returns zero progress after archiving the only incomplete step", () => {
    const event = createStepChangedEvent({
      type: "step-archived",
      previous:
        createHistoricalProgressSnapshot(1, 0),
      resulting:
        createHistoricalProgressSnapshot(0, 0),
      resultingStep: createStepSnapshot({
        archivedAt: OCCURRED_AT,
      }),
    });

    expect(
      growthPathEventSchema.parse(event),
    ).toEqual(event);
  });

  it("returns zero progress after archiving the only completed step", () => {
    const event = createStepChangedEvent({
      type: "step-archived",
      previous:
        createHistoricalProgressSnapshot(1, 1),
      resulting:
        createHistoricalProgressSnapshot(0, 0),
      previousStep:
        createCompletedStepSnapshot(),
      resultingStep:
        createCompletedStepSnapshot({
          archivedAt: OCCURRED_AT,
        }),
    });

    expect(
      growthPathEventSchema.parse(event),
    ).toEqual(event);
  });

  it("restores full progress when restoring the only completed step", () => {
    const event = createStepChangedEvent({
      type: "step-restored",
      previous:
        createHistoricalProgressSnapshot(0, 0),
      resulting:
        createHistoricalProgressSnapshot(1, 1),
      previousStep:
        createCompletedStepSnapshot({
          archivedAt: ARCHIVED_AT,
        }),
      resultingStep:
        createCompletedStepSnapshot(),
    });

    expect(
      growthPathEventSchema.parse(event),
    ).toEqual(event);
  });

  it("reaches full progress by archiving the last incomplete step", () => {
    const event = createStepChangedEvent({
      type: "step-archived",
      previous:
        createHistoricalProgressSnapshot(3, 2),
      resulting:
        createHistoricalProgressSnapshot(2, 2),
      resultingStep: createStepSnapshot({
        archivedAt: OCCURRED_AT,
      }),
    });

    const parsed =
      growthPathEventSchema.parse(event);

    expect(parsed.resulting.progressBasisPoints)
      .toBe(10000);

    expect(parsed.resulting.status)
      .toBe("active");
  });

  it("reduces progress when restoring an incomplete step", () => {
    const event = createStepChangedEvent({
      type: "step-restored",
      previous:
        createHistoricalProgressSnapshot(2, 2),
      resulting:
        createHistoricalProgressSnapshot(3, 2),
      previousStep: createStepSnapshot({
        archivedAt: ARCHIVED_AT,
      }),
      resultingStep: createStepSnapshot(),
    });

    const parsed =
      growthPathEventSchema.parse(event);

    expect(parsed.resulting.progressBasisPoints)
      .toBe(6666);
  });
});

/* =========================================================
   Invalid historical progress delta matrix
========================================================= */

describe("Growth historical invalid progress deltas", () => {
  const previousTotal = 5;
  const previousCompleted = 2;

  describe.each(historicalProgressDeltaCases)(
    "$name",
    (testCase) => {
      const expectedTotal =
        previousTotal + testCase.totalDelta;

      const expectedCompleted =
        previousCompleted +
        testCase.completedDelta;

      const previous =
        createHistoricalProgressSnapshot(
          previousTotal,
          previousCompleted,
        );

      const correctResult =
        createHistoricalProgressSnapshot(
          expectedTotal,
          expectedCompleted,
        );

      const event = createStepChangedEvent({
        type: testCase.type,
        previous,
        resulting: correctResult,
        previousStep: testCase.previousStep,
        resultingStep: testCase.resultingStep,
      });

      it("accepts the exact expected projection", () => {
        expect(
          growthPathEventSchema.parse(event),
        ).toEqual(event);
      });

      const alternativeProjections =
        Array.from(
          { length: 11 },
          (_, totalSteps) =>
            Array.from(
              { length: totalSteps + 1 },
              (_, completedSteps) => ({
                totalSteps,
                completedSteps,
              }),
            ),
        )
          .flat()
          .filter(
            ({ totalSteps, completedSteps }) =>
              totalSteps !== expectedTotal ||
              completedSteps !== expectedCompleted,
          );

      it.each(alternativeProjections)(
        "rejects fabricated projection of $completedSteps completed out of $totalSteps",
        ({ totalSteps, completedSteps }) => {
          const resulting =
            createHistoricalProgressSnapshot(
              totalSteps,
              completedSteps,
            );

          expect(
            growthPathProgressSnapshotSchema
              .safeParse(resulting)
              .success,
          ).toBe(true);

          expect(
            growthPathEventSchema.safeParse({
              ...event,
              resulting,
            }).success,
          ).toBe(false);
        },
      );
    },
  );
});

/* =========================================================
   Invalid step creation progress matrix
========================================================= */

describe("Growth historical invalid creation deltas", () => {
  const previous =
    createHistoricalProgressSnapshot(5, 2);

  const expectedTotal = 6;
  const expectedCompleted = 2;

  const projections = Array.from(
    { length: 11 },
    (_, totalSteps) =>
      Array.from(
        { length: totalSteps + 1 },
        (_, completedSteps) => ({
          totalSteps,
          completedSteps,
        }),
      ),
  ).flat();

  it.each(projections)(
    "validates creation projection of $completedSteps completed out of $totalSteps",
    ({ totalSteps, completedSteps }) => {
      const resulting =
        createHistoricalProgressSnapshot(
          totalSteps,
          completedSteps,
        );

      expect(
        growthPathProgressSnapshotSchema
          .safeParse(resulting)
          .success,
      ).toBe(true);

      expect(
        growthPathEventSchema.safeParse(
          createStepCreatedEvent({
            previous,
            resulting,
          }),
        ).success,
      ).toBe(
        totalSteps === expectedTotal &&
        completedSteps === expectedCompleted,
      );
    },
  );
});

/* =========================================================
   Previous contribution integrity
========================================================= */

describe("Growth historical previous contribution integrity", () => {
  const projections = [
    [0, 0],
    [1, 0],
    [1, 1],
    [2, 0],
    [2, 1],
    [2, 2],
    [3, 0],
    [3, 3],
    [50, 0],
    [50, 50],
    [199, 0],
    [199, 199],
    [200, 0],
    [200, 200],
  ];

  describe.each(historicalProgressDeltaCases)(
    "$name",
    (testCase) => {
      const invalidProjections = projections
        .filter(
          ([totalSteps, completedSteps]) =>
            !canApplyHistoricalProgressCase(
              testCase,
              totalSteps,
              completedSteps,
            ),
        )
        .map(
          ([totalSteps, completedSteps]) => ({
            totalSteps,
            completedSteps,
          }),
        );

      it.each(invalidProjections)(
        "rejects unsupported prior contribution with $completedSteps of $totalSteps",
        ({ totalSteps, completedSteps }) => {
          const previous =
            createHistoricalProgressSnapshot(
              totalSteps,
              completedSteps,
            );

          const resulting =
            createHistoricalProgressSnapshot(
              totalSteps + testCase.totalDelta,
              completedSteps +
                testCase.completedDelta,
            );

          const event = createStepChangedEvent({
            type: testCase.type,
            previous,
            resulting,
            previousStep: testCase.previousStep,
            resultingStep: testCase.resultingStep,
          });

          expect(
            growthPathEventSchema.safeParse(event)
              .success,
          ).toBe(false);
        },
      );
    },
  );
});

/* =========================================================
   Isolated previous contribution regressions
========================================================= */

describe("Growth historical isolated contribution regressions", () => {
  it.each([
    "not-started",
    "in-progress",
  ] as const)(
    "rejects reordering an absent %s step in an empty parent",
    (status) => {
      const parent =
        createHistoricalProgressSnapshot(0, 0);

      const event = createStepChangedEvent({
        type: "step-reordered",
        previous: parent,
        resulting: parent,
        previousStep: createStepSnapshot({
          status,
        }),
        resultingStep: createStepSnapshot({
          status,
          order: 10,
        }),
      });

      expect(
        growthPathProgressSnapshotSchema
          .safeParse(parent)
          .success,
      ).toBe(true);

      expect(
        growthPathEventSchema.safeParse(event)
          .success,
      ).toBe(false);
    },
  );

  it.each([
    "step-reordered",
    "step-dependencies-changed",
  ] as const)(
    "rejects %s for a completed step when no completed contribution exists",
    (type) => {
      const parent =
        createHistoricalProgressSnapshot(5, 0);

      const previousStep =
        createCompletedStepSnapshot();

      const resultingStep = {
        ...previousStep,
        ...(
          type === "step-reordered"
            ? { order: 10 }
            : { dependencyIds: ["step-2"] }
        ),
      };

      expect(
        growthPathEventSchema.safeParse(
          createStepChangedEvent({
            type,
            previous: parent,
            resulting: parent,
            previousStep,
            resultingStep,
          }),
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    "not-started",
    "in-progress",
  ] as const)(
    "rejects %s contribution when every active step is completed",
    (status) => {
      const parent =
        createHistoricalProgressSnapshot(5, 5);

      expect(
        growthPathEventSchema.safeParse(
          createStepChangedEvent({
            type: "step-reordered",
            previous: parent,
            resulting: parent,
            previousStep: createStepSnapshot({
              status,
            }),
            resultingStep: createStepSnapshot({
              status,
              order: 10,
            }),
          }),
        ).success,
      ).toBe(false);
    },
  );

  it("rejects changing an incomplete step status when no incomplete contribution exists", () => {
    const parent =
      createHistoricalProgressSnapshot(5, 5);

    expect(
      growthPathEventSchema.safeParse(
        createStepChangedEvent({
          previous: parent,
          resulting: parent,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects changing dependencies of a step absent from the parent counters", () => {
    const parent =
      createHistoricalProgressSnapshot(0, 0);

    expect(
      growthPathEventSchema.safeParse(
        createStepChangedEvent({
          type: "step-dependencies-changed",
          previous: parent,
          resulting: parent,
          resultingStep: createStepSnapshot({
            dependencyIds: ["step-2"],
          }),
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Direct progress delta predicate verification
========================================================= */

describe("Growth historical direct progress delta predicate", () => {
  describe.each(historicalProgressDeltaCases)(
    "$name",
    (testCase) => {
      it("accepts the correct contribution delta", async () => {
        const {
          hasValidGrowthPathStepProgressDelta,
        } = await import("./pathEventTransitions");

        const event = createStepChangedEvent({
          type: testCase.type,
          previous:
            createHistoricalProgressSnapshot(5, 2),
          resulting:
            createHistoricalProgressSnapshot(
              5 + testCase.totalDelta,
              2 + testCase.completedDelta,
            ),
          previousStep: testCase.previousStep,
          resultingStep: testCase.resultingStep,
        });

        expect(
          hasValidGrowthPathStepProgressDelta(event),
        ).toBe(true);
      });

      it("rejects a fabricated total count", async () => {
        const {
          hasValidGrowthPathStepProgressDelta,
        } = await import("./pathEventTransitions");

        const event = createStepChangedEvent({
          type: testCase.type,
          previous:
            createHistoricalProgressSnapshot(5, 2),
          resulting:
            createHistoricalProgressSnapshot(
              6 + testCase.totalDelta,
              2 + testCase.completedDelta,
            ),
          previousStep: testCase.previousStep,
          resultingStep: testCase.resultingStep,
        });

        expect(
          hasValidGrowthPathStepProgressDelta(event),
        ).toBe(false);
      });

      it("rejects a fabricated completed count", async () => {
        const {
          hasValidGrowthPathStepProgressDelta,
        } = await import("./pathEventTransitions");

        const event = createStepChangedEvent({
          type: testCase.type,
          previous:
            createHistoricalProgressSnapshot(5, 2),
          resulting:
            createHistoricalProgressSnapshot(
              5 + testCase.totalDelta,
              3 + testCase.completedDelta,
            ),
          previousStep: testCase.previousStep,
          resultingStep: testCase.resultingStep,
        });

        expect(
          hasValidGrowthPathStepProgressDelta(event),
        ).toBe(false);
      });

      it("rejects incorrect basis points despite correct counters", async () => {
        const {
          hasValidGrowthPathStepProgressDelta,
        } = await import("./pathEventTransitions");

        const resulting =
          createHistoricalProgressSnapshot(
            5 + testCase.totalDelta,
            2 + testCase.completedDelta,
          );

        const event = createStepChangedEvent({
          type: testCase.type,
          previous:
            createHistoricalProgressSnapshot(5, 2),
          resulting: {
            ...resulting,
            progressBasisPoints:
              resulting.progressBasisPoints + 1,
          },
          previousStep: testCase.previousStep,
          resultingStep: testCase.resultingStep,
        });

        expect(
          hasValidGrowthPathStepProgressDelta(event),
        ).toBe(false);
      });
    },
  );
});

/* =========================================================
   Restoration capacity boundaries
========================================================= */

describe("Growth historical restoration capacity boundaries", () => {
  describe.each(historicalStepStatuses)(
    "%s archived step",
    (status) => {
      const previousStep = {
        ...createHistoricalStatusStep(status),
        archivedAt: ARCHIVED_AT,
      };

      const resultingStep =
        createHistoricalStatusStep(status);

      const completedDelta =
        status === "completed" ? 1 : 0;

      it("accepts restoration at the projection capacity boundary", () => {
        const event = createStepChangedEvent({
          type: "step-restored",
          previous:
            createHistoricalProgressSnapshot(
              199,
              100,
            ),
          resulting:
            createHistoricalProgressSnapshot(
              200,
              100 + completedDelta,
            ),
          previousStep,
          resultingStep,
        });

        expect(
          growthPathEventSchema.parse(event),
        ).toEqual(event);
      });

      it("rejects restoration beyond the projection capacity boundary", () => {
        expect(
          growthPathEventSchema.safeParse(
            createStepChangedEvent({
              type: "step-restored",
              previous:
                createHistoricalProgressSnapshot(
                  200,
                  100,
                ),
              resulting:
                createHistoricalProgressSnapshot(
                  201,
                  100 + completedDelta,
                ),
              previousStep,
              resultingStep,
            }),
          ).success,
        ).toBe(false);
      });
    },
  );
});

/* =========================================================
   Path archival and restoration fixtures
========================================================= */

const historicalPathArchiveCases = [
  {
    name: "empty planned",
    snapshot: createPathSnapshot(),
  },
  {
    name: "planned with steps",
    snapshot: createPathSnapshot({
      totalSteps: 5,
    }),
  },
  {
    name: "empty active",
    snapshot: createActiveSnapshot({
      totalSteps: 0,
    }),
  },
  {
    name: "active with incomplete steps",
    snapshot: createHistoricalProgressSnapshot(5, 0),
  },
  {
    name: "active with partial progress",
    snapshot: createHistoricalProgressSnapshot(5, 2),
  },
  {
    name: "active with full progress",
    snapshot: createHistoricalProgressSnapshot(5, 5),
  },
  {
    name: "paused without progress",
    snapshot: createActiveSnapshot({
      status: "paused",
    }),
  },
  {
    name: "paused with partial progress",
    snapshot: {
      ...createHistoricalProgressSnapshot(5, 2),
      status: "paused",
    } satisfies GrowthPathProgressSnapshot,
  },
  {
    name: "paused with full progress",
    snapshot: {
      ...createHistoricalProgressSnapshot(5, 5),
      status: "paused",
    } satisfies GrowthPathProgressSnapshot,
  },
  {
    name: "completed",
    snapshot: createCompletedSnapshot({
      totalSteps: 5,
      completedSteps: 5,
    }),
  },
  {
    name: "abandoned before starting",
    snapshot: createPathSnapshot({
      status: "abandoned",
      totalSteps: 5,
    }),
  },
  {
    name: "abandoned after starting",
    snapshot: createActiveSnapshot({
      status: "abandoned",
    }),
  },
  {
    name: "abandoned with partial progress",
    snapshot: {
      ...createHistoricalProgressSnapshot(5, 2),
      status: "abandoned",
    } satisfies GrowthPathProgressSnapshot,
  },
  {
    name: "abandoned with full progress",
    snapshot: {
      ...createHistoricalProgressSnapshot(5, 5),
      status: "abandoned",
    } satisfies GrowthPathProgressSnapshot,
  },
];

/* =========================================================
   Path archival semantics
========================================================= */

describe("Growth historical path archival semantics", () => {
  describe.each(historicalPathArchiveCases)(
    "$name path",
    ({ snapshot }) => {
      const event = createPathLifecycleEvent({
        type: "path-archived",
        previous: snapshot,
        resulting: {
          ...snapshot,
          archivedAt: OCCURRED_AT,
        },
      });

      it("archives the path without changing its lifecycle", () => {
        expect(
          growthPathEventSchema.parse(event),
        ).toEqual(event);
      });

      it("preserves all progress counters", () => {
        const parsed =
          growthPathEventSchema.parse(event);

        expect(parsed.resulting.totalSteps)
          .toBe(snapshot.totalSteps);

        expect(parsed.resulting.completedSteps)
          .toBe(snapshot.completedSteps);

        expect(parsed.resulting.progressBasisPoints)
          .toBe(snapshot.progressBasisPoints);
      });

      it("preserves lifecycle timestamps", () => {
        const parsed =
          growthPathEventSchema.parse(event);

        expect(parsed.resulting.startedAt)
          .toBe(snapshot.startedAt);

        expect(parsed.resulting.completedAt)
          .toBe(snapshot.completedAt);

        expect(parsed.resulting.archivedAt)
          .toBe(OCCURRED_AT);
      });

      it("rejects archiving an already archived path", () => {
        expect(
          growthPathEventSchema.safeParse({
            ...event,
            previous: {
              ...snapshot,
              archivedAt: ARCHIVED_AT,
            },
          }).success,
        ).toBe(false);
      });

      it("rejects archival without an archive timestamp", () => {
        expect(
          growthPathEventSchema.safeParse({
            ...event,
            resulting: snapshot,
          }).success,
        ).toBe(false);
      });

      it.each([
        CREATED_AT,
        STARTED_AT,
        COMPLETED_AT,
        ARCHIVED_AT,
        RECORDED_AT,
      ])(
        "rejects incorrect archive timestamp %s",
        (archivedAt) => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              resulting: {
                ...snapshot,
                archivedAt,
              },
            }).success,
          ).toBe(false);
        },
      );

      it("rejects archival that adds an unrelated step", () => {
        const totalSteps =
          snapshot.totalSteps + 1;

        const completedSteps =
          snapshot.status === "completed"
            ? totalSteps
            : snapshot.completedSteps;

        const resulting = {
          ...snapshot,
          archivedAt: OCCURRED_AT,
          totalSteps,
          completedSteps,
          progressBasisPoints: Math.floor(
            completedSteps * 10000 / totalSteps,
          ),
        };

        expect(
          growthPathProgressSnapshotSchema
            .safeParse(resulting)
            .success,
        ).toBe(true);

        expect(
          growthPathEventSchema.safeParse({
            ...event,
            resulting,
          }).success,
        ).toBe(false);
      });

      it.each(historicalParentStatuses)(
        "validates lifecycle preservation against %s",
        (status) => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              resulting: {
                ...event.resulting,
                status,
              },
            }).success,
          ).toBe(status === snapshot.status);
        },
      );
    },
  );
});

/* =========================================================
   Path restoration semantics
========================================================= */

describe("Growth historical path restoration semantics", () => {
  describe.each(historicalPathArchiveCases)(
    "$name path",
    ({ snapshot }) => {
      const event = createPathLifecycleEvent({
        type: "path-restored",
        previous: {
          ...snapshot,
          archivedAt: ARCHIVED_AT,
        },
        resulting: snapshot,
      });

      it("restores the original lifecycle", () => {
        expect(
          growthPathEventSchema.parse(event),
        ).toEqual(event);
      });

      it("preserves exact progress", () => {
        const parsed =
          growthPathEventSchema.parse(event);

        expect(parsed.resulting.totalSteps)
          .toBe(snapshot.totalSteps);

        expect(parsed.resulting.completedSteps)
          .toBe(snapshot.completedSteps);

        expect(parsed.resulting.progressBasisPoints)
          .toBe(snapshot.progressBasisPoints);
      });

      it("preserves start and completion timestamps", () => {
        const parsed =
          growthPathEventSchema.parse(event);

        expect(parsed.resulting.startedAt)
          .toBe(snapshot.startedAt);

        expect(parsed.resulting.completedAt)
          .toBe(snapshot.completedAt);
      });

      it("clears the archive timestamp", () => {
        const parsed =
          growthPathEventSchema.parse(event);

        expect(parsed.resulting.archivedAt)
          .toBeUndefined();
      });

      it("rejects restoration of an unarchived path", () => {
        expect(
          growthPathEventSchema.safeParse({
            ...event,
            previous: snapshot,
          }).success,
        ).toBe(false);
      });

      it.each([
        ARCHIVED_AT,
        OCCURRED_AT,
        RECORDED_AT,
      ])(
        "rejects retaining archive timestamp %s",
        (archivedAt) => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              resulting: {
                ...snapshot,
                archivedAt,
              },
            }).success,
          ).toBe(false);
        },
      );

      it("rejects restoration before archival", () => {
        expect(
          growthPathEventSchema.safeParse({
            ...event,
            previous: {
              ...snapshot,
              archivedAt: RECORDED_AT,
            },
          }).success,
        ).toBe(false);
      });

      it("permits restoration at the exact archival instant", () => {
        const immediate = {
          ...event,
          previous: {
            ...snapshot,
            archivedAt: OCCURRED_AT,
          },
        };

        expect(
          growthPathEventSchema.parse(immediate),
        ).toEqual(immediate);
      });

      it("rejects restoration that adds an unrelated step", () => {
        const totalSteps =
          snapshot.totalSteps + 1;

        const completedSteps =
          snapshot.status === "completed"
            ? totalSteps
            : snapshot.completedSteps;

        const resulting = {
          ...snapshot,
          totalSteps,
          completedSteps,
          progressBasisPoints: Math.floor(
            completedSteps * 10000 / totalSteps,
          ),
        };

        expect(
          growthPathProgressSnapshotSchema
            .safeParse(resulting)
            .success,
        ).toBe(true);

        expect(
          growthPathEventSchema.safeParse({
            ...event,
            resulting,
          }).success,
        ).toBe(false);
      });

      it.each(historicalParentStatuses)(
        "validates restored lifecycle against %s",
        (status) => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              resulting: {
                ...snapshot,
                status,
              },
            }).success,
          ).toBe(status === snapshot.status);
        },
      );
    },
  );
});

/* =========================================================
   Archive lifecycle timestamp preservation
========================================================= */

describe("Growth historical archive timestamp preservation", () => {
  describe.each([
    "path-archived",
    "path-restored",
  ] as const)("%s", (type) => {
    const snapshot = createCompletedSnapshot();

    const event = createPathLifecycleEvent({
      type,
      previous: {
        ...snapshot,
        ...(
          type === "path-restored"
            ? { archivedAt: ARCHIVED_AT }
            : {}
        ),
      },
      resulting: {
        ...snapshot,
        ...(
          type === "path-archived"
            ? { archivedAt: OCCURRED_AT }
            : {}
        ),
      },
    });

    it("preserves a completed path exactly", () => {
      expect(
        growthPathEventSchema.parse(event),
      ).toEqual(event);
    });

    it.each([
      CREATED_AT,
      COMPLETED_AT,
      undefined,
    ].map((startedAt) => ({ startedAt })))(
      "rejects changing start timestamp to $startedAt",
      ({ startedAt }) => {
        expect(
          growthPathEventSchema.safeParse({
            ...event,
            resulting: {
              ...event.resulting,
              startedAt,
            },
          }).success,
        ).toBe(false);
      },
    );

    it.each([
      STARTED_AT,
      ARCHIVED_AT,
      OCCURRED_AT,
      undefined,
    ].map((completedAt) => ({ completedAt })))(
      "rejects changing completion timestamp to $completedAt",
      ({ completedAt }) => {
        expect(
          growthPathEventSchema.safeParse({
            ...event,
            resulting: {
              ...event.resulting,
              completedAt,
            },
          }).success,
        ).toBe(false);
      },
    );
  });
});

/* =========================================================
   Direct archive and restoration predicates
========================================================= */

describe("Growth historical direct archival predicates", () => {
  it.each(historicalPathArchiveCases)(
    "validates archival and restoration of $name",
    async ({ snapshot }) => {
      const {
        hasValidGrowthPathArchiveTransition,
        hasValidGrowthPathRestoreTransition,
      } = await import("./pathEventTransitions");

      const archived = {
        ...snapshot,
        archivedAt: OCCURRED_AT,
      };

      expect(
        hasValidGrowthPathArchiveTransition({
          previous: snapshot,
          resulting: archived,
          occurredAt: OCCURRED_AT,
        }),
      ).toBe(true);

      expect(
        hasValidGrowthPathRestoreTransition({
          previous: archived,
          resulting: snapshot,
          occurredAt: OCCURRED_AT,
        }),
      ).toBe(true);

      expect(
        hasValidGrowthPathArchiveTransition({
          previous: archived,
          resulting: archived,
          occurredAt: OCCURRED_AT,
        }),
      ).toBe(false);

      expect(
        hasValidGrowthPathRestoreTransition({
          previous: snapshot,
          resulting: snapshot,
          occurredAt: OCCURRED_AT,
        }),
      ).toBe(false);
    },
  );
});

/* =========================================================
   Step archival and restoration fixtures
========================================================= */

const historicalStepArchiveCases =
  historicalStepStatuses.flatMap(
    (stepStatus) =>
      ([
        "planned",
        "active",
        "paused",
      ] as const)
        .filter(
          (parentStatus) =>
            parentStatus !== "planned" ||
            stepStatus === "not-started",
        )
        .map((parentStatus) => ({
          stepStatus,
          parentStatus,
          completedContribution:
            stepStatus === "completed" ? 1 : 0,
        })),
  );

function createHistoricalArchiveParent(
  status: HistoricalParentStatus,
  totalSteps: number,
  completedSteps: number,
): GrowthPathProgressSnapshot {
  if (status === "planned") {
    return createPathSnapshot({
      totalSteps,
      completedSteps,
      progressBasisPoints:
        totalSteps === 0
          ? 0
          : Math.floor(
              completedSteps * 10000 / totalSteps,
            ),
    });
  }

  return {
    ...createHistoricalProgressSnapshot(
      totalSteps,
      completedSteps,
    ),
    status,
  };
}

function createHistoricalArchiveStep(
  status: HistoricalStepStatus,
): GrowthPathStepSnapshot {
  return {
    ...createHistoricalStatusStep(status),
    order: 10,
    dependencyIds: [
      "step-2",
      "step-3",
    ],
  };
}

/* =========================================================
   Step archival and restoration preservation
========================================================= */

describe("Growth historical step archive lifecycle", () => {
  describe.each(historicalStepArchiveCases)(
    "$stepStatus step under $parentStatus parent",
    ({
      stepStatus,
      parentStatus,
      completedContribution,
    }) => {
      const step =
        createHistoricalArchiveStep(stepStatus);

      const fullParent =
        createHistoricalArchiveParent(
          parentStatus,
          5,
          completedContribution,
        );

      const reducedParent =
        createHistoricalArchiveParent(
          parentStatus,
          4,
          0,
        );

      const archiveEvent =
        createStepChangedEvent({
          type: "step-archived",
          previous: fullParent,
          resulting: reducedParent,
          previousStep: step,
          resultingStep: {
            ...step,
            archivedAt: OCCURRED_AT,
          },
        });

      const restoreEvent =
        createStepChangedEvent({
          type: "step-restored",
          previous: reducedParent,
          resulting: fullParent,
          previousStep: {
            ...step,
            archivedAt: ARCHIVED_AT,
          },
          resultingStep: step,
        });

      describe.each([
        {
          name: "archive",
          event: archiveEvent,
        },
        {
          name: "restore",
          event: restoreEvent,
        },
      ])("$name operation", ({ event }) => {
        it("accepts the canonical transition", () => {
          expect(
            growthPathEventSchema.parse(event),
          ).toEqual(event);
        });

        it("preserves the underlying step status", () => {
          expect(event.resultingStep.status)
            .toBe(event.previousStep.status);

          expect(
            growthPathEventSchema.safeParse(event)
              .success,
          ).toBe(true);
        });

        it.each(historicalStepStatuses)(
          "validates status preservation against %s",
          (status) => {
            const resultingStep = {
              ...createHistoricalArchiveStep(status),
              ...(
                event.type === "step-archived"
                  ? { archivedAt: OCCURRED_AT }
                  : {}
              ),
            };

            expect(
              growthPathEventSchema.safeParse({
                ...event,
                resultingStep,
              }).success,
            ).toBe(status === stepStatus);
          },
        );

        it.each([
          0,
          1,
          9,
          11,
          100,
          Number.MAX_SAFE_INTEGER,
        ])(
          "rejects changing step order to %i",
          (order) => {
            expect(
              growthPathEventSchema.safeParse({
                ...event,
                resultingStep: {
                  ...event.resultingStep,
                  order,
                },
              }).success,
            ).toBe(false);
          },
        );

        it("accepts equivalent dependency membership in different order", () => {
          const reordered = {
            ...event,
            resultingStep: {
              ...event.resultingStep,
              dependencyIds: [
                "step-3",
                "step-2",
              ],
            },
          };

          expect(
            growthPathEventSchema.parse(reordered),
          ).toEqual(reordered);
        });

        it.each([
          {
            name: "remove all dependencies",
            dependencyIds: [],
          },
          {
            name: "remove one dependency",
            dependencyIds: ["step-2"],
          },
          {
            name: "add dependency",
            dependencyIds: [
              "step-2",
              "step-3",
              "step-4",
            ],
          },
          {
            name: "replace dependency",
            dependencyIds: [
              "step-2",
              "step-4",
            ],
          },
          {
            name: "replace all dependencies",
            dependencyIds: [
              "step-4",
              "step-5",
            ],
          },
          {
            name: "introduce duplicate",
            dependencyIds: [
              "step-2",
              "step-2",
            ],
          },
          {
            name: "introduce self-dependency",
            dependencyIds: [
              "step-1",
              "step-2",
            ],
          },
        ])(
          "rejects attempting to $name",
          ({ dependencyIds }) => {
            expect(
              growthPathEventSchema.safeParse({
                ...event,
                resultingStep: {
                  ...event.resultingStep,
                  dependencyIds,
                },
              }).success,
            ).toBe(false);
          },
        );

        it.each([
          CREATED_AT,
          STARTED_AT,
          COMPLETED_AT,
          ARCHIVED_AT,
          OCCURRED_AT,
          RECORDED_AT,
          undefined,
        ].map((completedAt) => ({ completedAt })))(
          "validates completion timestamp preservation against $completedAt",
          ({ completedAt }) => {
            expect(
              growthPathEventSchema.safeParse({
                ...event,
                resultingStep: {
                  ...event.resultingStep,
                  completedAt,
                },
              }).success,
            ).toBe(
              completedAt === step.completedAt,
            );
          },
        );

        it("rejects archiving the parent simultaneously", () => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              resulting: {
                ...event.resulting,
                archivedAt: OCCURRED_AT,
              },
            }).success,
          ).toBe(false);
        });

        it("rejects restoring the parent simultaneously", () => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              previous: {
                ...event.previous,
                archivedAt: ARCHIVED_AT,
              },
            }).success,
          ).toBe(false);
        });
      });
    },
  );
});

/* =========================================================
   Step archival timestamp integrity
========================================================= */

describe("Growth historical step archival timestamps", () => {
  describe.each(historicalStepStatuses)(
    "%s step",
    (status) => {
      const step =
        createHistoricalArchiveStep(status);

      const completedSteps =
        status === "completed" ? 1 : 0;

      const event = createStepChangedEvent({
        type: "step-archived",
        previous:
          createHistoricalProgressSnapshot(
            1,
            completedSteps,
          ),
        resulting:
          createHistoricalProgressSnapshot(0, 0),
        previousStep: step,
        resultingStep: {
          ...step,
          archivedAt: OCCURRED_AT,
        },
      });

      it("records archival at the exact event timestamp", () => {
        expect(
          growthPathEventSchema.parse(event),
        ).toEqual(event);
      });

      it.each([
        CREATED_AT,
        STARTED_AT,
        COMPLETED_AT,
        ARCHIVED_AT,
        RECORDED_AT,
        undefined,
      ].map((archivedAt) => ({ archivedAt })))(
        "rejects incorrect archive timestamp $archivedAt",
        ({ archivedAt }) => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              resultingStep: {
                ...step,
                archivedAt,
              },
            }).success,
          ).toBe(false);
        },
      );

      it("rejects archiving an already archived step", () => {
        const parent =
          createHistoricalProgressSnapshot(0, 0);

        expect(
          growthPathEventSchema.safeParse({
            ...event,
            previous: parent,
            resulting: parent,
            previousStep: {
              ...step,
              archivedAt: ARCHIVED_AT,
            },
          }).success,
        ).toBe(false);
      });
    },
  );
});

/* =========================================================
   Step restoration timestamp integrity
========================================================= */

describe("Growth historical step restoration timestamps", () => {
  describe.each(historicalStepStatuses)(
    "%s step",
    (status) => {
      const step =
        createHistoricalArchiveStep(status);

      const completedSteps =
        status === "completed" ? 1 : 0;

      const event = createStepChangedEvent({
        type: "step-restored",
        previous:
          createHistoricalProgressSnapshot(0, 0),
        resulting:
          createHistoricalProgressSnapshot(
            1,
            completedSteps,
          ),
        previousStep: {
          ...step,
          archivedAt: ARCHIVED_AT,
        },
        resultingStep: step,
      });

      it("clears the archive timestamp", () => {
        expect(
          growthPathEventSchema.parse(event),
        ).toEqual(event);
      });

      it("permits restoration at the exact archival instant", () => {
        const immediate = {
          ...event,
          previousStep: {
            ...step,
            archivedAt: OCCURRED_AT,
          },
        };

        expect(
          growthPathEventSchema.parse(immediate),
        ).toEqual(immediate);
      });

      it("rejects restoration before archival", () => {
        expect(
          growthPathEventSchema.safeParse({
            ...event,
            previousStep: {
              ...step,
              archivedAt: RECORDED_AT,
            },
          }).success,
        ).toBe(false);
      });

      it("rejects restoration of an unarchived step", () => {
        const parent =
          createHistoricalProgressSnapshot(
            1,
            completedSteps,
          );

        expect(
          growthPathEventSchema.safeParse({
            ...event,
            previous: parent,
            resulting: parent,
            previousStep: step,
          }).success,
        ).toBe(false);
      });

      it.each([
        ARCHIVED_AT,
        OCCURRED_AT,
        RECORDED_AT,
      ])(
        "rejects retaining archive timestamp %s",
        (archivedAt) => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              resulting: event.previous,
              resultingStep: {
                ...step,
                archivedAt,
              },
            }).success,
          ).toBe(false);
        },
      );
    },
  );
});

/* =========================================================
   Planned path archival loophole regressions
========================================================= */

describe("Growth historical planned path archive regressions", () => {
  it.each([
    "in-progress",
    "completed",
  ] as const)(
    "rejects archiving %s step under planned parent",
    (status) => {
      const step =
        createHistoricalArchiveStep(status);

      const event = createStepChangedEvent({
        type: "step-archived",
        previous: createPathSnapshot({
          totalSteps: 1,
        }),
        resulting: createPathSnapshot(),
        previousStep: step,
        resultingStep: {
          ...step,
          archivedAt: OCCURRED_AT,
        },
      });

      expect(
        growthPathEventSchema.safeParse(event)
          .success,
      ).toBe(false);
    },
  );

  it.each([
    "in-progress",
    "completed",
  ] as const)(
    "rejects restoring %s step under planned parent",
    (status) => {
      const step =
        createHistoricalArchiveStep(status);

      const event = createStepChangedEvent({
        type: "step-restored",
        previous: createPathSnapshot(),
        resulting: createPathSnapshot({
          totalSteps: 1,
        }),
        previousStep: {
          ...step,
          archivedAt: ARCHIVED_AT,
        },
        resultingStep: step,
      });

      expect(
        growthPathEventSchema.safeParse(event)
          .success,
      ).toBe(false);
    },
  );

  it("isolates the in-progress archival regression using valid parent projections", () => {
    const previous = createPathSnapshot({
      totalSteps: 1,
    });

    const resulting = createPathSnapshot();

    const previousStep = createStepSnapshot({
      status: "in-progress",
    });

    const resultingStep = {
      ...previousStep,
      archivedAt: OCCURRED_AT,
    };

    expect(
      growthPathProgressSnapshotSchema
        .safeParse(previous)
        .success,
    ).toBe(true);

    expect(
      growthPathProgressSnapshotSchema
        .safeParse(resulting)
        .success,
    ).toBe(true);

    expect(
      growthPathStepSnapshotSchema
        .safeParse(previousStep)
        .success,
    ).toBe(true);

    expect(
      growthPathStepSnapshotSchema
        .safeParse(resultingStep)
        .success,
    ).toBe(true);

    expect(
      growthPathEventSchema.safeParse(
        createStepChangedEvent({
          type: "step-archived",
          previous,
          resulting,
          previousStep,
          resultingStep,
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Terminal parent lifecycle restrictions
========================================================= */

describe("Growth historical terminal parent step archive restrictions", () => {
  describe.each([
    "completed",
    "abandoned",
  ] as const)("%s parent", (status) => {
    const step =
      createHistoricalArchiveStep("completed");

    const fullParent =
      status === "completed"
        ? createCompletedSnapshot({
            totalSteps: 3,
            completedSteps: 3,
          })
        : {
            ...createHistoricalProgressSnapshot(
              3,
              3,
            ),
            status,
          };

    const reducedParent = {
      ...fullParent,
      totalSteps: 2,
      completedSteps: 2,
    };

    it("rejects step archival despite valid resulting progress", () => {
      expect(
        growthPathProgressSnapshotSchema
          .safeParse(fullParent)
          .success,
      ).toBe(true);

      expect(
        growthPathProgressSnapshotSchema
          .safeParse(reducedParent)
          .success,
      ).toBe(true);

      expect(
        growthPathEventSchema.safeParse(
          createStepChangedEvent({
            type: "step-archived",
            previous: fullParent,
            resulting: reducedParent,
            previousStep: step,
            resultingStep: {
              ...step,
              archivedAt: OCCURRED_AT,
            },
          }),
        ).success,
      ).toBe(false);
    });

    it("rejects step restoration despite valid resulting progress", () => {
      expect(
        growthPathEventSchema.safeParse(
          createStepChangedEvent({
            type: "step-restored",
            previous: reducedParent,
            resulting: fullParent,
            previousStep: {
              ...step,
              archivedAt: ARCHIVED_AT,
            },
            resultingStep: step,
          }),
        ).success,
      ).toBe(false);
    });
  });
});

/* =========================================================
   Structural step event fixtures
========================================================= */

const historicalStructuralEventTypes = [
  "step-reordered",
  "step-dependencies-changed",
] as const;

type HistoricalStructuralEventType =
  (typeof historicalStructuralEventTypes)[number];

function createHistoricalStructuralEvent(
  type: HistoricalStructuralEventType,
  parentStatus: HistoricalParentStatus = "active",
  stepStatus: HistoricalStepStatus = "not-started",
): GrowthPathStepChangedEvent {
  const parent =
    createHistoricalArchiveParent(
      parentStatus,
      5,
      stepStatus === "completed" ? 1 : 0,
    );

  const previousStep =
    createHistoricalArchiveStep(stepStatus);

  return createStepChangedEvent({
    type,
    previous: parent,
    resulting: parent,
    previousStep,
    resultingStep: {
      ...previousStep,
      ...(
        type === "step-reordered"
          ? { order: 20 }
          : {
              dependencyIds: [
                "step-2",
                "step-4",
              ],
            }
      ),
    },
  });
}

/* =========================================================
   Independent dependency equality semantics
========================================================= */

describe("Growth historical dependency set equality", () => {
  const cases = [
    {
      name: "empty sets",
      previous: [],
      resulting: [],
      equal: true,
    },
    {
      name: "identical single dependency",
      previous: ["step-2"],
      resulting: ["step-2"],
      equal: true,
    },
    {
      name: "identical dependency arrays",
      previous: ["step-2", "step-3"],
      resulting: ["step-2", "step-3"],
      equal: true,
    },
    {
      name: "reversed dependency arrays",
      previous: ["step-2", "step-3"],
      resulting: ["step-3", "step-2"],
      equal: true,
    },
    {
      name: "different three-element permutation",
      previous: [
        "step-2",
        "step-3",
        "step-4",
      ],
      resulting: [
        "step-4",
        "step-2",
        "step-3",
      ],
      equal: true,
    },
    {
      name: "added dependency",
      previous: ["step-2"],
      resulting: ["step-2", "step-3"],
      equal: false,
    },
    {
      name: "removed dependency",
      previous: ["step-2", "step-3"],
      resulting: ["step-2"],
      equal: false,
    },
    {
      name: "replaced dependency",
      previous: ["step-2", "step-3"],
      resulting: ["step-2", "step-4"],
      equal: false,
    },
    {
      name: "disjoint sets",
      previous: ["step-2", "step-3"],
      resulting: ["step-4", "step-5"],
      equal: false,
    },
    {
      name: "duplicate previous dependency",
      previous: ["step-2", "step-2"],
      resulting: ["step-2", "step-3"],
      equal: false,
    },
    {
      name: "duplicate resulting dependency",
      previous: ["step-2", "step-3"],
      resulting: ["step-2", "step-2"],
      equal: false,
    },
    {
      name: "identical invalid duplicate arrays",
      previous: ["step-2", "step-2"],
      resulting: ["step-2", "step-2"],
      equal: false,
    },
    {
      name: "case-sensitive identifiers",
      previous: ["step-2"],
      resulting: ["Step-2"],
      equal: false,
    },
  ];

  it.each(cases)(
    "validates $name",
    async ({
      previous,
      resulting,
      equal,
    }) => {
      const {
        hasEqualGrowthPathDependencies,
      } = await import("./pathEventTransitions");

      expect(
        hasEqualGrowthPathDependencies(
          previous,
          resulting,
        ),
      ).toBe(equal);

      expect(
        hasEqualGrowthPathDependencies(
          resulting,
          previous,
        ),
      ).toBe(equal);
    },
  );

  it("compares maximum-size dependency sets without mutation", async () => {
    const {
      hasEqualGrowthPathDependencies,
    } = await import("./pathEventTransitions");

    const previous = Object.freeze(
      Array.from(
        { length: 50 },
        (_, index) => `dependency-${index}`,
      ),
    );

    const resulting = Object.freeze(
      [...previous].reverse(),
    );

    expect(
      hasEqualGrowthPathDependencies(
        previous,
        resulting,
      ),
    ).toBe(true);

    expect(previous[0])
      .toBe("dependency-0");

    expect(resulting[0])
      .toBe("dependency-49");
  });
});

/* =========================================================
   Structural event lifecycle matrix
========================================================= */

describe("Growth historical structural event lifecycle matrix", () => {
  const cases =
    historicalStructuralEventTypes.flatMap(
      (type) =>
        historicalParentStatuses.flatMap(
          (parentStatus) =>
            historicalStepStatuses.map(
              (stepStatus) => ({
                type,
                parentStatus,
                stepStatus,
                allowed:
                  (
                    parentStatus === "planned" &&
                    stepStatus === "not-started"
                  ) ||
                  parentStatus === "active" ||
                  parentStatus === "paused",
              }),
            ),
        ),
    );

  it("defines all 30 structural lifecycle combinations", () => {
    expect(cases).toHaveLength(30);
  });

  it.each(cases)(
    "validates $type for $stepStatus step under $parentStatus parent",
    ({
      type,
      parentStatus,
      stepStatus,
      allowed,
    }) => {
      const event =
        createHistoricalStructuralEvent(
          type,
          parentStatus,
          stepStatus,
        );

      expect(
        growthPathEventSchema.safeParse(event)
          .success,
      ).toBe(allowed);
    },
  );
});

/* =========================================================
   Step reordering semantics
========================================================= */

describe("Growth historical step reordering semantics", () => {
  describe.each(historicalStepStatuses)(
    "%s step",
    (status) => {
      const event =
        createHistoricalStructuralEvent(
          "step-reordered",
          "active",
          status,
        );

      it.each([
        0,
        1,
        9,
        11,
        20,
        100,
        1000,
        Number.MAX_SAFE_INTEGER,
      ])(
        "permits changing order to %i",
        (order) => {
          const reordered = {
            ...event,
            resultingStep: {
              ...event.resultingStep,
              order,
            },
          };

          expect(
            growthPathEventSchema.parse(
              reordered,
            ),
          ).toEqual(reordered);
        },
      );

      it("rejects reordering without an order change", () => {
        expect(
          growthPathEventSchema.safeParse({
            ...event,
            resultingStep: {
              ...event.resultingStep,
              order: event.previousStep.order,
            },
          }).success,
        ).toBe(false);
      });

      it.each([
        -1,
        0.5,
        10.1,
        NaN,
        Infinity,
        -Infinity,
        Number.MAX_SAFE_INTEGER + 1,
        "20",
        null,
        undefined,
      ].map((order) => ({ order })))(
        "rejects invalid resulting order $order",
        ({ order }) => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              resultingStep: {
                ...event.resultingStep,
                order,
              },
            }).success,
          ).toBe(false);
        },
      );

      it("permits equivalent dependency membership in different order", () => {
        const reordered = {
          ...event,
          resultingStep: {
            ...event.resultingStep,
            dependencyIds: [
              "step-3",
              "step-2",
            ],
          },
        };

        expect(
          growthPathEventSchema.parse(
            reordered,
          ),
        ).toEqual(reordered);
      });

      it.each([
        [],
        ["step-2"],
        ["step-3"],
        ["step-2", "step-4"],
        ["step-4", "step-5"],
        ["step-2", "step-3", "step-4"],
      ].map((dependencyIds) => ({
        dependencyIds,
      })))(
        "rejects changing dependency membership to $dependencyIds",
        ({ dependencyIds }) => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              resultingStep: {
                ...event.resultingStep,
                dependencyIds,
              },
            }).success,
          ).toBe(false);
        },
      );
    },
  );
});

/* =========================================================
   Dependency membership change semantics
========================================================= */

describe("Growth historical dependency change semantics", () => {
  describe.each(historicalStepStatuses)(
    "%s step",
    (status) => {
      const event =
        createHistoricalStructuralEvent(
          "step-dependencies-changed",
          "active",
          status,
        );

      it.each([
        {
          name: "remove all dependencies",
          dependencyIds: [],
        },
        {
          name: "remove first dependency",
          dependencyIds: ["step-3"],
        },
        {
          name: "remove second dependency",
          dependencyIds: ["step-2"],
        },
        {
          name: "add dependency",
          dependencyIds: [
            "step-2",
            "step-3",
            "step-4",
          ],
        },
        {
          name: "replace one dependency",
          dependencyIds: [
            "step-2",
            "step-4",
          ],
        },
        {
          name: "replace all dependencies",
          dependencyIds: [
            "step-4",
            "step-5",
          ],
        },
        {
          name: "replace with maximum-size set",
          dependencyIds: Array.from(
            { length: 50 },
            (_, index) =>
              `dependency-${index}`,
          ),
        },
      ])(
        "permits attempting to $name",
        ({ dependencyIds }) => {
          const changed = {
            ...event,
            resultingStep: {
              ...event.resultingStep,
              dependencyIds,
            },
          };

          expect(
            growthPathEventSchema.parse(
              changed,
            ),
          ).toEqual(changed);
        },
      );

      it.each([
        ["step-2", "step-3"],
        ["step-3", "step-2"],
      ].map((dependencyIds) => ({
        dependencyIds,
      })))(
        "rejects unchanged membership $dependencyIds",
        ({ dependencyIds }) => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              resultingStep: {
                ...event.resultingStep,
                dependencyIds,
              },
            }).success,
          ).toBe(false);
        },
      );

      it("permits adding dependencies to an empty set", () => {
        const changed = {
          ...event,
          previousStep: {
            ...event.previousStep,
            dependencyIds: [],
          },
        };

        expect(
          growthPathEventSchema.parse(
            changed,
          ),
        ).toEqual(changed);
      });

      it("rejects changing one empty set to another", () => {
        expect(
          growthPathEventSchema.safeParse({
            ...event,
            previousStep: {
              ...event.previousStep,
              dependencyIds: [],
            },
            resultingStep: {
              ...event.resultingStep,
              dependencyIds: [],
            },
          }).success,
        ).toBe(false);
      });

      it.each([
        0,
        1,
        9,
        11,
        20,
        Number.MAX_SAFE_INTEGER,
      ])(
        "rejects simultaneously changing order to %i",
        (order) => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              resultingStep: {
                ...event.resultingStep,
                order,
              },
            }).success,
          ).toBe(false);
        },
      );
    },
  );
});

/* =========================================================
   Dependency identifier integrity
========================================================= */

describe("Growth historical structural dependency integrity", () => {
  const invalidDependencies = [
    {
      name: "self-dependency only",
      dependencyIds: ["step-1"],
    },
    {
      name: "self-dependency among valid identifiers",
      dependencyIds: [
        "step-2",
        "step-1",
        "step-3",
      ],
    },
    {
      name: "duplicate identifiers",
      dependencyIds: [
        "step-2",
        "step-2",
      ],
    },
    {
      name: "empty identifier",
      dependencyIds: [""],
    },
    {
      name: "non-string identifier",
      dependencyIds: [42],
    },
    {
      name: "null identifier",
      dependencyIds: [null],
    },
    {
      name: "excessive dependency count",
      dependencyIds: Array.from(
        { length: 51 },
        (_, index) =>
          `dependency-${index}`,
      ),
    },
    {
      name: "non-array dependency field",
      dependencyIds: "step-2",
    },
    {
      name: "null dependency field",
      dependencyIds: null,
    },
    {
      name: "missing dependency field",
      dependencyIds: undefined,
    },
  ];

  describe.each(historicalStructuralEventTypes)(
    "%s",
    (type) => {
      const event =
        createHistoricalStructuralEvent(type);

      it.each(invalidDependencies)(
        "rejects $name in previous snapshot",
        ({ dependencyIds }) => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              previousStep: {
                ...event.previousStep,
                dependencyIds,
              },
            }).success,
          ).toBe(false);
        },
      );

      it.each(invalidDependencies)(
        "rejects $name in resulting snapshot",
        ({ dependencyIds }) => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              resultingStep: {
                ...event.resultingStep,
                dependencyIds,
              },
            }).success,
          ).toBe(false);
        },
      );
    },
  );
});

/* =========================================================
   Structural event state isolation
========================================================= */

describe("Growth historical structural event state isolation", () => {
  describe.each(historicalStructuralEventTypes)(
    "%s",
    (type) => {
      describe.each(historicalStepStatuses)(
        "%s step",
        (status) => {
          const event =
            createHistoricalStructuralEvent(
              type,
              "active",
              status,
            );

          it("preserves the original step status", () => {
            expect(
              growthPathEventSchema.parse(event),
            ).toEqual(event);
          });

          it.each(historicalStepStatuses)(
            "validates status preservation against %s",
            (nextStatus) => {
              const resultingStep = {
                ...event.resultingStep,
                status: nextStatus,
                completedAt:
                  nextStatus === "completed"
                    ? COMPLETED_AT
                    : undefined,
              };

              expect(
                growthPathEventSchema.safeParse({
                  ...event,
                  resultingStep,
                }).success,
              ).toBe(nextStatus === status);
            },
          );

          it.each([
            CREATED_AT,
            STARTED_AT,
            COMPLETED_AT,
            ARCHIVED_AT,
            OCCURRED_AT,
            RECORDED_AT,
            undefined,
          ].map((completedAt) => ({
            completedAt,
          })))(
            "validates completion timestamp preservation against $completedAt",
            ({ completedAt }) => {
              expect(
                growthPathEventSchema.safeParse({
                  ...event,
                  resultingStep: {
                    ...event.resultingStep,
                    completedAt,
                  },
                }).success,
              ).toBe(
                completedAt ===
                  event.previousStep.completedAt,
              );
            },
          );

          it("rejects mutation of an archived step", () => {
            expect(
              growthPathEventSchema.safeParse({
                ...event,
                previousStep: {
                  ...event.previousStep,
                  archivedAt: ARCHIVED_AT,
                },
                resultingStep: {
                  ...event.resultingStep,
                  archivedAt: ARCHIVED_AT,
                },
              }).success,
            ).toBe(false);
          });

          it("rejects simultaneous step archival", () => {
            expect(
              growthPathEventSchema.safeParse({
                ...event,
                resultingStep: {
                  ...event.resultingStep,
                  archivedAt: OCCURRED_AT,
                },
              }).success,
            ).toBe(false);
          });

          it("rejects simultaneous step restoration", () => {
            expect(
              growthPathEventSchema.safeParse({
                ...event,
                previousStep: {
                  ...event.previousStep,
                  archivedAt: ARCHIVED_AT,
                },
              }).success,
            ).toBe(false);
          });

          it("rejects mutation under archived parent", () => {
            expect(
              growthPathEventSchema.safeParse({
                ...event,
                previous: {
                  ...event.previous,
                  archivedAt: ARCHIVED_AT,
                },
                resulting: {
                  ...event.resulting,
                  archivedAt: ARCHIVED_AT,
                },
              }).success,
            ).toBe(false);
          });

          it("rejects simultaneous parent archival", () => {
            expect(
              growthPathEventSchema.safeParse({
                ...event,
                resulting: {
                  ...event.resulting,
                  archivedAt: OCCURRED_AT,
                },
              }).success,
            ).toBe(false);
          });

          it("rejects simultaneous parent restoration", () => {
            expect(
              growthPathEventSchema.safeParse({
                ...event,
                previous: {
                  ...event.previous,
                  archivedAt: ARCHIVED_AT,
                },
              }).success,
            ).toBe(false);
          });

          it("rejects simultaneous parent pause", () => {
            expect(
              growthPathEventSchema.safeParse({
                ...event,
                resulting: {
                  ...event.resulting,
                  status: "paused",
                },
              }).success,
            ).toBe(false);
          });

          it("rejects simultaneous parent abandonment", () => {
            expect(
              growthPathEventSchema.safeParse({
                ...event,
                resulting: {
                  ...event.resulting,
                  status: "abandoned",
                },
              }).success,
            ).toBe(false);
          });

          it("rejects changing the parent start timestamp", () => {
            expect(
              growthPathEventSchema.safeParse({
                ...event,
                resulting: {
                  ...event.resulting,
                  startedAt: CREATED_AT,
                },
              }).success,
            ).toBe(false);
          });
        },
      );
    },
  );
});

/* =========================================================
   Planned parent structural event regressions
========================================================= */

describe("Growth historical planned parent structural regressions", () => {
  describe.each(historicalStructuralEventTypes)(
    "%s",
    (type) => {
      it("permits structural mutation of an unstarted step", () => {
        const event =
          createHistoricalStructuralEvent(
            type,
            "planned",
            "not-started",
          );

        expect(
          growthPathEventSchema.parse(event),
        ).toEqual(event);
      });

      it("rejects structural mutation of an in-progress step", () => {
        const event =
          createHistoricalStructuralEvent(
            type,
            "planned",
            "in-progress",
          );

        expect(
          growthPathProgressSnapshotSchema
            .safeParse(event.previous)
            .success,
        ).toBe(true);

        expect(
          growthPathProgressSnapshotSchema
            .safeParse(event.resulting)
            .success,
        ).toBe(true);

        expect(
          growthPathStepSnapshotSchema
            .safeParse(event.previousStep)
            .success,
        ).toBe(true);

        expect(
          growthPathStepSnapshotSchema
            .safeParse(event.resultingStep)
            .success,
        ).toBe(true);

        expect(
          growthPathEventSchema.safeParse(event)
            .success,
        ).toBe(false);
      });
    },
  );
});

/* =========================================================
   Historical event sequence integrity
========================================================= */

describe("Growth historical event sequence integrity", () => {
  const events = createCanonicalEvents();

  describe.each(events)(
    "$type event",
    (event) => {
      const isCreation =
        event.type === "path-created";

      it.each([
        1,
        2,
        3,
        10,
        100,
        10000,
        Number.MAX_SAFE_INTEGER - 1,
        Number.MAX_SAFE_INTEGER,
      ])(
        "validates sequence number %i",
        (sequence) => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              sequence,
            }).success,
          ).toBe(
            isCreation
              ? sequence === 1
              : sequence > 1,
          );
        },
      );

      it.each([
        -100,
        -1,
        0,
        0.5,
        1.5,
        2.5,
        NaN,
        Infinity,
        -Infinity,
        Number.MAX_SAFE_INTEGER + 1,
        "1",
        "2",
        true,
        false,
        null,
        undefined,
        {},
        [],
      ].map((sequence) => ({ sequence })))(
        "rejects invalid sequence $sequence",
        ({ sequence }) => {
          expect(
            growthPathEventSchema.safeParse({
              ...event,
              sequence,
            }).success,
          ).toBe(false);
        },
      );
    },
  );
});

/* =========================================================
   Canonical historical timestamp formatting
========================================================= */

describe("Growth historical event timestamp formatting", () => {
  const invalidTimestamps = [
    "",
    " ",
    "2026-12-16",
    "2026-12-16T12:00:00",
    "2026-12-16T12:00:00Z",
    "2026-12-16T12:00:00.0Z",
    "2026-12-16T12:00:00.00Z",
    "2026-12-16T12:00:00.0000Z",
    "2026-12-16T12:00:00.000+00:00",
    "2026-12-16T13:00:00.000+01:00",
    "2026-12-16T12:00:00.000z",
    "2026-12-16 12:00:00.000Z",
    "2026-13-16T12:00:00.000Z",
    "2026-00-16T12:00:00.000Z",
    "2026-02-30T12:00:00.000Z",
    "2026-12-32T12:00:00.000Z",
    "2026-12-16T25:00:00.000Z",
    "2026-12-16T12:60:00.000Z",
    "2026-12-16T12:00:60.000Z",
    "0000-01-01T00:00:00.000Z",
    ` ${OCCURRED_AT}`,
    `${OCCURRED_AT} `,
    0,
    1797422400000,
    true,
    false,
    null,
    undefined,
    {},
    [],
    new Date(OCCURRED_AT),
  ];

  describe.each(createCanonicalEvents())(
    "$type event",
    (event) => {
      describe.each([
        "occurredAt",
        "recordedAt",
      ] as const)("%s", (field) => {
        it.each(
          invalidTimestamps.map(
            (timestamp, index) => ({
              timestamp,
              index,
            }),
          ),
        )(
          "rejects malformed timestamp fixture $index",
          ({ timestamp }) => {
            expect(
              growthPathEventSchema.safeParse({
                ...event,
                [field]: timestamp,
              }).success,
            ).toBe(false);
          },
        );
      });
    },
  );
});

/* =========================================================
   Event occurrence and recording chronology
========================================================= */

describe("Growth historical event recording chronology", () => {
  describe.each(createCanonicalEvents())(
    "$type event",
    (event) => {
      it("permits recording at the occurrence instant", () => {
        const immediate = {
          ...event,
          recordedAt: event.occurredAt,
        };

        expect(
          growthPathEventSchema.parse(immediate),
        ).toEqual(immediate);
      });

      it.each([
        1,
        1000,
        60000,
        3600000,
        86400000,
        2592000000,
        31536000000,
      ])(
        "permits recording %i milliseconds after occurrence",
        (delay) => {
          const recordedAt = new Date(
            Date.parse(event.occurredAt) +
              delay,
          ).toISOString();

          const retrospective = {
            ...event,
            recordedAt,
          };

          expect(
            growthPathEventSchema.parse(
              retrospective,
            ),
          ).toEqual(retrospective);
        },
      );

      it.each([
        1,
        1000,
        60000,
        3600000,
        86400000,
        31536000000,
      ])(
        "rejects recording %i milliseconds before occurrence",
        (delay) => {
          const recordedAt = new Date(
            Date.parse(event.occurredAt) -
              delay,
          ).toISOString();

          expect(
            growthPathEventSchema.safeParse({
              ...event,
              recordedAt,
            }).success,
          ).toBe(false);
        },
      );
    },
  );
});

/* =========================================================
   Parent snapshot occurrence boundaries
========================================================= */

describe("Growth historical parent snapshot occurrence boundaries", () => {
  const futureTimestamp =
    "2026-12-16T12:00:00.001Z";

  const snapshotCases = [
    {
      name: "start timestamp",
      field: "startedAt",
      snapshot: createActiveSnapshot({
        startedAt: OCCURRED_AT,
      }),
    },
    {
      name: "completion timestamp",
      field: "completedAt",
      snapshot: createCompletedSnapshot({
        completedAt: OCCURRED_AT,
      }),
    },
    {
      name: "archive timestamp",
      field: "archivedAt",
      snapshot: createActiveSnapshot({
        archivedAt: OCCURRED_AT,
      }),
    },
  ] as const;

  it.each(snapshotCases)(
    "rejects future previous $name during restoration or archival",
    ({ field, snapshot }) => {
      const future = {
        ...snapshot,
        [field]: futureTimestamp,
      };

      expect(
        growthPathProgressSnapshotSchema
          .safeParse(future)
          .success,
      ).toBe(true);

      const event =
        field === "archivedAt"
          ? createPathLifecycleEvent({
              type: "path-restored",
              previous: future,
              resulting: createActiveSnapshot(),
            })
          : createPathLifecycleEvent({
              type: "path-archived",
              previous: future,
              resulting: {
                ...future,
                archivedAt: RECORDED_AT,
              },
            });

      expect(
        growthPathEventSchema.safeParse(event)
          .success,
      ).toBe(false);
    },
  );

  it("permits a previous start timestamp equal to occurrence", () => {
    const previous = createActiveSnapshot({
      startedAt: OCCURRED_AT,
    });

    const event = createPathLifecycleEvent({
      previous,
      resulting: {
        ...previous,
        status: "paused",
      },
    });

    expect(
      growthPathEventSchema.parse(event),
    ).toEqual(event);
  });

  it("rejects a future start timestamp preserved across a lifecycle transition", () => {
    const previous = createActiveSnapshot({
      startedAt: futureTimestamp,
    });

    const resulting = {
      ...previous,
      status: "paused",
    } satisfies GrowthPathProgressSnapshot;

    expect(
      growthPathProgressSnapshotSchema
        .safeParse(previous)
        .success,
    ).toBe(true);

    expect(
      growthPathProgressSnapshotSchema
        .safeParse(resulting)
        .success,
    ).toBe(true);

    expect(
      growthPathEventSchema.safeParse(
        createPathLifecycleEvent({
          previous,
          resulting,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects reopening a path completed after event occurrence", () => {
    const previous = createCompletedSnapshot({
      completedAt: futureTimestamp,
    });

    const resulting = createActiveSnapshot({
      completedSteps: 1,
      progressBasisPoints: 10000,
    });

    expect(
      growthPathProgressSnapshotSchema
        .safeParse(previous)
        .success,
    ).toBe(true);

    expect(
      growthPathEventSchema.safeParse(
        createPathLifecycleEvent({
          previous,
          resulting,
        }),
      ).success,
    ).toBe(false);
  });

  it("permits reopening at the exact completion instant", () => {
    const event = createPathLifecycleEvent({
      previous: createCompletedSnapshot({
        completedAt: OCCURRED_AT,
      }),
      resulting: createActiveSnapshot({
        completedSteps: 1,
        progressBasisPoints: 10000,
      }),
    });

    expect(
      growthPathEventSchema.parse(event),
    ).toEqual(event);
  });
});

/* =========================================================
   Step snapshot occurrence boundaries
========================================================= */

describe("Growth historical step snapshot occurrence boundaries", () => {
  const futureTimestamp =
    "2026-12-16T12:00:00.001Z";

  const parent =
    createHistoricalProgressSnapshot(1, 1);

  it.each(historicalStructuralEventTypes)(
    "rejects future completion preserved during %s",
    (type) => {
      const event =
        createHistoricalStructuralEvent(
          type,
          "active",
          "completed",
        );

      const previousStep = {
        ...event.previousStep,
        completedAt: futureTimestamp,
      };

      const resultingStep = {
        ...event.resultingStep,
        completedAt: futureTimestamp,
      };

      expect(
        growthPathStepSnapshotSchema
          .safeParse(previousStep)
          .success,
      ).toBe(true);

      expect(
        growthPathStepSnapshotSchema
          .safeParse(resultingStep)
          .success,
      ).toBe(true);

      expect(
        growthPathEventSchema.safeParse({
          ...event,
          previousStep,
          resultingStep,
        }).success,
      ).toBe(false);
    },
  );

  it.each(historicalStructuralEventTypes)(
    "permits %s at the exact completion instant",
    (type) => {
      const event =
        createHistoricalStructuralEvent(
          type,
          "active",
          "completed",
        );

      const immediate = {
        ...event,
        previousStep: {
          ...event.previousStep,
          completedAt: OCCURRED_AT,
        },
        resultingStep: {
          ...event.resultingStep,
          completedAt: OCCURRED_AT,
        },
      };

      expect(
        growthPathEventSchema.parse(immediate),
      ).toEqual(immediate);
    },
  );

  it.each([
    "not-started",
    "in-progress",
  ] as const)(
    "rejects reopening future-completed step to %s",
    (status) => {
      const event = createStepChangedEvent({
        previous: parent,
        resulting:
          createHistoricalProgressSnapshot(1, 0),
        previousStep:
          createCompletedStepSnapshot({
            completedAt: futureTimestamp,
          }),
        resultingStep: createStepSnapshot({
          status,
        }),
      });

      expect(
        growthPathEventSchema.safeParse(event)
          .success,
      ).toBe(false);
    },
  );

  it.each([
    "not-started",
    "in-progress",
  ] as const)(
    "permits reopening to %s at the completion instant",
    (status) => {
      const event = createStepChangedEvent({
        previous: parent,
        resulting:
          createHistoricalProgressSnapshot(1, 0),
        previousStep:
          createCompletedStepSnapshot({
            completedAt: OCCURRED_AT,
          }),
        resultingStep: createStepSnapshot({
          status,
        }),
      });

      expect(
        growthPathEventSchema.parse(event),
      ).toEqual(event);
    },
  );

  it.each(historicalStepStatuses)(
    "rejects restoring %s step before its archival",
    (status) => {
      const step =
        createHistoricalStatusStep(status);

      const previousStep = {
        ...step,
        archivedAt: futureTimestamp,
      };

      expect(
        growthPathStepSnapshotSchema
          .safeParse(previousStep)
          .success,
      ).toBe(true);

      expect(
        growthPathEventSchema.safeParse(
          createStepChangedEvent({
            type: "step-restored",
            previous:
              createHistoricalProgressSnapshot(
                0,
                0,
              ),
            resulting:
              createHistoricalProgressSnapshot(
                1,
                status === "completed" ? 1 : 0,
              ),
            previousStep,
            resultingStep: step,
          }),
        ).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Retrospective transition timestamp authority
========================================================= */

describe("Growth historical retrospective timestamp authority", () => {
  const laterRecording =
    "2027-01-01T12:00:00.000Z";

  it("uses occurrence rather than recording time for initial activation", () => {
    const event = createPathLifecycleEvent({
      recordedAt: laterRecording,
    });

    expect(
      growthPathEventSchema.parse(event),
    ).toEqual(event);

    expect(
      growthPathEventSchema.safeParse({
        ...event,
        resulting: {
          ...event.resulting,
          startedAt: laterRecording,
        },
      }).success,
    ).toBe(false);
  });

  it("uses occurrence rather than recording time for path completion", () => {
    const event = createPathLifecycleEvent({
      recordedAt: laterRecording,
      previous:
        createHistoricalProgressSnapshot(1, 1),
      resulting: createCompletedSnapshot({
        completedAt: OCCURRED_AT,
      }),
    });

    expect(
      growthPathEventSchema.parse(event),
    ).toEqual(event);

    expect(
      growthPathEventSchema.safeParse({
        ...event,
        resulting: {
          ...event.resulting,
          completedAt: laterRecording,
        },
      }).success,
    ).toBe(false);
  });

  it("uses occurrence rather than recording time for step completion", () => {
    const event = createStepChangedEvent({
      recordedAt: laterRecording,
      resulting:
        createHistoricalProgressSnapshot(1, 1),
      resultingStep:
        createCompletedStepSnapshot({
          completedAt: OCCURRED_AT,
        }),
    });

    expect(
      growthPathEventSchema.parse(event),
    ).toEqual(event);

    expect(
      growthPathEventSchema.safeParse({
        ...event,
        resultingStep: {
          ...event.resultingStep,
          completedAt: laterRecording,
        },
      }).success,
    ).toBe(false);
  });

  it("uses occurrence rather than recording time for path archival", () => {
    const previous = createActiveSnapshot();

    const event = createPathLifecycleEvent({
      type: "path-archived",
      recordedAt: laterRecording,
      previous,
      resulting: {
        ...previous,
        archivedAt: OCCURRED_AT,
      },
    });

    expect(
      growthPathEventSchema.parse(event),
    ).toEqual(event);

    expect(
      growthPathEventSchema.safeParse({
        ...event,
        resulting: {
          ...event.resulting,
          archivedAt: laterRecording,
        },
      }).success,
    ).toBe(false);
  });

  it("uses occurrence rather than recording time for step archival", () => {
    const event = createStepChangedEvent({
      type: "step-archived",
      recordedAt: laterRecording,
      resulting:
        createHistoricalProgressSnapshot(0, 0),
      resultingStep: createStepSnapshot({
        archivedAt: OCCURRED_AT,
      }),
    });

    expect(
      growthPathEventSchema.parse(event),
    ).toEqual(event);

    expect(
      growthPathEventSchema.safeParse({
        ...event,
        resultingStep: {
          ...event.resultingStep,
          archivedAt: laterRecording,
        },
      }).success,
    ).toBe(false);
  });
});
